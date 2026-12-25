export const DEFAULT_PROXY_URL = 'https://corsproxy.io/?';

export type ProxyUrlBuilder = (url: string) => string;

export const PROXIES: ProxyUrlBuilder[] = [
  (url: string) => `https://corsproxy.io/?${encodeURIComponent(url)}`,
  (url: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  (url: string) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`,
];

export const DEFAULT_PROXY_TEMPLATES_TEXT = [
  'https://corsproxy.io/?{url}',
  'https://api.allorigins.win/raw?url={url}',
  'https://api.codetabs.com/v1/proxy?quest={url}',
].join('\n');

const STORAGE_KEYS = {
  LAST_PROXY_INDEX: 'spidy_proxy_last_idx_v1',
  CUSTOM_PROXY_LIST: 'spidy_proxy_list_v1',
} as const;

let activeProxyBase = DEFAULT_PROXY_URL;

function safeGetStorage(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    // ignore quota / SSR errors
  }
}

export function getLastWorkingProxyIndex(total = PROXIES.length): number {
  const raw = safeGetStorage(STORAGE_KEYS.LAST_PROXY_INDEX);
  const parsed = raw !== null ? Number(raw) : 0;
  if (!Number.isInteger(parsed) || parsed < 0 || parsed >= Math.max(1, total)) {
    return 0;
  }
  return parsed;
}

export function setLastWorkingProxyIndex(idx: number): void {
  if (Number.isInteger(idx) && idx >= 0) {
    safeSetStorage(STORAGE_KEYS.LAST_PROXY_INDEX, String(idx));
  }
}

export function parseProxyListText(rawText: string): ProxyUrlBuilder[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => Boolean(l) && !l.startsWith('#'));

  if (lines.length === 0) return PROXIES;

  const valid = lines.filter((line) => /^https?:\/\//i.test(line));
  if (valid.length === 0) return PROXIES;

  return valid.map((template) => {
    if (template.includes('{url}')) {
      return (u: string) => template.replace(/\{url\}/g, encodeURIComponent(u));
    }
    return (u: string) => `${template}${encodeURIComponent(u)}`;
  });
}

export function getCustomProxyListText(): string {
  return safeGetStorage(STORAGE_KEYS.CUSTOM_PROXY_LIST) || '';
}

export function saveCustomProxyListText(rawText: string): string {
  const cleaned = rawText.trim();
  safeSetStorage(STORAGE_KEYS.CUSTOM_PROXY_LIST, cleaned);
  setLastWorkingProxyIndex(0);
  return cleaned;
}

export function getActiveProxies(): ProxyUrlBuilder[] {
  const custom = getCustomProxyListText();
  if (custom) {
    return parseProxyListText(custom);
  }
  if (
    activeProxyBase &&
    activeProxyBase !== DEFAULT_PROXY_URL &&
    !isDirectMode(activeProxyBase)
  ) {
    return [
      (u: string) =>
        activeProxyBase.includes('{url}')
          ? activeProxyBase.replace(/\{url\}/g, encodeURIComponent(u))
          : `${activeProxyBase}${encodeURIComponent(u)}`,
      ...PROXIES,
    ];
  }
  return PROXIES;
}

export function getProxyBase(): string {
  return activeProxyBase;
}

export function setProxyBase(nextBase: string): void {
  const trimmed = nextBase.trim();
  activeProxyBase = trimmed || DEFAULT_PROXY_URL;
}

export function isDirectMode(proxyBase = activeProxyBase): boolean {
  const low = proxyBase.trim().toLowerCase();
  return low === 'direct' || low === 'none';
}

export function pxUrl(url: string, indexOverride?: number): string {
  if (isDirectMode(activeProxyBase)) return url;
  const builders = getActiveProxies();
  const idx =
    typeof indexOverride === 'number' && indexOverride >= 0 && indexOverride < builders.length
      ? indexOverride
      : getLastWorkingProxyIndex(builders.length);
  return builders[idx](url);
}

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
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(requestUrl, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    globalThis.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Tries each configured proxy in order starting from the last working proxy index,
 * with an 8s AbortController timeout per attempt.
 * Returns the first `ok` Response, remembers the working index, or throws Error('ALL_PROXIES_FAILED').
 */
export async function px(url: string, init: RequestInit = {}): Promise<Response> {
  const builders = getActiveProxies();
  const total = builders.length;
  const startIdx = getLastWorkingProxyIndex(total);

  for (let offset = 0; offset < total; offset++) {
    const idx = (startIdx + offset) % total;
    const proxiedUrl = builders[idx](url);
    try {
      const res = await fetchSingle(proxiedUrl, init, 8000);
      if (res.ok) {
        setLastWorkingProxyIndex(idx);
        return res;
      }
    } catch {
      // try next proxy in list
    }
  }

  throw new Error('ALL_PROXIES_FAILED');
}

const DIRECT_CORS_HOSTS = new Set([
  'raw.githubusercontent.com',
  'cdn.jsdelivr.net',
  'api.github.com',
  'gist.githubusercontent.com',
]);

const proxyCooldownUntil = new Map<number, number>();
const PROXY_COOLDOWN_MS = 60_000;

export function isDirectCorsFriendlyHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return DIRECT_CORS_HOSTS.has(host) || host.endsWith('.jsdelivr.net');
  } catch {
    return false;
  }
}

export async function fetchWithProxy(
  url: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<Response> {
  const { timeoutMs = 6000, ...fetchInit } = init || {};

  // Fast path: try direct fetch first for known CORS-enabled repo/CDN hosts (avoids 8-24s proxy stalls)
  const preferDirectFirst = isDirectMode(activeProxyBase) || isDirectCorsFriendlyHost(url);
  if (preferDirectFirst) {
    try {
      const directRes = await fetchSingle(url, fetchInit, timeoutMs);
      if (directRes.ok) {
        return directRes;
      }
      if (isDirectMode(activeProxyBase) || directRes.status === 404) {
        throw new Error(`HTTP ${directRes.status} ${directRes.statusText || 'Request failed'} for ${url}`);
      }
    } catch (directErr) {
      if (directErr instanceof Error && directErr.message.startsWith('HTTP ') && isDirectMode(activeProxyBase)) {
        throw directErr;
      }
      if (isDirectMode(activeProxyBase)) {
        const reason = directErr instanceof Error ? directErr.message : 'CORS or network failure';
        throw new ProxyFetchError(
          `Proxy down, change in Settings (Direct CORS blocked: ${reason})`,
          url,
          true
        );
      }
    }
  }

  // Try proxies skipping any that recently failed (60s cooldown) with shorter timeout
  const builders = getActiveProxies();
  const total = builders.length;
  const startIdx = getLastWorkingProxyIndex(total);
  const now = Date.now();
  const candidateIndexes: number[] = [];
  for (let offset = 0; offset < total; offset++) {
    const idx = (startIdx + offset) % total;
    const cooledUntil = proxyCooldownUntil.get(idx) || 0;
    if (now >= cooledUntil) {
      candidateIndexes.push(idx);
    }
  }
  const order = candidateIndexes.length > 0 ? candidateIndexes : Array.from({ length: total }, (_, i) => (startIdx + i) % total);

  for (const idx of order) {
    const proxiedUrl = builders[idx](url);
    try {
      const res = await fetchSingle(proxiedUrl, fetchInit, Math.min(timeoutMs, 5500));
      if (res.ok) {
        proxyCooldownUntil.delete(idx);
        setLastWorkingProxyIndex(idx);
        return res;
      }
      proxyCooldownUntil.set(idx, Date.now() + PROXY_COOLDOWN_MS);
    } catch {
      proxyCooldownUntil.set(idx, Date.now() + PROXY_COOLDOWN_MS);
    }
  }

  // Final fallback direct attempt if we didn't already try direct first
  if (!preferDirectFirst) {
    try {
      const directRes = await fetchSingle(url, fetchInit, timeoutMs);
      if (directRes.ok) {
        return directRes;
      }
      throw new Error(`HTTP ${directRes.status} ${directRes.statusText || 'Request failed'} for ${url}`);
    } catch (directErr) {
      if (directErr instanceof Error && directErr.message.startsWith('HTTP ')) {
        throw directErr;
      }
      const reason =
        directErr instanceof Error ? directErr.message : 'CORS or network failure';
      throw new ProxyFetchError(
        `ALL_PROXIES_FAILED (${reason})`,
        url,
        true
      );
    }
  }

  throw new ProxyFetchError(`ALL_PROXIES_FAILED for ${url}`, url, true);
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

export async function checkProxyLatency(
  testUrl = 'https://httpbin.org/get'
): Promise<{
  ok: boolean;
  ms: number;
  proxyIndex: number;
  error?: string;
}> {
  const start = Date.now();
  try {
    await px(testUrl);
    return {
      ok: true,
      ms: Date.now() - start,
      proxyIndex: getLastWorkingProxyIndex(getActiveProxies().length),
    };
  } catch (err) {
    return {
      ok: false,
      ms: Date.now() - start,
      proxyIndex: getLastWorkingProxyIndex(getActiveProxies().length),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
