import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  FolderPlus,
  Info,
  ListFilter,
  Play,
  PlugZap,
  Power,
  Radio,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { db } from '@/db/database';
import { useAppStore } from '@/store/useAppStore';
import { useStrings } from '@/i18n/translations';
import {
  ensureMediaPersisted,
  fetchExtensionCatalog,
  fetchLiveDiscoverCatalog,
  fetchProviderHomePage,
  type LiveCatalogSection,
} from '@/services/streamingEngine';
import { MediaCard } from '@/components/MediaCard';
import { MediaArtwork } from '@/components/MediaArtwork';
import { CardRailSkeleton, EmptyState } from '@/components/Skeletons';
import type {
  HistoryItem,
  MediaItem,
  ProviderManifest,
  SourceStream,
  TrackItem,
} from '@/types';

export const HomeScreen: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const lang = settings.lang;
  const offlineOnly = settings.offlineOnly;
  const t = useStrings(lang);
  const navigate = useAppStore((s) => s.navigate);
  const playTrack = useAppStore((s) => s.playTrack);
  const setTab = useAppStore((s) => s.setTab);
  const showToast = useAppStore((s) => s.showToast);
  const selectedExtensionId = useAppStore((s) => s.selectedExtensionId);
  const setSelectedExtensionId = useAppStore((s) => s.setSelectedExtensionId);

  const [loading, setLoading] = useState(true);
  const [liveLoading, setLiveLoading] = useState(true);
  const [extLoading, setExtLoading] = useState(false);

  const [media, setMedia] = useState<MediaItem[]>([]);
  const [liveHero, setLiveHero] = useState<MediaItem | null>(null);
  const [liveSections, setLiveSections] = useState<LiveCatalogSection[]>([]);
  const [extHero, setExtHero] = useState<MediaItem | null>(null);
  const [extSections, setExtSections] = useState<LiveCatalogSection[]>([]);

  const [tracks, setTracks] = useState<TrackItem[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [providers, setProviders] = useState<ProviderManifest[]>([]);
  const [sources, setSources] = useState<SourceStream[]>([]);
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set());
  const [watchlistIds, setWatchlistIds] = useState<Set<string>>(new Set());
  const [heroLogoFailed, setHeroLogoFailed] = useState(false);
  const [showSwitcherModal, setShowSwitcherModal] = useState(false);
  const [providerPage, setProviderPage] = useState(1);
  const [loadingNextPage, setLoadingNextPage] = useState(false);
  const [pagedItems, setPagedItems] = useState<MediaItem[]>([]);

  const loadLocalData = async () => {
    const [m, tr, h, dl, provs, srcs] = await Promise.all([
      db.media.toArray(),
      db.tracks.limit(18).toArray(),
      db.history.where('itemType').equals('media').reverse().sortBy('updatedAt'),
      db.downloads.toArray(),
      db.providers.toArray(),
      db.sources.toArray(),
    ]);
    setMedia(m);
    setTracks(tr);
    setHistory(h.slice(0, 10));
    setDownloadedIds(new Set(dl.map((d) => d.itemId)));
    setWatchlistIds(new Set(m.filter((item) => item.inWatchlist).map((item) => item.id)));
    setProviders(provs);
    setSources(srcs);
    setLoading(false);
  };

  useEffect(() => {
    let active = true;
    void loadLocalData();
    if (!offlineOnly) {
      setLiveLoading(true);
      void fetchLiveDiscoverCatalog()
        .then((res) => {
          if (!active) return;
          if (res.hero) setLiveHero(res.hero);
          if (res.sections.length > 0) setLiveSections(res.sections);
        })
        .catch(() => {
          // Offline / upstream timeout gracefully falls back to local IndexedDB catalog
        })
        .finally(() => {
          if (active) setLiveLoading(false);
        });
    } else {
      setLiveLoading(false);
    }
    return () => {
      active = false;
    };
  }, [offlineOnly]);

  useEffect(() => {
    if (
      selectedExtensionId !== 'all' &&
      providers.length > 0 &&
      !providers.some((p) => p.id === selectedExtensionId)
    ) {
      setSelectedExtensionId('all');
    }
  }, [providers, selectedExtensionId, setSelectedExtensionId]);

  const selectedProvider = useMemo(
    () => providers.find((p) => p.id === selectedExtensionId) || null,
    [providers, selectedExtensionId]
  );

  // When any extension (Stremio, CloudStream .cs3, Android, meta, or JSON) is selected, load its catalog via Web Bridge
  useEffect(() => {
    let active = true;
    setHeroLogoFailed(false);
    setProviderPage(1);
    setPagedItems([]);
    if (!selectedProvider) {
      setExtHero(null);
      setExtSections([]);
      setExtLoading(false);
      return;
    }
    if (offlineOnly && selectedProvider.resolverType === 'stremio-addon') {
      setExtHero(null);
      setExtSections([]);
      setExtLoading(false);
      return;
    }
    setExtLoading(true);
    void fetchExtensionCatalog(selectedProvider)
      .then((res) => {
        if (!active) return;
        setExtHero(res.hero);
        setExtSections(res.sections);
      })
      .catch(() => {
        if (!active) return;
        setExtHero(null);
        setExtSections([]);
      })
      .finally(() => {
        if (active) setExtLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedProvider, offlineOnly]);

  const extensionFallbackMedia = useMemo(() => {
    if (!selectedProvider) return [];
    const linkedMediaIds = new Set(
      sources.filter((s) => s.providerId === selectedProvider.id).map((s) => s.mediaId)
    );
    if (selectedProvider.catalog) {
      for (const c of selectedProvider.catalog) {
        linkedMediaIds.add(c.mediaId);
      }
    }
    const directMatches = media.filter((m) => linkedMediaIds.has(m.id));
    if (directMatches.length > 0) return directMatches;
    return media.slice(0, 12);
  }, [selectedProvider, sources, media]);

  const toggleExtensionEnabled = async (prov: ProviderManifest) => {
    const nextEnabled = !prov.enabled;
    await db.providers.update(prov.id, { enabled: nextEnabled, consecutiveFailures: 0 });
    setProviders((prev) =>
      prev.map((item) =>
        item.id === prov.id ? { ...item, enabled: nextEnabled, consecutiveFailures: 0 } : item
      )
    );
    showToast(
      `${prov.name}: ${nextEnabled ? 'Enabled' : 'Disabled'}`,
      nextEnabled ? 'emerald' : 'amber'
    );
  };

  const handleToggleHeroWatchlist = async (item: MediaItem) => {
    await ensureMediaPersisted(item);
    const next = !watchlistIds.has(item.id);
    await db.media.update(item.id, { inWatchlist: next });
    setWatchlistIds((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(item.id);
      else copy.delete(item.id);
      return copy;
    });
    showToast(next ? t.detail.inWatchlist : 'Removed from Watchlist', 'emerald');
  };

  const openDetail = async (item: MediaItem) => {
    await ensureMediaPersisted(item);
    navigate({ name: 'detail', mediaId: item.id });
  };

  const handleLoadNextProviderPage = async () => {
    if (loadingNextPage || offlineOnly) return;
    const nextPage = providerPage + 1;
    setLoadingNextPage(true);
    try {
      const more = await fetchProviderHomePage(selectedProvider, nextPage);
      if (more.length === 0) {
        showToast('No more items on next page', 'amber');
        return;
      }
      setProviderPage(nextPage);
      setPagedItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...more.filter((m) => !seen.has(m.id))];
      });
    } catch {
      showToast('Failed to load next page', 'error');
    } finally {
      setLoadingNextPage(false);
    }
  };

  const playMediaDirect = async (item: MediaItem, preferredProviderId?: string) => {
    await ensureMediaPersisted(item);
    navigate({
      name: 'player',
      mediaId: item.id,
      providerId: preferredProviderId,
    });
  };

  const localFallbackHero = media.find((m) => m.id === 'mov-001') || media[0] || null;
  const localSections: LiveCatalogSection[] = useMemo(() => {
    const movies = media.filter((m) => m.kind === 'movie');
    const series = media.filter((m) => m.kind === 'series');
    const shorts = media.filter((m) => m.kind === 'short');
    const podcasts = media.filter((m) => m.kind === 'podcast' || m.kind === 'audiobook');
    return [
      { id: 'local-movies', title: t.home.newTamilCinema, items: movies.slice(0, 16) },
      { id: 'local-series', title: t.home.tamilSeries, items: series },
      { id: 'local-shorts', title: t.home.shortFilms, items: shorts },
      { id: 'local-podcasts', title: t.home.tamilPodcasts, items: podcasts },
    ].filter((s) => s.items.length > 0);
  }, [media, t]);

  const displayedHero: MediaItem | null = selectedProvider
    ? extHero || extensionFallbackMedia[0] || liveHero || localFallbackHero
    : liveHero || localFallbackHero;

  const displayedSections: LiveCatalogSection[] = selectedProvider
    ? extSections.length > 0
      ? extSections
      : extensionFallbackMedia.length > 0
      ? [{ id: `ext-${selectedProvider.id}`, title: selectedProvider.name, items: extensionFallbackMedia }]
      : liveSections.length > 0
      ? liveSections
      : localSections
    : liveSections.length > 0
    ? liveSections
    : localSections;

  useEffect(() => {
    setHeroLogoFailed(false);
  }, [displayedHero?.id]);

  const activeExtensionLabel = selectedProvider ? selectedProvider.name : 'SPIDY Cinema';

  return (
    <div className="space-y-6 pb-16">
      {/* Compact Search + Live Hub Strip */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => navigate({ name: 'search' })}
          className="flex-1 min-h-[42px] flex items-center gap-3 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] px-3.5 text-sm text-neutral-500 dark:text-neutral-400 hover:border-[#16A34A]/50 transition-colors text-left"
        >
          <Search className="w-4 h-4 text-[#16A34A] shrink-0" />
          <span className="truncate">{t.common.searchPlaceholder}</span>
        </button>
        <button
          type="button"
          onClick={() => navigate({ name: 'search', aiQuery: 'கமலின் 90s காமெடி படங்கள்' })}
          aria-label="Gemini Tamil Search"
          className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-[#16A34A]/30 bg-[#16A34A]/10 text-[#16A34A] hover:bg-[#16A34A]/20 transition-colors"
        >
          <Sparkles className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => navigate({ name: 'live-hub' })}
          aria-label={t.home.liveHub}
          className="min-h-[42px] px-3 flex items-center gap-1.5 rounded-xl border border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#F59E0B] hover:bg-[#F59E0B]/20 text-xs font-semibold transition-colors shrink-0"
        >
          <Radio className="w-4 h-4" />
          <span className="hidden sm:inline">Live</span>
        </button>
      </div>

      {/* Extension Status Header when user picks a specific extension */}
      {selectedProvider && (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              {selectedProvider.iconUrl ? (
                <img
                  src={selectedProvider.iconUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-xl object-cover bg-black/10 dark:bg-white/10 shrink-0"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-[#16A34A]/15 text-[#16A34A] flex items-center justify-center shrink-0">
                  <PlugZap className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold truncate">{selectedProvider.name}</h2>
                  <span className="text-[10px] font-mono-tabular px-2 py-0.5 rounded bg-[#16A34A]/15 text-[#16A34A]">
                    {selectedProvider.resolverType === 'cloudstream-web'
                      ? 'CloudStream Web (Live)'
                      : selectedProvider.isCs3Plugin
                      ? 'CloudStream Web Bridge'
                      : selectedProvider.resolverType === 'stremio-addon'
                      ? 'Stremio Web Addon (Live)'
                      : selectedProvider.sourceType === 'meta'
                      ? 'Meta Source (Live Bridge)'
                      : 'Web JSON Extension'}
                  </span>
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 line-clamp-2">
                  {selectedProvider.description}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void toggleExtensionEnabled(selectedProvider)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
                  selectedProvider.enabled
                    ? 'bg-[#16A34A] text-white'
                    : 'bg-black/10 dark:bg-white/10 text-neutral-700 dark:text-neutral-300'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{selectedProvider.enabled ? 'Enabled' : 'Disabled'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedExtensionId('all')}
                className="min-h-[38px] px-3 rounded-xl border border-black/10 dark:border-white/10 text-xs font-semibold"
              >
                SPIDY Cinema
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Bleed Cinema Hero Banner (matching CloudStream 3 reference) */}
      {(loading || extLoading) && !displayedHero ? (
        <div className="h-[420px] rounded-2xl bg-black/15 dark:bg-white/10 animate-pulse" />
      ) : displayedHero ? (
        <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0A0D0C] shadow-2xl">
          <div className="relative h-[420px] sm:h-[460px] lg:h-[500px] w-full">
            <img
              src={
                displayedHero.backdropUrl ||
                displayedHero.posterUrl ||
                '/images/hero_tamil_cinema.jpg'
              }
              alt={displayedHero.titleTa}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover object-center"
            />
            {/* Multi-stop cinematic dark vignette */}
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F0E] via-[#0B0F0E]/55 to-black/25" />

            {/* Centered Hero Logo / Title + Actions */}
            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 flex flex-col items-center text-center">
              {displayedHero.logoUrl && !heroLogoFailed ? (
                <img
                  src={displayedHero.logoUrl}
                  alt={displayedHero.titleEn}
                  referrerPolicy="no-referrer"
                  onError={() => setHeroLogoFailed(true)}
                  className="max-h-20 sm:max-h-24 w-auto object-contain drop-shadow-2xl mb-2"
                />
              ) : (
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white drop-shadow-lg line-clamp-2 max-w-lg">
                  {displayedHero.titleTa}
                </h1>
              )}

              <p className="text-xs sm:text-sm font-medium text-neutral-200 mt-1 line-clamp-1">
                {[
                  displayedHero.language,
                  ...displayedHero.genres.slice(0, 3),
                  String(displayedHero.year),
                ].join(' • ')}
              </p>

              {/* CloudStream 3 Centered Action Row: + Watchlist | ▶ Play | ⓘ Info */}
              <div className="mt-4 flex items-center justify-center gap-6 sm:gap-8">
                <button
                  type="button"
                  onClick={() => void handleToggleHeroWatchlist(displayedHero)}
                  className="min-w-[56px] flex flex-col items-center gap-1 text-white/90 hover:text-white transition-colors"
                >
                  {watchlistIds.has(displayedHero.id) ? (
                    <Check className="w-5 h-5 text-[#22C55E]" />
                  ) : (
                    <span className="text-xl leading-none font-light">+</span>
                  )}
                  <span className="text-[11px] font-medium">
                    {watchlistIds.has(displayedHero.id) ? 'Saved' : 'Watchlist'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    void playMediaDirect(displayedHero, selectedProvider?.id)
                  }
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-md bg-white px-7 py-2 text-sm font-bold text-black shadow-xl hover:bg-neutral-200 transition-colors"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Play</span>
                </button>

                <button
                  type="button"
                  onClick={() => void openDetail(displayedHero)}
                  className="min-w-[56px] flex flex-col items-center gap-1 text-white/90 hover:text-white transition-colors"
                >
                  <Info className="w-5 h-5" />
                  <span className="text-[11px] font-medium">Info</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : selectedProvider ? (
        <EmptyState
          title="No items returned by this extension"
          description="Try syncing or switching back to SPIDY Cinema (Live)."
          actionLabel="SPIDY Cinema"
          onAction={() => setSelectedExtensionId('all')}
        />
      ) : null}

      {/* Continue Watching Rail */}
      {!selectedProvider && history.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-base sm:text-lg font-bold tracking-tight">
              {t.home.continueWatching}
            </h2>
          </div>
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
            {history.map((h) => {
              const item = media.find((m) => m.id === h.itemId);
              if (!item) return null;
              const pct = Math.min(
                100,
                Math.round((h.positionSec / Math.max(1, h.durationSec)) * 100)
              );
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() =>
                    navigate({ name: 'player', mediaId: item.id, episodeId: h.episodeId })
                  }
                  className="w-52 shrink-0 text-left rounded-xl border border-white/10 bg-[#121816] overflow-hidden hover:border-[#16A34A]/60 transition-colors"
                >
                  <div className="relative h-28">
                    <MediaArtwork
                      src={item.backdropUrl || item.posterUrl}
                      titleTa={item.titleTa}
                      titleEn={item.titleEn}
                      aspect="wide"
                      accentColor={item.accentColor}
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                      <span className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center shadow-lg">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </span>
                    </div>
                  </div>
                  <div className="p-2.5">
                    <p className="text-xs font-semibold text-white truncate">{item.titleTa}</p>
                    <div className="mt-1.5 h-1 w-full rounded-full bg-white/15 overflow-hidden">
                      <div className="h-full bg-[#16A34A]" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="mt-1 text-[10px] text-neutral-400 font-mono-tabular">
                      {pct}% · {h.providerName || 'SPIDY Stream'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Cinema Poster Rails (Live Cinemeta + Archive.org + Stremio Extension Catalogs) */}
      {(liveLoading || extLoading) && displayedSections.length === 0 ? (
        <div className="space-y-6">
          <CardRailSkeleton />
          <CardRailSkeleton />
        </div>
      ) : (
        displayedSections.map((section) => (
          <MediaRail
            key={section.id}
            title={section.title}
            items={section.items}
            loading={false}
            downloadedIds={downloadedIds}
            onSelect={(m) => void openDetail(m)}
            onPlay={(m) => void playMediaDirect(m, selectedProvider?.id)}
            onSeeAll={() =>
              navigate({ name: 'search', initialQuery: section.id.includes('tamil') ? 'tamil' : '' })
            }
          />
        ))
      )}

      {pagedItems.length > 0 && (
        <MediaRail
          title={`${activeExtensionLabel} · Page 2–${providerPage}`}
          items={pagedItems}
          loading={false}
          downloadedIds={downloadedIds}
          onSelect={(m) => void openDetail(m)}
          onPlay={(m) => void playMediaDirect(m, selectedProvider?.id)}
          onSeeAll={() => navigate({ name: 'search' })}
        />
      )}

      {!offlineOnly && displayedSections.length > 0 && (
        <div className="flex justify-center">
          <button
            type="button"
            disabled={loadingNextPage}
            onClick={() => void handleLoadNextProviderPage()}
            className="min-h-[44px] px-5 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] text-xs font-semibold hover:border-[#16A34A]/60 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {loadingNextPage ? 'Loading Page...' : `Load More Titles (Page ${providerPage + 1})`}
          </button>
        </div>
      )}

      {/* Tamil Music Highlight Rail (kept accessible below cinema rails) */}
      {!selectedProvider && tracks.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-base sm:text-lg font-bold tracking-tight">
              {t.home.musicRail}
            </h2>
            <button
              type="button"
              onClick={() => setTab('music')}
              aria-label="Open Tamil Music"
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
            {tracks.slice(0, 12).map((tr) => (
              <button
                key={tr.id}
                type="button"
                onClick={() => playTrack(tr, tracks)}
                className="w-[128px] shrink-0 text-left group rounded-xl focus-visible:outline-2 focus-visible:outline-[#F59E0B]"
              >
                <div className="relative rounded-lg overflow-hidden border border-white/10">
                  <MediaArtwork
                    src={tr.coverUrl}
                    titleTa={tr.titleTa}
                    titleEn={tr.titleEn}
                    subtitle={tr.artist}
                    aspect="square"
                    kind="track"
                    accentColor="#F59E0B"
                  />
                  <span className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-[#F59E0B] text-black flex items-center justify-center shadow">
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-semibold truncate">{tr.titleTa}</p>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                  {tr.artist}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Floating Bottom-Right Extension Switcher Button (matching `≡ Netflix` in CloudStream screenshot) */}
      <button
        type="button"
        onClick={() => setShowSwitcherModal(true)}
        className="fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-30 min-h-[44px] inline-flex items-center gap-2.5 rounded-xl bg-[#181E1C]/95 text-white border border-white/15 px-4 py-2.5 shadow-2xl backdrop-blur-md hover:bg-[#222927] transition-colors"
      >
        <ListFilter className="w-4 h-4 text-[#22C55E]" />
        <span className="text-xs font-bold tracking-tight max-w-[140px] truncate">
          {activeExtensionLabel}
        </span>
      </button>

      {/* Extension Switcher Bottom Sheet / Modal */}
      {showSwitcherModal && (
        <div
          onClick={() => setShowSwitcherModal(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#121816] text-white border border-white/15 p-5 space-y-4 max-h-[80vh] overflow-y-auto shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PlugZap className="w-4 h-4 text-[#22C55E]" />
                <h3 className="text-base font-bold">{t.home.chooseExtension}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSwitcherModal(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedExtensionId('all');
                  setShowSwitcherModal(false);
                }}
                className={`w-full min-h-[50px] flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-left border transition-colors ${
                  selectedExtensionId === 'all'
                    ? 'border-[#16A34A] bg-[#16A34A]/20'
                    : 'border-white/10 hover:bg-white/5'
                }`}
              >
                <div>
                  <p className="text-sm font-bold">SPIDY Cinema (Live)</p>
                  <p className="text-[11px] text-neutral-400">
                    Live Tamil & Global Cinema + Playable Archive.org MP4
                  </p>
                </div>
                {selectedExtensionId === 'all' && <Check className="w-4 h-4 text-[#22C55E]" />}
              </button>

              {providers.map((p) => {
                const active = selectedExtensionId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedExtensionId(p.id);
                      setShowSwitcherModal(false);
                    }}
                    className={`w-full min-h-[50px] flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-left border transition-colors ${
                      active
                        ? 'border-[#16A34A] bg-[#16A34A]/20'
                        : 'border-white/10 hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {p.iconUrl ? (
                        <img
                          src={p.iconUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-6 h-6 rounded object-cover shrink-0"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : (
                        <PlugZap className="w-4 h-4 text-[#22C55E] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{p.name}</p>
                        <p className="text-[11px] text-neutral-400 truncate">
                          {p.resolverType === 'cloudstream-web'
                            ? 'CloudStream Web (Live)'
                            : p.isCs3Plugin
                            ? 'CloudStream Web Bridge'
                            : p.resolverType === 'stremio-addon'
                            ? 'Stremio Web Addon (Live)'
                            : 'Web Extension'}{' '}
                          · {p.language}
                        </p>
                      </div>
                    </div>
                    {active && <Check className="w-4 h-4 text-[#22C55E] shrink-0" />}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setShowSwitcherModal(false);
                navigate({ name: 'extensions' });
              }}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#16A34A] text-white text-xs font-bold hover:bg-[#15803D] transition-colors"
            >
              <FolderPlus className="w-4 h-4" />
              <span>{t.home.addExtension}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const MediaRail: React.FC<{
  title: string;
  items: MediaItem[];
  loading: boolean;
  downloadedIds: Set<string>;
  onSelect: (item: MediaItem) => void;
  onPlay: (item: MediaItem) => void;
  onSeeAll: () => void;
}> = ({ title, items, loading, downloadedIds, onSelect, onPlay, onSeeAll }) => (
  <section>
    <div className="flex items-center justify-between mb-2.5">
      <h2 className="text-base sm:text-lg font-bold tracking-tight">{title}</h2>
      <button
        type="button"
        onClick={onSeeAll}
        aria-label={`See all ${title}`}
        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
      >
        <ArrowRight className="w-5 h-5" />
      </button>
    </div>
    {loading ? (
      <CardRailSkeleton />
    ) : (
      <div className="flex gap-2.5 sm:gap-3 overflow-x-auto no-scrollbar pb-1">
        {items.map((item) => (
          <MediaCard
            key={item.id}
            item={item}
            compact
            isDownloaded={downloadedIds.has(item.id)}
            onSelect={onSelect}
            onPlay={onPlay}
          />
        ))}
      </div>
    )}
  </section>
);
