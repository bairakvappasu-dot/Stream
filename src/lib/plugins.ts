import { fetchWithProxy, px } from '@/lib/proxy';
import { BUILTIN_PROVIDERS } from '@/lib/builtinProviders';
import {
  inspectUrlSafety,
  quarantineAndDisablePlugin,
  sanitizeExternalText,
  sanitizeMediaItems,
  sanitizeStreamLinks,
  scanRemotePluginSource,
} from '@/lib/securityGuard';
import type {
  InstalledPlugin,
  MediaItem,
  Provider,
  RepoPlugin,
  StreamLink,
} from '@/lib/types';

const JSDELIVR_GH_REGEX =
  /^https:\/\/cdn\.jsdelivr\.net\/gh\/[^/\s]+\/[^/@\s]+@[^/\s]+\/.+\.m?js(?:\?.*)?$/i;

const pluginInstanceCache = new Map<string, Provider>();

export function isValidJsDelivrPluginUrl(url: string): boolean {
  return JSDELIVR_GH_REGEX.test(url.trim());
}

export function validatePluginForLoad(plugin: Pick<RepoPlugin, 'name' | 'url' | 'apiVersion'>): void {
  if (plugin.apiVersion > 1) {
    throw new Error(
      `Plugin "${plugin.name}" targets apiVersion ${plugin.apiVersion}, but this client supports apiVersion <= 1.`
    );
  }
  const cleanUrl = plugin.url.trim();
  if (cleanUrl.includes('raw.githubusercontent.com')) {
    throw new Error(
      `GitHub raw URLs send text/plain and break ES module import(). Use jsDelivr format: https://cdn.jsdelivr.net/gh/<user>/<repo>@<branch>/<file>.js`
    );
  }
  if (!isValidJsDelivrPluginUrl(cleanUrl)) {
    throw new Error(
      `Invalid plugin URL "${cleanUrl}". Plugin URLs MUST be jsDelivr form: https://cdn.jsdelivr.net/gh/<user>/<repo>@<branch>/<file>.js`
    );
  }
}

export async function loadPluginProvider(plugin: RepoPlugin): Promise<Provider> {
  // 1. Check built-in client-side providers first if matching internalName
  const builtin = BUILTIN_PROVIDERS.find((b) => b.internalName === plugin.internalName);
  if (builtin && plugin.url.startsWith('https://cdn.jsdelivr.net/gh/spidy-stream/builtin@')) {
    return wrapProviderSafe(builtin);
  }

  // 2. Gate on apiVersion <= 1, strict jsDelivr URL form, and URL safety
  validatePluginForLoad(plugin);
  const urlAudit = inspectUrlSafety(plugin.url, 'plugin');
  if (!urlAudit.safe) {
    await quarantineAndDisablePlugin(plugin.internalName, plugin.name, urlAudit.issue || 'Unsafe plugin URL');
    throw new Error(`Security Shield blocked "${plugin.name}": ${urlAudit.issue}`);
  }

  const cacheKey = `${plugin.internalName}@${plugin.version}:${plugin.url}`;
  const cached = pluginInstanceCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  // Expose px() globally so remote ES module plugins can reuse the user's configured proxy
  if (typeof globalThis !== 'undefined') {
    const g = globalThis as Record<string, unknown>;
    g.px = px;
    g.__SPIDY_PX__ = px;
  }

  // Fetch plugin JS source via px() and statically scan for malware/XSS/miner patterns BEFORE import()
  const sourceRes = await fetchWithProxy(plugin.url, { method: 'GET' });
  const sourceText = await sourceRes.text();
  const scan = scanRemotePluginSource(sourceText, plugin.name);
  if (!scan.safe) {
    await quarantineAndDisablePlugin(plugin.internalName, plugin.name, scan.findings.join('; '));
    throw new Error(
      `Security Shield quarantined "${plugin.name}" due to unsafe code: ${scan.findings.join(', ')}`
    );
  }

  try {
    const url = plugin.url;
    const mod = (await import(/* @vite-ignore */ url)) as {
      default?: new () => Provider;
      [key: string]: unknown;
    };
    const PluginCtor =
      mod?.default ||
      (plugin.className && typeof mod?.[plugin.className] === 'function'
        ? (mod[plugin.className] as new () => Provider)
        : undefined);

    if (typeof PluginCtor !== 'function') {
      throw new Error(
        `Plugin "${plugin.name}" does not export a default class (or "${plugin.className}").`
      );
    }

    const rawInstance = new PluginCtor();
    const safeInstance = wrapProviderSafe(rawInstance, plugin);
    pluginInstanceCache.set(cacheKey, safeInstance);
    return safeInstance;
  } catch (err) {
    throw new Error(
      `Failed to load plugin "${plugin.name}": ${err instanceof Error ? err.message : String(err)}`
    );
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
        const res = await instance.home(page);
        return Array.isArray(res) ? sanitizeMediaItems(res, name) : [];
      } catch (err) {
        throw err instanceof Error ? err : new Error(String(err));
      }
    },
    async search(q: string, page: number): Promise<MediaItem[]> {
      try {
        const res = await instance.search(q, page);
        return Array.isArray(res) ? sanitizeMediaItems(res, name) : [];
      } catch (err) {
        throw err instanceof Error ? err : new Error(String(err));
      }
    },
    async details(url: string): Promise<{ title: string; plot?: string; episodes: MediaItem[] }> {
      try {
        const res = await instance.details(url);
        return {
          title: sanitizeExternalText(res?.title).text || 'Untitled',
          plot: res?.plot ? sanitizeExternalText(res.plot).text : undefined,
          episodes: Array.isArray(res?.episodes) ? sanitizeMediaItems(res.episodes, name) : [],
        };
      } catch (err) {
        throw err instanceof Error ? err : new Error(String(err));
      }
    },
    async links(url: string): Promise<StreamLink[]> {
      try {
        const res = await instance.links(url);
        return Array.isArray(res) ? sanitizeStreamLinks(res, name) : [];
      } catch (err) {
        throw err instanceof Error ? err : new Error(String(err));
      }
    },
  };
}

export async function resolveEnabledProviders(
  installed: InstalledPlugin[]
): Promise<{
  providers: Provider[];
  errors: Array<{ internalName: string; name: string; error: string }>;
}> {
  const enabledList = installed.filter((p) => p.enabled && p.apiVersion <= 1);
  const providers: Provider[] = [];
  const errors: Array<{ internalName: string; name: string; error: string }> = [];

  for (const plugin of enabledList) {
    try {
      const p = await loadPluginProvider(plugin);
      providers.push(p);
    } catch (err) {
      errors.push({
        internalName: plugin.internalName,
        name: plugin.name,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { providers, errors };
}
