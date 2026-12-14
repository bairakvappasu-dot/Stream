import { get, set } from 'idb-keyval';
import { BUILTIN_PROVIDERS } from '@/lib/builtinProviders';
import {
  clearPluginHealth,
  getPluginHealth,
  setPluginHealth,
} from '@/lib/health';
import { fetchWithProxy, px, pxUrl } from '@/lib/proxy';
import {
  inspectUrlSafety,
  quarantineAndDisablePlugin,
  sanitizeExternalText,
  sanitizeMediaItems,
  sanitizeStreamLinks,
  scanRemotePluginSource,
} from '@/lib/securityGuard';
import {
  API_VERSION,
  type InstalledPlugin,
  type MediaItem,
  type PluginHealth,
  type PluginStatus,
  type Provider,
  type RepoPlugin,
  type StreamLink,
} from '@/lib/types';

export { API_VERSION };

const JSDELIVR_GH_REGEX =
  /^https:\/\/cdn\.jsdelivr\.net\/gh\/[^/\s]+\/[^/@\s]+@[^/\s]+\/.+\.m?js(?:\?.*)?$/i;

const pluginInstanceCache = new Map<string, Provider>();
const autoDisableListeners = new Set<
  (event: { internalName: string; name: string; detail: string }) => void
>();
const autoDisabledNotified = new Set<string>();

export class PluginFailureError extends Error {
  readonly status: PluginStatus;
  readonly detail: string;

  constructor(status: PluginStatus, detail: string) {
    super(detail);
    this.name = 'PluginFailureError';
    this.status = status;
    this.detail = detail;
  }
}

export function onPluginAutoDisabled(
  cb: (event: { internalName: string; name: string; detail: string }) => void
): () => void {
  autoDisableListeners.add(cb);
  return () => {
    autoDisableListeners.delete(cb);
  };
}

function emitAutoDisableToast(internalName: string, name: string, detail: string): void {
  if (autoDisabledNotified.has(internalName)) return;
  autoDisabledNotified.add(internalName);
  for (const cb of autoDisableListeners) {
    try {
      cb({ internalName, name, detail });
    } catch {
      // ignore toast handler errors
    }
  }
}

export function clearAutoDisableToastMemory(internalName?: string): void {
  if (!internalName) {
    autoDisabledNotified.clear();
    return;
  }
  autoDisabledNotified.delete(internalName);
}

export function isValidJsDelivrPluginUrl(url: string): boolean {
  return JSDELIVR_GH_REGEX.test(url.trim());
}

export function classifyPluginError(
  err: unknown,
  opts: { fromImport?: boolean; fromMethod?: boolean } = {}
): { status: PluginStatus; detail: string } {
  if (err instanceof PluginFailureError) {
    return { status: err.status, detail: err.detail };
  }

  const msg = err instanceof Error ? err.message : String(err || 'Unknown error');
  const errName = err instanceof Error ? err.name : '';

  if (/api_too_new|exceeds supported apiVersion|requires apiVersion/i.test(msg)) {
    return { status: 'api_too_new', detail: msg };
  }

  // Import / module / syntax / MIME / missing-methods classification (check before generic network check)
  if (
    err instanceof SyntaxError ||
    errName === 'SyntaxError' ||
    /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|text\/plain|MIME|does not provide an export|no methods|Invalid plugin URL|GitHub raw URLs/i.test(
      msg
    ) ||
    (opts.fromImport && /export/i.test(msg))
  ) {
    return { status: 'import_fail', detail: msg };
  }

  // Proxy / CORS / network failures
  if (
    errName === 'ProxyFetchError' ||
    /ALL_PROXIES_FAILED|ProxyFetchError|Proxy down|CORS|NetworkError|Failed to fetch|Load failed|ERR_NETWORK|net::ERR_/i.test(
      msg
    )
  ) {
    return { status: 'proxy', detail: msg };
  }

  // Runtime crash inside JS or provider method
  if (
    err instanceof TypeError ||
    err instanceof ReferenceError ||
    errName === 'TypeError' ||
    errName === 'ReferenceError' ||
    opts.fromMethod
  ) {
    return { status: 'crash', detail: msg };
  }

  return { status: 'unknown', detail: msg };
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });
}

/**
 * Runs a provider call with AbortController + timeout (default 20s) and 1 retry after 800ms.
 */
