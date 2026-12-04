# Shopify Public Catalog & Price Monitor

Extract full product catalogs, variant pricing, `compare_at_price` discounts, live stock availability, tags, vendor, images, and clean product descriptions from any public Shopify store—using **pure Node.js / TypeScript HTTP JSON (`fetch`) inside 128 MB RAM** with **zero Playwright, zero Puppeteer, and zero headless browsers**.

Priced at **\$1.00 per 1,000 products** (`$0.001 / product` with **\$0 start fee**), built for **e-commerce price intelligence**, **competitor MAP & discount tracking**, **inventory/restock alerts**, **n8n / Make.com automations**, and **AI Agents via Apify MCP**.

---

## Why Use This Actor Instead of Legacy Shopify Scrapers?

- **Zero-Browser Speed in 128 MB RAM:** Queries official public Shopify endpoints (`/products.json`, `/collections/{handle}/products.json`, `/collections.json`, `/meta.json`) directly via native `fetch`—delivering ~1s per store page with ~99%+ compute margin.
- **Automatic Pagination & Rate-Limit Backoff:** Paginates automatically across full catalogs, honors HTTP `Retry-After` headers, and applies exponential backoff + jitter on `429` / `5xx` responses.
- **Variant Pricing, Compare-At Discounts & Stock Status:** Computes product-level `priceMin`, `priceMax`, `compareAtPriceMin`, `compareAtPriceMax`, `onSale`, `maxDiscountPercent`, `available`, and `availableVariantCount`, plus per-variant `sku`, `discountPercent`, options, and stock flags.
- **Currency Auto-Detection:** Detects store currency (`USD`, `CAD`, `GBP`, `EUR`, `AUD`, etc.) from `/meta.json` or lightweight HTML currency metadata (`Shopify.currency` / OpenGraph price tags).
- **Collection Filtering, Deduplication & Sitemap XML Fallback:** Filter by `collectionHandle` or paste `/collections/<handle>` URLs directly, deduplicate stores (`www.` vs apex) and products across multiple URLs, and fall back to `/sitemap_products_1.xml` + `/products/{handle}.json` if `/products.json` is disabled.
- **MCP & LLM Context Friendly:** Toggle `includeVariants: false` or `includeDescription: false` to keep AI agent context windows ultra-lean.

---

## Quick Start Input

Click **Start** immediately with the pre-configured defaults, or customize:

```json
{
  "storeUrls": [
    "https://www.allbirds.com",
    "https://www.tentree.com",
    "https://colourpop.com"
  ],
  "maxProducts": 50,
  "maxProductsPerStore": 20,
  "availableOnly": false,
  "onSaleOnly": false,
  "includeVariants": true,
  "includeDescription": true,
  "maxDescriptionChars": 800,
  "useSitemapFallback": true,
  "concurrency": 3,
  "timeoutMs": 15000
}
```

### Key Input Parameters

- **`storeUrls`** *(required)*: Store domains (`allbirds.com`), full URLs (`https://www.tentree.com`), or direct collection URLs (`https://www.brooklinen.com/collections/best-sellers-shop`). Normalized and deduplicated automatically.
- **`collectionHandle`** *(optional)*: Global collection handle (e.g. `sale`, `best-sellers`) to query `/collections/{handle}/products.json`.
- **`maxProducts`** *(default `50`, max `10000`)*: Strict Pay-Per-Event spending cap across the entire run.
- **`maxProductsPerStore`** *(optional)*: Caps products extracted per store so one large catalog does not exhaust `maxProducts` before other stores run.
- **`availableOnly` / `onSaleOnly`**: Filter for in-stock items or currently discounted items (`compareAtPrice > price`) before pushing and charging.
- **`searchQuery` / `tagsFilter`**: Case-insensitive keyword and tag filtering.
- **`includeCollectionsList`**: When `true`, queries `/collections.json` and records collection handles/counts in `RUN_SUMMARY`.
- **`useSitemapFallback`**: Probes `/sitemap_products_1.xml` when `/products.json` returns `403`/`404`.

---

## Sample Output JSON (Verified Live Cloud Run)

In a live Apify Cloud benchmark at **128 MB RAM** (`yADf3XI4rONMIeTop`) across 3 live Shopify stores (`colourpop.com`, `allbirds.com`, `tentree.com` — 30 products extracted), the run completed in **2.59s** (`664 ms` extraction time) using **`0.00009007` Compute Units** (`~0.0030 CU / 1,000 products`), **54.1 MB peak RAM** (`34.5 MB` average), and **`$0.000276` total platform cost** (`~$0.0092 / 1,000 products`, **>99% margin** at `$1.00 / 1,000 products`).

