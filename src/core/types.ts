export interface StoreInputItem {
  url?: string;
}

export interface ShopifyMonitorInput {
  storeUrls?: Array<string | StoreInputItem>;
  collectionHandle?: string;
  maxProducts?: number;
  maxProductsPerStore?: number;
  availableOnly?: boolean;
  onSaleOnly?: boolean;
  searchQuery?: string;
  tagsFilter?: string[];
  includeVariants?: boolean;
  includeDescription?: boolean;
  maxDescriptionChars?: number;
  includeCollectionsList?: boolean;
  useSitemapFallback?: boolean;
  concurrency?: number;
  timeoutMs?: number;
}

export interface StoreTarget {
  inputValue: string;
  origin: string;
  hostname: string;
  collectionHandle: string | null;
}

export interface ValidatedOptions {
  targets: StoreTarget[];
  collectionHandle: string | null;
  maxProducts: number;
  maxProductsPerStore: number | null;
  availableOnly: boolean;
  onSaleOnly: boolean;
  searchQuery: string | null;
  tagsFilter: string[];
  includeVariants: boolean;
  includeDescription: boolean;
  maxDescriptionChars: number;
  includeCollectionsList: boolean;
  useSitemapFallback: boolean;
  concurrency: number;
  timeoutMs: number;
}

export interface ShopifyVariantRaw {
  id: number | string;
  title?: string;
  option1?: string | null;
  option2?: string | null;
  option3?: string | null;
  sku?: string | null;
  requires_shipping?: boolean;
  taxable?: boolean;
  featured_image?: { src?: string | null } | null;
  available?: boolean;
  price?: string | number | null;
  grams?: number | null;
  compare_at_price?: string | number | null;
  position?: number;
  product_id?: number | string;
  created_at?: string;
  updated_at?: string;
}

export interface ShopifyImageRaw {
  id?: number | string;
  src?: string;
  position?: number;
  width?: number;
  height?: number;
  alt?: string | null;
  variant_ids?: Array<number | string>;
}

export interface ShopifyProductRaw {
  id: number | string;
  title?: string;
  handle?: string;
  body_html?: string | null;
  published_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  vendor?: string | null;
  product_type?: string | null;
  tags?: string[] | string | null;
  variants?: ShopifyVariantRaw[];
  images?: ShopifyImageRaw[];
  image?: ShopifyImageRaw | null;
}

export interface ShopifyCollectionRaw {
  id?: number | string;
  title?: string;
  handle?: string;
  description?: string | null;
  published_at?: string | null;
  updated_at?: string | null;
  products_count?: number;
}

export interface ShopifyMetaRaw {
  id?: number | string;
  name?: string;
  domain?: string;
  myshopify_domain?: string;
  currency?: string;
  money_format?: string;
  ships_to_countries?: string[];
}

export interface NormalizedVariant {
  variantId: string;
  title: string;
  sku: string | null;
  price: number | null;
  compareAtPrice: number | null;
  discountPercent: number | null;
  available: boolean;
  requiresShipping: boolean | null;
  taxable: boolean | null;
  grams: number | null;
  option1: string | null;
  option2: string | null;
  option3: string | null;
  imageUrl: string | null;
}

export type SourceEndpoint = 'products_json' | 'collection_products_json' | 'sitemap_xml';

export interface NormalizedProduct {
  productId: string;
  handle: string;
  title: string;
  vendor: string | null;
  productType: string | null;
  storeDomain: string;
  storeUrl: string;
  storeName: string | null;
  productUrl: string;
  collectionHandle: string | null;
  sourceEndpoint: SourceEndpoint;
  currency: string | null;
  priceMin: number | null;
  priceMax: number | null;
  compareAtPriceMin: number | null;
  compareAtPriceMax: number | null;
  onSale: boolean;
  maxDiscountPercent: number | null;
  available: boolean;
  availableVariantCount: number;
  variantCount: number;
  tags: string[];
  imageUrl: string | null;
  images: string[];
  variants?: NormalizedVariant[];
  descriptionText?: string | null;
  publishedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  scrapedAt: string;
}

export interface StoreCollectionSummary {
  handle: string;
  title: string;
  productsCount: number | null;
}

export type StoreStatus =
  | 'OK'
  | 'PARTIAL'
  | 'NO_PRODUCTS'
  | 'NOT_SHOPIFY'
  | 'HTTP_ERROR'
  | 'DUPLICATE_STORE';

export interface StoreReport {
  inputValue: string;
  storeUrl: string;
  resolvedStoreUrl: string | null;
  storeName: string | null;
  currency: string | null;
  collectionHandle: string | null;
  status: StoreStatus;
  sourceEndpoint: SourceEndpoint | null;
  httpStatus: number | null;
  pagesFetched: number;
  productsMatched: number;
  productsPushed: number;
  duplicatesSkipped: number;
  collectionsCount: number | null;
  collections?: StoreCollectionSummary[];
  error: string | null;
  durationMs: number;
}

export interface RunSummary {
  status: 'SUCCEEDED' | 'EMPTY_INPUT' | 'CHARGE_LIMIT_REACHED' | 'NO_PRODUCTS_FOUND';
  storesRequested: number;
  storesProcessed: number;
  storesSucceeded: number;
  storesFailed: number;
  productsMatched: number;
  productsPushed: number;
  duplicatesSkipped: number;
  onSaleCount: number;
  inStockCount: number;
  durationMs: number;
  peakMemoryMb: number;
  storeReports: StoreReport[];
  finishedAt: string;
}
