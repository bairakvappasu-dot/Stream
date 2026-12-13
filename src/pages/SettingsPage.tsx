import React, { useEffect, useState } from 'react';
import { Plus, RefreshCw, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import {
  addRepoByUrl,
  getInstalledPlugins,
  getRepos,
  installPlugin,
  loadProxyUrl,
  removeRepoByUrl,
  saveProxyUrl,
  setPluginEnabled,
  uninstallPlugin,
} from '@/lib/db';
import { BUILTIN_PLUGIN_MANIFESTS } from '@/lib/builtinProviders';
import { clearPluginCache, isValidJsDelivrPluginUrl } from '@/lib/plugins';
import { DEFAULT_PROXY_URL } from '@/lib/proxy';
import {
  clearSecurityIncidents,
  getQuarantinedPluginNames,
  getSecurityIncidents,
  runFullSafetyScanAndHeal,
  type SafetyScanReport,
  type SecurityIncident,
} from '@/lib/securityGuard';
import type { InstalledPlugin, RepoPlugin, StoredRepo } from '@/lib/types';
import { ErrorBanner } from '@/components/PosterCard';

export const SettingsPage: React.FC<{
  onPluginsChanged: () => Promise<void>;
}> = ({ onPluginsChanged }) => {
  const [proxyInput, setProxyInput] = useState(DEFAULT_PROXY_URL);
  const [proxyStatus, setProxyStatus] = useState<string | null>(null);

  const [repoUrlInput, setRepoUrlInput] = useState('');
  const [addingRepo, setAddingRepo] = useState(false);
  const [repoError, setRepoError] = useState<string | null>(null);

  const [repos, setRepos] = useState<StoredRepo[]>([]);
  const [installed, setInstalled] = useState<InstalledPlugin[]>([]);
  const [pluginActionError, setPluginActionError] = useState<string | null>(null);

  const [scanning, setScanning] = useState(false);
  const [scanReport, setScanReport] = useState<SafetyScanReport | null>(null);
  const [incidents, setIncidents] = useState<SecurityIncident[]>([]);
  const [quarantined, setQuarantined] = useState<string[]>([]);

  const loadAll = async () => {
    const [pUrl, repoList, pluginList, incidentList, quarantinedList] = await Promise.all([
      loadProxyUrl(),
      getRepos(),
      getInstalledPlugins(),
      getSecurityIncidents(),
      getQuarantinedPluginNames(),
    ]);
    setProxyInput(pUrl);
    setRepos(repoList);
    setInstalled(pluginList);
    setIncidents(incidentList);
    setQuarantined(quarantinedList);
  };

  const handleRunSafetyScan = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const report = await runFullSafetyScanAndHeal(true);
      setScanReport(report);
      clearPluginCache();
      await loadAll();
      await onPluginsChanged();
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleSaveProxy = async (e: React.FormEvent) => {
    e.preventDefault();
    const saved = await saveProxyUrl(proxyInput);
    setProxyInput(saved);
    clearPluginCache();
    setProxyStatus(`Saved proxy: ${saved}`);
    window.setTimeout(() => setProxyStatus(null), 3000);
  };

  const handleAddRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoUrlInput.trim() || addingRepo) return;
    setAddingRepo(true);
    setRepoError(null);
    try {
      await addRepoByUrl(repoUrlInput);
      setRepoUrlInput('');
      await loadAll();
    } catch (err) {
      setRepoError(err instanceof Error ? err.message : String(err));
    } finally {
      setAddingRepo(false);
    }
  };

  const handleRemoveRepo = async (url: string) => {
    await removeRepoByUrl(url);
    await loadAll();
  };

  const handleInstall = async (plugin: RepoPlugin, repoUrl: string, builtIn = false) => {
    setPluginActionError(null);
    if (plugin.apiVersion > 1) {
      setPluginActionError(
        `Cannot install "${plugin.name}": apiVersion ${plugin.apiVersion} exceeds supported apiVersion 1.`
      );
      return;
    }
    if (!builtIn && !isValidJsDelivrPluginUrl(plugin.url)) {
      setPluginActionError(
        `Invalid plugin URL "${plugin.url}". Plugin URLs MUST be jsDelivr form: https://cdn.jsdelivr.net/gh/<user>/<repo>@<branch>/<file>.js`
      );
      return;
    }
    await installPlugin(plugin, repoUrl, builtIn);
    await loadAll();
    await onPluginsChanged();
  };

  const handleUninstall = async (internalName: string) => {
    setPluginActionError(null);
    clearPluginCache(internalName);
    await uninstallPlugin(internalName);
    await loadAll();
    await onPluginsChanged();
  };

  const handleToggleEnabled = async (plugin: InstalledPlugin) => {
    setPluginActionError(null);
    if (plugin.apiVersion > 1) {
      setPluginActionError(
        `Plugin "${plugin.name}" requires apiVersion ${plugin.apiVersion} (max supported: 1).`
      );
      return;
    }
    await setPluginEnabled(plugin.internalName, !plugin.enabled);
    await loadAll();
    await onPluginsChanged();
  };

  const installedMap = new Map(installed.map((p) => [p.internalName, p]));

  // Aggregate available repo plugins + built-in manifests
  const availableGroups: Array<{
    repoName: string;
    repoUrl: string;
    description?: string;
    manifestVersion?: number;
    builtIn?: boolean;
    plugins: RepoPlugin[];
  }> = [
    ...repos.map((r) => ({
      repoName: r.name,
      repoUrl: r.url,
      description: r.description,
      manifestVersion: r.manifestVersion,
      plugins: r.plugins,
    })),
    {
      repoName: 'Built-in Client Providers',
      repoUrl: 'builtin://spidy-stream',
      description: 'Client-side providers routed through px()',
      manifestVersion: 1,
      builtIn: true,
      plugins: BUILTIN_PLUGIN_MANIFESTS,
    },
  ];

  return (
    <div className="space-y-8 pb-10">
      {/* 0. AI Security Shield & Auto-Heal */}
      <section className="rounded-2xl border border-[#16A34A]/30 bg-[#121816] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#16A34A]/15 text-[#22C55E]">
              {scanReport?.overall === 'attention' || quarantined.length > 0 ? (
                <ShieldAlert className="h-5 w-5 text-amber-400" />
              ) : (
                <ShieldCheck className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                AI Security Shield &amp; Auto-Heal
              </h2>
              <p className="mt-0.5 text-xs text-neutral-400">
                Scans remote JS plugins, repos, stream URLs, and local storage for malicious scripts or unsafe links and auto-quarantines/repairs issues.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={scanning}
            onClick={() => void handleRunSafetyScan()}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#16A34A] px-4 text-xs font-semibold text-white hover:bg-[#15803D] disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`} />
            <span>{scanning ? 'Scanning & Healing...' : 'Run Safety Scan & Auto-Heal'}</span>
          </button>
        </div>

        {scanReport && (
          <div className="space-y-2 rounded-xl border border-white/10 bg-[#0B0F0E] p-3.5">
            <p className="text-xs font-semibold text-white">
              {scanReport.overall === 'clean'
                ? 'All checks passed — no malicious scripts or unsafe links detected.'
                : `Auto-Heal completed: ${scanReport.healedCount} repaired · ${scanReport.blockedCount} threat(s) quarantined.`}
            </p>
            <div className="divide-y divide-white/10">
              {scanReport.checks.map((chk) => (
                <div
                  key={chk.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                >
                  <span className="font-medium text-neutral-200">{chk.label}</span>
                  <span
                    className={
                      chk.status === 'blocked'
                        ? 'text-red-300'
                        : chk.status === 'healed'
                          ? 'text-amber-300'
                          : 'text-[#22C55E]'
                    }
                  >
                    {chk.detail}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {incidents.length > 0 && (
          <div className="space-y-2 rounded-xl border border-white/10 bg-[#0B0F0E] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-neutral-300">
                Recent Auto-Heal &amp; Quarantine Actions ({incidents.length})
              </p>
              <button
                type="button"
                onClick={async () => {
                  await clearSecurityIncidents();
                  await loadAll();
                }}
                className="text-xs text-neutral-400 hover:text-white"
              >
                Clear
              </button>
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {incidents.slice(0, 6).map((inc) => (
                <div key={inc.id} className="text-[11px] text-neutral-400">
                  <span className="font-semibold text-neutral-200">{inc.target}</span> — {inc.reason}{' '}
                  <span className="text-[#22C55E]">({inc.actionTaken})</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 1. CORS Proxy Setting */}
      <section className="rounded-2xl border border-white/10 bg-[#121816] p-5 space-y-3">
        <div>
          <h2 className="text-base font-semibold text-white">CORS Proxy URL</h2>
          <p className="mt-0.5 text-xs text-neutral-400">
            External scrapes route through px(url). If corsproxy.io returns HTTP 403 (API key required), the app automatically falls back to direct CORS or your custom proxy URL.
          </p>
        </div>

        <form onSubmit={(e) => void handleSaveProxy(e)} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={proxyInput}
            onChange={(e) => setProxyInput(e.target.value)}
            placeholder="direct or https://corsproxy.io/?key=YOUR_KEY&url="
            aria-label="Proxy URL"
            className="min-h-[44px] flex-1 rounded-xl border border-white/10 bg-[#0B0F0E] px-3 text-xs font-mono-tabular text-white focus:border-[#16A34A] focus:outline-none"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-[#16A34A] px-4 text-xs font-semibold text-white hover:bg-[#15803D] whitespace-nowrap"
            >
              Save Proxy
            </button>
            <button
              type="button"
              onClick={async () => {
                const saved = await saveProxyUrl('direct');
                setProxyInput(saved);
                clearPluginCache();
                setProxyStatus('Switched to Direct CORS mode (no third-party proxy).');
                window.setTimeout(() => setProxyStatus(null), 3000);
              }}
              className="min-h-[44px] rounded-xl border border-white/10 px-3 text-xs font-medium text-neutral-200 hover:bg-white/5 whitespace-nowrap"
            >
              Direct (No 403)
            </button>
            <button
              type="button"
              onClick={async () => {
                const saved = await saveProxyUrl(DEFAULT_PROXY_URL);
                setProxyInput(saved);
                clearPluginCache();
                setProxyStatus('Reset to https://corsproxy.io/? (with auto CORS fallback)');
                window.setTimeout(() => setProxyStatus(null), 3000);
              }}
              className="min-h-[44px] rounded-xl border border-white/10 px-3 text-xs font-medium text-neutral-300 hover:bg-white/5 whitespace-nowrap"
            >
              Reset
            </button>
          </div>
        </form>
        {proxyStatus && <p className="text-xs text-[#22C55E]">{proxyStatus}</p>}
      </section>

      {/* 2. Extensions: Add Repository */}
      <section className="rounded-2xl border border-white/10 bg-[#121816] p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-white">Extensions · Add Repository</h2>
          <p className="mt-0.5 text-xs text-neutral-400">
            Paste an HTTPS repo JSON URL. Remote plugins must use jsDelivr URLs (https://cdn.jsdelivr.net/gh/&lt;user&gt;/&lt;repo&gt;@&lt;branch&gt;/&lt;file&gt;.js) and apiVersion &lt;= 1.
          </p>
        </div>

        <form onSubmit={(e) => void handleAddRepo(e)} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={repoUrlInput}
            onChange={(e) => setRepoUrlInput(e.target.value)}
            placeholder="https://cdn.jsdelivr.net/gh/user/repo@main/repo.json"
            aria-label="Repository HTTPS URL"
            className="min-h-[44px] flex-1 rounded-xl border border-white/10 bg-[#0B0F0E] px-3 text-xs font-mono-tabular text-white focus:border-[#16A34A] focus:outline-none"
          />
          <button
            type="submit"
            disabled={addingRepo || !repoUrlInput.trim()}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-4 text-xs font-semibold text-white hover:bg-[#15803D] disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>{addingRepo ? 'Fetching...' : 'Add Repo'}</span>
          </button>
        </form>

        {repoError && <ErrorBanner error={repoError} />}
      </section>

      {pluginActionError && <ErrorBanner error={pluginActionError} />}

      {/* 3. Installed Plugins Quick List (Enable/Disable & Uninstall) */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-white">
          Installed Plugins ({installed.length})
        </h2>

        {installed.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#121816] p-6 text-center text-xs text-neutral-400">
            No plugins installed yet. Install a plugin from a repository below.
          </div>
        ) : (
          <div className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-[#121816]">
            {installed.map((plugin) => (
              <div
                key={plugin.internalName}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{plugin.name}</p>
                  <p className="mt-0.5 truncate text-xs text-neutral-400">
                    {plugin.internalName} · v{plugin.version} · API v{plugin.apiVersion} · {plugin.lang || 'en'}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] font-mono-tabular text-neutral-500">
                    {plugin.url}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggleEnabled(plugin)}
                    className={`min-h-[40px] rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap ${
                      plugin.enabled
                        ? 'bg-[#16A34A] text-white'
                        : 'border border-white/15 bg-white/5 text-neutral-300'
                    }`}
                  >
                    {plugin.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleUninstall(plugin.internalName)}
                    className="min-h-[40px] rounded-xl border border-red-500/30 px-3 text-xs font-semibold text-red-300 hover:bg-red-500/10 whitespace-nowrap"
                  >
                    Uninstall
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Repositories & Available Plugins */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-white">Repositories</h2>

        {availableGroups.map((group) => (
          <div
            key={group.repoUrl}
            className="rounded-2xl border border-white/10 bg-[#121816] p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white">{group.repoName}</h3>
                {group.description && (
                  <p className="mt-0.5 text-xs text-neutral-400">{group.description}</p>
                )}
                <p className="mt-0.5 truncate text-[11px] font-mono-tabular text-neutral-500">
                  {group.repoUrl} · Manifest v{group.manifestVersion || 1}
                </p>
              </div>

              {!group.builtIn && (
                <button
                  type="button"
                  onClick={() => void handleRemoveRepo(group.repoUrl)}
                  aria-label={`Remove ${group.repoName}`}
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-red-400 hover:bg-red-500/10 shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="divide-y divide-white/10 border-t border-white/10 pt-2">
              {group.plugins.map((plug) => {
                const isInstalled = installedMap.has(plug.internalName);
                const unsupportedApi = plug.apiVersion > 1;
                const isCs3 = /\.cs3(\?|$)/i.test(plug.url);
                const isJsDelivr = isValidJsDelivrPluginUrl(plug.url);
                const canInstall =
                  !unsupportedApi && (Boolean(group.builtIn) || isJsDelivr);
                return (
                  <div
                    key={plug.internalName}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-white">{plug.name}</p>
                      <p className="text-xs text-neutral-400">
                        {plug.className} · v{plug.version} · API v{plug.apiVersion}
                        {unsupportedApi
                          ? ' (Unsupported: API > 1)'
                          : isCs3
                            ? ' · Android .cs3 (Not runnable in browser)'
                            : !group.builtIn && !isJsDelivr
                              ? ' · Requires jsDelivr .js URL'
                              : ''}
                      </p>
                    </div>

                    {isInstalled ? (
                      <button
                        type="button"
                        onClick={() => void handleUninstall(plug.internalName)}
                        className="min-h-[40px] rounded-xl border border-white/15 px-3.5 text-xs font-semibold text-neutral-300 hover:text-red-300 whitespace-nowrap"
                      >
                        Uninstall
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!canInstall}
                        onClick={() => void handleInstall(plug, group.repoUrl, Boolean(group.builtIn))}
                        className="min-h-[40px] rounded-xl bg-[#16A34A] px-3.5 text-xs font-semibold text-white hover:bg-[#15803D] disabled:opacity-40 whitespace-nowrap"
                      >
                        {isCs3 ? 'Android Only' : 'Install'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
};
