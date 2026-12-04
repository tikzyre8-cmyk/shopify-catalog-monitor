import { fetchWithBackoff, sleep } from '../utils/http.js';
import { matchesProductFilters, normalizeProduct, normalizeUrlProtocol } from './normalize.js';
import type {
  NormalizedProduct,
  ShopifyCollectionRaw,
  ShopifyMetaRaw,
  ShopifyProductRaw,
  SourceEndpoint,
  StoreCollectionSummary,
  StoreReport,
  StoreTarget,
  ValidatedOptions,
} from './types.js';

const SHOPIFY_PAGE_LIMIT = 100;
const PAGE_DELAY_MS = 180;

export interface SitemapProductEntry {
  productUrl: string;
  handle: string;
  lastmod: string | null;
  imageUrl: string | null;
  imageTitle: string | null;
}

export interface StoreMetadata {
  resolvedOrigin: string;
  resolvedHostname: string;
  storeName: string | null;
  currency: string | null;
  isShopifyHint: boolean;
  collections: StoreCollectionSummary[];
  collectionsCount: number | null;
}

export interface ExtractionCoordinator {
  shouldStop: () => boolean;
  remainingGlobalBudget: () => number;
  reserveProductKey: (key: string) => boolean;
  claimBudget: (requested: number, storeClaimed: number, maxPerStore: number | null) => number;
  pushBatch: (products: NormalizedProduct[]) => Promise<{ pushed: number; limitReached: boolean }>;
  isDuplicateStore: (resolvedOrigin: string, collectionHandle: string | null) => boolean;
}

function tryParseJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function extractCurrencyFromHtml(html: string): string | null {
  const patterns = [
    /Shopify\.currency\s*=\s*\{[^}]*"active"\s*:\s*"([A-Z]{3})"/i,
    /"currency"\s*:\s*"([A-Z]{3})"/i,
    /<meta[^>]+property=["'](?:og:price:currency|product:price:currency)["'][^>]+content=["']([A-Z]{3})["']/i,
    /<meta[^>]+content=["']([A-Z]{3})["'][^>]+property=["'](?:og:price:currency|product:price:currency)["']/i,
  ];
  for (const regex of patterns) {
    const match = html.match(regex);
    if (match && match[1]) {
      return match[1].toUpperCase();
    }
  }
  return null;
}

export function parseSitemapProductsXml(xml: string): SitemapProductEntry[] {
  const entries: SitemapProductEntry[] = [];
  const urlBlocks = xml.match(/<url>[\s\S]*?<\/url>/gi) ?? [];

  for (const block of urlBlocks) {
    const locMatch = block.match(/<loc>\s*([^<]+?)\s*<\/loc>/i);
    if (!locMatch || !locMatch[1]) {
      continue;
    }
    const loc = locMatch[1].trim();
    let parsed: URL;
    try {
      parsed = new URL(loc);
    } catch {
      continue;
    }
    const productMatch = parsed.pathname.match(/\/products\/([^/?#]+)/i);
    if (!productMatch || !productMatch[1]) {
      continue;
    }
    const handle = decodeURIComponent(productMatch[1]).trim();
    if (!handle) {
      continue;
    }
    const lastmodMatch = block.match(/<lastmod>\s*([^<]+?)\s*<\/lastmod>/i);
    const imgLocMatch = block.match(/<image:loc>\s*([^<]+?)\s*<\/image:loc>/i);
    const imgTitleMatch = block.match(/<image:title>\s*([^<]+?)\s*<\/image:title>/i);

    entries.push({
      productUrl: loc,
      handle,
      lastmod: lastmodMatch?.[1]?.trim() ?? null,
      imageUrl: normalizeUrlProtocol(imgLocMatch?.[1]?.trim()),
      imageTitle: imgTitleMatch?.[1]?.trim() ?? null,
    });
  }

  return entries;
}

function humanizeHandle(handle: string): string {
  return handle
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export async function probeStoreMetadata(
  target: StoreTarget,
  options: Pick<ValidatedOptions, 'timeoutMs' | 'includeCollectionsList'>,
): Promise<StoreMetadata> {
  let resolvedOrigin = target.origin;
  let resolvedHostname = target.hostname;
  let storeName: string | null = null;
  let currency: string | null = null;
  let isShopifyHint = false;
  const collections: StoreCollectionSummary[] = [];
  let collectionsCount: number | null = null;

  const metaRes = await fetchWithBackoff(`${target.origin}/meta.json`, {
    timeoutMs: options.timeoutMs,
    maxRetries: 1,
    maxBytes: 256 * 1024,
  });

  if (metaRes.origin) {
    resolvedOrigin = metaRes.origin;
    try {
      resolvedHostname = new URL(resolvedOrigin).hostname.toLowerCase();
    } catch {
      // keep existing
    }
  }

  if (metaRes.headers['x-shopid'] || metaRes.headers['x-shopify-stage']) {
    isShopifyHint = true;
  }

  if (metaRes.ok && metaRes.contentType.includes('json')) {
    const meta = tryParseJson<ShopifyMetaRaw>(metaRes.body);
    if (meta && typeof meta === 'object') {
      isShopifyHint = true;
      storeName = typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim() : null;
      currency =
        typeof meta.currency === 'string' && /^[A-Z]{3}$/i.test(meta.currency.trim())
          ? meta.currency.trim().toUpperCase()
          : null;
    }
  }

  if (!currency) {
    const homeRes = await fetchWithBackoff(resolvedOrigin, {
      timeoutMs: options.timeoutMs,
      maxRetries: 1,
      maxBytes: 180 * 1024,
      accept: 'text/html,application/xhtml+xml,*/*',
    });
    if (homeRes.origin) {
      resolvedOrigin = homeRes.origin;
      try {
        resolvedHostname = new URL(resolvedOrigin).hostname.toLowerCase();
      } catch {
        // keep existing
      }
    }
    if (
      homeRes.headers['x-shopid'] ||
      homeRes.headers['x-shopify-stage'] ||
      homeRes.body.includes('cdn.shopify.com') ||
      homeRes.body.includes('Shopify.shop')
    ) {
      isShopifyHint = true;
    }
    if (homeRes.body) {
      currency = extractCurrencyFromHtml(homeRes.body);
      if (!storeName) {
        const shopMatch = homeRes.body.match(/Shopify\.shop\s*=\s*["']([^"']+)["']/i);
        if (shopMatch?.[1]) {
          storeName = shopMatch[1].replace(/\.myshopify\.com$/i, '');
        }
      }
    }
  }

  if (options.includeCollectionsList) {
    const colRes = await fetchWithBackoff(`${resolvedOrigin}/collections.json?limit=250`, {
      timeoutMs: options.timeoutMs,
      maxRetries: 1,
      maxBytes: 2 * 1024 * 1024,
    });
    if (colRes.ok && colRes.contentType.includes('json')) {
      const parsed = tryParseJson<{ collections?: ShopifyCollectionRaw[] }>(colRes.body);
      if (parsed && Array.isArray(parsed.collections)) {
        isShopifyHint = true;
        collectionsCount = parsed.collections.length;
        for (const c of parsed.collections.slice(0, 50)) {
          if (c.handle) {
            collections.push({
              handle: c.handle,
              title: c.title ?? c.handle,
              productsCount: typeof c.products_count === 'number' ? c.products_count : null,
            });
          }
        }
      }
    }
  }

  return {
    resolvedOrigin,
    resolvedHostname,
    storeName,
    currency,
    isShopifyHint,
    collections,
    collectionsCount,
  };
}

async function fetchProductDetailJson(
  storeOrigin: string,
  entry: SitemapProductEntry,
  ctx: {
    storeDomain: string;
    storeUrl: string;
    storeName: string | null;
    currency: string | null;
    collectionHandle: string | null;
  },
  options: ValidatedOptions,
): Promise<NormalizedProduct> {
  const detailUrl = `${storeOrigin}/products/${encodeURIComponent(entry.handle)}.json`;
  const res = await fetchWithBackoff(detailUrl, {
    timeoutMs: options.timeoutMs,
    maxRetries: 1,
    maxBytes: 512 * 1024,
  });

  if (res.ok && res.contentType.includes('json')) {
    const parsed = tryParseJson<{ product?: ShopifyProductRaw }>(res.body);
    if (parsed?.product) {
      return normalizeProduct(
        parsed.product,
        {
          ...ctx,
          sourceEndpoint: 'sitemap_xml',
        },
        options,
      );
    }
  }

  return {
    productId: entry.handle,
    handle: entry.handle,
    title: entry.imageTitle || humanizeHandle(entry.handle),
    vendor: null,
    productType: null,
    storeDomain: ctx.storeDomain,
    storeUrl: ctx.storeUrl,
    storeName: ctx.storeName,
    productUrl: entry.productUrl,
    collectionHandle: ctx.collectionHandle,
    sourceEndpoint: 'sitemap_xml',
    currency: ctx.currency,
    priceMin: null,
    priceMax: null,
    compareAtPriceMin: null,
    compareAtPriceMax: null,
    onSale: false,
    maxDiscountPercent: null,
    available: false,
    availableVariantCount: 0,
    variantCount: 0,
    tags: [],
    imageUrl: entry.imageUrl,
    images: entry.imageUrl ? [entry.imageUrl] : [],
    publishedAt: null,
    createdAt: null,
    updatedAt: entry.lastmod,
    scrapedAt: new Date().toISOString(),
  };
}

export async function scrapeShopifyStore(
  target: StoreTarget,
  options: ValidatedOptions,
  coordinator: ExtractionCoordinator,
): Promise<StoreReport> {
  const startedAt = Date.now();
  const metadata = await probeStoreMetadata(target, options);

  const report: StoreReport = {
    inputValue: target.inputValue,
    storeUrl: target.origin,
    resolvedStoreUrl: metadata.resolvedOrigin,
    storeName: metadata.storeName,
    currency: metadata.currency,
    collectionHandle: target.collectionHandle,
    status: 'NO_PRODUCTS',
    sourceEndpoint: null,
    httpStatus: null,
    pagesFetched: 0,
    productsMatched: 0,
    productsPushed: 0,
    duplicatesSkipped: 0,
    collectionsCount: metadata.collectionsCount,
    ...(options.includeCollectionsList ? { collections: metadata.collections } : {}),
    error: null,
    durationMs: 0,
  };

  if (coordinator.isDuplicateStore(metadata.resolvedOrigin, target.collectionHandle)) {
    report.status = 'DUPLICATE_STORE';
    report.error = 'Resolved to the same canonical store and collection as an earlier target.';
    report.durationMs = Date.now() - startedAt;
    return report;
  }

  const basePath = target.collectionHandle
    ? `/collections/${encodeURIComponent(target.collectionHandle)}/products.json`
    : '/products.json';
  const primaryEndpoint: SourceEndpoint = target.collectionHandle
    ? 'collection_products_json'
    : 'products_json';

  const seenInStore = new Set<string>();
  let primaryFailed = false;
  let lastHttpStatus: number | null = null;
  let lastError: string | null = null;
  let page = 1;

  const hasActiveFilter =
    options.availableOnly ||
    options.onSaleOnly ||
    Boolean(options.searchQuery) ||
    options.tagsFilter.length > 0;

  while (!coordinator.shouldStop()) {
    if (options.maxProductsPerStore !== null && report.productsPushed >= options.maxProductsPerStore) {
      break;
    }

    const globalRemaining = coordinator.remainingGlobalBudget();
    const storeRemaining =
      options.maxProductsPerStore !== null
        ? Math.max(1, options.maxProductsPerStore - report.productsPushed)
        : globalRemaining;
    const targetLimit = hasActiveFilter
      ? SHOPIFY_PAGE_LIMIT
      : Math.min(SHOPIFY_PAGE_LIMIT, Math.max(10, Math.min(globalRemaining, storeRemaining)));

    const url = `${metadata.resolvedOrigin}${basePath}?limit=${targetLimit}&page=${page}`;
    const res = await fetchWithBackoff(url, {
      timeoutMs: options.timeoutMs,
      maxRetries: 3,
      maxBytes: 8 * 1024 * 1024,
    });
    report.pagesFetched += 1;
    lastHttpStatus = res.status;

    if (res.headers['x-shopid'] || res.headers['x-shopify-stage']) {
      metadata.isShopifyHint = true;
    }

    if (!res.ok || !res.contentType.includes('json')) {
      primaryFailed = page === 1;
      lastError = res.ok
        ? `Expected JSON from ${basePath}, received ${res.contentType || 'non-JSON response'}`
        : res.error ?? `HTTP ${res.status}`;
      break;
    }

    const parsed = tryParseJson<{ products?: ShopifyProductRaw[] }>(res.body);
    if (!parsed || !Array.isArray(parsed.products)) {
      primaryFailed = page === 1;
      lastError = `Response from ${basePath} did not contain a Shopify "products" array.`;
      break;
    }

    report.sourceEndpoint = primaryEndpoint;
    const rawProducts = parsed.products;
    if (rawProducts.length === 0) {
      break;
    }

    let newProductsOnPage = 0;
    const batch: NormalizedProduct[] = [];

    for (const raw of rawProducts) {
      const pid = String(raw.id ?? raw.handle ?? '');
      if (!pid || seenInStore.has(pid)) {
        continue;
      }
      seenInStore.add(pid);
      newProductsOnPage += 1;

      const normalized = normalizeProduct(
        raw,
        {
          storeDomain: metadata.resolvedHostname,
          storeUrl: metadata.resolvedOrigin,
          storeName: metadata.storeName,
          currency: metadata.currency,
          collectionHandle: target.collectionHandle,
          sourceEndpoint: primaryEndpoint,
        },
        options,
      );

      if (!matchesProductFilters(normalized, options)) {
        continue;
      }

      const canonicalHost = metadata.resolvedHostname.replace(/^www\./, '');
      const globalKey = `${canonicalHost}:${normalized.productId}`;
      if (!coordinator.reserveProductKey(globalKey)) {
        report.duplicatesSkipped += 1;
        continue;
      }

      batch.push(normalized);
    }

    if (batch.length > 0) {
      const allowed = coordinator.claimBudget(
        batch.length,
        report.productsPushed,
        options.maxProductsPerStore,
      );
      if (allowed > 0) {
        const toPush = batch.slice(0, allowed);
        report.productsMatched += toPush.length;
        const pushRes = await coordinator.pushBatch(toPush);
        report.productsPushed += pushRes.pushed;
        if (pushRes.limitReached) {
          break;
        }
      }
      if (allowed < batch.length) {
        break;
      }
    }

    // Stop if this was the final page or the store looped the exact same page
    if (rawProducts.length < targetLimit || newProductsOnPage === 0) {
      break;
    }

    page += 1;
    await sleep(PAGE_DELAY_MS);
  }

  // Sitemap XML fallback when /products.json fails on page 1
  if (primaryFailed && options.useSitemapFallback && !coordinator.shouldStop()) {
    const sitemapUrl = `${metadata.resolvedOrigin}/sitemap_products_1.xml`;
    const sitemapRes = await fetchWithBackoff(sitemapUrl, {
      timeoutMs: options.timeoutMs,
      maxRetries: 1,
      maxBytes: 5 * 1024 * 1024,
      accept: 'application/xml, text/xml, */*',
    });

    if (sitemapRes.ok && sitemapRes.body.includes('<urlset')) {
      const entries = parseSitemapProductsXml(sitemapRes.body);
      if (entries.length > 0) {
        metadata.isShopifyHint = true;
        report.sourceEndpoint = 'sitemap_xml';
        lastError = null;
        lastHttpStatus = sitemapRes.status;

        const remainingCap =
          options.maxProductsPerStore !== null
            ? Math.min(options.maxProducts, options.maxProductsPerStore - report.productsPushed)
            : options.maxProducts;
        const candidates = entries.slice(0, Math.max(0, remainingCap));

        for (let i = 0; i < candidates.length; i += 3) {
          if (coordinator.shouldStop()) {
            break;
          }
          if (options.maxProductsPerStore !== null && report.productsPushed >= options.maxProductsPerStore) {
            break;
          }
          const chunk = candidates.slice(i, i + 3);
          const resolved = await Promise.all(
            chunk.map((entry) =>
              fetchProductDetailJson(
                metadata.resolvedOrigin,
                entry,
                {
                  storeDomain: metadata.resolvedHostname,
                  storeUrl: metadata.resolvedOrigin,
                  storeName: metadata.storeName,
                  currency: metadata.currency,
                  collectionHandle: target.collectionHandle,
                },
                options,
              ),
            ),
          );
          const chunkBatch: NormalizedProduct[] = [];
          for (const item of resolved) {
            if (!matchesProductFilters(item, options)) {
              continue;
            }
            const canonicalHost = metadata.resolvedHostname.replace(/^www\./, '');
            const globalKey = `${canonicalHost}:${item.productId}`;
            if (!coordinator.reserveProductKey(globalKey)) {
              report.duplicatesSkipped += 1;
              continue;
            }
            chunkBatch.push(item);
          }

          if (chunkBatch.length > 0) {
            const allowed = coordinator.claimBudget(
              chunkBatch.length,
              report.productsPushed,
              options.maxProductsPerStore,
            );
            if (allowed <= 0) {
              break;
            }
            const toPush = chunkBatch.slice(0, allowed);
            report.productsMatched += toPush.length;
            const pushRes = await coordinator.pushBatch(toPush);
            report.productsPushed += pushRes.pushed;
            if (pushRes.limitReached || allowed < chunkBatch.length) {
              break;
            }
          }
        }
      }
    }
  }

  report.httpStatus = lastHttpStatus;
  report.error = lastError;

  if (report.productsPushed > 0) {
    report.status = lastError ? 'PARTIAL' : 'OK';
    report.error = null;
  } else if (primaryFailed) {
    report.status = metadata.isShopifyHint ? 'HTTP_ERROR' : 'NOT_SHOPIFY';
  } else {
    report.status = 'NO_PRODUCTS';
  }

  report.durationMs = Date.now() - startedAt;
  return report;
}