export async function safeCall<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  ms = 20_000,
  retryDelayMs = 800
): Promise<T> {
  let lastErr: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, ms);

    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        controller.signal.addEventListener(
          'abort',
          () => {
            reject(
              new Error(
                timedOut
                  ? `Provider call timed out after ${Math.round(ms / 1000)}s`
                  : 'Provider call aborted'
              )
            );
          },
          { once: true }
        );
      });

      const result = await Promise.race([fn(controller.signal), timeoutPromise]);
      return result;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await waitMs(retryDelayMs);
      }
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

function resolveCandidateObject(
  mod: Record<string, unknown> | null | undefined,
  plugin: Pick<RepoPlugin, 'name' | 'className'>
): Record<string, unknown> | null {
  if (!mod || typeof mod !== 'object') return null;

  const candidates: unknown[] = [
    mod.default,
    mod.Provider,
    plugin.className && plugin.className !== 'default' ? mod[plugin.className] : undefined,
    mod,
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    if (typeof candidate === 'function') {
      try {
        const instance = new (candidate as new () => Record<string, unknown>)();
        if (instance && typeof instance === 'object') {
          return instance;
        }
      } catch (err) {
        throw new PluginFailureError(
          'crash',
          err instanceof Error ? err.message : String(err)
        );
      }
    }
    if (typeof candidate === 'object') {
      const obj = candidate as Record<string, unknown>;
      if (
        typeof obj.home === 'function' ||
        typeof obj.search === 'function' ||
        typeof obj.details === 'function' ||
        typeof obj.load === 'function' ||
        typeof obj.links === 'function' ||
        typeof obj.loadLinks === 'function'
      ) {
        return obj;
      }
    }
  }

  return null;
}

/**
 * Compat normalizer:
 * - Accepts mod.default, mod.Provider, mod[className], or plain object export.
 * - Aliases details->load, links->loadLinks, search->home when missing.
 * - If `home` is missing entirely -> throws import_fail ("no methods").
 */
export function normalizeLoadedModule(
  mod: unknown,
  plugin: Pick<RepoPlugin, 'internalName' | 'name' | 'className' | 'lang'>
): Provider {
  const target = resolveCandidateObject(mod as Record<string, unknown>, plugin);
  if (!target || typeof target.home !== 'function') {
    throw new PluginFailureError('import_fail', 'no methods');
  }

  const rawHome = target.home as (page: number) => Promise<MediaItem[]>;
  const rawDetails =
    typeof target.details === 'function'
      ? (target.details as Provider['details'])
      : typeof target.load === 'function'
        ? (target.load as Provider['details'])
        : null;
  const rawLinks =
    typeof target.links === 'function'
      ? (target.links as Provider['links'])
      : typeof target.loadLinks === 'function'
        ? (target.loadLinks as Provider['links'])
        : null;
  const rawSearch =
    typeof target.search === 'function'
      ? (target.search as Provider['search'])
      : (_q: string, page: number) => rawHome.call(target, page);

  return {
    internalName:
      typeof target.internalName === 'string' && target.internalName.trim()
        ? target.internalName
        : plugin.internalName,
    name:
      typeof target.name === 'string' && target.name.trim() ? target.name : plugin.name,
    lang:
      typeof target.lang === 'string' && target.lang.trim()
        ? target.lang
        : plugin.lang || 'en',
    baseUrl: typeof target.baseUrl === 'string' ? target.baseUrl : '',
    home: (page: number) => rawHome.call(target, page),
    search: (q: string, page: number) => rawSearch.call(target, q, page),
    details: (url: string) =>
      rawDetails
        ? rawDetails.call(target, url)
        : Promise.resolve({ title: plugin.name, episodes: [] }),
    links: (url: string) =>
      rawLinks ? rawLinks.call(target, url) : Promise.resolve([]),
  };
}

export function validatePluginForLoad(
  plugin: Pick<RepoPlugin, 'name' | 'url' | 'apiVersion'>
): void {
  if (plugin.apiVersion > API_VERSION) {
    throw new PluginFailureError(
      'api_too_new',
      `v${plugin.apiVersion} > v${API_VERSION}`
    );
  }
  const cleanUrl = plugin.url.trim();
  if (cleanUrl.includes('raw.githubusercontent.com')) {
    throw new PluginFailureError(
      'import_fail',
      'GitHub raw URLs send text/plain and break ES module import(). Use jsDelivr format: https://cdn.jsdelivr.net/gh/<user>/<repo>@<branch>/<file>.js'
    );
  }
  if (!isValidJsDelivrPluginUrl(cleanUrl)) {
    throw new PluginFailureError(
      'import_fail',
      `Invalid plugin URL "${cleanUrl}". Plugin URLs MUST be jsDelivr form: https://cdn.jsdelivr.net/gh/<user>/<repo>@<branch>/<file>.js`
    );
  }
}

