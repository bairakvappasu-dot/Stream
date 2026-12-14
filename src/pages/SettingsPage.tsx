import React, { useEffect, useState } from 'react';
import {
  Check,
  Database,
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
  PLAYBACK_SPEEDS,
  SEEK_STEPS,
  type AppSettings,
  type AspectMode,
  type DecoderMode,
  type PreferredQuality,
  type ThemeMode,
} from '@/lib/playerPreferences';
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

type SettingsSectionFilter = 'all' | 'player' | 'extensions' | 'security' | 'storage';

export const SettingsPage: React.FC<{
  appSettings: AppSettings;
  onSettingsChange: (next: AppSettings) => void;
  onPluginsChanged: () => Promise<void>;
  onPlayDirectStream: (url: string, title?: string) => void;
}> = ({ appSettings, onSettingsChange, onPluginsChanged, onPlayDirectStream }) => {
  const [activeFilter, setActiveFilter] = useState<SettingsSectionFilter>('all');
  const [settingsSavedNotice, setSettingsSavedNotice] = useState<string | null>(null);

  const [networkUrlInput, setNetworkUrlInput] = useState('');
  const [networkUrlError, setNetworkUrlError] = useState<string | null>(null);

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
  const [storageNotice, setStorageNotice] = useState<string | null>(null);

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

  useEffect(() => {
    void loadAll();
  }, []);

  const updatePlayerSetting = async <K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K]
  ) => {
    const updated = await saveAppSettings({ [key]: value });
    onSettingsChange(updated);
    setSettingsSavedNotice('Preferences saved');
    window.setTimeout(() => setSettingsSavedNotice(null), 2000);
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
    setProxyInput(saved);
    clearPluginCache();
    clearContentCache();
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
    if (plugin.apiVersion > 1) {
      setPluginActionError(
        `Plugin "${plugin.name}" requires apiVersion ${plugin.apiVersion} (max supported: 1).`
      );
      return;
    }
    await setPluginEnabled(plugin.internalName, !plugin.enabled);
    clearContentCache();
    await loadAll();
    await onPluginsChanged();
  };

  const installedMap = new Map(installed.map((p) => [p.internalName, p]));

  const showSection = (sec: Exclude<SettingsSectionFilter, 'all'>) =>
    activeFilter === 'all' || activeFilter === sec;

  return (
    <div className="space-y-6 pb-10">
      {/* Header & Section Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Settings &amp; Pro Player Suite
          </h1>
          <p className="text-xs text-slate-500 dark:text-neutral-400">
            Appearance (Dark/Light), Pro playback controls, audio tracks/boost/sync, decoding, extensions, security, and storage.
          </p>
        </div>
        {settingsSavedNotice && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D] dark:text-[#22C55E]">
            <Check className="h-4 w-4" />
            <span>{settingsSavedNotice}</span>
          </span>
        )}
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            { id: 'all', label: 'All Settings' },
            { id: 'player', label: 'Theme & Player' },
            { id: 'extensions', label: 'Extensions' },
            { id: 'security', label: 'Security & Proxy' },
            { id: 'storage', label: 'Storage & Reset' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveFilter(tab.id)}
            className={`min-h-[40px] rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              activeFilter === tab.id
                ? 'bg-[#16A34A] text-white'
                : 'border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] text-slate-700 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1. Theme, Network Stream & Pro Player Settings */}
      {showSection('player') && (
        <>
          <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-5 space-y-5 shadow-sm dark:shadow-none">
            <div className="flex items-center gap-2.5">
              <Sliders className="h-5 w-5 text-[#16A34A] dark:text-[#22C55E]" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Appearance, Decoder &amp; Pro Player Preferences
                </h2>
                <p className="text-xs text-slate-500 dark:text-neutral-400">
                  Inspired by VLC, MX Player, Next Player, Nova, Just Player, KMPlayer, MPV, and BSPlayer.
                </p>
              </div>
            </div>

            {/* Theme Mode Selector */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-neutral-300">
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
                      onClick={() => void updatePlayerSetting('themeMode', mode.id as ThemeMode)}
                      className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#16A34A] text-white'
                          : 'border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] text-slate-700 dark:text-neutral-300'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{mode.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {/* Default Playback Speed */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-neutral-300">
                  Default Playback Speed (0.25x – 3.0x)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PLAYBACK_SPEEDS.map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => void updatePlayerSetting('defaultPlaybackSpeed', spd)}
                      className={`min-h-[38px] rounded-xl px-2.5 text-xs font-mono-tabular font-semibold transition-colors ${
                        appSettings.defaultPlaybackSpeed === spd
                          ? 'bg-[#16A34A] text-white'
                          : 'border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] text-slate-700 dark:text-neutral-300'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              {/* Seek Step Interval */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-neutral-300">
                  Skip / Double-Tap Interval
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {SEEK_STEPS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => void updatePlayerSetting('seekStepSec', sec)}
                      className={`min-h-[38px] rounded-xl px-3 text-xs font-mono-tabular font-semibold transition-colors ${
                        appSettings.seekStepSec === sec
                          ? 'bg-[#16A34A] text-white'
                          : 'border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] text-slate-700 dark:text-neutral-300'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              {/* Decoder Mode (MX Player / BSPlayer) */}
              <div className="space-y-2">
                <label
                  htmlFor="settings-decoder-mode"
                  className="block text-xs font-medium text-slate-700 dark:text-neutral-300"
                >
                  Decoder Engine (HW+ / Multi-Core SW)
                </label>
                <select
                  id="settings-decoder-mode"
                  value={appSettings.decoderMode}
                  onChange={(e) =>
                    void updatePlayerSetting('decoderMode', e.target.value as DecoderMode)
                  }
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] px-3 text-xs font-medium text-slate-900 dark:text-white focus:border-[#16A34A] focus:outline-none"
                >
                  <option value="auto">Auto (HW+ with SW Fallback)</option>
                  <option value="hw">Hardware (HW+ Accelerated)</option>
                  <option value="sw">Software / Extension (SW Multi-Core)</option>
                </select>
              </div>

              {/* Default Audio Boost (MX / VLC up to 200%) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="settings-audio-boost"
                    className="text-xs font-medium text-slate-700 dark:text-neutral-300"
                  >
                    Default Audio Volume Boost
                  </label>
                  <span className="text-xs font-mono-tabular font-semibold text-[#15803D] dark:text-[#22C55E]">
                    {appSettings.audioBoostPercent}%
                  </span>
                </div>
                <input
                  id="settings-audio-boost"
                  type="range"
                  min={100}
                  max={200}
                  step={10}
                  value={appSettings.audioBoostPercent}
                  onChange={(e) =>
                    void updatePlayerSetting('audioBoostPercent', Number(e.target.value))
                  }
                  className="w-full cursor-pointer accent-[#16A34A]"
                />
              </div>

              {/* Preferred Quality */}
              <div className="space-y-2">
                <label
                  htmlFor="settings-preferred-quality"
                  className="block text-xs font-medium text-slate-700 dark:text-neutral-300"
                >
                  Preferred Server Quality
                </label>
                <select
                  id="settings-preferred-quality"
                  value={appSettings.preferredQuality}
                  onChange={(e) =>
                    void updatePlayerSetting('preferredQuality', e.target.value as PreferredQuality)
                  }
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] px-3 text-xs font-medium text-slate-900 dark:text-white focus:border-[#16A34A] focus:outline-none"
                >
                  <option value="auto">Auto (First Working Server)</option>
                  <option value="1080p">1080p Full HD / 4K / 8K</option>
                  <option value="720p">720p HD</option>
                  <option value="480p">480p Data Saver</option>
                </select>
              </div>

              {/* Default Aspect Mode */}
              <div className="space-y-2">
                <label
                  htmlFor="settings-aspect-mode"
                  className="block text-xs font-medium text-slate-700 dark:text-neutral-300"
                >
                  Default Video Scaling / Aspect Ratio
                </label>
                <select
                  id="settings-aspect-mode"
                  value={appSettings.defaultAspectMode}
                  onChange={(e) =>
                    void updatePlayerSetting('defaultAspectMode', e.target.value as AspectMode)
                  }
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] px-3 text-xs font-medium text-slate-900 dark:text-white focus:border-[#16A34A] focus:outline-none"
                >
                  <option value="contain">Fit (Original Aspect)</option>
                  <option value="cover">Zoom (Crop to Fill)</option>
                  <option value="fill">Fill (Stretch Screen)</option>
                  <option value="16:9">16:9 Widescreen</option>
                  <option value="4:3">4:3 Classic</option>
                </select>
              </div>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E]">
              {(
                [
                  {
                    key: 'autoPlayNext',
                    title: 'Auto-Play Next Episode',
                    desc: 'Automatically start the next episode when the current one finishes.',
                  },
                  {
                    key: 'rememberPosition',
                    title: 'Remember Playback Position',
                    desc: 'Resume movies and episodes from your last watched timestamp.',
                  },
                  {
                    key: 'enableGestures',
                    title: 'Gesture Controls (Double-Tap & Swipe)',
                    desc: 'Double-tap seek, horizontal drag scrub, and brightness/volume swipes.',
                  },
                  {
                    key: 'defaultSubtitlesEnabled',
                    title: 'Auto-Enable Subtitles',
                    desc: 'Automatically activate subtitle tracks when streams include captions.',
                  },
                  {
                    key: 'backgroundPlay',
                    title: 'Background Audio & Pop-up PiP',
                    desc: 'Keep audio playing in background / Picture-in-Picture mode.',
                  },
                  {
                    key: 'autoFrameRate',
                    title: 'Auto Frame Rate & HDR Sync',
                    desc: 'Match display refresh rate seamlessly for smooth cinema motion.',
                  },
                ] as const
              ).map((item) => {
                const checked = appSettings[item.key];
                return (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-4 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-neutral-400">{item.desc}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={checked}
                      aria-label={item.title}
                      onClick={() => void updatePlayerSetting(item.key, !checked)}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                        checked ? 'bg-[#16A34A]' : 'bg-slate-300 dark:bg-white/15'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                          checked ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Direct Network Stream URL Launcher */}
          <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-5 space-y-3 shadow-sm dark:shadow-none">
            <div className="flex items-center gap-2.5">
              <Link2 className="h-5 w-5 text-[#16A34A] dark:text-[#22C55E]" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Direct Network Stream Player
                </h2>
                <p className="text-xs text-slate-500 dark:text-neutral-400">
                  Launch any HTTP/HTTPS video or HLS/DASH stream URL directly (VLC &amp; KMPlayer style).
                </p>
              </div>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setNetworkUrlError(null);
                try {
                  onPlayDirectStream(networkUrlInput);
                  setNetworkUrlInput('');
                } catch (err) {
                  setNetworkUrlError(err instanceof Error ? err.message : String(err));
                }
              }}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="url"
                value={networkUrlInput}
                onChange={(e) => setNetworkUrlInput(e.target.value)}
                placeholder="https://.../master.m3u8 or .mp4"
                aria-label="Direct stream URL"
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] px-3 text-xs font-mono-tabular text-slate-900 dark:text-white focus:border-[#16A34A] focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-4 text-xs font-semibold text-white hover:bg-[#15803D] whitespace-nowrap"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Play Stream</span>
              </button>
            </form>
            {networkUrlError && <p className="text-xs text-red-500">{networkUrlError}</p>}
          </section>
        </>
      )}

      {/* 2. Security Shield & Network Proxy */}
      {showSection('security') && (
        <>
          <section className="rounded-2xl border border-[#16A34A]/30 bg-white dark:bg-[#121816] p-5 space-y-4 shadow-sm dark:shadow-none">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#16A34A]/15 text-[#16A34A] dark:text-[#22C55E]">
                  {scanReport?.overall === 'attention' || quarantined.length > 0 ? (
                    <ShieldAlert className="h-5 w-5 text-amber-500 dark:text-amber-400" />
                  ) : (
                    <ShieldCheck className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    AI Security Shield &amp; Auto-Heal
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-neutral-400">
                    Scans remote JS plugins, repos, stream URLs, and local storage for malicious scripts or unsafe links and auto-repairs issues.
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
              <div className="space-y-2 rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] p-3.5">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  {scanReport.overall === 'clean'
                    ? 'All checks passed — no malicious scripts or unsafe links detected.'
                    : `Auto-Heal completed: ${scanReport.healedCount} repaired · ${scanReport.blockedCount} threat(s) quarantined.`}
                </p>
                <div className="divide-y divide-slate-200 dark:divide-white/10">
                  {scanReport.checks.map((chk) => (
                    <div
                      key={chk.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                    >
                      <span className="font-medium text-slate-700 dark:text-neutral-200">
                        {chk.label}
                      </span>
                      <span
                        className={
                          chk.status === 'blocked'
                            ? 'text-red-500 dark:text-red-300'
                            : chk.status === 'healed'
                              ? 'text-amber-600 dark:text-amber-300'
                              : 'text-[#15803D] dark:text-[#22C55E]'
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
              <div className="space-y-2 rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                    Recent Auto-Heal &amp; Quarantine Actions ({incidents.length})
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      await clearSecurityIncidents();
                      await loadAll();
                    }}
                    className="text-xs text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    Clear
                  </button>
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {incidents.slice(0, 6).map((inc) => (
                    <div key={inc.id} className="text-[11px] text-slate-600 dark:text-neutral-400">
                      <span className="font-semibold text-slate-800 dark:text-neutral-200">
                        {inc.target}
                      </span>{' '}
                      — {inc.reason}{' '}
                      <span className="text-[#15803D] dark:text-[#22C55E]">({inc.actionTaken})</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-5 space-y-3 shadow-sm dark:shadow-none">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">CORS Proxy URL</h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-neutral-400">
                External scrapes route through px(url). If corsproxy.io returns HTTP 403, the app automatically falls back to direct CORS or your custom proxy URL.
              </p>
            </div>

            <form onSubmit={(e) => void handleSaveProxy(e)} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={proxyInput}
                onChange={(e) => setProxyInput(e.target.value)}
                placeholder="direct or https://corsproxy.io/?key=YOUR_KEY&url="
                aria-label="Proxy URL"
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] px-3 text-xs font-mono-tabular text-slate-900 dark:text-white focus:border-[#16A34A] focus:outline-none"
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
                    clearContentCache();
                    setProxyStatus('Switched to Direct CORS mode (no third-party proxy).');
                    window.setTimeout(() => setProxyStatus(null), 3000);
                  }}
                  className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 px-3 text-xs font-medium text-slate-700 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap"
                >
                  Direct (No 403)
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const saved = await saveProxyUrl(DEFAULT_PROXY_URL);
                    setProxyInput(saved);
                    clearPluginCache();
                    clearContentCache();
                    setProxyStatus('Reset to https://corsproxy.io/? (with auto CORS fallback)');
                    window.setTimeout(() => setProxyStatus(null), 3000);
                  }}
                  className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 px-3 text-xs font-medium text-slate-600 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap"
                >
                  Reset
                </button>
              </div>
            </form>
            {proxyStatus && (
              <p className="text-xs text-[#15803D] dark:text-[#22C55E]">{proxyStatus}</p>
            )}
          </section>
        </>
      )}

      {/* 3. Extensions */}
      {showSection('extensions') && (
        <>
          <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-5 space-y-4 shadow-sm dark:shadow-none">
            <div className="flex items-center gap-2.5">
              <Puzzle className="h-5 w-5 text-[#16A34A] dark:text-[#22C55E]" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Extensions · Add Repository
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-neutral-400">
                  Paste an HTTPS repo JSON URL. Browser extensions require jsDelivr ES module URLs and apiVersion &lt;= 1; Android builds also execute .cs3 DEX plugins.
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
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] px-3 text-xs font-mono-tabular text-slate-900 dark:text-white focus:border-[#16A34A] focus:outline-none"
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

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Installed Plugins ({installed.length})
            </h2>

            {installed.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-6 text-center text-xs text-slate-500 dark:text-neutral-400">
                No plugins installed yet. Install a plugin from a repository below.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816]">
                {installed.map((plugin) => (
                  <div
                    key={plugin.internalName}
                    className="flex flex-wrap items-center justify-between gap-3 p-4"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {plugin.name}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-neutral-400">
                        {plugin.internalName} · v{plugin.version} · API v{plugin.apiVersion} · {plugin.lang || 'en'}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] font-mono-tabular text-slate-400 dark:text-neutral-500">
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
                            : 'border border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-neutral-300'
                        }`}
                      >
                        {plugin.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleUninstall(plugin.internalName)}
                        className="min-h-[40px] rounded-xl border border-red-500/30 px-3 text-xs font-semibold text-red-500 dark:text-red-300 hover:bg-red-500/10 whitespace-nowrap"
                      >
                        Uninstall
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Repositories ({repos.length})
            </h2>

            {repos.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-6 text-center text-xs text-slate-500 dark:text-neutral-400">
                No repositories added yet. Paste your repo JSON URL above.
              </div>
            ) : (
              repos.map((group) => (
                <div
                  key={group.url}
                  className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {group.name}
                      </h3>
                      {group.description && (
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-neutral-400">
                          {group.description}
                        </p>
                      )}
                      <p className="mt-0.5 truncate text-[11px] font-mono-tabular text-slate-400 dark:text-neutral-500">
                        {group.url} · Manifest v{group.manifestVersion || 1}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleRemoveRepo(group.url)}
                      aria-label={`Remove ${group.name}`}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-red-500 dark:text-red-400 hover:bg-red-500/10 shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="divide-y divide-slate-200 dark:divide-white/10 border-t border-slate-200 dark:border-white/10 pt-2">
                    {group.plugins.map((plug) => {
                      const isInstalled = installedMap.has(plug.internalName);
                      const unsupportedApi = plug.apiVersion > 1;
                      const isCs3 = /\.cs3(\?|$)/i.test(plug.url);
                      const isJsDelivr = isValidJsDelivrPluginUrl(plug.url);
                      const canInstall = !unsupportedApi && isJsDelivr;
                      return (
                        <div
                          key={plug.internalName}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                              {plug.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-neutral-400">
                              {plug.className} · v{plug.version} · API v{plug.apiVersion}
                              {unsupportedApi
                                ? ' (Unsupported: API > 1)'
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
                              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-white/15 px-3.5 text-xs font-semibold text-slate-600 dark:text-neutral-300 hover:text-red-500 dark:hover:text-red-300 whitespace-nowrap"
                            >
                              Uninstall
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={!canInstall}
                              onClick={() => void handleInstall(plug, group.url, false)}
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
              ))
            )}
          </section>
        </>
      )}

      {/* 4. Storage & Maintenance */}
      {showSection('storage') && (
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-5 space-y-4 shadow-sm dark:shadow-none">
          <div className="flex items-center gap-2.5">
            <Database className="h-5 w-5 text-[#16A34A] dark:text-[#22C55E]" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Storage, Cache &amp; Reset
              </h2>
              <p className="text-xs text-slate-500 dark:text-neutral-400">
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
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] px-3 text-xs font-semibold text-slate-900 dark:text-white hover:border-[#16A34A]/60"
            >
              <RefreshCw className="h-4 w-4 text-[#16A34A] dark:text-[#22C55E]" />
              <span>Clear Feed Cache</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                await clearHistory();
                setStorageNotice('Cleared watch history.');
                window.setTimeout(() => setStorageNotice(null), 3000);
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] px-3 text-xs font-semibold text-slate-900 dark:text-white hover:border-red-500/40 hover:text-red-500 dark:hover:text-red-300"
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
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] px-3 text-xs font-semibold text-slate-900 dark:text-white hover:border-red-500/40 hover:text-red-500 dark:hover:text-red-300"
            >
              <Trash2 className="h-4 w-4" />
              <span>Clear Watchlist</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                const defaults = await resetAppSettings();
                onSettingsChange(defaults);
                setStorageNotice('Reset player & app preferences to defaults.');
                window.setTimeout(() => setStorageNotice(null), 3000);
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] px-3 text-xs font-semibold text-slate-700 dark:text-neutral-200 hover:border-slate-300 dark:hover:border-white/30"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reset Preferences</span>
            </button>
          </div>

          {storageNotice && (
            <p className="text-xs text-[#15803D] dark:text-[#22C55E]">{storageNotice}</p>
          )}
        </section>
      )}
    </div>
  );
};
