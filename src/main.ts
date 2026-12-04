import { Actor, log } from 'apify';
import { scrapeShopifyStore, type ExtractionCoordinator } from './core/shopify.js';
import type {
  NormalizedProduct,
  RunSummary,
  ShopifyMonitorInput,
  StoreReport,
  ValidatedOptions,
} from './core/types.js';
import { InputValidationError, validateInput } from './utils/validate.js';

const CHARGE_EVENT_NAME = 'product-extracted';
const PUSH_BATCH_SIZE = 25;

await Actor.init();

const runStartedAt = Date.now();

try {
  const rawInput = await Actor.getInput<ShopifyMonitorInput>();

  let options: ValidatedOptions;
  try {
    options = validateInput(rawInput);
  } catch (error) {
    const message = error instanceof InputValidationError ? error.message : String(error);
    await Actor.fail(message);
    process.exit(1);
  }

  if (options.targets.length === 0) {
    log.warning(
      'No store URLs were provided in "storeUrls". Returning 0 products. Provide at least one Shopify store URL such as "https://www.allbirds.com".',
    );
    const emptySummary: RunSummary = {
      status: 'EMPTY_INPUT',
      storesRequested: 0,
      storesProcessed: 0,
      storesSucceeded: 0,
      storesFailed: 0,
      productsMatched: 0,
      productsPushed: 0,
      duplicatesSkipped: 0,
      onSaleCount: 0,
      inStockCount: 0,
      durationMs: Date.now() - runStartedAt,
      peakMemoryMb: Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10,
      storeReports: [],
      finishedAt: new Date().toISOString(),
    };
    await Actor.setValue('RUN_SUMMARY', emptySummary);
    await Actor.exit();
  }

  log.info('Starting Shopify Public Catalog & Price Monitor', {
    storesCount: options.targets.length,
    collectionHandle: options.collectionHandle,
    maxProducts: options.maxProducts,
    maxProductsPerStore: options.maxProductsPerStore,
    availableOnly: options.availableOnly,
    onSaleOnly: options.onSaleOnly,
    concurrency: options.concurrency,
    timeoutMs: options.timeoutMs,
  });

  const pricingInfo = Actor.getChargingManager().getPricingInfo();
  const seenProductKeys = new Set<string>();
  const seenStoreKeys = new Set<string>();

  let totalClaimed = 0;
  let totalPushed = 0;
  let onSaleCount = 0;
  let inStockCount = 0;
  let chargeLimitReached = false;
  let peakRssBytes = process.memoryUsage().rss;

  const coordinator: ExtractionCoordinator = {
    shouldStop: () => chargeLimitReached || totalClaimed >= options.maxProducts,
    remainingGlobalBudget: () => Math.max(0, options.maxProducts - totalClaimed),
    reserveProductKey: (key: string) => {
      if (seenProductKeys.has(key)) {
        return false;
      }
      seenProductKeys.add(key);
      return true;
    },
    isDuplicateStore: (resolvedOrigin: string, collectionHandle: string | null) => {
      let canonicalOrigin = resolvedOrigin;
      try {
        const u = new URL(resolvedOrigin);
        canonicalOrigin = `${u.protocol}//${u.hostname.toLowerCase().replace(/^www\./, '')}`;
      } catch {
        // keep as-is
      }
      const storeKey = `${canonicalOrigin}|${collectionHandle ?? ''}`;
      if (seenStoreKeys.has(storeKey)) {
        return true;
      }
      seenStoreKeys.add(storeKey);
      return false;
    },
    claimBudget: (requested: number, storePushed: number, maxPerStore: number | null) => {
      const globalRemaining = Math.max(0, options.maxProducts - totalClaimed);
      const storeRemaining =
        maxPerStore !== null ? Math.max(0, maxPerStore - storePushed) : globalRemaining;
      const granted = Math.min(requested, globalRemaining, storeRemaining);
      totalClaimed += granted;
      return granted;
    },
    pushBatch: async (products: NormalizedProduct[]) => {
      let pushedInCall = 0;
      for (let i = 0; i < products.length; i += PUSH_BATCH_SIZE) {
        if (chargeLimitReached) {
          break;
        }
        const chunk = products.slice(i, i + PUSH_BATCH_SIZE);
        const chargeResult = await Actor.pushData(chunk, CHARGE_EVENT_NAME);

        const actualPushed = pricingInfo.isPayPerEvent
          ? chargeResult.chargedCount
          : chunk.length;

        pushedInCall += actualPushed;
        totalPushed += actualPushed;

        for (const item of chunk.slice(0, actualPushed)) {
          if (item.onSale) {
            onSaleCount += 1;
          }
          if (item.available) {
            inStockCount += 1;
          }
        }

        peakRssBytes = Math.max(peakRssBytes, process.memoryUsage().rss);

        if (pricingInfo.isPayPerEvent && chargeResult.eventChargeLimitReached) {
          chargeLimitReached = true;
          log.info(
            `User spending limit reached after pushing ${totalPushed} products. Stopping cleanly.`,
          );
          break;
        }
      }
      return { pushed: pushedInCall, limitReached: chargeLimitReached };
    },
  };

  const storeReports: StoreReport[] = new Array(options.targets.length);
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (true) {
      if (coordinator.shouldStop()) {
        return;
      }
      const idx = nextIndex;
      nextIndex += 1;
      if (idx >= options.targets.length) {
        return;
      }
      const target = options.targets[idx];
      try {
        const report = await scrapeShopifyStore(target, options, coordinator);
        storeReports[idx] = report;
        log.info('Store processed', {
          store: report.resolvedStoreUrl ?? report.storeUrl,
          status: report.status,
          productsPushed: report.productsPushed,
          currency: report.currency,
          durationMs: report.durationMs,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        storeReports[idx] = {
          inputValue: target.inputValue,
          storeUrl: target.origin,
          resolvedStoreUrl: null,
          storeName: null,
          currency: null,
          collectionHandle: target.collectionHandle,
          status: 'HTTP_ERROR',
          sourceEndpoint: null,
          httpStatus: null,
          pagesFetched: 0,
          productsMatched: 0,
          productsPushed: 0,
          duplicatesSkipped: 0,
          collectionsCount: null,
          error: message,
          durationMs: 0,
        };
        log.warning(`Store failed: ${target.origin} — ${message}`);
      }
    }
  }

  const workerCount = Math.min(options.concurrency, options.targets.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const completedReports = storeReports.filter((r): r is StoreReport => Boolean(r));
  const storesSucceeded = completedReports.filter((r) => r.status === 'OK' || r.status === 'PARTIAL').length;
  const storesFailed = completedReports.filter(
    (r) => r.status === 'NOT_SHOPIFY' || r.status === 'HTTP_ERROR',
  ).length;
  const duplicatesSkipped = completedReports.reduce((sum, r) => sum + r.duplicatesSkipped, 0);
  const productsMatched = completedReports.reduce((sum, r) => sum + r.productsMatched, 0);

  let status: RunSummary['status'] = 'SUCCEEDED';
  if (chargeLimitReached) {
    status = 'CHARGE_LIMIT_REACHED';
  } else if (totalPushed === 0) {
    status = 'NO_PRODUCTS_FOUND';
  }

  const summary: RunSummary = {
    status,
    storesRequested: options.targets.length,
    storesProcessed: completedReports.length,
    storesSucceeded,
    storesFailed,
    productsMatched,
    productsPushed: totalPushed,
    duplicatesSkipped,
    onSaleCount,
    inStockCount,
    durationMs: Date.now() - runStartedAt,
    peakMemoryMb: Math.round((peakRssBytes / (1024 * 1024)) * 10) / 10,
    storeReports: completedReports,
    finishedAt: new Date().toISOString(),
  };

  await Actor.setValue('RUN_SUMMARY', summary);
  log.info('Shopify Catalog & Price Monitor finished', {
    status: summary.status,
    storesProcessed: summary.storesProcessed,
    storesSucceeded: summary.storesSucceeded,
    productsPushed: summary.productsPushed,
    onSaleCount: summary.onSaleCount,
    inStockCount: summary.inStockCount,
    peakMemoryMb: summary.peakMemoryMb,
    durationMs: summary.durationMs,
  });
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  log.error(`Unexpected Actor error: ${message}`);
  await Actor.fail(message);
}

await Actor.exit();
