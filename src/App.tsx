import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Home,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import {
  getActiveProviderId,
  loadAppSettings,
  loadProxyUrl,
  saveAppSettings,
  seedDefaultPluginsIfNeeded,
  setActiveProviderId,
} from '@/lib/db';
import { hydrateAllPluginHealth } from '@/lib/health';
import {
  DEFAULT_APP_SETTINGS,
  resolveEffectiveDark,
  validateDirectStreamUrl,
  type AppSettings,
} from '@/lib/playerPreferences';
import { onPluginAutoDisabled, resolveEnabledProviders } from '@/lib/plugins';
import { runFullSafetyScanAndHeal } from '@/lib/securityGuard';
import type {
  HistoryEntry,
  InstalledPlugin,
  MediaItem,
  PluginHealth,
  PluginStatus,
  Provider,
} from '@/lib/types';
import { HomePage } from '@/pages/HomePage';
import { SearchPage } from '@/pages/SearchPage';
import { DetailsPage } from '@/pages/DetailsPage';
import { PlayerPage } from '@/pages/PlayerPage';
import { LibraryPage } from '@/pages/LibraryPage';
import { SettingsPage } from '@/pages/SettingsPage';
import spidyLogo from '@/assets/images/spidy_stream_logo_1797159245902.jpg';

type RouteState =
  | { page: 'home' }
  | { page: 'search' }
  | { page: 'library' }
  | { page: 'settings' }
  | { page: 'details'; provider: Provider; item: MediaItem }
  | {
      page: 'player';
      provider: Provider | null;
      directStreamUrl?: string;
      episodeUrl: string;
      mediaUrl: string;
      title: string;
      parentTitle?: string;
      poster?: string;
      episodes?: MediaItem[];
      initialServerIndex?: number;
    };

function readInitialTab(): RouteState {
  if (typeof window === 'undefined') return { page: 'home' };
  const h = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (h === 'search' || h === 'library' || h === 'settings' || h === 'home') {
    return { page: h };
  }
  return { page: 'home' };
}