async function disablePluginInStorage(internalName: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const plugins = await get<InstalledPlugin[]>('spidy_installed_plugins_v1');
    if (Array.isArray(plugins)) {
      const updated = plugins.map((p) =>
        p.internalName === internalName ? { ...p, enabled: false } : p
      );
      await set('spidy_installed_plugins_v1', updated);
    }
  } catch {
    // ignore storage errors
  }
}

export async function recordProviderFailure(
  internalName: string,
  pluginName: string,
  status: PluginStatus,
  detail: string
): Promise<PluginHealth> {
  const prev = getPluginHealth(internalName);
  const now = Date.now();

  if (status === 'crash') {
    const nextFails = (prev.fails || 0) + 1;
    if (nextFails >= 3) {
      const disabledHealth: PluginHealth = {
        status: 'disabled',
        detail: `Auto-disabled after 3 crashes (${detail})`,
        fails: nextFails,
        lastTested: now,
      };
      await setPluginHealth(internalName, disabledHealth);
      await disablePluginInStorage(internalName);
      clearPluginCache(internalName);
      emitAutoDisableToast(internalName, pluginName, detail);
      return disabledHealth;
    }

    const crashHealth: PluginHealth = {
      status: 'crash',
      detail,
      fails: nextFails,
      lastTested: now,
    };
    await setPluginHealth(internalName, crashHealth);
    return crashHealth;
  }

  const nextHealth: PluginHealth = {
    status,
    detail,
    fails: prev.fails || 0,
    lastTested: now,
  };
  await setPluginHealth(internalName, nextHealth);
  return nextHealth;
}

export async function recordProviderSuccess(
  internalName: string,
  itemCount?: number
): Promise<PluginHealth> {
  const prev = getPluginHealth(internalName);
  const nextHealth: PluginHealth = {
    status: 'ok',
    detail: typeof itemCount === 'number' ? `${itemCount} items` : prev.detail,
    fails: 0,
    lastTested: Date.now(),
    itemCount: typeof itemCount === 'number' ? itemCount : prev.itemCount,
  };
  await setPluginHealth(internalName, nextHealth);
  return nextHealth;
}

export function wrapProviderSafe(instance: Provider, meta?: Partial<RepoPlugin>): Provider {
  const internalName = instance.internalName || meta?.internalName || 'unknown';
  const name = instance.name || meta?.name || internalName;
  const lang = instance.lang || meta?.lang || 'en';
  const baseUrl = instance.baseUrl || '';

  return {
    internalName,
    name,
    lang,
    baseUrl,
    async home(page: number): Promise<MediaItem[]> {
      try {
        const res = await safeCall(() => Promise.resolve(instance.home(page)));
        const items = Array.isArray(res) ? sanitizeMediaItems(res, name) : [];
        await recordProviderSuccess(internalName, items.length);
        return items;
      } catch (err) {
        const classified = classifyPluginError(err, { fromMethod: true });
        await recordProviderFailure(internalName, name, classified.status, classified.detail);
        throw err instanceof Error ? err : new Error(classified.detail);
      }
    },
    async search(q: string, page: number): Promise<MediaItem[]> {
      try {
        const res = await safeCall(() => Promise.resolve(instance.search(q, page)));
        const items = Array.isArray(res) ? sanitizeMediaItems(res, name) : [];
        await recordProviderSuccess(internalName);
        return items;
      } catch (err) {
        const classified = classifyPluginError(err, { fromMethod: true });
        await recordProviderFailure(internalName, name, classified.status, classified.detail);
        throw err instanceof Error ? err : new Error(classified.detail);
      }
    },
    async details(url: string): Promise<{ title: string; plot?: string; episodes: MediaItem[] }> {
      try {
        const res = await safeCall(() => Promise.resolve(instance.details(url)));
        await recordProviderSuccess(internalName);
        return {
          title: sanitizeExternalText(res?.title).text || 'Untitled',
          plot: res?.plot ? sanitizeExternalText(res.plot).text : undefined,
          episodes: Array.isArray(res?.episodes) ? sanitizeMediaItems(res.episodes, name) : [],
        };
      } catch (err) {
        const classified = classifyPluginError(err, { fromMethod: true });
        await recordProviderFailure(internalName, name, classified.status, classified.detail);
        throw err instanceof Error ? err : new Error(classified.detail);
      }
    },
    async links(url: string): Promise<StreamLink[]> {
      try {
        const res = await safeCall(() => Promise.resolve(instance.links(url)));
        await recordProviderSuccess(internalName);
        return Array.isArray(res) ? sanitizeStreamLinks(res, name) : [];
      } catch (err) {
        const classified = classifyPluginError(err, { fromMethod: true });
        await recordProviderFailure(internalName, name, classified.status, classified.detail);
        throw err instanceof Error ? err : new Error(classified.detail);
      }
    },
  };
}

