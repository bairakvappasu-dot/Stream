import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Folder,
  Home,
  Moon,
  Search,
  Settings,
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
import { isTorrentOrMagnet } from '@/lib/torrent';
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
import { TorrentPage } from '@/pages/TorrentPage';
import { SettingsPage } from '@/pages/SettingsPage';
import spidyLogo from '@/assets/images/spidy_stream_logo.png';

type TopTab = 'home' | 'search' | 'library' | 'torrent' | 'settings';

type RouteState =
  | { page: 'home' }
  | { page: 'search' }
  | { page: 'library' }
  | { page: 'torrent'; prefill?: string }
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
  if (h === 'search' || h === 'library' || h === 'torrent' || h === 'settings' || h === 'home') {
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
      if (
        h === 'home' ||
        h === 'search' ||
        h === 'library' ||
        h === 'torrent' ||
        h === 'settings'
      ) {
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

  const switchTopTab = (tab: TopTab, prefill?: string) => {
    if (typeof window !== 'undefined') {
      window.location.hash = `#/${tab}`;
    }
    if (tab === 'torrent') {
      setRouteStack([{ page: 'torrent', prefill }]);
      return;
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
    if (isTorrentOrMagnet(rawUrl)) {
      switchTopTab('torrent', rawUrl.trim());
      return;
    }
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

  const isFullBleedPage =
    activeRoute.page === 'home' ||
    activeRoute.page === 'details' ||
    activeRoute.page === 'player';

  const hideMobileNav = activeRoute.page === 'player' || activeRoute.page === 'details';

  return (
    <div className="min-h-screen bg-white text-black dark:bg-[#000000] dark:text-white flex flex-col transition-colors duration-200">
      {/* Desktop Minimal Monochrome Header (hidden on full-bleed mobile Home/Details/Player) */}
      <header
        className={`${
          isFullBleedPage ? 'hidden md:block' : 'block'
        } ${
          activeRoute.page === 'player' ? 'md:hidden' : ''
        } sticky top-0 z-30 h-13 border-b border-black/10 dark:border-white/10 bg-white/95 dark:bg-[#000000]/90 backdrop-blur-md`}
      >
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => switchTopTab('home')}
            className="flex items-center gap-2.5 text-sm sm:text-base font-bold tracking-tight text-black dark:text-white whitespace-nowrap shrink-0"
          >
            <img
              src={spidyLogo}
              alt="SPIDY STREAM"
              referrerPolicy="no-referrer"
              className="h-7 w-7 rounded-lg object-cover shrink-0 border border-black/15 dark:border-white/15"
            />
            <span>SPIDY STREAM</span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-neutral-500 dark:text-neutral-400">
            {(
              [
                { id: 'home', label: 'Home' },
                { id: 'search', label: 'Search' },
                { id: 'library', label: 'Library' },
                { id: 'torrent', label: 'Magnet' },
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
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-black dark:hover:text-white ${
                    active ? 'text-black dark:text-white font-semibold underline underline-offset-8' : ''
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
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-full border border-black/15 dark:border-white/15 bg-neutral-100 dark:bg-[#141414] text-black dark:text-white hover:opacity-80 transition-opacity shrink-0"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={
          isFullBleedPage
            ? 'w-full flex-1'
            : 'mx-auto w-full max-w-7xl flex-1 px-4 pt-5 pb-20 sm:px-6 md:pb-10'
        }
      >
        {disabledToast && (
          <div
            role="status"
            className={`${
              isFullBleedPage ? 'mx-4 mt-3 max-w-7xl md:mx-auto' : ''
            } mb-4 flex items-center justify-between gap-3 rounded-2xl border border-black/25 dark:border-white/25 bg-neutral-100 dark:bg-[#141414] px-4 py-3 text-xs text-black dark:text-white`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span className="truncate font-medium">{disabledToast}</span>
            </div>
            <button
              type="button"
              onClick={() => setDisabledToast(null)}
              aria-label="Dismiss notification"
              className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg hover:bg-black/10 dark:hover:bg-white/10 shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {booting ? (
          <div className="py-16 text-center text-sm text-neutral-500">
            Loading...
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
            onOpenSearch={() => switchTopTab('search')}
            onOpenTorrent={(prefill) => switchTopTab('torrent', prefill)}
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
        ) : activeRoute.page === 'torrent' ? (
          <TorrentPage
            initialInput={activeRoute.prefill}
            onConsumeInitialInput={() =>
              setRouteStack((prev) =>
                prev.map((r, i) =>
                  i === prev.length - 1 && r.page === 'torrent' ? { page: 'torrent' } : r
                )
              )
            }
            onPlayStreamUrl={handlePlayDirectStream}
          />
        ) : activeRoute.page === 'settings' ? (
          <SettingsPage
            appSettings={appSettings}
            onSettingsChange={setAppSettings}
            onPluginsChanged={reloadProviders}
            onPlayDirectStream={handlePlayDirectStream}
            onOpenTorrent={(prefill) => switchTopTab('torrent', prefill)}
          />
        ) : activeRoute.page === 'details' ? (
          <DetailsPage
            provider={activeRoute.provider}
            item={activeRoute.item}
            onBack={popRoute}
            onPlayEpisode={handlePlayEpisode}
            onOpenSearch={() => switchTopTab('search')}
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

      {/* Mobile 5-Icon Minimal Monochrome Bottom Navigation Bar */}
      {!hideMobileNav && (
        <nav className="fixed bottom-0 inset-x-0 z-40 h-15 pb-safe border-t border-black/10 dark:border-white/10 bg-white/95 dark:bg-[#0A0A0A]/95 backdrop-blur-md md:hidden">
          <div className="grid h-full grid-cols-5 items-center px-1">
            {(
              [
                { id: 'home', label: 'Home', icon: Home },
                { id: 'search', label: 'Search', icon: Search },
                { id: 'library', label: 'Library', icon: Folder },
                { id: 'torrent', label: 'Magnet', icon: Download },
                { id: 'settings', label: 'Settings', icon: Settings },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeRoute.page === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-label={tab.label}
                  onClick={() => switchTopTab(tab.id)}
                  className="flex h-full items-center justify-center"
                >
                  <div
                    className={`flex h-9 w-12 items-center justify-center rounded-full transition-colors ${
                      active
                        ? 'bg-black text-white dark:bg-white dark:text-black'
                        : 'text-neutral-500 dark:text-neutral-400'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}

export default App;
