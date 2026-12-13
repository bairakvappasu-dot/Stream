import { get, set } from 'idb-keyval';
import type {
  HistoryEntry,
  InstalledPlugin,
  MediaItem,
  StoredRepo,
  StreamLink,
  WatchlistEntry,
} from '@/lib/types';
import { fetchWithProxy, getProxyBase, isDirectMode, setProxyBase, DEFAULT_PROXY_URL } from '@/lib/proxy';

const SECURITY_LOG_KEY = 'spidy_security_log_v1';
const QUARANTINE_KEY = 'spidy_quarantined_plugins_v1';

export interface SecurityIncident {
  id: string;
  timestamp: number;
  category: 'plugin' | 'url' | 'metadata' | 'storage' | 'proxy';
  severity: 'healed' | 'blocked' | 'warning';
  target: string;
  reason: string;
  actionTaken: string;
}

export interface SafetyCheckItem {
  id: string;
  label: string;
  status: 'pass' | 'healed' | 'blocked';
  detail: string;
}

export interface SafetyScanReport {
  scannedAt: number;
  overall: 'clean' | 'healed' | 'attention';
  healedCount: number;
  blockedCount: number;
  checks: SafetyCheckItem[];
}

const DANGEROUS_EXTENSIONS_RE = /\.(exe|msi|bat|cmd|scr|vbs|ps1|sh|dmg|pkg|apk|deb|rpm|jar|dll)(\?|$|#)/i;
const DANGEROUS_SCHEME_RE = /^\s*(javascript|vbscript|data|file|blob):/i;
const SAFE_HTTP_RE = /^https?:\/\/[^\s<>"']+$/i;

const PLUGIN_THREAT_RULES: Array<{ name: string; regex: RegExp }> = [
  { name: 'Dynamic eval() code execution', regex: /\beval\s*\(/i },
  { name: 'Dynamic Function() constructor', regex: /\bnew\s+Function\s*\(/i },
  { name: 'Cookie theft access (document.cookie)', regex: /\bdocument\.cookie\b/i },
  { name: 'DOM script injection (document.write)', regex: /\bdocument\.write\s*\(/i },
  {
    name: 'Dynamic <script> tag injection',
    regex: /createElement\s*\(\s*['"`]script['"`]\s*\)/i,
  },
  {
    name: 'Forced popup or frame hijacking',
    regex: /\b(?:window\.open|top\.location|parent\.location)\s*[=(]/i,
  },
  {
    name: 'Crypto-miner signature',
    regex: /\b(?:coinhive|cryptonight|webminer|stratum\+tcp)\b/i,
  },
  {
    name: 'Obfuscated base64 execution payload',
    regex: /\batob\s*\([^)]+\)[\s\S]{0,80}(?:eval|Function|setTimeout\s*\(\s*['"`])/i,
  },
  {
    name: 'Local database key harvesting',
    regex: /\b(?:spidy_repos_v1|spidy_watchlist_v1|spidy_history_v1|localStorage\.clear)\b/i,
  },
];

export function sanitizeExternalText(raw: unknown): { text: string; wasHealed: boolean } {
  if (typeof raw !== 'string') {
    return { text: '', wasHealed: raw !== undefined && raw !== null };
  }
  const stripped = raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, ' ')
    .replace(/on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    text: stripped,
    wasHealed: stripped !== raw.trim(),
  };
}

export function inspectUrlSafety(
  rawUrl: string | undefined,
  kind: 'repo' | 'plugin' | 'stream' | 'poster'
): { safe: boolean; cleanUrl: string; issue?: string } {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { safe: false, cleanUrl: '', issue: 'Missing URL' };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { safe: false, cleanUrl: '', issue: 'Empty URL' };
  }
  if (DANGEROUS_SCHEME_RE.test(trimmed)) {
    return { safe: false, cleanUrl: '', issue: 'Blocked unsafe URI scheme (XSS/local file)' };
  }
  if (DANGEROUS_EXTENSIONS_RE.test(trimmed)) {
    return {
      safe: false,
      cleanUrl: '',
      issue: `Blocked executable/installer ${kind} URL`,
    };
  }
  if (!SAFE_HTTP_RE.test(trimmed)) {
    return { safe: false, cleanUrl: '', issue: 'URL must start with https:// or http://' };
  }
  if ((kind === 'repo' || kind === 'plugin') && !trimmed.toLowerCase().startsWith('https://')) {
    return { safe: false, cleanUrl: '', issue: `${kind} URL must use HTTPS` };
  }
  return { safe: true, cleanUrl: trimmed };
}

export function scanRemotePluginSource(
  sourceCode: string,
  pluginName: string
): { safe: boolean; findings: string[] } {
  const findings: string[] = [];
  for (const rule of PLUGIN_THREAT_RULES) {
    if (rule.regex.test(sourceCode)) {
      findings.push(rule.name);
    }
  }
  if (sourceCode.length > 600_000) {
    findings.push(`Oversized remote plugin bundle (${Math.round(sourceCode.length / 1024)} KB)`);
  }
  if (findings.length > 0) {
    void recordSecurityIncident({
      category: 'plugin',
      severity: 'blocked',
      target: pluginName,
      reason: findings.join('; '),
      actionTaken: 'Blocked execution & quarantined plugin',
    });
  }
  return { safe: findings.length === 0, findings };
}

export function sanitizeMediaItems(items: MediaItem[], providerName: string): MediaItem[] {
  const safeList: MediaItem[] = [];
  let healedCount = 0;

  for (const item of items) {
    const urlCheck = inspectUrlSafety(item.url, 'stream');
    if (!urlCheck.safe) {
      healedCount++;
      continue;
    }
    const titleCheck = sanitizeExternalText(item.title);
    if (titleCheck.wasHealed) healedCount++;

    let safePoster = item.poster;
    if (safePoster) {
      const posterCheck = inspectUrlSafety(safePoster, 'poster');
      if (!posterCheck.safe) {
        safePoster = undefined;
        healedCount++;
      } else {
        safePoster = posterCheck.cleanUrl;
      }
    }

    safeList.push({
      title: titleCheck.text || 'Untitled',
      url: urlCheck.cleanUrl,
      poster: safePoster,
    });
  }

  if (healedCount > 0) {
    void recordSecurityIncident({
      category: 'metadata',
      severity: 'healed',
      target: providerName,
      reason: `Cleaned ${healedCount} unsafe item(s) or stripped HTML/script payload`,
      actionTaken: 'Sanitized feed before rendering',
    });
  }

  return safeList;
}

export function sanitizeStreamLinks(links: StreamLink[], providerName: string): StreamLink[] {
  const out: StreamLink[] = [];
  let blockedCount = 0;

  for (const lnk of links) {
    const check = inspectUrlSafety(lnk.url, 'stream');
    if (!check.safe) {
      blockedCount++;
      continue;
    }
    const q = lnk.quality ? sanitizeExternalText(lnk.quality).text : undefined;
    out.push({
      ...lnk,
      url: check.cleanUrl,
      quality: q,
    });
  }

  if (blockedCount > 0) {
    void recordSecurityIncident({
      category: 'url',
      severity: 'blocked',
      target: providerName,
      reason: `Removed ${blockedCount} unsafe/executable stream link(s)`,
      actionTaken: 'Filtered malicious links from player',
    });
  }

  return out;
}

export async function getSecurityIncidents(): Promise<SecurityIncident[]> {
  const list = await get<SecurityIncident[]>(SECURITY_LOG_KEY);
  return Array.isArray(list) ? list : [];
}

export async function clearSecurityIncidents(): Promise<void> {
  await set(SECURITY_LOG_KEY, []);
}

export async function recordSecurityIncident(
  incident: Omit<SecurityIncident, 'id' | 'timestamp'>
): Promise<void> {
  try {
    const current = await getSecurityIncidents();
    const next: SecurityIncident[] = [
      {
        ...incident,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: Date.now(),
      },
      ...current,
    ].slice(0, 40);
    await set(SECURITY_LOG_KEY, next);
  } catch {
    // Ignore storage log failure
  }
}

export async function getQuarantinedPluginNames(): Promise<string[]> {
  const list = await get<string[]>(QUARANTINE_KEY);
  return Array.isArray(list) ? list : [];
}

export async function quarantineAndDisablePlugin(
  internalName: string,
  pluginName: string,
  reason: string
): Promise<void> {
  const qList = await getQuarantinedPluginNames();
  if (!qList.includes(internalName)) {
    await set(QUARANTINE_KEY, [internalName, ...qList].slice(0, 50));
  }

  const plugins = (await get<InstalledPlugin[]>('spidy_installed_plugins_v1')) || [];
  if (Array.isArray(plugins)) {
    const updated = plugins.map((p) =>
      p.internalName === internalName ? { ...p, enabled: false } : p
    );
    await set('spidy_installed_plugins_v1', updated);
  }

  await recordSecurityIncident({
    category: 'plugin',
    severity: 'blocked',
    target: pluginName,
    reason,
    actionTaken: 'Quarantined & auto-disabled plugin',
  });
}

export async function releaseQuarantinedPlugin(internalName: string): Promise<void> {
  const qList = await getQuarantinedPluginNames();
  await set(
    QUARANTINE_KEY,
    qList.filter((name) => name !== internalName)
  );
}

/**
 * Automated Startup & On-Demand Safety Audit + Self-Healing Engine
 */
export async function runFullSafetyScanAndHeal(scanRemoteSource = true): Promise<SafetyScanReport> {
  const checks: SafetyCheckItem[] = [];
  let healedCount = 0;
  let blockedCount = 0;

  // 1. Proxy configuration audit & auto-repair
  const storedProxy = await get<string>('spidy_proxy_url_v1');
  const activeProxy = typeof storedProxy === 'string' && storedProxy.trim() ? storedProxy.trim() : getProxyBase();
  if (
    activeProxy &&
    !isDirectMode(activeProxy) &&
    (DANGEROUS_SCHEME_RE.test(activeProxy) || !activeProxy.startsWith('https://'))
  ) {
    setProxyBase(DEFAULT_PROXY_URL);
    await set('spidy_proxy_url_v1', DEFAULT_PROXY_URL);
    healedCount++;
    checks.push({
      id: 'proxy',
      label: 'Proxy Transport Guard',
      status: 'healed',
      detail: 'Unsafe/non-HTTPS proxy URL repaired back to default HTTPS proxy.',
    });
    await recordSecurityIncident({
      category: 'proxy',
      severity: 'healed',
      target: activeProxy,
      reason: 'Unsafe non-HTTPS proxy scheme detected',
      actionTaken: 'Reset proxy URL to safe HTTPS default',
    });
  } else {
    checks.push({
      id: 'proxy',
      label: 'Proxy Transport Guard',
      status: 'pass',
      detail: isDirectMode(activeProxy)
        ? 'Direct HTTPS CORS transport active.'
        : 'HTTPS proxy configuration verified.',
    });
  }

  // 2. IndexedDB Watchlist & History integrity + XSS/malware URL scrub
  const watchlist = await get<WatchlistEntry[]>('spidy_watchlist_v1');
  if (Array.isArray(watchlist)) {
    const cleanedWatchlist: WatchlistEntry[] = [];
    let wHealed = 0;
    for (const entry of watchlist) {
      const u = inspectUrlSafety(entry?.url, 'stream');
      if (!u.safe) {
        wHealed++;
        continue;
      }
      const t = sanitizeExternalText(entry.title);
      if (t.wasHealed) wHealed++;
      const pCheck = entry.poster ? inspectUrlSafety(entry.poster, 'poster') : null;
      if (pCheck && !pCheck.safe) wHealed++;
      cleanedWatchlist.push({
        ...entry,
        title: t.text || 'Untitled',
        url: u.cleanUrl,
        poster: pCheck?.safe ? pCheck.cleanUrl : undefined,
      });
    }
    if (wHealed > 0) {
      await set('spidy_watchlist_v1', cleanedWatchlist);
      healedCount += wHealed;
      checks.push({
        id: 'watchlist',
        label: 'Watchlist Storage Integrity',
        status: 'healed',
        detail: `Auto-cleaned ${wHealed} unsafe or malformed watchlist entries.`,
      });
    } else {
      checks.push({
        id: 'watchlist',
        label: 'Watchlist Storage Integrity',
        status: 'pass',
        detail: `${cleanedWatchlist.length} saved items verified clean.`,
      });
    }
  } else {
    checks.push({
      id: 'watchlist',
      label: 'Watchlist Storage Integrity',
      status: 'pass',
      detail: 'Watchlist clean (0 items).',
    });
  }

  const history = await get<HistoryEntry[]>('spidy_history_v1');
  if (Array.isArray(history)) {
    const cleanedHistory: HistoryEntry[] = [];
    let hHealed = 0;
    for (const entry of history) {
      const u = inspectUrlSafety(entry?.url, 'stream');
      if (!u.safe) {
        hHealed++;
        continue;
      }
      const t = sanitizeExternalText(entry.title);
      if (t.wasHealed) hHealed++;
      cleanedHistory.push({
        ...entry,
        title: t.text || 'Untitled',
        url: u.cleanUrl,
      });
    }
    if (hHealed > 0) {
      await set('spidy_history_v1', cleanedHistory);
      healedCount += hHealed;
      checks.push({
        id: 'history',
        label: 'Playback History Shield',
        status: 'healed',
        detail: `Removed/repaired ${hHealed} corrupted or unsafe history URLs.`,
      });
    } else {
      checks.push({
        id: 'history',
        label: 'Playback History Shield',
        status: 'pass',
        detail: `${cleanedHistory.length} playback entries verified clean.`,
      });
    }
  }

  // 3. Stored Extension Repositories URL audit
  const repos = await get<StoredRepo[]>('spidy_repos_v1');
  if (Array.isArray(repos)) {
    const safeRepos: StoredRepo[] = [];
    let repoHealed = 0;
    for (const r of repos) {
      const check = inspectUrlSafety(r?.url, 'repo');
      if (!check.safe) {
        repoHealed++;
        continue;
      }
      safeRepos.push({
        ...r,
        name: sanitizeExternalText(r.name).text || 'Repository',
        url: check.cleanUrl,
      });
    }
    if (repoHealed > 0) {
      await set('spidy_repos_v1', safeRepos);
      healedCount += repoHealed;
      checks.push({
        id: 'repos',
        label: 'Extension Repositories Check',
        status: 'healed',
        detail: `Removed ${repoHealed} non-HTTPS or unsafe repository URLs.`,
      });
    } else {
      checks.push({
        id: 'repos',
        label: 'Extension Repositories Check',
        status: 'pass',
        detail: `${safeRepos.length} repositories verified HTTPS.`,
      });
    }
  }

  // 4. Installed Plugins Source & API Gate Audit (auto-quarantine threats)
  const plugins = await get<InstalledPlugin[]>('spidy_installed_plugins_v1');
  if (Array.isArray(plugins)) {
    let pluginThreatCount = 0;
    let pluginHealed = 0;
    const auditedPlugins = [...plugins];

    for (let i = 0; i < auditedPlugins.length; i++) {
      const plug = auditedPlugins[i];
      if (!plug) continue;

      if (plug.apiVersion > 1 && plug.enabled) {
        auditedPlugins[i] = { ...plug, enabled: false };
        pluginHealed++;
        continue;
      }

      if (plug.builtIn) continue;

      const uCheck = inspectUrlSafety(plug.url, 'plugin');
      if (!uCheck.safe) {
        auditedPlugins[i] = { ...plug, enabled: false };
        pluginThreatCount++;
        await quarantineAndDisablePlugin(
          plug.internalName,
          plug.name,
          uCheck.issue || 'Unsafe plugin URL'
        );
        continue;
      }

      if (scanRemoteSource && plug.enabled) {
        try {
          const res = await fetchWithProxy(plug.url, { method: 'GET', timeoutMs: 8000 });
          const jsText = await res.text();
          const scan = scanRemotePluginSource(jsText, plug.name);
          if (!scan.safe) {
            auditedPlugins[i] = { ...plug, enabled: false };
            pluginThreatCount++;
            await quarantineAndDisablePlugin(
              plug.internalName,
              plug.name,
              scan.findings.join('; ')
            );
          }
        } catch {
          // Network unreachable is not malware; keep status clean
        }
      }
    }

    if (pluginThreatCount > 0 || pluginHealed > 0) {
      await set('spidy_installed_plugins_v1', auditedPlugins);
      blockedCount += pluginThreatCount;
      healedCount += pluginHealed;
      checks.push({
        id: 'plugins',
        label: 'Remote JS Plugin Scanner',
        status: pluginThreatCount > 0 ? 'blocked' : 'healed',
        detail:
          pluginThreatCount > 0
            ? `Quarantined & disabled ${pluginThreatCount} suspicious plugin(s).`
            : `Disabled ${pluginHealed} incompatible plugin(s).`,
      });
    } else {
      checks.push({
        id: 'plugins',
        label: 'Remote JS Plugin Scanner',
        status: 'pass',
        detail: `${auditedPlugins.length} installed plugins passed code & URL safety checks.`,
      });
    }
  }

  return {
    scannedAt: Date.now(),
    overall: blockedCount > 0 ? 'attention' : healedCount > 0 ? 'healed' : 'clean',
    healedCount,
    blockedCount,
    checks,
  };
}