export async function loadPluginProvider(plugin: RepoPlugin): Promise<Provider> {
  // 1. Check built-in client-side providers first if matching internalName
  const builtin = BUILTIN_PROVIDERS.find((b) => b.internalName === plugin.internalName);
  if (builtin && plugin.url.startsWith('https://cdn.jsdelivr.net/gh/spidy-stream/builtin@')) {
    return wrapProviderSafe(builtin);
  }

  // 2. Gate on apiVersion <= API_VERSION, strict jsDelivr URL form, and URL safety
  validatePluginForLoad(plugin);
  const urlAudit = inspectUrlSafety(plugin.url, 'plugin');
  if (!urlAudit.safe) {
    await quarantineAndDisablePlugin(
      plugin.internalName,
      plugin.name,
      urlAudit.issue || 'Unsafe plugin URL'
    );
    throw new PluginFailureError(
      'disabled',
      `Security Shield blocked "${plugin.name}": ${urlAudit.issue}`
    );
  }

  const cacheKey = `${plugin.internalName}@${plugin.version}:${plugin.url}`;
  const cached = pluginInstanceCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  // Expose proxy helpers globally so remote ES module plugins can reuse configured proxies
  if (typeof globalThis !== 'undefined') {
    const g = globalThis as Record<string, unknown>;
    g.px = pxUrl;
    g.pxFetch = px;
    g.__SPIDY_PX__ = pxUrl;
  }

  // Fetch plugin JS source via proxy & statically scan BEFORE import()
  const sourceRes = await fetchWithProxy(plugin.url, { method: 'GET' });
  const sourceText = await sourceRes.text();
  const scan = scanRemotePluginSource(sourceText, plugin.name);
  if (!scan.safe) {
    await quarantineAndDisablePlugin(
      plugin.internalName,
      plugin.name,
      scan.findings.join('; ')
    );
    throw new PluginFailureError(
      'disabled',
      `Security Shield quarantined "${plugin.name}" due to unsafe code: ${scan.findings.join(', ')}`
    );
  }

  try {
    const url = plugin.url;
    const mod = await import(/* @vite-ignore */ url);
    const normalized = normalizeLoadedModule(mod, plugin);
    const safeInstance = wrapProviderSafe(normalized, plugin);
    pluginInstanceCache.set(cacheKey, safeInstance);
    return safeInstance;
  } catch (err) {
    const classified = classifyPluginError(err, { fromImport: true });
    throw new PluginFailureError(classified.status, classified.detail);
  }
}

export interface SafeLoadResult {
  provider: Provider | null;
  health: PluginHealth;
}

/**
 * Loads a plugin provider without ever throwing; classifies every failure mode and records health.
 */
export async function loadPluginProviderSafe(plugin: RepoPlugin): Promise<SafeLoadResult> {
  if (plugin.apiVersion > API_VERSION) {
    const detail = `v${plugin.apiVersion} > v${API_VERSION}`;
    const health: PluginHealth = {
      status: 'api_too_new',
      detail,
      fails: getPluginHealth(plugin.internalName).fails,
      lastTested: Date.now(),
    };
    await setPluginHealth(plugin.internalName, health);
    return { provider: null, health };
  }

  try {
    const provider = await loadPluginProvider(plugin);
    const prev = getPluginHealth(plugin.internalName);
    const health: PluginHealth =
      prev.status === 'ok'
        ? prev
        : {
            status: 'ok',
            detail: prev.detail,
            fails: 0,
            lastTested: prev.lastTested || Date.now(),
            itemCount: prev.itemCount,
          };
    if (prev.status === 'untested') {
      await setPluginHealth(plugin.internalName, health);
    }
    return { provider, health };
  } catch (err) {
    const classified = classifyPluginError(err, { fromImport: true });
    const health = await recordProviderFailure(
      plugin.internalName,
      plugin.name,
      classified.status,
      classified.detail
    );
    return { provider: null, health };
  }
}

