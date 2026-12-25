import { get, set } from 'idb-keyval';
import { DEFAULT_PROXY_URL, fetchJsonWithProxy, setProxyBase } from '@/lib/proxy';
import {
  inspectUrlSafety,
  releaseQuarantinedPlugin,
  sanitizeExternalText,
} from '@/lib/securityGuard';
import {
  DEFAULT_APP_SETTINGS,
  normalizeAppSettings,
  type AppSettings,
} from '@/lib/playerPreferences';
import { clearPluginHealth, setPluginHealth } from '@/lib/health';
import type {
  HistoryEntry,
  InstalledPlugin,
  MediaItem,
  Repo,
  RepoPlugin,
  StoredRepo,
  WatchlistEntry,
} from '@/lib/types';

const KEYS = {
  REPOS: 'spidy_repos_v1',
  PLUGINS: 'spidy_installed_plugins_v1',
  WATCHLIST: 'spidy_watchlist_v1',
  HISTORY: 'spidy_history_v1',
  PROXY_URL: 'spidy_proxy_url_v1',
  ACTIVE_PROVIDER: 'spidy_active_provider_v1',
  APP_SETTINGS: 'spidy_app_settings_v1',
} as const;

const homeMemoryCache = new Map<string, { rows: Array<{ page: number; items: MediaItem[]; error?: string }>; cachedAt: number }>();
const detailsMemoryCache = new Map<string, { title: string; plot?: string; episodes: MediaItem[]; cachedAt: number }>();

export function getCachedHomeRows(providerId: string) {
  const hit = homeMemoryCache.get(providerId);
  if (!hit) return null;
  if (Date.now() - hit.cachedAt > 5 * 60_000) {
    homeMemoryCache.delete(providerId);
    return null;
  }
  return hit.rows;
}

export function setCachedHomeRows(
  providerId: string,
  rows: Array<{ page: number; items: MediaItem[]; error?: string }>
) {
  homeMemoryCache.set(providerId, { rows, cachedAt: Date.now() });
}

export function getCachedDetails(key: string) {
  const hit = detailsMemoryCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.cachedAt > 5 * 60_000) {
    detailsMemoryCache.delete(key);
    return null;
  }
  return { title: hit.title, plot: hit.plot, episodes: hit.episodes };
}

export function setCachedDetails(
  key: string,
  value: { title: string; plot?: string; episodes: MediaItem[] }
) {
  detailsMemoryCache.set(key, { ...value, cachedAt: Date.now() });
}

export function clearContentCache(): void {
  homeMemoryCache.clear();
  detailsMemoryCache.clear();
}

export async function loadAppSettings(): Promise<AppSettings> {
  const raw = await get<unknown>(KEYS.APP_SETTINGS);
  return normalizeAppSettings(raw);
}

export async function saveAppSettings(next: Partial<AppSettings>): Promise<AppSettings> {
  const current = await loadAppSettings();
  const merged = normalizeAppSettings({ ...current, ...next });
  await set(KEYS.APP_SETTINGS, merged);
  return merged;
}

export async function resetAppSettings(): Promise<AppSettings> {
  const defaults = { ...DEFAULT_APP_SETTINGS };
  await set(KEYS.APP_SETTINGS, defaults);
  return defaults;
}

export async function loadProxyUrl(): Promise<string> {
  const stored = await get<string>(KEYS.PROXY_URL);
  const val = typeof stored === 'string' && stored.trim() ? stored.trim() : DEFAULT_PROXY_URL;
  setProxyBase(val);
  return val;
}

export async function saveProxyUrl(nextUrl: string): Promise<string> {
  const clean = nextUrl.trim() || DEFAULT_PROXY_URL;
  setProxyBase(clean);
  await set(KEYS.PROXY_URL, clean);
  return clean;
}

export async function getActiveProviderId(): Promise<string | null> {
  const val = await get<string>(KEYS.ACTIVE_PROVIDER);
  return typeof val === 'string' && val.trim() ? val : null;
}

export async function setActiveProviderId(internalName: string): Promise<void> {
  await set(KEYS.ACTIVE_PROVIDER, internalName);
}

export async function getRepos(): Promise<StoredRepo[]> {
  const repos = await get<StoredRepo[]>(KEYS.REPOS);
  return Array.isArray(repos) ? repos : [];
}

