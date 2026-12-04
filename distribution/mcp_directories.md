# MCP & Developer Directory Submission Kit (`shopify-catalog-monitor`)

- **Actor Name:** Shopify Public Catalog & Price Monitor
- **Actor ID:** `fdXGW03F9ls5xcCRB`
- **Live Apify Store URL:** https://apify.com/deliberate_gratitude_shj/shopify-catalog-monitor
- **GitHub Repository:** https://github.com/tikzyre8-cmyk/shopify-catalog-monitor
- **MCP Endpoint:** `https://mcp.apify.com/?actors=deliberate_gratitude_shj/shopify-catalog-monitor`

---

## 1. Glama.ai Submission (`https://glama.ai/mcp/servers`)
- **Server Name:** `apify-shopify-catalog-monitor`
- **Category:** `E-commerce / Price Monitoring / AI Agents`
- **Short Description (160 chars):**
  Zero-browser Shopify Catalog & Price Monitor MCP tool for `/products.json`, `/collections.json`, variant pricing, compare-at discounts, stock status, and tags.
- **Tags:** `mcp`, `apify`, `shopify`, `ecommerce`, `price-monitoring`, `inventory`, `product-catalog`, `n8n`
- **Connection Config (Remote Streamable HTTP / SSE via Apify MCP):**
```json
{
  "mcpServers": {
    "apify-shopify-catalog-monitor": {
      "url": "https://mcp.apify.com/?actors=deliberate_gratitude_shj/shopify-catalog-monitor",
      "headers": {
        "Authorization": "Bearer <YOUR_APIFY_TOKEN>"
      }
    }
  }
}
```

---

## 2. ToolSDK / MCP Registry Entry (`toolsdk-ai/toolsdk-mcp-registry`)
- **Slug:** `apify-shopify-catalog-monitor`
- **Repository URL:** `https://github.com/tikzyre8-cmyk/shopify-catalog-monitor`
- **Summary:**
  Zero-browser Node.js/TypeScript MCP Actor (54.1 MB peak RAM in 128 MB container) extracting Shopify product catalogs, variant prices, compare-at-price discounts, stock availability, currency, tags, vendor, and images via `/products.json`, `/collections.json`, `/meta.json`, and `/sitemap_products_1.xml` fallback.

---

## 3. Awesome-MCP GitHub PR Entry (for `TensorBlock/awesome-mcp-servers`, `punkpeye/awesome-mcp-servers`, `Sagargupta16/awesome-mcp-servers`)
```markdown
- [Shopify Public Catalog & Price Monitor](https://apify.com/deliberate_gratitude_shj/shopify-catalog-monitor) - Zero-browser Node.js/TypeScript Shopify catalog, variant pricing, compare-at discount, and stock monitor via `/products.json`, `/collections.json`, and sitemap XML fallback via Apify MCP.
```
