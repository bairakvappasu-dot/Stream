import React, { useCallback, useEffect, useState } from 'react';
import { Bookmark, Home, Search, Settings, ShieldCheck } from 'lucide-react';
import {
  getActiveProviderId,
  loadAppSettings,
  loadProxyUrl,
  seedDefaultPluginsIfNeeded,
  setActiveProviderId,
} from '@/lib/db';
import { DEFAULT_APP_SETTINGS, type AppSettings } from '@/lib/playerPreferences';
import { resolveEnabledProviders } from '@/lib/plugins';
import { runFullSafetyScanAndHeal } from '@/lib/securityGuard';
import type { HistoryEntry, MediaItem, Provider } from '@/lib/types';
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
      provider: Provider;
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
  const [pluginErrors, setPluginErrors] = useState<
    Array<{ internalName: string; name: string; error: string }>
  >([]);
  const [activeProviderId, setActiveProvIdState] = useState<string>('');
  const [appSettings, setAppSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [booting, setBooting] = useState(true);

  const reloadProviders = useCallback(async () => {
    const [, , loadedSettings] = await Promise.all([
      loadProxyUrl(),
      runFullSafetyScanAndHeal(false).catch(() => null),
      loadAppSettings().catch(() => DEFAULT_APP_SETTINGS),
    ]);
    setAppSettings(loadedSettings);

    const installed = await seedDefaultPluginsIfNeeded([]);
    const { providers: resolved, errors } = await resolveEnabledProviders(installed);
    setProviders(resolved);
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
    document.documentElement.classList.add('dark');
    void reloadProviders();
  }, [reloadProviders]);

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
    <div className="min-h-screen bg-[#0B0F0E] text-[#F2F5F4] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 h-12 md:h-14 border-b border-white/10 bg-[#0B0F0E]/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-6 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => switchTopTab('home')}
            className="flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            <img
              src={spidyLogo}
              alt="SPIDY STREAM"
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-lg border border-[#22C55E]/40 object-cover shrink-0"
            />
            <span>SPIDY STREAM</span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-neutral-400">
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
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                    active ? 'text-[#22C55E] underline underline-offset-8' : ''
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
              onClick={() => switchTopTab('settings')}
              aria-label="Security Shield"
              title="Security Shield & Auto-Heal"
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border border-white/10 bg-[#121816] text-[#22C55E] hover:border-[#16A34A]/60 transition-colors shrink-0"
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
        {booting ? (
          <div className="py-12 text-center text-sm text-neutral-400">
            Loading extensions &amp; settings...
          </div>
        ) : activeRoute.page === 'home' ? (
          <HomePage
            providers={providers}
            activeProvider={activeProvider}
            pluginErrors={pluginErrors}
            onSelectProvider={handleSelectProvider}
            onOpenDetails={handleOpenDetails}
            onResumeHistory={handleResumeHistory}
            onOpenSettings={() => switchTopTab('settings')}
          />
        ) : activeRoute.page === 'search' ? (
          <SearchPage
            providers={providers}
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
      <nav className="fixed bottom-0 inset-x-0 z-40 h-14 pb-safe border-t border-white/10 bg-[#0B0F0E]/95 backdrop-blur-md md:hidden">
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
                  active ? 'text-[#22C55E]' : 'text-neutral-400'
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