function normalizeRepoInputUrl(rawUrl: string): URL {
  let clean = rawUrl.trim();
  if (clean && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(clean)) {
    clean = `https://${clean}`;
  }
  // Convert github.com/user/repo/blob/branch/path -> raw.githubusercontent.com/user/repo/branch/path
  const ghBlobMatch = clean.match(
    /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/i
  );
  if (ghBlobMatch) {
    const [, user, repo, branch, filePath] = ghBlobMatch;
    clean = `https://raw.githubusercontent.com/${user}/${repo}/${branch}/${filePath}`;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(clean);
  } catch {
    throw new Error('Invalid repository URL.');
  }
  if (parsedUrl.protocol !== 'https:') {
    throw new Error('Repository URL must use HTTPS (https://...).');
  }
  return parsedUrl;
}

function normalizePluginEntry(entry: unknown, idx: number, sourceUrl: string): RepoPlugin {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    throw new Error(`Invalid plugin at index ${idx}: expected object.`);
  }
  const p = entry as Record<string, unknown>;
  const rawName =
    typeof p.name === 'string' && p.name.trim()
      ? p.name.trim()
      : typeof p.internalName === 'string' && p.internalName.trim()
        ? p.internalName.trim()
        : '';
  if (!rawName) {
    throw new Error(`Invalid plugin at index ${idx}: missing "name" or "internalName".`);
  }

  const internalName =
    typeof p.internalName === 'string' && p.internalName.trim()
      ? p.internalName.trim()
      : rawName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `plugin-${idx}`;

  if (typeof p.url !== 'string' || !p.url.trim()) {
    throw new Error(`Invalid plugin "${internalName}": missing "url".`);
  }

  let resolvedUrl = p.url.trim();
  if (!/^https?:\/\//i.test(resolvedUrl)) {
    try {
      resolvedUrl = new URL(resolvedUrl, sourceUrl).toString();
    } catch {
      // leave as-is for explicit validation error in Settings
    }
  }

  const className =
    typeof p.className === 'string' && p.className.trim() ? p.className.trim() : 'default';

  const parsedVersion = Number(p.version);
  const version = Number.isFinite(parsedVersion) && parsedVersion > 0 ? parsedVersion : 1;

  const parsedApiVersion = Number(p.apiVersion);
  const apiVersion = Number.isFinite(parsedApiVersion) ? parsedApiVersion : 1;

  const lang =
    typeof p.lang === 'string' && p.lang.trim()
      ? p.lang.trim()
      : typeof p.language === 'string' && p.language.trim()
        ? p.language.trim()
        : 'en';

  return {
    internalName,
    name: rawName,
    url: resolvedUrl,
    className,
    version,
    apiVersion,
    lang,
  };
}

