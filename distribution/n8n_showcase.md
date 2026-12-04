# n8n Showcase Post: Zero-Browser Shopify Competitor Price, Discount & Restock Monitor at \$1/1k Products

**Title:** Free n8n Template: Monitor Shopify Competitor Prices, Compare-At Discounts & Stock Status (54 MB RAM, Zero Browser)

Most e-commerce price monitors launch headless Chromium just to scrape Shopify storefronts—burning compute and breaking on heavy DOMs. By querying Shopify's public JSON & sitemap endpoints (`/products.json`, `/collections.json`, `/meta.json`, `/sitemap_products_1.xml`) with automatic `Retry-After` backoff, you can track 30 products across multiple brands in **2.59s** at **54.1 MB peak RAM** and **\$1.00 / 1,000 products** (`$0` start fee).

I built an importable n8n workflow (`n8n_workflow.json`) powered by **[Shopify Public Catalog & Price Monitor](https://apify.com/deliberate_gratitude_shj/shopify-catalog-monitor)** (Actor ID: `fdXGW03F9ls5xcCRB`) that:
1. Accepts any mix of store domains, URLs, or `/collections/<handle>` URLs (auto-normalized & deduplicated).
2. Detects currency (`USD`, `CAD`, `GBP`, `EUR`), computes `priceMin`/`priceMax`, `compareAtPriceMin`/`compareAtPriceMax`, `onSale`, `maxDiscountPercent`, and variant stock availability.
3. Splits results cleanly into:
   - **In-Stock Sale Deals Branch:** Formats Slack/Telegram discount alerts (`onSale === true && available === true`).
   - **Full Catalog Sync Branch:** Formats structured rows for Google Sheets, Airtable, or Postgres price history tables.

### Setup (2 Minutes)
1. Import `n8n_workflow.json` into n8n.
2. Add an HTTP Query Auth credential (`token=<YOUR_APIFY_TOKEN>`) to **Run Shopify Catalog Monitor (Apify fdXGW03F9ls5xcCRB)**.
3. Swap in your competitor `storeUrls` (or add a Schedule Trigger) and execute!
