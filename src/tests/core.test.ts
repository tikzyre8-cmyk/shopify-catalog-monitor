import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeDiscountPercent,
  matchesProductFilters,
  normalizeProduct,
  normalizeTags,
  parsePrice,
  stripHtmlToText,
} from '../core/normalize.js';
import { extractCurrencyFromHtml, parseSitemapProductsXml } from '../core/shopify.js';
import { parseRetryAfterMs } from '../utils/http.js';
import {
  InputValidationError,
  normalizeCollectionHandle,
  validateInput,
} from '../utils/validate.js';

test('validateInput falls back to defaults on {} and respects explicit empty storeUrls', () => {
  const defaults = validateInput({});
  assert.equal(defaults.targets.length, 3);
  assert.equal(defaults.maxProducts, 30);
  assert.equal(defaults.maxProductsPerStore, 10);

  const explicitEmpty = validateInput({ storeUrls: [] });
  assert.equal(explicitEmpty.targets.length, 0);
});

test('validateInput normalizes storeUrls, inline collections, and deduplicates', () => {
  const opts = validateInput({
    storeUrls: [
      'allbirds.com',
      'https://allbirds.com/',
      'https://www.gymshark.com/collections/mens-sale?sort=best',
      { url: 'https://www.gymshark.com/collections/mens-sale' },
    ],
    maxProducts: 100,
  });

  assert.equal(opts.targets.length, 2);
  assert.equal(opts.targets[0].origin, 'https://allbirds.com');
  assert.equal(opts.targets[0].collectionHandle, null);
  assert.equal(opts.targets[1].origin, 'https://www.gymshark.com');
  assert.equal(opts.targets[1].collectionHandle, 'mens-sale');
  assert.equal(opts.maxProducts, 100);
});

test('validateInput rejects invalid store URLs and out-of-range caps', () => {
  assert.throws(() => validateInput({ storeUrls: ['localhost'] }), InputValidationError);
  assert.throws(() => validateInput({ storeUrls: ['allbirds.com'], maxProducts: 0 }), InputValidationError);
  assert.equal(normalizeCollectionHandle('/collections/all'), null);
  assert.equal(normalizeCollectionHandle('https://demo.myshopify.com/collections/summer-sale'), 'summer-sale');
});

test('price, discount %, tags, and HTML stripping work accurately', () => {
  assert.equal(parsePrice('98.50'), 98.5);
  assert.equal(parsePrice(null), null);
  assert.equal(computeDiscountPercent(75, 100), 25);
  assert.equal(computeDiscountPercent(100, 90), null);
  assert.deepEqual(normalizeTags('Shoes, Running, shoes, Eco'), ['Shoes', 'Running', 'Eco']);

  const text = stripHtmlToText('<p>Soft <strong>Merino</strong> wool &amp; sugarcane foam.</p><p>Machine washable.</p>', 50);
  assert.equal(text, 'Soft Merino wool & sugarcane foam. Machine washab…');
});

test('normalizeProduct calculates variant pricing, stock, discounts, and compact mode', () => {
  const normalized = normalizeProduct(
    {
      id: 12345,
      title: 'Wool Runner',
      handle: 'wool-runner',
      vendor: 'Allbirds',
      product_type: 'Shoes',
      tags: ['Running', 'Sale'],
      body_html: '<p>Everyday sneaker.</p>',
      images: [{ src: '//cdn.shopify.com/s/files/runner-1.jpg' }],
      variants: [
        { id: 1, title: 'Size 9', sku: 'WR-9', price: '75.00', compare_at_price: '100.00', available: true },
        { id: 2, title: 'Size 10', sku: 'WR-10', price: '90.00', compare_at_price: null, available: false },
      ],
    },
    {
      storeDomain: 'www.allbirds.com',
      storeUrl: 'https://www.allbirds.com',
      storeName: 'Allbirds',
      currency: 'USD',
      collectionHandle: null,
      sourceEndpoint: 'products_json',
      scrapedAt: '2026-12-04T00:00:00.000Z',
    },
    { includeVariants: true, includeDescription: true, maxDescriptionChars: 200 },
  );

  assert.equal(normalized.productId, '12345');
  assert.equal(normalized.currency, 'USD');
  assert.equal(normalized.priceMin, 75);
  assert.equal(normalized.priceMax, 90);
  assert.equal(normalized.compareAtPriceMin, 100);
  assert.equal(normalized.onSale, true);
  assert.equal(normalized.maxDiscountPercent, 25);
  assert.equal(normalized.available, true);
  assert.equal(normalized.availableVariantCount, 1);
  assert.equal(normalized.variantCount, 2);
  assert.equal(normalized.imageUrl, 'https://cdn.shopify.com/s/files/runner-1.jpg');
  assert.equal(normalized.descriptionText, 'Everyday sneaker.');
  assert.equal(normalized.variants?.[0].discountPercent, 25);

  assert.equal(
    matchesProductFilters(normalized, {
      availableOnly: true,
      onSaleOnly: true,
      searchQuery: 'merino',
      tagsFilter: [],
    }),
    false,
  );
  assert.equal(
    matchesProductFilters(normalized, {
      availableOnly: true,
      onSaleOnly: true,
      searchQuery: 'runner',
      tagsFilter: ['sale'],
    }),
    true,
  );
});

test('parseSitemapProductsXml, extractCurrencyFromHtml, and parseRetryAfterMs handle real patterns', () => {
  const xml = `
    <urlset>
      <url><loc>https://shop.example.com/products</loc></url>
      <url>
        <loc>https://shop.example.com/products/merino-hoodie</loc>
        <lastmod>2026-11-10T10:00:00Z</lastmod>
        <image:image>
          <image:loc>//cdn.shopify.com/hoodie.png</image:loc>
          <image:title>Merino Hoodie</image:title>
        </image:image>
      </url>
    </urlset>`;
  const entries = parseSitemapProductsXml(xml);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].handle, 'merino-hoodie');
  assert.equal(entries[0].imageUrl, 'https://cdn.shopify.com/hoodie.png');
  assert.equal(entries[0].imageTitle, 'Merino Hoodie');

  assert.equal(
    extractCurrencyFromHtml('<script>Shopify.currency = {"active":"GBP","rate":"1.0"};</script>'),
    'GBP',
  );
  assert.equal(parseRetryAfterMs('2'), 2000);
});