async function resolveRepoPayload(
  raw: unknown,
  sourceUrl: string,
  onProgress?: (msg: string) => void
): Promise<Repo> {
  const dedupePlugins = (list: RepoPlugin[]): RepoPlugin[] => {
    const seen = new Set<string>();
    const out: RepoPlugin[] = [];
    for (const p of list) {
      if (!seen.has(p.internalName)) {
        seen.add(p.internalName);
        out.push(p);
      }
    }
    return out;
  };

  // Case 1: Direct array of plugins (e.g. plugins.json)
  if (Array.isArray(raw)) {
    const plugins = dedupePlugins(raw.map((entry, idx) => normalizePluginEntry(entry, idx, sourceUrl)));
    const hostName = (() => {
      try {
        return new URL(sourceUrl).hostname;
      } catch {
        return 'Imported Repo';
      }
    })();
    return {
      name: `Plugin List (${hostName})`,
      manifestVersion: 1,
      plugins,
    };
  }

  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid repo JSON: root must be a JSON object or array.');
  }

  const obj = raw as Record<string, unknown>;
  const repoName =
    typeof obj.name === 'string' && obj.name.trim()
      ? obj.name.trim()
      : 'Custom Extension Repo';

  const parsedManifest = Number(obj.manifestVersion);
  const manifestVersion =
    Number.isFinite(parsedManifest) && parsedManifest > 0 ? parsedManifest : 1;

  // Case 2: Standard { plugins: [...] }
  if (Array.isArray(obj.plugins)) {
    return {
      name: repoName,
      description: typeof obj.description === 'string' ? obj.description.trim() : undefined,
      manifestVersion,
      plugins: dedupePlugins(
        obj.plugins.map((entry, idx) => normalizePluginEntry(entry, idx, sourceUrl))
      ),
    };
  }

  // Case 3: CloudStream { pluginLists: ["https://.../plugins.json"] }
  if (Array.isArray(obj.pluginLists) && obj.pluginLists.length > 0) {
    const listUrls = obj.pluginLists
      .filter((u): u is string => typeof u === 'string' && u.trim().startsWith('https://'))
      .map((u) => u.trim())
      .slice(0, 8);
    if (listUrls.length === 0) {
      throw new Error('Invalid repo JSON: "pluginLists" contains no valid HTTPS URLs.');
    }

    const allPlugins: RepoPlugin[] = [];
    let completed = 0;
    let succeededLists = 0;
    const batchSize = 3;

    for (let i = 0; i < listUrls.length; i += batchSize) {
      const batch = listUrls.slice(i, i + batchSize);
      onProgress?.(`Loading plugin lists (${Math.min(i + batch.length, listUrls.length)}/${listUrls.length})...`);
      const results = await Promise.allSettled(
        batch.map((cleanListUrl) =>
          fetchJsonWithProxy<unknown>(cleanListUrl, { timeoutMs: 5500 }).then((json) => ({
            cleanListUrl,
            json,
          }))
        )
      );

      for (const res of results) {
        completed++;
        if (res.status !== 'fulfilled') continue;
        succeededLists++;
        const { cleanListUrl, json: listJson } = res.value;
        if (Array.isArray(listJson)) {
          listJson.forEach((entry, idx) => {
            try {
              allPlugins.push(normalizePluginEntry(entry, idx, cleanListUrl));
            } catch {
              // skip malformed single plugin entry
            }
          });
        } else if (
          listJson &&
          typeof listJson === 'object' &&
          Array.isArray((listJson as Record<string, unknown>).plugins)
        ) {
          ((listJson as Record<string, unknown>).plugins as unknown[]).forEach((entry, idx) => {
            try {
              allPlugins.push(normalizePluginEntry(entry, idx, cleanListUrl));
            } catch {
              // skip malformed single plugin entry
            }
          });
        }
      }
      // Yield to browser paint loop between batches
      await new Promise((r) => setTimeout(r, 0));
    }

    if (succeededLists === 0 && completed > 0) {
      throw new Error('Could not load any plugin list URLs from this repository. Try switching proxy in Diagnostics.');
    }

    return {
      name: repoName,
      description: typeof obj.description === 'string' ? obj.description.trim() : undefined,
      manifestVersion,
      plugins: dedupePlugins(allPlugins),
    };
  }

  throw new Error(
    'Invalid repo JSON: expected "plugins" array or CloudStream "pluginLists" array.'
  );
}

export async function addRepoByUrl(
  rawUrl: string,
  onProgress?: (msg: string) => void
): Promise<StoredRepo> {
  const parsedUrl = normalizeRepoInputUrl(rawUrl);
  const urlSafety = inspectUrlSafety(parsedUrl.toString(), 'repo');
  if (!urlSafety.safe) {
    throw new Error(`Security Shield blocked repository: ${urlSafety.issue}`);
  }
  onProgress?.('Fetching repository manifest...');
  const rawJson = await fetchJsonWithProxy<unknown>(urlSafety.cleanUrl, { timeoutMs: 6000 });
  const validated = await resolveRepoPayload(rawJson, urlSafety.cleanUrl, onProgress);

  onProgress?.(`Saving ${validated.plugins.length} plugins...`);
  const storedRepo: StoredRepo = {
    ...validated,
    name: sanitizeExternalText(validated.name).text || 'Custom Extension Repo',
    description: validated.description
      ? sanitizeExternalText(validated.description).text
      : undefined,
    plugins: validated.plugins.map((p) => ({
      ...p,
      name: sanitizeExternalText(p.name).text || p.internalName,
    })),
    url: urlSafety.cleanUrl,
    addedAt: Date.now(),
  };

  const current = await getRepos();
  const next = [storedRepo, ...current.filter((r) => r.url !== storedRepo.url)];
  await set(KEYS.REPOS, next);
  return storedRepo;
}