Verbatim dataset item from `https://www.tentree.com`:

```json
{
  "productId": "7133077242042",
  "handle": "mens-mystery-bag",
  "title": "Men's Mystery Box (5 Items)",
  "vendor": "tentree",
  "productType": "Mystery Bags",
  "storeDomain": "www.tentree.com",
  "storeUrl": "https://www.tentree.com",
  "storeName": "Tentree",
  "productUrl": "https://www.tentree.com/products/mens-mystery-bag",
  "collectionHandle": null,
  "sourceEndpoint": "products_json",
  "currency": "USD",
  "priceMin": 150,
  "priceMax": 150,
  "compareAtPriceMin": 330,
  "compareAtPriceMax": 330,
  "onSale": true,
  "maxDiscountPercent": 54.5,
  "available": true,
  "availableVariantCount": 5,
  "variantCount": 5,
  "tags": ["accessories", "best-sellers", "in-stock", "mens", "organic-cotton", "sitewide-sale"],
  "imageUrl": "https://cdn.shopify.com/s/files/1/2341/3995/files/WI25_GivingTuesday_PDP_5-Item-Mystery-Box_Mens_Hover_FA.jpg?v=1763057185",
  "images": [
    "https://cdn.shopify.com/s/files/1/2341/3995/files/WI25_GivingTuesday_PDP_5-Item-Mystery-Box_Mens_Hover_FA.jpg?v=1763057185",
    "https://cdn.shopify.com/s/files/1/2341/3995/files/WI25_GivingTuesday_PDP_5-Item-Mystery-Box_Mens_FA.jpg?v=1763057185"
  ],
  "variants": [
    {
      "variantId": "41607105970362",
      "title": "MULTI / S",
      "sku": "MMYSB-MLTI-S",
      "price": 150,
      "compareAtPrice": 330,
      "discountPercent": 54.5,
      "available": true,
      "requiresShipping": true,
      "taxable": true,
      "grams": 1134,
      "option1": "MULTI",
      "option2": "S",
      "option3": null,
      "imageUrl": "https://cdn.shopify.com/s/files/1/2341/3995/files/WI25_GivingTuesday_PDP_5-Item-Mystery-Box_Mens_Hover_FA.jpg?v=1763057185"
    }
  ],
  "descriptionText": "Become a MVP (Most Valuable Planter) in one go with a tentree Mystery Box! Just order your usual size, and you'll get 5 mystery items selected and packaged by our own tentree team. Best of all, you'll plant 50 trees!",
  "publishedAt": "2026-11-28T19:54:29-07:00",
  "createdAt": "2022-07-12T21:24:06-07:00",
  "updatedAt": "2026-12-04T11:24:48-07:00",
  "scrapedAt": "2026-12-04T18:24:48.540Z"
}
```

---

## Use with AI Agents (MCP) & n8n

### Apify MCP Server (Claude Desktop, Cursor, Windsurf, Custom Agents)

```json
{
  "mcpServers": {
    "shopify-catalog-monitor": {
      "url": "https://mcp.apify.com/?actors=deliberate_gratitude_shj/shopify-catalog-monitor",
      "headers": {
        "Authorization": "Bearer <YOUR_APIFY_TOKEN>"
      }
    }
  }
}
```

### Synchronous REST API / n8n HTTP Request

```bash
curl -X POST "https://api.apify.com/v2/acts/deliberate_gratitude_shj~shopify-catalog-monitor/run-sync-get-dataset-items?token=<YOUR_APIFY_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "storeUrls": ["https://www.allbirds.com", "https://www.tentree.com"],
    "maxProducts": 20,
    "maxProductsPerStore": 10,
    "onSaleOnly": true,
    "includeVariants": false
  }'
```

---

## Pricing & Cost Control

- **Pay-Per-Event (`product-extracted`):** **\$0.001 per product** (**\$1.00 / 1,000 products**)
- **Actor Start Fee:** **\$0.00** (ideal for frequent n8n schedules and small MCP agent queries)
- **Built-in Safeguards:** Non-Shopify / 404 stores produce `0` dataset items and incur `\$0` event charges; `maxProducts` and `maxProductsPerStore` enforce strict per-run caps.
