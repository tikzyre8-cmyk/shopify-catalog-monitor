import type { ShopifyMonitorInput, StoreTarget, ValidatedOptions } from '../core/types.js';

export class InputValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputValidationError';
  }
}

function clampInteger(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
  fieldName: string,
): number {
  if (value === undefined || value === null) {
    return fallback;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) {
    throw new InputValidationError(`"${fieldName}" must be an integer between ${min} and ${max}.`);
  }
  if (value < min || value > max) {
    throw new InputValidationError(`"${fieldName}" must be between ${min} and ${max} (got ${value}).`);
  }
  return value;
}

export function normalizeCollectionHandle(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  let trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  // Allow users to paste a full collection URL or /collections/<handle> path
  const match = trimmed.match(/\/collections\/([^/?#]+)/i);
  if (match && match[1]) {
    trimmed = match[1];
  } else {
    trimmed = trimmed.replace(/^\/+|\/+$/g, '');
  }

  if (!trimmed || trimmed.toLowerCase() === 'all') {
    return null;
  }
  return decodeURIComponent(trimmed);
}

export function normalizeStoreTarget(rawItem: unknown, globalCollection: string | null): StoreTarget | null {
  let rawStr: string | undefined;
  if (typeof rawItem === 'string') {
    rawStr = rawItem;
  } else if (rawItem && typeof rawItem === 'object' && 'url' in rawItem) {
    const candidate = (rawItem as { url?: unknown }).url;
    if (typeof candidate === 'string') {
      rawStr = candidate;
    }
  }

  if (!rawStr) {
    return null;
  }

  const trimmed = rawStr.trim();
  if (!trimmed) {
    return null;
  }

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new InputValidationError(`Invalid store URL: "${trimmed}"`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new InputValidationError(`Unsupported URL protocol in "${trimmed}". Use http or https.`);
  }

  if (!parsed.hostname || !parsed.hostname.includes('.')) {
    throw new InputValidationError(`Invalid store hostname in "${trimmed}".`);
  }

  const inlineCollection = normalizeCollectionHandle(parsed.pathname);
  const effectiveCollection = globalCollection ?? inlineCollection;

  return {
    inputValue: trimmed,
    origin: `${parsed.protocol}//${parsed.hostname.toLowerCase()}${parsed.port ? `:${parsed.port}` : ''}`,
    hostname: parsed.hostname.toLowerCase(),
    collectionHandle: effectiveCollection,
  };
}

export const DEFAULT_STORE_URLS: readonly string[] = [
  'https://www.allbirds.com',
  'https://www.tentree.com',
  'https://colourpop.com',
];

export function validateInput(rawInput: ShopifyMonitorInput | null | undefined): ValidatedOptions {
  if (rawInput !== undefined && rawInput !== null && typeof rawInput !== 'object') {
    throw new InputValidationError(
      'Invalid input: expected a JSON object, e.g. {"storeUrls": ["https://www.allbirds.com"], "maxProducts": 30}.',
    );
  }

  const input = rawInput ?? {};
  const globalCollection = normalizeCollectionHandle(input.collectionHandle);
  const storeUrlsRaw =
    input.storeUrls === undefined
      ? DEFAULT_STORE_URLS
      : Array.isArray(input.storeUrls)
        ? input.storeUrls
        : null;

  if (storeUrlsRaw === null) {
    throw new InputValidationError(
      'Invalid "storeUrls": expected an array of Shopify store URLs, e.g. ["https://www.allbirds.com"].',
    );
  }

  const targets: StoreTarget[] = [];
  const seenKeys = new Set<string>();

  for (const item of storeUrlsRaw) {
    const target = normalizeStoreTarget(item, globalCollection);
    if (!target) {
      continue;
    }
    const canonicalHost = target.hostname.replace(/^www\./, '');
    const dedupeKey = `${canonicalHost}|${target.collectionHandle ?? ''}`;
    if (seenKeys.has(dedupeKey)) {
      continue;
    }
    seenKeys.add(dedupeKey);
    targets.push(target);
  }

  const maxProducts = clampInteger(input.maxProducts, 30, 1, 10000, 'maxProducts');
  const maxProductsPerStore =
    input.maxProductsPerStore === undefined || input.maxProductsPerStore === null
      ? input.storeUrls === undefined
        ? 10
        : null
      : clampInteger(input.maxProductsPerStore, 10, 1, 10000, 'maxProductsPerStore');

  const maxDescriptionChars = clampInteger(
    input.maxDescriptionChars,
    800,
    0,
    5000,
    'maxDescriptionChars',
  );
  const concurrency = clampInteger(input.concurrency, 3, 1, 10, 'concurrency');
  const timeoutMs = clampInteger(input.timeoutMs, 15000, 3000, 30000, 'timeoutMs');

  const searchQuery =
    typeof input.searchQuery === 'string' && input.searchQuery.trim().length > 0
      ? input.searchQuery.trim().toLowerCase()
      : null;

  const tagsFilter = Array.isArray(input.tagsFilter)
    ? input.tagsFilter
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim().toLowerCase())
    : [];

  return {
    targets,
    collectionHandle: globalCollection,
    maxProducts,
    maxProductsPerStore,
    availableOnly: input.availableOnly === true,
    onSaleOnly: input.onSaleOnly === true,
    searchQuery,
    tagsFilter,
    includeVariants: input.includeVariants !== false,
    includeDescription: input.includeDescription !== false,
    maxDescriptionChars,
    includeCollectionsList: input.includeCollectionsList === true,
    useSitemapFallback: input.useSitemapFallback !== false,
    concurrency,
    timeoutMs,
  };
}
