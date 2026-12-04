export interface HttpResponseResult {
  ok: boolean;
  status: number;
  url: string;
  origin: string;
  contentType: string;
  headers: Record<string, string>;
  body: string;
  error: string | null;
}

export interface FetchOptions {
  timeoutMs: number;
  maxRetries?: number;
  maxBytes?: number;
  accept?: string;
}

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (compatible; ShopifyCatalogMonitor/1.0; +https://apify.com/deliberate_gratitude_shj/shopify-catalog-monitor)';

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) {
    return null;
  }
  const seconds = Number(headerValue.trim());
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(Math.ceil(seconds * 1000), 15000);
  }
  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs)) {
    const diff = dateMs - Date.now();
    if (diff > 0) {
      return Math.min(diff, 15000);
    }
  }
  return null;
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) {
    return '';
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let received = 0;
  let result = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value) {
        continue;
      }
      const remaining = maxBytes - received;
      if (remaining <= 0) {
        await reader.cancel().catch(() => undefined);
        break;
      }
      if (value.byteLength > remaining) {
        result += decoder.decode(value.subarray(0, remaining), { stream: false });
        await reader.cancel().catch(() => undefined);
        break;
      }
      received += value.byteLength;
      result += decoder.decode(value, { stream: true });
    }
    result += decoder.decode();
  } catch {
    await reader.cancel().catch(() => undefined);
  }

  return result;
}

export async function fetchWithBackoff(url: string, options: FetchOptions): Promise<HttpResponseResult> {
  const maxRetries = options.maxRetries ?? 3;
  const maxBytes = options.maxBytes ?? 6 * 1024 * 1024; // 6 MB cap for large /products.json pages
  const accept = options.accept ?? 'application/json, text/xml, application/xml, text/plain, */*';

  let lastError: string | null = null;
  let lastStatus = 0;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent': DEFAULT_USER_AGENT,
          Accept: accept,
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: AbortSignal.timeout(options.timeoutMs),
      });

      lastStatus = response.status;
      const finalUrl = response.url || url;
      let origin = '';
      try {
        origin = new URL(finalUrl).origin.toLowerCase();
      } catch {
        origin = '';
      }

      const headers: Record<string, string> = {};
      for (const [k, v] of response.headers.entries()) {
        headers[k.toLowerCase()] = v;
      }

      const contentType = (headers['content-type'] ?? '').toLowerCase();

      // Retry on 429 or transient 5xx
      if ((response.status === 429 || response.status >= 500) && attempt < maxRetries) {
        await response.body?.cancel().catch(() => undefined);
        const retryAfterMs = parseRetryAfterMs(headers['retry-after'] ?? null);
        const backoffMs =
          retryAfterMs ?? Math.min(800 * Math.pow(2, attempt) + Math.floor(Math.random() * 350), 10000);
        await sleep(backoffMs);
        continue;
      }

      const body = await readBoundedText(response, maxBytes);

      return {
        ok: response.ok,
        status: response.status,
        url: finalUrl,
        origin,
        contentType,
        headers,
        body,
        error: response.ok ? null : `HTTP ${response.status}`,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      lastError = message;
      if (attempt < maxRetries) {
        const backoffMs = Math.min(600 * Math.pow(2, attempt) + Math.floor(Math.random() * 250), 6000);
        await sleep(backoffMs);
        continue;
      }
    }
  }

  return {
    ok: false,
    status: lastStatus,
    url,
    origin: '',
    contentType: '',
    headers: {},
    body: '',
    error: lastError ?? `HTTP ${lastStatus || 'network error'}`,
  };
}
