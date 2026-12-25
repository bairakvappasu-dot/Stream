import React, { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Database,
  Download,
  FlaskConical,
  Link2,
  Monitor,
  Moon,
  Play,
  Plus,
  Puzzle,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  addRepoByUrl,
  clearContentCache,
  clearHistory,
  clearWatchlist,
  getInstalledPlugins,
  getRepos,
  installPlugin,
  loadProxyUrl,
  removeRepoByUrl,
  resetAppSettings,
  saveAppSettings,
  saveProxyUrl,
  setPluginEnabled,
  uninstallPlugin,
} from '@/lib/db';
import {
  buildDiagnosticsExport,
  getAllPluginHealth,
  getDiagnosticErrors,
  getStatusBadgeMeta,
  hydrateAllPluginHealth,
  subscribeHealthUpdates,
} from '@/lib/health';
import {
  loadPlayerPrefs,
  resetPlayerPrefs,
  savePlayerPrefs,
  type PlayerAspect,
  type PlayerPrefs,
  type PlayerType,
} from '@/lib/playerPrefs';
import { type AppSettings, type ThemeMode } from '@/lib/playerPreferences';
import {
  clearPluginCache,
  isValidJsDelivrPluginUrl,
  testPluginProvider,
} from '@/lib/plugins';
import {
  checkProxyLatency,
  DEFAULT_PROXY_TEMPLATES_TEXT,
  DEFAULT_PROXY_URL,
  getCustomProxyListText,
  saveCustomProxyListText,
} from '@/lib/proxy';
import {
  clearSecurityIncidents,
  getQuarantinedPluginNames,
  getSecurityIncidents,
  runFullSafetyScanAndHeal,
  type SafetyScanReport,
  type SecurityIncident,
} from '@/lib/securityGuard';
import {
  API_VERSION,
  type InstalledPlugin,
  type PluginHealth,
  type RepoPlugin,
  type StoredRepo,
} from '@/lib/types';
import { ErrorBanner } from '@/components/PosterCard';

type SettingsSectionFilter =
  | 'all'
  | 'player'
  | 'extensions'
  | 'diagnostics'
  | 'security'
  | 'storage';

