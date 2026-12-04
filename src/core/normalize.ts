import type {
  NormalizedProduct,
  NormalizedVariant,
  ShopifyProductRaw,
  SourceEndpoint,
  ValidatedOptions,
} from './types.js';

export interface ProductNormalizeContext {
  storeDomain: string;
  storeUrl: string;
  storeName: string | null;
  currency: string | null;
  collectionHandle: string | null;
  sourceEndpoint: SourceEndpoint;
  scrapedAt?: string;
}

export function normalizeUrlProtocol(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') {
    return null;
  }
  const trimmed = url.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }
  return trimmed;
}

export function parsePrice(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = typeof value === 'number' ? value : Number(String(value).replace(/[^0-9.-]/g, ''));
  if (!Number.isFinite(num) || num < 0) {
    return null;
  }
  return Math.round(num * 100) / 100;
}

export function computeDiscountPercent(price: number | null, compareAtPrice: number | null): number | null {
  if (price === null || compareAtPrice === null || compareAtPrice <= 0 || compareAtPrice <= price) {
    return null;
  }
  return Math.round(((compareAtPrice - price) / compareAtPrice) * 1000) / 10;
}

export function normalizeTags(rawTags: string[] | string | null | undefined): string[] {
  if (!rawTags) {
    return [];
  }
  const parts = Array.isArray(rawTags) ? rawTags : rawTags.split(',');
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of parts) {
    if (typeof part !== 'string') {
      continue;
    }
    const trimmed = part.trim();
    if (!trimmed) {
      continue;
    }
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }
  return result;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    });
}

export function stripHtmlToText(html: string | null | undefined, maxChars: number): string | null {
  if (!html || typeof html !== 'string' || maxChars <= 0) {
    return null;
  }
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const withBreaks = withoutScripts
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, ' ');
  const stripped = decodeHtmlEntities(withBreaks.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

  if (!stripped) {
    return null;
  }
  if (stripped.length <= maxChars) {
    return stripped;
  }
  return `${stripped.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

export function normalizeProduct(
  raw: ShopifyProductRaw,
  ctx: ProductNormalizeContext,
  options: Pick<ValidatedOptions, 'includeVariants' | 'includeDescription' | 'maxDescriptionChars'>,
): NormalizedProduct {
  const handle = (raw.handle ?? String(raw.id ?? '')).trim();
  const productId = raw.id !== undefined && raw.id !== null ? String(raw.id) : handle;
  const productUrl = `${ctx.storeUrl}/products/${encodeURIComponent(handle)}`;

  const rawVariants = Array.isArray(raw.variants) ? raw.variants : [];
  const variants: NormalizedVariant[] = rawVariants.map((v) => {
    const price = parsePrice(v.price);
    const compareAtPrice = parsePrice(v.compare_at_price);
    const discountPercent = computeDiscountPercent(price, compareAtPrice);
    const available = typeof v.available === 'boolean' ? v.available : false;

    return {
      variantId: String(v.id ?? ''),
      title: (v.title ?? 'Default Title').trim() || 'Default Title',
      sku: v.sku && v.sku.trim() ? v.sku.trim() : null,
      price,
      compareAtPrice,
      discountPercent,
      available,
      requiresShipping: typeof v.requires_shipping === 'boolean' ? v.requires_shipping : null,
      taxable: typeof v.taxable === 'boolean' ? v.taxable : null,
      grams: typeof v.grams === 'number' && Number.isFinite(v.grams) ? v.grams : null,
      option1: v.option1 ?? null,
      option2: v.option2 ?? null,
      option3: v.option3 ?? null,
      imageUrl: normalizeUrlProtocol(v.featured_image?.src),
    };
  });

  const prices = variants.map((v) => v.price).filter((p): p is number => p !== null);
  const comparePrices = variants
    .map((v) => v.compareAtPrice)
    .filter((p): p is number => p !== null && p > 0);
  const discounts = variants
    .map((v) => v.discountPercent)
    .filter((d): d is number => d !== null && d > 0);

  const availableVariantCount = variants.filter((v) => v.available).length;
  const available = availableVariantCount > 0;

  const imageSet = new Set<string>();
  if (Array.isArray(raw.images)) {
    for (const img of raw.images) {
      const normalized = normalizeUrlProtocol(img?.src);
      if (normalized) {
        imageSet.add(normalized);
      }
    }
  }
  const featured = normalizeUrlProtocol(raw.image?.src);
  if (featured) {
    imageSet.add(featured);
  }
  const images = Array.from(imageSet);

  const result: NormalizedProduct = {
    productId,
    handle,
    title: (raw.title ?? handle).trim(),
    vendor: raw.vendor && raw.vendor.trim() ? raw.vendor.trim() : null,
    productType: raw.product_type && raw.product_type.trim() ? raw.product_type.trim() : null,
    storeDomain: ctx.storeDomain,
    storeUrl: ctx.storeUrl,
    storeName: ctx.storeName,
    productUrl,
    collectionHandle: ctx.collectionHandle,
    sourceEndpoint: ctx.sourceEndpoint,
    currency: ctx.currency,
    priceMin: prices.length > 0 ? Math.min(...prices) : null,
    priceMax: prices.length > 0 ? Math.max(...prices) : null,
    compareAtPriceMin: comparePrices.length > 0 ? Math.min(...comparePrices) : null,
    compareAtPriceMax: comparePrices.length > 0 ? Math.max(...comparePrices) : null,
    onSale: discounts.length > 0,
    maxDiscountPercent: discounts.length > 0 ? Math.max(...discounts) : null,
    available,
    availableVariantCount,
    variantCount: variants.length,
    tags: normalizeTags(raw.tags),
    imageUrl: featured ?? images[0] ?? null,
    images,
    publishedAt: raw.published_at ?? null,
    createdAt: raw.created_at ?? null,
    updatedAt: raw.updated_at ?? null,
    scrapedAt: ctx.scrapedAt ?? new Date().toISOString(),
  };

  if (options.includeVariants) {
    result.variants = variants;
  }
  if (options.includeDescription && options.maxDescriptionChars > 0) {
    result.descriptionText = stripHtmlToText(raw.body_html, options.maxDescriptionChars);
  }

  return result;
}

export function matchesProductFilters(
  product: NormalizedProduct,
  options: Pick<ValidatedOptions, 'availableOnly' | 'onSaleOnly' | 'searchQuery' | 'tagsFilter'>,
): boolean {
  if (options.availableOnly && !product.available) {
    return false;
  }
  if (options.onSaleOnly && !product.onSale) {
    return false;
  }
  if (options.searchQuery) {
    const haystack = [
      product.title,
      product.handle,
      product.vendor ?? '',
      product.productType ?? '',
      ...product.tags,
    ]
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(options.searchQuery)) {
      return false;
    }
  }
  if (options.tagsFilter.length > 0) {
    const productTagsLower = new Set(product.tags.map((t) => t.toLowerCase()));
    const hasMatch = options.tagsFilter.some((tag) => productTagsLower.has(tag));
    if (!hasMatch) {
      return false;
    }
  }
  return true;
}