export async function removeRepoByUrl(repoUrl: string): Promise<StoredRepo[]> {
  const current = await getRepos();
  const next = current.filter((r) => r.url !== repoUrl);
  await set(KEYS.REPOS, next);
  return next;
}

export async function getInstalledPlugins(): Promise<InstalledPlugin[]> {
  const list = await get<InstalledPlugin[]>(KEYS.PLUGINS);
  return Array.isArray(list) ? list : [];
}

export async function seedDefaultPluginsIfNeeded(_defaults: RepoPlugin[]): Promise<InstalledPlugin[]> {
  const existing = await get<InstalledPlugin[]>(KEYS.PLUGINS);
  if (Array.isArray(existing)) {
    const userOnly = existing.filter(
      (p) => !p.builtIn && p.repoUrl !== 'builtin://spidy-stream'
    );
    if (userOnly.length !== existing.length) {
      await set(KEYS.PLUGINS, userOnly);
    }
    return userOnly;
  }
  await set(KEYS.PLUGINS, []);
  return [];
}

export async function installPlugin(
  plugin: RepoPlugin,
  repoUrl: string,
  builtIn = false
): Promise<InstalledPlugin[]> {
  const current = await getInstalledPlugins();
  const entry: InstalledPlugin = {
    ...plugin,
    repoUrl,
    enabled: plugin.apiVersion <= 1,
    installedAt: Date.now(),
    builtIn,
  };
  const idx = current.findIndex((p) => p.internalName === plugin.internalName);
  const next =
    idx >= 0
      ? current.map((p, i) => (i === idx ? { ...entry, enabled: p.enabled } : p))
      : [...current, entry];
  await set(KEYS.PLUGINS, next);
  await clearPluginHealth(plugin.internalName);
  return next;
}

export async function uninstallPlugin(internalName: string): Promise<InstalledPlugin[]> {
  const current = await getInstalledPlugins();
  const next = current.filter((p) => p.internalName !== internalName);
  await set(KEYS.PLUGINS, next);
  await clearPluginHealth(internalName);
  return next;
}

export async function setPluginEnabled(
  internalName: string,
  enabled: boolean
): Promise<InstalledPlugin[]> {
  if (enabled) {
    await releaseQuarantinedPlugin(internalName);
    await setPluginHealth(internalName, { status: 'untested', fails: 0 });
  } else {
    await setPluginHealth(internalName, {
      status: 'disabled',
      detail: 'Manually disabled',
      fails: 0,
    });
  }
  const current = await getInstalledPlugins();
  const next = current.map((p) =>
    p.internalName === internalName ? { ...p, enabled: p.apiVersion <= 1 ? enabled : false } : p
  );
  await set(KEYS.PLUGINS, next);
  return next;
}

export async function getWatchlist(): Promise<WatchlistEntry[]> {
  const list = await get<WatchlistEntry[]>(KEYS.WATCHLIST);
  return Array.isArray(list) ? list : [];
}

export async function toggleWatchlistItem(
  item: MediaItem,
  providerInternalName: string
): Promise<{ added: boolean; list: WatchlistEntry[] }> {
  const current = await getWatchlist();
  const exists = current.some((w) => w.url === item.url);
  const next = exists
    ? current.filter((w) => w.url !== item.url)
    : [
        {
          ...item,
          providerInternalName,
          addedAt: Date.now(),
        },
        ...current,
      ];
  await set(KEYS.WATCHLIST, next);
  return { added: !exists, list: next };
}

export async function getHistory(): Promise<HistoryEntry[]> {
  const list = await get<HistoryEntry[]>(KEYS.HISTORY);
  return Array.isArray(list) ? list.sort((a, b) => b.updatedAt - a.updatedAt) : [];
}

export async function getHistoryEntry(url: string): Promise<HistoryEntry | undefined> {
  const list = await getHistory();
  return list.find((h) => h.url === url);
}

export async function saveHistoryEntry(entry: HistoryEntry): Promise<HistoryEntry[]> {
  const current = await getHistory();
  const next = [entry, ...current.filter((h) => h.url !== entry.url)].slice(0, 100);
  await set(KEYS.HISTORY, next);
  return next;
}

export async function clearHistory(): Promise<void> {
  await set(KEYS.HISTORY, []);
}

export async function clearWatchlist(): Promise<void> {
  await set(KEYS.WATCHLIST, []);
}