export const SettingsPage: React.FC<{
  appSettings: AppSettings;
  onSettingsChange: (next: AppSettings) => void;
  onPluginsChanged: () => Promise<void>;
  onPlayDirectStream: (url: string, title?: string) => void;
  onOpenTorrent?: (prefillUrl?: string) => void;
}> = ({ appSettings, onSettingsChange, onPluginsChanged, onPlayDirectStream, onOpenTorrent }) => {
  const [activeFilter, setActiveFilter] = useState<SettingsSectionFilter>('all');
  const [settingsSavedNotice, setSettingsSavedNotice] = useState<string | null>(null);

  const [playerPrefs, setPlayerPrefs] = useState<PlayerPrefs>(() => loadPlayerPrefs());
  const [networkUrlInput, setNetworkUrlInput] = useState('');
  const [networkUrlError, setNetworkUrlError] = useState<string | null>(null);

  const [proxyInput, setProxyInput] = useState(DEFAULT_PROXY_URL);
  const [proxyListText, setProxyListText] = useState(() => getCustomProxyListText());
  const [proxyStatus, setProxyStatus] = useState<string | null>(null);

  const [repoUrlInput, setRepoUrlInput] = useState('');
  const [addingRepo, setAddingRepo] = useState(false);
  const [repoProgress, setRepoProgress] = useState<string | null>(null);
  const [repoError, setRepoError] = useState<string | null>(null);
  const [repoSearchMap, setRepoSearchMap] = useState<Record<string, string>>({});
  const [repoLimitMap, setRepoLimitMap] = useState<Record<string, number>>({});

  const [repos, setRepos] = useState<StoredRepo[]>([]);
  const [installed, setInstalled] = useState<InstalledPlugin[]>([]);
  const [healthMap, setHealthMap] = useState<Record<string, PluginHealth>>(() =>
    getAllPluginHealth()
  );
  const [pluginActionError, setPluginActionError] = useState<string | null>(null);
  const [testingPluginId, setTestingPluginId] = useState<string | null>(null);
  const [testingAll, setTestingAll] = useState(false);
  const [testAllSummary, setTestAllSummary] = useState<string | null>(null);
  const [copiedPluginId, setCopiedPluginId] = useState<string | null>(null);

  const [proxyChecking, setProxyChecking] = useState(false);
  const [proxyCheckResult, setProxyCheckResult] = useState<{
    ok: boolean;
    ms: number;
    proxyIndex: number;
    error?: string;
  } | null>(null);
  const [diagExportNotice, setDiagExportNotice] = useState<string | null>(null);

  const [scanning, setScanning] = useState(false);
  const [scanReport, setScanReport] = useState<SafetyScanReport | null>(null);
  const [incidents, setIncidents] = useState<SecurityIncident[]>([]);
  const [quarantined, setQuarantined] = useState<string[]>([]);
  const [storageNotice, setStorageNotice] = useState<string | null>(null);

  const loadAll = async () => {
    const [pUrl, repoList, pluginList, incidentList, quarantinedList, hMap] =
      await Promise.all([
        loadProxyUrl(),
        getRepos(),
        getInstalledPlugins(),
        getSecurityIncidents(),
        getQuarantinedPluginNames(),
        hydrateAllPluginHealth(),
      ]);
    setProxyInput(pUrl);
    setProxyListText(getCustomProxyListText());
    setRepos(repoList);
    setInstalled(pluginList);
    setIncidents(incidentList);
    setQuarantined(quarantinedList);
    setHealthMap(hMap);
  };

  useEffect(() => {
    void loadAll();
    const unsub = subscribeHealthUpdates(() => {
      setHealthMap(getAllPluginHealth());
    });
    return unsub;
  }, []);

  const flashSaved = (msg = 'Preferences saved') => {
    setSettingsSavedNotice(msg);
    window.setTimeout(() => setSettingsSavedNotice(null), 2000);
  };

  const updateAppSetting = async <K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K]
  ) => {
    const updated = await saveAppSettings({ [key]: value });
    onSettingsChange(updated);
    flashSaved();
  };

  const updatePref = <K extends keyof PlayerPrefs>(key: K, value: PlayerPrefs[K]) => {
    const updated = savePlayerPrefs({ [key]: value });
    setPlayerPrefs(updated);
    flashSaved();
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

  const handleSaveProxy = async (e: React.FormEvent) => {
    e.preventDefault();
    const saved = await saveProxyUrl(proxyInput);
    saveCustomProxyListText(proxyListText);
    setProxyInput(saved);
    clearPluginCache();
    clearContentCache();
    setProxyStatus(
      proxyListText.trim()
        ? 'Saved custom proxy list & fallback configuration.'
        : `Saved proxy: ${saved}`
    );
    window.setTimeout(() => setProxyStatus(null), 3000);
  };

  const handleAddRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoUrlInput.trim() || addingRepo) return;
    setAddingRepo(true);
    setRepoProgress('Connecting...');
    setRepoError(null);
    try {
      const added = await addRepoByUrl(repoUrlInput, (msg) => setRepoProgress(msg));
      setRepoUrlInput('');
      setRepoProgress(null);
      await loadAll();
      flashSaved(`Added "${added.name}" (${added.plugins.length} plugins)`);
    } catch (err) {
      setRepoError(err instanceof Error ? err.message : String(err));
      setRepoProgress(null);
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
    if (plugin.apiVersion > API_VERSION) {
      setPluginActionError(
        `Cannot install "${plugin.name}": apiVersion ${plugin.apiVersion} exceeds supported API_VERSION ${API_VERSION}.`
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
    clearContentCache();
    await loadAll();
    await onPluginsChanged();
  };

  const handleUninstall = async (internalName: string) => {
    setPluginActionError(null);
    clearPluginCache(internalName);
    clearContentCache();
    await uninstallPlugin(internalName);
    await loadAll();
    await onPluginsChanged();
  };

  const handleToggleEnabled = async (plugin: InstalledPlugin) => {
    setPluginActionError(null);
    if (plugin.apiVersion > API_VERSION) {
      setPluginActionError(
        `Plugin "${plugin.name}" requires API v${plugin.apiVersion} (app supports API v${API_VERSION}).`
      );
      return;
    }
    const currentHealth = healthMap[plugin.internalName];
    const currentlyDisabled = !plugin.enabled || currentHealth?.status === 'disabled';
    await setPluginEnabled(plugin.internalName, currentlyDisabled);
    clearPluginCache(plugin.internalName);
    clearContentCache();
    await loadAll();
    await onPluginsChanged();
  };

  const handleTestPlugin = async (plugin: InstalledPlugin) => {
    if (testingPluginId || testingAll) return;
    setTestingPluginId(plugin.internalName);
    setPluginActionError(null);
    try {
      await testPluginProvider(plugin);
      await loadAll();
      await onPluginsChanged();
    } finally {
      setTestingPluginId(null);
    }
  };

  const handleTestAllPlugins = async () => {
    if (testingAll || installed.length === 0) return;
    setTestingAll(true);
    setTestAllSummary(null);
    let okCount = 0;
    let failCount = 0;

    try {
      for (const plugin of installed) {
        setTestingPluginId(plugin.internalName);
        const result = await testPluginProvider(plugin);
        if (result.status === 'ok') okCount++;
        else failCount++;
        setHealthMap(getAllPluginHealth());
      }
      setTestAllSummary(`${okCount} ok / ${failCount} failed`);
      await loadAll();
      await onPluginsChanged();
    } finally {
      setTestingPluginId(null);
      setTestingAll(false);
    }
  };

  const handleCopyPluginError = async (plugin: InstalledPlugin, health?: PluginHealth) => {
    const payload = JSON.stringify(
      {
        plugin: plugin.internalName,
        status: health?.status || 'untested',
        detail: health?.detail || '',
        appVersion: API_VERSION,
        ts: Date.now(),
      },
      null,
      2
    );
    try {
      await navigator.clipboard?.writeText(payload);
    } catch {
      // clipboard blocked fallback ignored
    }
    setCopiedPluginId(plugin.internalName);
    window.setTimeout(() => {
      setCopiedPluginId((cur) => (cur === plugin.internalName ? null : cur));
    }, 2000);
  };

  const handleRunProxyCheck = async () => {
    if (proxyChecking) return;
    setProxyChecking(true);
    try {
      const res = await checkProxyLatency('https://httpbin.org/get');
      setProxyCheckResult(res);
    } finally {
      setProxyChecking(false);
    }
  };

  const handleExportDiagnostics = async () => {
    const json = buildDiagnosticsExport(installed);
    try {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `spidy-diagnostics-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // fallback copy to clipboard
    }
    try {
      await navigator.clipboard?.writeText(json);
    } catch {
      // ignore clipboard errors
    }
    setDiagExportNotice(
      `Exported diagnostics (${installed.length} plugins, ${getDiagnosticErrors().length} runtime errors).`
    );
    window.setTimeout(() => setDiagExportNotice(null), 3500);
  };

  const installedMap = new Map(installed.map((p) => [p.internalName, p]));
  const showSection = (sec: Exclude<SettingsSectionFilter, 'all'>) =>
    activeFilter === 'all' || activeFilter === sec;

  const diagnosticErrors = getDiagnosticErrors();

  return (
    <div className="space-y-6 pb-10">
      {/* Header & Section Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-black dark:text-white">
            Settings &amp; Diagnostics
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Player engine preferences, external Android launchers, plugin health, proxy overrides, and diagnostics.
          </p>
        </div>
        {settingsSavedNotice && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E5E5E5] dark:text-black dark:text-white">
            <Check className="h-4 w-4" />
            <span>{settingsSavedNotice}</span>
          </span>
        )}
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            { id: 'all', label: 'All Settings' },
            { id: 'player', label: 'Player & Theme' },
            { id: 'extensions', label: 'Extensions' },
            { id: 'diagnostics', label: 'Diagnostics & Proxy' },
            { id: 'security', label: 'Security' },
            { id: 'storage', label: 'Storage' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveFilter(tab.id)}
            className={`min-h-[40px] rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              activeFilter === tab.id
                ? 'bg-black text-white dark:bg-white dark:text-black'
                : 'border border-black/15 dark:border-white/10 bg-white dark:bg-[#111111] text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* B4. Mobile-first Dark Player Settings */}
      {showSection('player') && (
        <>
          <section
            data-testid="settings-player-section"
            className="rounded-2xl border border-white/10 bg-[#111111] text-white p-5 space-y-5 shadow-md"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Sliders className="h-5 w-5 text-white" />
                <div>
                  <h2 className="text-base font-semibold text-white">Player Preferences</h2>
                  <p className="text-xs text-neutral-400">
                    Powered by hls.js &amp; native HTML5 controls with mobile external player intents.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {/* Player Type */}
              <div className="space-y-2">
                <label
                  htmlFor="pref-player-type"
                  className="block text-xs font-medium text-neutral-300"
                >
                  Default Player
                </label>
                <select
                  id="pref-player-type"
                  value={playerPrefs.playerType}
                  onChange={(e) => updatePref('playerType', e.target.value as PlayerType)}
                  className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3 text-xs font-medium text-white focus:border-white focus:outline-none"
                >
                  <option value="builtin">Built-in Pro Player (hls.js)</option>
                  <option value="vlc">VLC (org.videolan.vlc · Mobile)</option>
                  <option value="mx">MX Player (com.mxtech.videoplayer.ad · Mobile)</option>
                  <option value="mpv">MPV (is.xyz.mpv · Mobile)</option>
                  <option value="just">Just Player (com.brouken.player · Mobile)</option>
                </select>
              </div>

              {/* Aspect Mode */}
              <div className="space-y-2">
                <label
                  htmlFor="pref-aspect"
                  className="block text-xs font-medium text-neutral-300"
                >
                  Video Aspect Ratio
                </label>
                <select
                  id="pref-aspect"
                  value={playerPrefs.aspect}
                  onChange={(e) => updatePref('aspect', e.target.value as PlayerAspect)}
                  className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3 text-xs font-medium text-white focus:border-white focus:outline-none"
                >
                  <option value="fit">Fit (Contain)</option>
                  <option value="cover">Cover (Zoom)</option>
                  <option value="fill">Fill (Stretch)</option>
                </select>
              </div>

              {/* Seek Seconds */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-neutral-300">
                  Double-Tap &amp; Arrow Seek ({playerPrefs.seekSec}s)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[5, 10, 15, 30].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => updatePref('seekSec', sec)}
                      className={`min-h-[38px] rounded-xl px-3 text-xs font-mono-tabular font-semibold transition-colors ${
                        playerPrefs.seekSec === sec
                          ? 'bg-white text-black'
                          : 'border border-white/15 bg-[#0A0A0A] text-neutral-300 hover:text-white'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              {/* Long-Press Hold Speed */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-neutral-300">
                  Long-Press Hold Speed ({playerPrefs.holdSpeed}x)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[1.5, 2, 2.5, 3].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => updatePref('holdSpeed', spd)}
                      className={`min-h-[38px] rounded-xl px-3 text-xs font-mono-tabular font-semibold transition-colors ${
                        playerPrefs.holdSpeed === spd
                          ? 'bg-white text-black'
                          : 'border border-white/15 bg-[#0A0A0A] text-neutral-300 hover:text-white'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              {/* Buffer Length */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="pref-buffer-sec"
                    className="text-xs font-medium text-neutral-300"
                  >
                    HLS Max Buffer Length
                  </label>
                  <span className="text-xs font-mono-tabular font-semibold text-white">
                    {playerPrefs.bufferSec}s
                  </span>
                </div>
                <input
                  id="pref-buffer-sec"
                  type="range"
                  min={15}
                  max={90}
                  step={5}
                  value={playerPrefs.bufferSec}
                  onChange={(e) => updatePref('bufferSec', Number(e.target.value))}
                  className="w-full cursor-pointer accent-white"
                />
              </div>

              {/* Subtitle Font Size */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="pref-sub-size"
                    className="text-xs font-medium text-neutral-300"
                  >
                    Subtitle Text Size
                  </label>
                  <span className="text-xs font-mono-tabular font-semibold text-white">
                    {playerPrefs.subSize}px
                  </span>
                </div>
                <input
                  id="pref-sub-size"
                  type="range"
                  min={12}
                  max={32}
                  step={1}
                  value={playerPrefs.subSize}
                  onChange={(e) => updatePref('subSize', Number(e.target.value))}
                  className="w-full cursor-pointer accent-white"
                />
              </div>
            </div>

            {/* Auto Resume Switch */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#0A0A0A] px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">Auto-Resume Playback</p>
                <p className="text-xs text-neutral-400">
                  Offer Resume / Start over when saved progress exceeds 10 seconds.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={playerPrefs.autoResume}
                aria-label="Auto-Resume Playback"
                onClick={() => updatePref('autoResume', !playerPrefs.autoResume)}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                  playerPrefs.autoResume ? 'bg-white' : 'bg-white/20'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                    playerPrefs.autoResume ? 'translate-x-6 bg-black' : 'translate-x-1 bg-white'
                  }`}
                />
              </button>
            </div>
          </section>

          {/* Theme Mode Selector */}
          <section className="rounded-2xl border border-black/15 dark:border-white/10 bg-white dark:bg-[#111111] p-5 space-y-3 shadow-sm dark:shadow-none">
            <label className="block text-sm font-semibold text-black dark:text-white">
              App Theme (Dark / Light / System)
            </label>
            <div className="grid grid-cols-3 gap-2 max-w-md">
              {(
                [
                  { id: 'dark', label: 'Dark', icon: Moon },
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'system', label: 'System', icon: Monitor },
                ] as const
              ).map((mode) => {
                const Icon = mode.icon;
                const active = appSettings.themeMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    data-testid={`theme-mode-${mode.id}`}
                    onClick={() => void updateAppSetting('themeMode', mode.id as ThemeMode)}
                    className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-black text-white dark:bg-white dark:text-black'
                        : 'border border-black/15 dark:border-white/10 bg-[#F5F5F5] dark:bg-[#0A0A0A] text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Direct Network Stream URL Launcher */}
          <section className="rounded-2xl border border-black/15 dark:border-white/10 bg-white dark:bg-[#111111] p-5 space-y-3 shadow-sm dark:shadow-none">
            <div className="flex items-center gap-2.5">
              <Link2 className="h-5 w-5 text-black dark:text-white dark:text-black dark:text-white" />
              <div>
                <h2 className="text-base font-semibold text-black dark:text-white">
                  Direct Network Stream Player
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Launch any HTTP/HTTPS video or HLS (.m3u8) stream URL directly.
                </p>
              </div>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setNetworkUrlError(null);
                const val = networkUrlInput.trim();
                if (/^magnet:\?/i.test(val) || /\.torrent(\?|$|#)/i.test(val)) {
                  setNetworkUrlInput('');
                  onOpenTorrent?.(val);
                  return;
                }
                try {
                  onPlayDirectStream(val);
                  setNetworkUrlInput('');
                } catch (err) {
                  setNetworkUrlError(err instanceof Error ? err.message : String(err));
                }
              }}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="text"
                value={networkUrlInput}
                onChange={(e) => setNetworkUrlInput(e.target.value)}
                placeholder="https://.../master.m3u8, .mp4, or magnet:?xt=..."
                aria-label="Direct stream URL"
                className="min-h-[44px] flex-1 rounded-xl border border-black/15 dark:border-white/10 bg-[#F5F5F5] dark:bg-[#0A0A0A] px-3 text-xs font-mono-tabular text-black dark:text-white focus:border-black dark:border-white focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-black text-white dark:bg-white dark:text-black px-4 text-xs font-semibold hover:opacity-85 whitespace-nowrap"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Play Stream</span>
              </button>
            </form>
            {networkUrlError && <p className="text-xs text-neutral-800 dark:text-neutral-200">{networkUrlError}</p>}
          </section>
        </>
      )}

      {/* A5. Extensions + Health Badges + Test / Test All / Copy Error */}
      {showSection('extensions') && (
        <>
          <section className="rounded-2xl border border-black/15 dark:border-white/10 bg-white dark:bg-[#111111] p-5 space-y-4 shadow-sm dark:shadow-none">
            <div className="flex items-center gap-2.5">
              <Puzzle className="h-5 w-5 text-black dark:text-white dark:text-black dark:text-white" />
              <div>
                <h2 className="text-base font-semibold text-black dark:text-white">
                  Extensions · Add Repository
                </h2>
                <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  Paste an HTTPS repo JSON URL. Client supports API v{API_VERSION} and jsDelivr ES modules.
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleAddRepo(e)} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={repoUrlInput}
                onChange={(e) => setRepoUrlInput(e.target.value)}
                placeholder="https://cdn.jsdelivr.net/gh/user/repo@main/repo.json"
                aria-label="Repository HTTPS URL"
                className="min-h-[44px] flex-1 rounded-xl border border-black/15 dark:border-white/10 bg-[#F5F5F5] dark:bg-[#0A0A0A] px-3 text-xs font-mono-tabular text-black dark:text-white focus:border-black dark:border-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={addingRepo || !repoUrlInput.trim()}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-black text-white dark:bg-white dark:text-black px-4 text-xs font-semibold hover:opacity-85 disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>{addingRepo ? 'Loading...' : 'Add Repo'}</span>
              </button>
            </form>

            {addingRepo && repoProgress && (
              <p className="text-xs font-mono-tabular text-black dark:text-white dark:text-black dark:text-white">
                {repoProgress}
              </p>
            )}
            {repoError && <ErrorBanner error={repoError} />}
          </section>

          {pluginActionError && <ErrorBanner error={pluginActionError} />}

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-black dark:text-white">
                  Installed Plugins ({installed.length})
                </h2>
                {testAllSummary && (
                  <p
                    data-testid="test-all-summary"
                    className="text-xs font-mono-tabular font-semibold text-[#E5E5E5] dark:text-black dark:text-white"
                  >
                    {testAllSummary}
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={testingAll || installed.length === 0}
                onClick={() => void handleTestAllPlugins()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#111111] px-3.5 text-xs font-semibold text-black dark:text-white hover:border-black dark:border-white disabled:opacity-40"
              >
                <FlaskConical className={`h-4 w-4 text-black dark:text-white dark:text-black dark:text-white ${testingAll ? 'animate-pulse' : ''}`} />
                <span>{testingAll ? 'Testing...' : 'Test all'}</span>
              </button>
            </div>

            {installed.length === 0 ? (
              <div className="rounded-2xl border border-black/15 dark:border-white/10 bg-white dark:bg-[#111111] p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                No plugins installed yet. Install a plugin from a repository below.
              </div>
            ) : (
              <div className="divide-y divide-black/15 dark:divide-white/10 rounded-2xl border border-black/15 dark:border-white/10 bg-white dark:bg-[#111111]">
                {installed.map((plugin) => {
                  const health = healthMap[plugin.internalName] || {
                    status: plugin.apiVersion > API_VERSION
                      ? 'api_too_new'
                      : plugin.enabled
                        ? 'untested'
                        : 'disabled',
                    fails: 0,
                  };
                  const badge = getStatusBadgeMeta(health.status);
                  const isDisabled = !plugin.enabled || health.status === 'disabled';
                  const isTestingThis = testingPluginId === plugin.internalName;

                  return (
                    <div
                      key={plugin.internalName}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-semibold text-black dark:text-white">
                            {plugin.name}
                          </p>
                          <span
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${badge.toneClass}`}
                          >
                            <span>{badge.emoji}</span>
                            <span>{badge.label}</span>
                          </span>
                          {health.fails > 0 && (
                            <span className="text-[11px] font-mono-tabular text-neutral-800 dark:text-neutral-200 dark:text-neutral-800 dark:text-neutral-200">
                              fails: {health.fails}
                            </span>
                          )}
                        </div>

                        <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                          {plugin.internalName} · v{plugin.version} · API v{plugin.apiVersion} ·{' '}
                          {plugin.lang || 'en'}
                        </p>

                        {health.detail && (
                          <p className="text-xs font-mono-tabular text-neutral-600 dark:text-neutral-300 break-words">
                            {health.detail}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isTestingThis || testingAll}
                          onClick={() => void handleTestPlugin(plugin)}
                          className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-black/15 dark:border-white/15 px-3 text-xs font-semibold text-neutral-800 dark:text-neutral-200 hover:border-black dark:border-white disabled:opacity-45"
                        >
                          <FlaskConical className="h-3.5 w-3.5 text-black dark:text-white dark:text-black dark:text-white" />
                          <span>{isTestingThis ? 'Testing...' : 'Test'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleToggleEnabled(plugin)}
                          className={`min-h-[38px] rounded-xl px-3 text-xs font-semibold whitespace-nowrap ${
                            !isDisabled
                              ? 'bg-black text-white dark:bg-white dark:text-black'
                              : 'border border-black/15 dark:border-white/15 bg-neutral-100 dark:bg-white/5 text-neutral-700 dark:text-neutral-300'
                          }`}
                        >
                          {isDisabled ? 'Enable' : 'Disable'}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleCopyPluginError(plugin, health)}
                          className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-black/15 dark:border-white/15 px-3 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:border-black dark:border-white"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          <span>
                            {copiedPluginId === plugin.internalName ? 'Copied' : 'Copy error'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleUninstall(plugin.internalName)}
                          className="min-h-[38px] rounded-xl border border-black/25 dark:border-white/25 px-3 text-xs font-semibold text-neutral-800 dark:text-neutral-200 dark:text-neutral-800 dark:text-neutral-200 hover:bg-black/5 dark:bg-white/10 whitespace-nowrap"
                        >
                          Uninstall
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="space-y-4">
            <h2 className="text-base font-semibold text-black dark:text-white">
              Repositories ({repos.length})
            </h2>

            {repos.length === 0 ? (
              <div className="rounded-2xl border border-black/15 dark:border-white/10 bg-white dark:bg-[#111111] p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                No repositories added yet. Paste your repo JSON URL above.
              </div>
            ) : (
              repos.map((group) => {
                const searchQuery = (repoSearchMap[group.url] || '').trim().toLowerCase();
                const filteredPlugins = searchQuery
                  ? group.plugins.filter(
                      (p) =>
                        p.name.toLowerCase().includes(searchQuery) ||
                        p.internalName.toLowerCase().includes(searchQuery) ||
                        p.className.toLowerCase().includes(searchQuery)
                    )
                  : group.plugins;
                const visibleLimit = repoLimitMap[group.url] || 25;
                const visiblePlugins = filteredPlugins.slice(0, visibleLimit);
                const remainingCount = filteredPlugins.length - visiblePlugins.length;

                return (
                  <div
                    key={group.url}
                    className="rounded-2xl border border-black/15 dark:border-white/10 bg-white dark:bg-[#111111] p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-black dark:text-white">
                          {group.name} ({group.plugins.length})
                        </h3>
                        {group.description && (
                          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                            {group.description}
                          </p>
                        )}
                        <p className="mt-0.5 truncate text-[11px] font-mono-tabular text-neutral-400 dark:text-neutral-500">
                          {group.url} · Manifest v{group.manifestVersion || 1}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleRemoveRepo(group.url)}
                        aria-label={`Remove ${group.name}`}
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-neutral-800 dark:text-neutral-200 dark:text-neutral-800 dark:text-neutral-200 hover:bg-black/5 dark:bg-white/10 shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {group.plugins.length > 10 && (
                      <input
                        type="search"
                        value={repoSearchMap[group.url] || ''}
                        onChange={(e) => {
                          setRepoSearchMap((prev) => ({ ...prev, [group.url]: e.target.value }));
                          setRepoLimitMap((prev) => ({ ...prev, [group.url]: 25 }));
                        }}
                        placeholder={`Filter ${group.plugins.length} plugins in ${group.name}...`}
                        aria-label={`Filter plugins in ${group.name}`}
                        className="min-h-[38px] w-full rounded-xl border border-black/15 dark:border-white/10 bg-[#F5F5F5] dark:bg-[#0A0A0A] px-3 text-xs text-black dark:text-white focus:border-black dark:border-white focus:outline-none"
                      />
                    )}

                    <div className="divide-y divide-black/15 dark:divide-white/10 border-t border-black/15 dark:border-white/10 pt-2">
                      {visiblePlugins.length === 0 ? (
                        <p className="py-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
                          No plugins match "{searchQuery}".
                        </p>
                      ) : (
                        visiblePlugins.map((plug) => {
                          const isInstalled = installedMap.has(plug.internalName);
                          const unsupportedApi = plug.apiVersion > API_VERSION;
                          const isCs3 = /\.cs3(\?|$)/i.test(plug.url);
                          const isJsDelivr = isValidJsDelivrPluginUrl(plug.url);
                          const canInstall = !unsupportedApi && isJsDelivr;
                          return (
                            <div
                              key={plug.internalName}
                              className="flex flex-wrap items-center justify-between gap-3 py-3"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-black dark:text-white">
                                  {plug.name}
                                </p>
                                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                                  {plug.className} · v{plug.version} · API v{plug.apiVersion}
                                  {unsupportedApi
                                    ? ` (app too old: v${plug.apiVersion} > v${API_VERSION})`
                                    : isCs3
                                      ? ' · Android .cs3 (Runs in Android APK build)'
                                      : !isJsDelivr
                                        ? ' · Requires jsDelivr .js URL'
                                        : ''}
                                </p>
                              </div>

                              {isInstalled ? (
                                <button
                                  type="button"
                                  onClick={() => void handleUninstall(plug.internalName)}
                                  className="min-h-[40px] rounded-xl border border-black/15 dark:border-white/15 px-3.5 text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:text-neutral-800 dark:text-neutral-200 dark:hover:text-neutral-800 dark:text-neutral-200 whitespace-nowrap"
                                >
                                  Uninstall
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!canInstall}
                                  onClick={() => void handleInstall(plug, group.url, false)}
                                  className="min-h-[40px] rounded-xl bg-black text-white dark:bg-white dark:text-black px-3.5 text-xs font-semibold hover:opacity-85 disabled:opacity-40 whitespace-nowrap"
                                >
                                  {isCs3 ? 'Android Only' : 'Install'}
                                </button>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>

                    {remainingCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setRepoLimitMap((prev) => ({
                            ...prev,
                            [group.url]: (prev[group.url] || 25) + 50,
                          }))
                        }
                        className="w-full min-h-[40px] rounded-xl border border-black/15 dark:border-white/10 bg-[#F5F5F5] dark:bg-[#0A0A0A] text-xs font-semibold text-neutral-800 dark:text-neutral-200 hover:border-black/40 dark:border-white/40 transition-colors"
                      >
                        Show more ({remainingCount} remaining)
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </section>
        </>
      )}

      {/* A6 + A1: Diagnostics & Custom Proxy Override */}
      {showSection('diagnostics') && (
        <section
          data-testid="settings-diagnostics-section"
          className="rounded-2xl border border-black/15 dark:border-white/10 bg-white dark:bg-[#111111] p-5 space-y-5 shadow-sm dark:shadow-none"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Activity className="h-5 w-5 text-black dark:text-white dark:text-black dark:text-white" />
              <div>
                <h2 className="text-base font-semibold text-black dark:text-white">
                  Diagnostics &amp; Proxy Override
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Client API v{API_VERSION} · {diagnosticErrors.length} runtime error(s) captured (max 50).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={proxyChecking}
                onClick={() => void handleRunProxyCheck()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#F5F5F5] dark:bg-[#0A0A0A] px-3.5 text-xs font-semibold text-black dark:text-white hover:border-black dark:border-white"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${proxyChecking ? 'animate-spin' : ''}`} />
                <span>{proxyChecking ? 'Checking...' : 'Proxy check'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleExportDiagnostics()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-black text-white dark:bg-white dark:text-black px-3.5 text-xs font-semibold hover:opacity-85"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export log</span>
              </button>
            </div>
          </div>

          {proxyCheckResult && (
            <div
              data-testid="proxy-check-result"
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-mono-tabular ${
                proxyCheckResult.ok
                  ? 'border-black/25 dark:border-white/25 bg-black/5 dark:bg-white/10 text-black dark:text-white dark:text-black dark:text-white'
                  : 'border-black/25 dark:border-white/25 bg-black/5 dark:bg-white/10 text-neutral-800 dark:text-neutral-200 dark:text-neutral-800 dark:text-neutral-200'
              }`}
            >
              {proxyCheckResult.ok
                ? `Proxy #${proxyCheckResult.proxyIndex + 1} OK via httpbin.org/get in ${proxyCheckResult.ms} ms`
                : `Proxy check failed in ${proxyCheckResult.ms} ms: ${proxyCheckResult.error}`}
            </div>
          )}

          {diagExportNotice && (
            <p className="text-xs text-[#E5E5E5] dark:text-black dark:text-white">{diagExportNotice}</p>
          )}

          {/* API Version Comparison Table */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              API Version Compatibility (Client API_VERSION = v{API_VERSION})
            </h3>
            {installed.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                No plugins installed to compare.
              </p>
            ) : (
              <div className="divide-y divide-black/15 dark:divide-white/10 rounded-xl border border-black/15 dark:border-white/10 bg-[#F5F5F5] dark:bg-[#0A0A0A]">
                {installed.map((p) => {
                  const compatible = p.apiVersion <= API_VERSION;
                  return (
                    <div
                      key={p.internalName}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs font-mono-tabular"
                    >
                      <span className="truncate font-medium text-black dark:text-white">
                        {p.name} ({p.internalName})
                      </span>
                      <span
                        className={
                          compatible
                            ? 'text-[#E5E5E5] dark:text-black dark:text-white'
                            : 'text-neutral-700 dark:text-neutral-300 dark:text-neutral-700 dark:text-neutral-300'
                        }
                      >
                        plugin v{p.apiVersion} vs app v{API_VERSION}{' '}
                        {compatible ? '(OK)' : '(app too old)'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* A1 Custom Proxy List Override Textarea */}
          <form onSubmit={(e) => void handleSaveProxy(e)} className="space-y-3">
            <div>
              <label
                htmlFor="proxy-list-textarea"
                className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                Custom Proxy List Override (one URL per line, use {'{url}'} placeholder)
              </label>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Default fallback chain tries corsproxy.io, api.allorigins.win, and api.codetabs.com (8s timeout each).
              </p>
            </div>
            <textarea
              id="proxy-list-textarea"
              rows={3}
              value={proxyListText}
              onChange={(e) => setProxyListText(e.target.value)}
              placeholder={DEFAULT_PROXY_TEMPLATES_TEXT}
              className="w-full rounded-xl border border-black/15 dark:border-white/10 bg-[#F5F5F5] dark:bg-[#0A0A0A] p-3 text-xs font-mono-tabular text-black dark:text-white focus:border-black dark:border-white focus:outline-none"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="min-h-[40px] rounded-xl bg-black text-white dark:bg-white dark:text-black px-4 text-xs font-semibold hover:opacity-85"
              >
                Save Proxy Override
              </button>
              <button
                type="button"
                onClick={async () => {
                  setProxyListText('');
                  saveCustomProxyListText('');
                  const saved = await saveProxyUrl(DEFAULT_PROXY_URL);
                  setProxyInput(saved);
                  setProxyStatus('Reset to default 3-proxy fallback chain.');
                  window.setTimeout(() => setProxyStatus(null), 3000);
                }}
                className="min-h-[40px] rounded-xl border border-black/15 dark:border-white/10 px-3 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/5"
              >
                Reset Proxies
              </button>
            </div>
            {proxyStatus && (
              <p className="text-xs text-[#E5E5E5] dark:text-black dark:text-white">{proxyStatus}</p>
            )}
          </form>
        </section>
      )}

      {/* Security Shield */}
      {showSection('security') && (
        <section className="rounded-2xl border border-black/20 dark:border-white/20 bg-white dark:bg-[#111111] p-5 space-y-4 shadow-sm dark:shadow-none">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-black/10 dark:bg-white/10 text-black dark:text-white dark:text-black dark:text-white">
                {scanReport?.overall === 'attention' || quarantined.length > 0 ? (
                  <ShieldAlert className="h-5 w-5 text-neutral-700 dark:text-neutral-300 dark:text-neutral-700 dark:text-neutral-300" />
                ) : (
                  <ShieldCheck className="h-5 w-5" />
                )}
              </div>
              <div>
                <h2 className="text-base font-semibold text-black dark:text-white">
                  AI Security Shield &amp; Auto-Heal
                </h2>
                <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  Scans remote JS plugins, repos, stream URLs, and local storage for unsafe payloads.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={scanning}
              onClick={() => void handleRunSafetyScan()}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-black text-white dark:bg-white dark:text-black px-4 text-xs font-semibold hover:opacity-85 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`} />
              <span>{scanning ? 'Scanning & Healing...' : 'Run Safety Scan'}</span>
            </button>
          </div>

          {scanReport && (
            <div className="space-y-2 rounded-xl border border-black/15 dark:border-white/10 bg-[#F5F5F5] dark:bg-[#0A0A0A] p-3.5">
              <p className="text-xs font-semibold text-black dark:text-white">
                {scanReport.overall === 'clean'
                  ? 'All checks passed — no unsafe scripts or links detected.'
                  : `Auto-Heal completed: ${scanReport.healedCount} repaired · ${scanReport.blockedCount} threat(s) quarantined.`}
              </p>
            </div>
          )}

          {incidents.length > 0 && (
            <div className="space-y-2 rounded-xl border border-black/15 dark:border-white/10 bg-[#F5F5F5] dark:bg-[#0A0A0A] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Recent Actions ({incidents.length})
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    await clearSecurityIncidents();
                    await loadAll();
                  }}
                  className="text-xs text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white"
                >
                  Clear
                </button>
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {incidents.slice(0, 6).map((inc) => (
                  <div key={inc.id} className="text-[11px] text-neutral-600 dark:text-neutral-400">
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                      {inc.target}
                    </span>{' '}
                    — {inc.reason}{' '}
                    <span className="text-[#E5E5E5] dark:text-black dark:text-white">({inc.actionTaken})</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Storage & Reset */}
      {showSection('storage') && (
        <section className="rounded-2xl border border-black/15 dark:border-white/10 bg-white dark:bg-[#111111] p-5 space-y-4 shadow-sm dark:shadow-none">
          <div className="flex items-center gap-2.5">
            <Database className="h-5 w-5 text-black dark:text-white dark:text-black dark:text-white" />
            <div>
              <h2 className="text-base font-semibold text-black dark:text-white">
                Storage, Cache &amp; Reset
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Manage cached feeds, playback history, saved watchlist, and player defaults.
              </p>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => {
                clearContentCache();
                clearPluginCache();
                setStorageNotice('Cleared in-memory feed and plugin cache.');
                window.setTimeout(() => setStorageNotice(null), 3000);
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/15 dark:border-white/10 bg-[#F5F5F5] dark:bg-[#0A0A0A] px-3 text-xs font-semibold text-black dark:text-white hover:border-black/40 dark:border-white/40"
            >
              <RefreshCw className="h-4 w-4 text-black dark:text-white dark:text-black dark:text-white" />
              <span>Clear Feed Cache</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                await clearHistory();
                setStorageNotice('Cleared watch history.');
                window.setTimeout(() => setStorageNotice(null), 3000);
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/15 dark:border-white/10 bg-[#F5F5F5] dark:bg-[#0A0A0A] px-3 text-xs font-semibold text-black dark:text-white hover:border-black/25 dark:border-white/25 hover:text-neutral-800 dark:text-neutral-200 dark:hover:text-neutral-800 dark:text-neutral-200"
            >
              <Trash2 className="h-4 w-4" />
              <span>Clear Watch History</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                await clearWatchlist();
                setStorageNotice('Cleared watchlist.');
                window.setTimeout(() => setStorageNotice(null), 3000);
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/15 dark:border-white/10 bg-[#F5F5F5] dark:bg-[#0A0A0A] px-3 text-xs font-semibold text-black dark:text-white hover:border-black/25 dark:border-white/25 hover:text-neutral-800 dark:text-neutral-200 dark:hover:text-neutral-800 dark:text-neutral-200"
            >
              <Trash2 className="h-4 w-4" />
              <span>Clear Watchlist</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                const defaults = await resetAppSettings();
                const pDefaults = resetPlayerPrefs();
                onSettingsChange(defaults);
                setPlayerPrefs(pDefaults);
                setStorageNotice('Reset player & app preferences to defaults.');
                window.setTimeout(() => setStorageNotice(null), 3000);
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/15 dark:border-white/10 bg-[#F5F5F5] dark:bg-[#0A0A0A] px-3 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:border-neutral-300 dark:hover:border-white/30"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reset Preferences</span>
            </button>
          </div>

          {storageNotice && (
            <p className="text-xs text-[#E5E5E5] dark:text-black dark:text-white">{storageNotice}</p>
          )}
        </section>
      )}
    </div>
  );
};
