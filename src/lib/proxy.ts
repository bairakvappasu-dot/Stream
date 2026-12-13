export const DEFAULT_PROXY_URL = 'https://corsproxy.io/?';

let activeProxyBase = DEFAULT_PROXY_URL;
const blockedProxies = new Set<string>();

export function getProxyBase(): string {
  return activeProxyBase;
}

export function setProxyBase(nextBase: string): void {
  const trimmed = nextBase.trim();
  activeProxyBase = trimmed || DEFAULT_PROXY_URL;
  blockedProxies.clear();
}

export function isDirectMode(proxyBase = activeProxyBase): boolean {
  const low = proxyBase.trim().toLowerCase();
  return low === 'direct' || low === 'none';
}

export const px = (url: string): string =>
  isDirectMode(activeProxyBase) ? url : activeProxyBase + encodeURIComponent(url);

export class ProxyFetchError extends Error {
  readonly isProxyDown: boolean;
  readonly targetUrl: string;

  constructor(message: string, targetUrl: string, isProxyDown = true) {
    super(message);
    this.name = 'ProxyFetchError';
    this.targetUrl = targetUrl;
    this.isProxyDown = isProxyDown;
  }
}

export function isProxyError(err: unknown): err is ProxyFetchError {
  return err instanceof ProxyFetchError && err.isProxyDown;
}

async function fetchSingle(
  requestUrl: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(requestUrl, {
      ...init,
      signal: init.signal || controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchWithProxy(
  url: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<Response> {
  const { timeoutMs = 12_000, ...fetchInit } = init || {};

  // 1. Direct CORS mode (explicitly selected, or proxy already known to return 403/401)
  const skipProxyFirst = isDirectMode(activeProxyBase) || blockedProxies.has(activeProxyBase);

  let proxyFailureReason = '';

  if (!skipProxyFirst) {
    try {
      const proxyRes = await fetchSingle(px(url), fetchInit, timeoutMs);
      if (proxyRes.ok) {
        return proxyRes;
      }

      if (
        proxyRes.status === 403 ||
        proxyRes.status === 401 ||
        proxyRes.status === 429 ||
        proxyRes.status === 408 ||
        proxyRes.status >= 500
      ) {
        if (proxyRes.status === 403 || proxyRes.status === 401) {
          blockedProxies.add(activeProxyBase);
        }
        let hint = `HTTP ${proxyRes.status}`;
        try {
          const body = await proxyRes.text();
          if (body.includes('keyless_legacy_url')) {
            hint = 'HTTP 403 (corsproxy.io requires an API key)';
          }
        } catch {
          // ignore body read error
        }
        proxyFailureReason = hint;
      } else {
        throw new Error(`HTTP ${proxyRes.status} ${proxyRes.statusText || 'Request failed'} for ${url}`);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        proxyFailureReason = `Timed out after ${Math.round(timeoutMs / 1000)}s`;
      } else if (err instanceof TypeError) {
        proxyFailureReason = err.message;
      } else {
        throw err;
      }
    }
  } else if (blockedProxies.has(activeProxyBase)) {
    proxyFailureReason = 'HTTP 403 from proxy';
  }

  // 2. Fallback to direct CORS fetch (works seamlessly for Archive.org, Cinemeta, IPTV-org, jsDelivr, GitHub raw)
  try {
    const directRes = await fetchSingle(url, fetchInit, timeoutMs);
    if (!directRes.ok) {
      throw new Error(`HTTP ${directRes.status} ${directRes.statusText || 'Request failed'} for ${url}`);
    }
    return directRes;
  } catch (directErr) {
    if (directErr instanceof Error && directErr.message.startsWith('HTTP ')) {
      throw directErr;
    }

    if (isDirectMode(activeProxyBase)) {
      const reason =
        directErr instanceof DOMException && directErr.name === 'AbortError'
          ? `Timed out after ${Math.round(timeoutMs / 1000)}s`
          : directErr instanceof Error
            ? directErr.message
            : 'CORS or network failure';
      throw new ProxyFetchError(
        `Proxy down, change in Settings (Direct CORS blocked: ${reason})`,
        url,
        true
      );
    }

    const detail =
      proxyFailureReason ||
      (directErr instanceof Error ? directErr.message : 'Proxy unreachable');
    throw new ProxyFetchError(
      `Proxy down, change in Settings (${detail})`,
      url,
      true
    );
  }
}

export async function fetchJsonWithProxy<T = unknown>(
  url: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<T> {
  const res = await fetchWithProxy(url, init);
  const rawText = await res.text();
  const text = rawText.replace(/^\uFEFF/, '').trim();
  if (!text) {
    throw new Error(`Empty response returned via proxy for ${url}`);
  }
  try {
    return JSON.parse(text) as T;
  } catch (err) {
    throw new ProxyFetchError(
      `Proxy down, change in Settings (Invalid JSON response: ${err instanceof Error ? err.message : 'parse error'})`,
      url,
      true
    );
  }
}