export function App() {
  const [routeStack, setRouteStack] = useState<RouteState[]>(() => [readInitialTab()]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [skippedPlugins, setSkippedPlugins] = useState<
    Array<{ plugin: InstalledPlugin; health: PluginHealth }>
  >([]);
  const [pluginErrors, setPluginErrors] = useState<
    Array<{ internalName: string; name: string; status?: PluginStatus; error: string }>
  >([]);
  const [disabledToast, setDisabledToast] = useState<string | null>(null);
  const [activeProviderId, setActiveProvIdState] = useState<string>('');
  const [appSettings, setAppSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ?? true
      : true
  );
  const [booting, setBooting] = useState(true);

  const reloadProviders = useCallback(async () => {
    const [, , loadedSettings] = await Promise.all([
      loadProxyUrl(),
      hydrateAllPluginHealth(),
      loadAppSettings().catch(() => DEFAULT_APP_SETTINGS),
    ]);
    void runFullSafetyScanAndHeal(false).catch(() => null);
    setAppSettings(loadedSettings);

    const installed = await seedDefaultPluginsIfNeeded([]);
    const { providers: resolved, skipped, errors } = await resolveEnabledProviders(installed);
    setProviders(resolved);
    setSkippedPlugins(skipped);
    setPluginErrors(errors);

    const savedId = await getActiveProviderId();
    setActiveProvIdState((prev) => {
      const candidate = prev || savedId || '';
      if (resolved.some((p) => p.internalName === candidate)) {
        return candidate;
      }
      return resolved[0]?.internalName || '';
    });
    setBooting(false);
  }, []);

  useEffect(() => {
    void reloadProviders();
    const unsub = onPluginAutoDisabled(({ name, detail }) => {
      setDisabledToast(
        `Plugin "${name}" was auto-disabled after 3 consecutive crashes (${detail}).`
      );
      void reloadProviders();
    });
    return unsub;
  }, [reloadProviders]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    mq.addEventListener?.('change', listener);
    return () => mq.removeEventListener?.('change', listener);
  }, []);

  const isDark = resolveEffectiveDark(appSettings.themeMode, systemDark);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  useEffect(() => {
    const onHashChange = () => {
      const h = window.location.hash.replace(/^#\/?/, '').toLowerCase();
      if (h === 'home' || h === 'search' || h === 'library' || h === 'settings') {
        setRouteStack([{ page: h }]);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const activeRoute = routeStack[routeStack.length - 1] || { page: 'home' };
  const activeProvider =
    providers.find((p) => p.internalName === activeProviderId) || providers[0] || null;

  const pushRoute = (next: RouteState) => {
    setRouteStack((prev) => [...prev, next]);
  };

  const popRoute = () => {
    setRouteStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : [{ page: 'home' }]));
  };

  const switchTopTab = (tab: 'home' | 'search' | 'library' | 'settings') => {
    if (typeof window !== 'undefined') {
      window.location.hash = `#/${tab}`;
    }
    setRouteStack([{ page: tab }]);
  };

  const handleToggleQuickTheme = async () => {
    const nextMode = isDark ? 'light' : 'dark';
    const updated = await saveAppSettings({ themeMode: nextMode });
    setAppSettings(updated);
  };

  const handleSelectProvider = (internalName: string) => {
    setActiveProvIdState(internalName);
    void setActiveProviderId(internalName);
  };

  const handleOpenDetails = (provider: Provider, item: MediaItem) => {
    pushRoute({ page: 'details', provider, item });
  };

  const handlePlayEpisode = (
    provider: Provider,
    episode: MediaItem,
    title: string,
    poster?: string,
    episodes?: MediaItem[],
    parentTitle?: string,
    initialServerIndex?: number
  ) => {
    const currentDetails =
      activeRoute.page === 'details' ? activeRoute.item.url : episode.url;
    pushRoute({
      page: 'player',
      provider,
      episodeUrl: episode.url,
      mediaUrl: currentDetails,
      title,
      parentTitle: parentTitle || title,
      poster,
      episodes,
      initialServerIndex,
    });
  };

  const handlePlayDirectStream = (rawUrl: string, customTitle?: string) => {
    const cleanUrl = validateDirectStreamUrl(rawUrl);
    let derivedName = customTitle?.trim() || '';
    if (!derivedName) {
      try {
        derivedName = new URL(cleanUrl).pathname.split('/').pop() || 'Network Stream';
      } catch {
        derivedName = 'Network Stream';
      }
    }
    pushRoute({
      page: 'player',
      provider: null,
      directStreamUrl: cleanUrl,
      episodeUrl: cleanUrl,
      mediaUrl: cleanUrl,
      title: derivedName,
      parentTitle: derivedName,
    });
  };

  const handleSwitchEpisodeInPlayer = (episode: MediaItem) => {
    setRouteStack((prev) => {
      const top = prev[prev.length - 1];
      if (!top || top.page !== 'player') return prev;
      const baseTitle = top.parentTitle || top.title;
      const nextTitle =
        episode.title && episode.title !== baseTitle
          ? `${baseTitle} — ${episode.title}`
          : episode.title || baseTitle;
      const updated: RouteState = {
        ...top,
        episodeUrl: episode.url,
        title: nextTitle,
        poster: episode.poster || top.poster,
        initialServerIndex: undefined,
      };
      return [...prev.slice(0, -1), updated];
    });
  };

  const handleResumeHistory = (entry: HistoryEntry) => {
    if (entry.providerInternalName === 'network-stream') {
      pushRoute({
        page: 'player',
        provider: null,
        directStreamUrl: entry.mediaUrl,
        episodeUrl: entry.url,
        mediaUrl: entry.mediaUrl,
        title: entry.title,
        poster: entry.poster,
      });
      return;
    }
    const prov =
      providers.find((p) => p.internalName === entry.providerInternalName) || activeProvider;
    if (!prov) {
      switchTopTab('settings');
      return;
    }
    pushRoute({
      page: 'player',
      provider: prov,
      episodeUrl: entry.url,
      mediaUrl: entry.mediaUrl,
      title: entry.title,
      poster: entry.poster,
    });
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-slate-900 dark:bg-[#0B0F0E] dark:text-[#F2F5F4] flex flex-col transition-colors duration-200">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 h-12 md:h-14 border-b border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#0B0F0E]/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => switchTopTab('home')}
            className="flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            <img
              src={spidyLogo}
              alt="SPIDY STREAM"
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-lg border border-[#16A34A]/40 object-cover shrink-0"
            />
            <span>SPIDY STREAM</span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-neutral-400">
            {(
              [
                { id: 'home', label: 'Home' },
                { id: 'search', label: 'Search' },
                { id: 'library', label: 'Library' },
                { id: 'settings', label: 'Settings' },
              ] as const
            ).map((navItem) => {
              const active = activeRoute.page === navItem.id;
              return (
                <button
                  key={navItem.id}
                  type="button"
                  data-testid={`nav-${navItem.id}`}
                  onClick={() => switchTopTab(navItem.id)}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-950 dark:hover:text-white ${
                    active ? 'text-[#15803D] dark:text-[#22C55E] underline underline-offset-8' : ''
                  }`}
                >
                  {navItem.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="theme-toggle-btn"
              onClick={() => void handleToggleQuickTheme()}
              aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              title={isDark ? 'Light Mode' : 'Dark Mode'}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#121816] text-slate-700 dark:text-neutral-200 hover:border-[#16A34A]/60 transition-colors shrink-0"
            >
              {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-slate-700" />}
            </button>

            <button
              type="button"
              onClick={() => switchTopTab('settings')}
              aria-label="Security Shield"
              title="Security Shield & Auto-Heal"
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#121816] text-[#15803D] dark:text-[#22C55E] hover:border-[#16A34A]/60 transition-colors shrink-0"
            >
              <ShieldCheck className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => switchTopTab('settings')}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 text-xs font-semibold text-white hover:bg-[#15803D] transition-colors whitespace-nowrap shrink-0"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>Settings</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-5 pb-20 sm:px-6 md:pb-10">
        {disabledToast && (
          <div
            role="status"
            className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
              <span className="truncate font-medium">{disabledToast}</span>
            </div>
            <button
              type="button"
              onClick={() => setDisabledToast(null)}
              aria-label="Dismiss notification"
              className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg hover:bg-amber-500/20 shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {booting ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-neutral-400">
            Loading extensions &amp; settings...
          </div>
        ) : activeRoute.page === 'home' ? (
          <HomePage
            providers={providers}
            activeProvider={activeProvider}
            skippedPlugins={skippedPlugins}
            pluginErrors={pluginErrors}
            isDark={isDark}
            onToggleTheme={() => void handleToggleQuickTheme()}
            onSelectProvider={handleSelectProvider}
            onOpenDetails={handleOpenDetails}
            onResumeHistory={handleResumeHistory}
            onPlayDirectStream={handlePlayDirectStream}
            onOpenSettings={() => switchTopTab('settings')}
          />
        ) : activeRoute.page === 'search' ? (
          <SearchPage
            providers={providers}
            skippedPlugins={skippedPlugins}
            onOpenDetails={handleOpenDetails}
            onOpenSettings={() => switchTopTab('settings')}
          />
        ) : activeRoute.page === 'library' ? (
          <LibraryPage
            providers={providers}
            onOpenDetails={handleOpenDetails}
            onResumeHistory={handleResumeHistory}
          />
        ) : activeRoute.page === 'settings' ? (
          <SettingsPage
            appSettings={appSettings}
            onSettingsChange={setAppSettings}
            onPluginsChanged={reloadProviders}
            onPlayDirectStream={handlePlayDirectStream}
          />
        ) : activeRoute.page === 'details' ? (
          <DetailsPage
            provider={activeRoute.provider}
            item={activeRoute.item}
            onBack={popRoute}
            onPlayEpisode={handlePlayEpisode}
            onOpenSettings={() => switchTopTab('settings')}
          />
        ) : (
          <PlayerPage
            provider={activeRoute.provider}
            directStreamUrl={activeRoute.directStreamUrl}
            episodeUrl={activeRoute.episodeUrl}
            mediaUrl={activeRoute.mediaUrl}
            title={activeRoute.title}
            poster={activeRoute.poster}
            episodes={activeRoute.episodes}
            initialServerIndex={activeRoute.initialServerIndex}
            appSettings={appSettings}
            onBack={popRoute}
            onOpenSettings={() => switchTopTab('settings')}
            onSwitchEpisode={handleSwitchEpisodeInPlayer}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation */}
      <nav className="fixed bottom-0 inset-x-0 z-40 h-14 pb-safe border-t border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#0B0F0E]/95 backdrop-blur-md md:hidden">
        <div className="grid h-full grid-cols-4 items-center">
          {(
            [
              { id: 'home', label: 'Home', icon: Home },
              { id: 'search', label: 'Search', icon: Search },
              { id: 'library', label: 'Library', icon: Bookmark },
              { id: 'settings', label: 'Settings', icon: Settings },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeRoute.page === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchTopTab(tab.id)}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  active ? 'text-[#15803D] dark:text-[#22C55E]' : 'text-slate-500 dark:text-neutral-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default App;
