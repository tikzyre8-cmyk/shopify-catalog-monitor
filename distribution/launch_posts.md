# Problem-First Launch Posts (`shopify-catalog-monitor`)

---

## 1. Dev.to / Hashnode Technical Engineering Article

**Title:** Building a 54 MB RAM Shopify Catalog & Price Monitor in Pure Node.js: Public JSON Endpoints, Rate-Limit Backoff & Sitemap Fallback

**Tags:** `typescript`, `nodejs`, `ecommerce`, `mcp`

Using Playwright or Puppeteer to monitor Shopify product prices and stock levels is massive overkill. Almost every Shopify storefront exposes structured public catalog endpoints—`/products.json`, `/collections/{handle}/products.json`, `/collections.json`, `/meta.json`, and `/sitemap_products_1.xml`—that return clean product, variant, SKU, tag, and `compare_at_price` data over plain HTTP.

Yet existing scrapers still fail on three common edge cases:
1. **Duplicate store inputs (`brand.com` vs `www.brand.com`) and missing currencies** (`/products.json` omits currency codes, so multi-currency monitoring breaks without `/meta.json` + HTML `Shopify.currency` fallback).
2. **`429 Too Many Requests` bursts & 250-item JSON memory spikes** inside `128 MB` containers.
3. **Headless or locked-down storefronts** that return `404` on `/products.json` while still serving `/sitemap_products_1.xml`.

Here is how we built `shopify-catalog-monitor` in pure Node.js 22 + TypeScript at **\$1.00 / 1,000 products** (`$0` start fee):
- **Canonical Host & Product Deduplication:** Normalizes `www.` vs apex domains and `/collections/<handle>` URLs before and after redirects so duplicate inputs never waste requests or double-charge users.
- **Polite `Retry-After` Backoff + Adaptive Page Sizing:** Respects HTTP `Retry-After` headers with exponential backoff + jitter and requests bounded page sizes (`limit=10–100`) streaming batches straight to storage.
- **Automatic Discount & Stock Rollups:** Computes `priceMin`, `priceMax`, `compareAtPriceMin`, `maxDiscountPercent`, `onSale`, `available`, and `availableVariantCount` across every variant.
- **Sitemap XML + Per-Product JSON Fallback:** When `/products.json` returns `403`/`404`, automatically probes `/sitemap_products_1.xml` and `/products/{handle}.json`.

Open-source codebase on [GitHub](https://github.com/tikzyre8-cmyk/shopify-catalog-monitor) and live on Apify Store ([Shopify Public Catalog & Price Monitor](https://apify.com/deliberate_gratitude_shj/shopify-catalog-monitor)). Live Apify Cloud benchmark at **128 MB RAM** (`yADf3XI4rONMIeTop`, 30 products across 3 stores): **2.59s** total duration (**664 ms** extraction), **54.1 MB peak RAM**, and **0.00009007 CU** (`~0.0030 CU / 1,000 products`).

---

## 2. Reddit `r/n8n` / `r/shopify` / `r/ecommerce` Post

**Title:** Built a \$1/1k zero-browser Shopify Catalog, Price Drop & Stock Monitor for n8n & AI Agents (54 MB RAM, open source)

If you track competitor Shopify catalogs, compare-at-price sales, or variant restocks in n8n/Make, running browser-based scrapers is slow and expensive.

I built an open-source TypeScript Apify Actor ([Shopify Public Catalog & Price Monitor](https://apify.com/deliberate_gratitude_shj/shopify-catalog-monitor)) + [GitHub](https://github.com/tikzyre8-cmyk/shopify-catalog-monitor) that uses pure HTTP (`fetch`) against `/products.json`, `/collections.json`, `/meta.json`, and `/sitemap_products_1.xml`:
- **Pricing & Discounts:** `currency` auto-detection (`USD`, `CAD`, `GBP`, `EUR`), `priceMin`/`priceMax`, `compareAtPriceMin`/`Max`, `onSale`, and `maxDiscountPercent`.
- **Inventory & Filters:** Filter by `collectionHandle`, `availableOnly`, `onSaleOnly`, `searchQuery`, or `tagsFilter` before billing.
- **Cost Caps & Deduplication:** `maxProducts`, `maxProductsPerStore`, automatic `www.` deduplication, and non-Shopify stores fail cleanly with `0` charges.

Includes a ready-to-import `distribution/n8n_workflow.json` (`\$0.001 / product`, `\$0` start fee — 5,000 products/month free inside Apify's \$5 credit).

---

## 3. Reddit `r/mcp` / `r/LocalLLaMA` Post

**Title:** [Show r/mcp] Zero-browser Shopify Catalog, Pricing & Stock MCP Server for Claude/Cursor (54.1 MB RAM, \$1/1k products)

Published an open-source TypeScript MCP-ready Actor ([GitHub](https://github.com/tikzyre8-cmyk/shopify-catalog-monitor) | [Apify Store](https://apify.com/deliberate_gratitude_shj/shopify-catalog-monitor)) so AI agents can query Shopify store catalogs, compare-at discounts, and variant stock levels in ~0.7s without launching a browser.

- **MCP Endpoint:** `https://mcp.apify.com/?actors=deliberate_gratitude_shj/shopify-catalog-monitor`
- **Lean Context Mode:** Set `includeVariants: false` and `includeDescription: false` to keep LLM context windows compact.
- **Live Cloud Benchmark:** 2.59s for 30 products across 3 stores at 128 MB RAM (`54.1 MB` peak, `0.00009007 CU`).