/**
 * Tests an installed or repo plugin by running safeCall(() => home(1)).
 * Never throws; persists result in IndexedDB health map.
 */
export async function testPluginProvider(plugin: RepoPlugin): Promise<PluginHealth> {
  clearPluginCache(plugin.internalName);
  clearAutoDisableToastMemory(plugin.internalName);

  if (plugin.apiVersion > API_VERSION) {
    const health: PluginHealth = {
      status: 'api_too_new',
      detail: `v${plugin.apiVersion} > v${API_VERSION}`,
      fails: getPluginHealth(plugin.internalName).fails,
      lastTested: Date.now(),
    };
    await setPluginHealth(plugin.internalName, health);
    return health;
  }

  let provider: Provider;
  try {
    provider = await loadPluginProvider(plugin);
  } catch (err) {
    const classified = classifyPluginError(err, { fromImport: true });
    return recordProviderFailure(
      plugin.internalName,
      plugin.name,
      classified.status,
      classified.detail
    );
  }

  try {
    const items = await provider.home(1);
    return recordProviderSuccess(plugin.internalName, items.length);
  } catch (err) {
    const classified = classifyPluginError(err, { fromMethod: true });
    return getPluginHealth(plugin.internalName).status === 'disabled'
      ? getPluginHealth(plugin.internalName)
      : {
          status: classified.status,
          detail: classified.detail,
          fails: getPluginHealth(plugin.internalName).fails,
          lastTested: Date.now(),
        };
  }
}

export function clearPluginCache(internalName?: string): void {
  if (!internalName) {
    pluginInstanceCache.clear();
    return;
  }
  for (const key of Array.from(pluginInstanceCache.keys())) {
    if (key.startsWith(`${internalName}@`)) {
      pluginInstanceCache.delete(key);
    }
  }
}

export async function clearPluginHealthAndCache(internalName: string): Promise<void> {
  clearPluginCache(internalName);
  clearAutoDisableToastMemory(internalName);
  await clearPluginHealth(internalName);
}

export async function resolveEnabledProviders(
  installed: InstalledPlugin[]
): Promise<{
  providers: Provider[];
  skipped: Array<{ plugin: InstalledPlugin; health: PluginHealth }>;
  errors: Array<{ internalName: string; name: string; status: PluginStatus; error: string }>;
}> {
  const providers: Provider[] = [];
  const skipped: Array<{ plugin: InstalledPlugin; health: PluginHealth }> = [];
  const errors: Array<{
    internalName: string;
    name: string;
    status: PluginStatus;
    error: string;
  }> = [];

  for (const plugin of installed) {
    if (plugin.apiVersion > API_VERSION) {
      const health: PluginHealth = {
        status: 'api_too_new',
        detail: `v${plugin.apiVersion} > v${API_VERSION}`,
        fails: getPluginHealth(plugin.internalName).fails,
        lastTested: getPluginHealth(plugin.internalName).lastTested,
      };
      await setPluginHealth(plugin.internalName, health);
      skipped.push({ plugin, health });
      continue;
    }

    const cachedHealth = getPluginHealth(plugin.internalName);
    if (!plugin.enabled || cachedHealth.status === 'disabled') {
      const health: PluginHealth = {
        status: 'disabled',
        detail: cachedHealth.detail || 'Manually disabled',
        fails: cachedHealth.fails,
        lastTested: cachedHealth.lastTested,
      };
      if (cachedHealth.status !== 'disabled') {
        await setPluginHealth(plugin.internalName, health);
      }
      skipped.push({ plugin, health });
      continue;
    }

    const res = await loadPluginProviderSafe(plugin);
    if (res.provider) {
      providers.push(res.provider);
    } else {
      errors.push({
        internalName: plugin.internalName,
        name: plugin.name,
        status: res.health.status,
        error: res.health.detail || 'Failed to load plugin',
      });
    }
  }

  return { providers, skipped, errors };
}
