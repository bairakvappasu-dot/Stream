import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  ListVideo,
  Loader2,
  Server,
  SkipForward,
} from 'lucide-react';
import { getHistoryEntry, saveHistoryEntry } from '@/lib/db';
import {
  isMobileBrowser,
  launchExternalPlayer,
  type ExternalPlayerId,
} from '@/lib/externalPlayer';
import { ExternalPlayerPicker } from '@/components/ExternalPlayerPicker';
import { loadPlayerPrefs } from '@/lib/playerPrefs';
import {
  computeNextEpisodeIndex,
  formatServerInfo,
  pickPreferredLinkIndex,
  type AppSettings,
} from '@/lib/playerPreferences';
import type { MediaItem, Provider, StreamLink } from '@/lib/types';
import { Player } from '@/components/Player';
import { ErrorBanner } from '@/components/PosterCard';

export const PlayerPage: React.FC<{
  provider: Provider | null;
  directStreamUrl?: string;
  episodeUrl: string;
  mediaUrl: string;
  title: string;
  poster?: string;
  episodes?: MediaItem[];
  initialServerIndex?: number;
  appSettings: AppSettings;
  onBack: () => void;
  onOpenSettings: () => void;
  onSwitchEpisode?: (episode: MediaItem) => void;
}> = ({
  provider,
  directStreamUrl,
  episodeUrl,
  mediaUrl,
  title,
  poster,
  episodes = [],
  initialServerIndex,
  appSettings,
  onBack,
  onOpenSettings,
  onSwitchEpisode,
}) => {
  const [prefs, setPrefs] = useState(() => loadPlayerPrefs());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [links, setLinks] = useState<StreamLink[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [savedPositionSec, setSavedPositionSec] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [showEpisodes, setShowEpisodes] = useState(false);
  const [externalLaunched, setExternalLaunched] = useState<string | null>(null);

  const sourceLabel = provider?.name || 'Network Stream';
  const providerHistoryId = provider?.internalName || 'network-stream';
  const activeLink = links[selectedIndex] || null;
  const activeServerInfo = activeLink ? formatServerInfo(activeLink, selectedIndex) : null;

  const nextEpisodeIdx = useMemo(
    () => computeNextEpisodeIndex(episodes, episodeUrl),
    [episodes, episodeUrl]
  );
  const nextEpisode = nextEpisodeIdx >= 0 ? episodes[nextEpisodeIdx] : null;

  const handleSaveProgress = useCallback(
    (pos: number, dur: number) => {
      if (!appSettings.rememberPosition || !Number.isFinite(pos) || pos <= 0) return;
      void saveHistoryEntry({
        url: episodeUrl,
        mediaUrl,
        title,
        poster,
        providerInternalName: providerHistoryId,
        positionSec: Math.round(pos),
        durationSec: Math.round(dur || 0),
        updatedAt: Date.now(),
      });
    },
    [appSettings.rememberPosition, episodeUrl, mediaUrl, title, poster, providerHistoryId]
  );

  const fetchLinks = useCallback(async () => {
    setLoading(true);
    setError(null);
    setExternalLaunched(null);
    const currentPrefs = loadPlayerPrefs();
    setPrefs(currentPrefs);

    if (directStreamUrl) {
      const isHls = /\.m3u8(\?|$|#)/i.test(directStreamUrl);
      const directLink: StreamLink = {
        name: title || 'Direct Stream',
        url: directStreamUrl,
        quality: 'Direct',
        isHls,
        source: 'Network URL',
      };
      setLinks([directLink]);
      setSelectedIndex(0);
      const saved = await getHistoryEntry(episodeUrl).catch(() => undefined);
      setSavedPositionSec(saved?.positionSec || 0);
      setLoading(false);

      if (currentPrefs.playerType !== 'builtin' && isMobileBrowser()) {
        launchExternalPlayer(currentPrefs.playerType, directStreamUrl);
        setExternalLaunched(currentPrefs.playerType === 'mx' ? 'MX Player' : currentPrefs.playerType.toUpperCase());
      }
      return;
    }

    if (!provider) {
      setError('No active extension plugin or stream URL was provided.');
      setLoading(false);
      return;
    }

    try {
      const [fetchedLinks, savedHistory] = await Promise.all([
        provider.links(episodeUrl),
        appSettings.rememberPosition ? getHistoryEntry(episodeUrl) : Promise.resolve(undefined),
      ]);
      setLinks(fetchedLinks);
      const chosenIdx =
        typeof initialServerIndex === 'number' &&
        initialServerIndex >= 0 &&
        initialServerIndex < fetchedLinks.length
          ? initialServerIndex
          : pickPreferredLinkIndex(fetchedLinks, appSettings.preferredQuality);
      setSelectedIndex(chosenIdx);
      setSavedPositionSec(savedHistory?.positionSec || 0);

      const chosenLink = fetchedLinks[chosenIdx];
      if (chosenLink && currentPrefs.playerType !== 'builtin' && isMobileBrowser()) {
        launchExternalPlayer(currentPrefs.playerType, chosenLink.url);
        setExternalLaunched(currentPrefs.playerType === 'mx' ? 'MX Player' : currentPrefs.playerType.toUpperCase());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [
    directStreamUrl,
    provider,
    title,
    episodeUrl,
    initialServerIndex,
    appSettings.preferredQuality,
    appSettings.rememberPosition,
  ]);

  useEffect(() => {
    void fetchLinks();
  }, [fetchLinks]);

  const handleSelectExternal = (player: ExternalPlayerId) => {
    setPrefs(loadPlayerPrefs());
    setPickerOpen(false);
    if (activeLink?.url) {
      launchExternalPlayer(player, activeLink.url);
      setExternalLaunched(player.toUpperCase());
    }
  };

  return (
    <div className="space-y-4 pb-10">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] text-slate-900 dark:text-white hover:border-[#16A34A]/60 shrink-0 shadow-xs"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold text-slate-900 dark:text-white">{title}</h1>
            <p className="truncate text-xs text-slate-500 dark:text-neutral-400">
              {sourceLabel}
              {activeServerInfo ? ` · ${activeServerInfo.serverName} (${activeServerInfo.qualityLabel})` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeLink && (
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] px-3.5 text-xs font-semibold text-slate-900 dark:text-white hover:border-[#16A34A]/60 whitespace-nowrap"
            >
              <ExternalLink className="h-4 w-4 text-[#16A34A] dark:text-[#22C55E]" />
              <span>Open With</span>
            </button>
          )}

          {episodes.length > 1 && (
            <button
              type="button"
              onClick={() => setShowEpisodes((v) => !v)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] px-3.5 text-xs font-semibold text-slate-900 dark:text-white hover:border-[#16A34A]/60 whitespace-nowrap"
            >
              <ListVideo className="h-4 w-4 text-[#16A34A] dark:text-[#22C55E]" />
              <span>Episodes ({episodes.length})</span>
            </button>
          )}

          {nextEpisode && onSwitchEpisode && (
            <button
              type="button"
              onClick={() => onSwitchEpisode(nextEpisode)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 text-xs font-semibold text-white hover:bg-[#15803D] whitespace-nowrap"
            >
              <span>Next Ep</span>
              <SkipForward className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {externalLaunched && (
        <div className="rounded-xl border border-[#3B82F6]/40 bg-[#1E3A8A]/20 px-4 py-2.5 text-xs text-slate-800 dark:text-blue-200 flex flex-wrap items-center justify-between gap-2">
          <span>Opening stream in {externalLaunched}... (screen stays awake during playback).</span>
          <div className="flex items-center gap-3">
            {activeLink && (
              <button
                type="button"
                onClick={() => launchExternalPlayer(prefs.playerType === 'builtin' ? 'mx' : prefs.playerType, activeLink.url)}
                className="font-semibold underline"
              >
                Retry {externalLaunched}
              </button>
            )}
            <button
              type="button"
              onClick={() => setExternalLaunched(null)}
              className="font-semibold text-slate-900 dark:text-white underline"
            >
              Use Built-in
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="aspect-video w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] flex flex-col items-center justify-center gap-3">
          <Loader2 className="h-7 w-7 animate-spin text-[#16A34A] dark:text-[#22C55E]" />
          <span className="text-sm text-slate-600 dark:text-neutral-300">
            Resolving servers &amp; stream links...
          </span>
        </div>
      ) : error ? (
        <ErrorBanner
          error={error}
          onRetry={() => void fetchLinks()}
          onOpenSettings={onOpenSettings}
        />
      ) : !activeLink ? (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            No stream links found
          </p>
          <p className="text-xs text-slate-500 dark:text-neutral-400">
            {sourceLabel} returned 0 playable links for this URL.
          </p>
          <button
            type="button"
            onClick={() => void fetchLinks()}
            className="min-h-[44px] rounded-xl bg-[#16A34A] px-5 py-2 text-xs font-semibold text-white hover:bg-[#15803D]"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <Player
            src={activeLink.url}
            title={title}
            subtitle={
              activeServerInfo
                ? `${activeServerInfo.serverName} · ${activeServerInfo.qualityLabel} · ${activeServerInfo.formatLabel}`
                : sourceLabel
            }
            isHls={activeLink.isHls}
            headers={activeLink.headers}
            externalSubtitles={activeLink.subtitles}
            resumeKey={episodeUrl}
            initialSavedTimeSec={savedPositionSec}
            prefs={prefs}
            servers={links}
            activeServerIndex={selectedIndex}
            onSelectServer={(idx) => setSelectedIndex(idx)}
            onOpenExternalPicker={() => setPickerOpen(true)}
            onProgress={handleSaveProgress}
            onEnded={() => {
              if (appSettings.autoPlayNext && nextEpisode && onSwitchEpisode) {
                onSwitchEpisode(nextEpisode);
              }
            }}
            onBack={onBack}
          />

          {/* Server Selector Strip */}
          {links.length > 1 && (
            <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-neutral-300">
                <Server className="h-4 w-4 text-[#16A34A] dark:text-[#22C55E]" />
                <span>Available Servers ({links.length})</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {links.map((lnk, idx) => {
                  const info = formatServerInfo(lnk, idx);
                  const active = idx === selectedIndex;
                  return (
                    <button
                      key={`${lnk.url}-${idx}`}
                      type="button"
                      onClick={() => setSelectedIndex(idx)}
                      className={`min-h-[40px] rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#16A34A] text-white'
                          : 'border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] text-slate-800 dark:text-neutral-200 hover:border-[#16A34A]/60'
                      }`}
                    >
                      {info.serverName} · {info.qualityLabel} · {info.formatLabel}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Episode Switcher */}
          {showEpisodes && episodes.length > 1 && onSwitchEpisode && (
            <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-2.5">
              <h2 className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                Episodes ({episodes.length})
              </h2>
              <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 max-h-60 overflow-y-auto">
                {episodes.map((ep) => {
                  const current = ep.url === episodeUrl;
                  return (
                    <button
                      key={ep.url}
                      type="button"
                      onClick={() => {
                        onSwitchEpisode(ep);
                        setShowEpisodes(false);
                      }}
                      className={`min-h-[40px] rounded-xl px-3 text-left text-xs font-medium truncate transition-colors ${
                        current
                          ? 'bg-[#16A34A] text-white'
                          : 'border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] text-slate-800 dark:text-neutral-200 hover:border-[#16A34A]/60'
                      }`}
                    >
                      {ep.title}
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      <ExternalPlayerPicker
        open={pickerOpen}
        streamUrl={activeLink?.url || ''}
        currentChoice={prefs.playerType}
        onSelectBuiltin={() => {
          setPrefs(loadPlayerPrefs());
          setPickerOpen(false);
        }}
        onSelectExternal={handleSelectExternal}
        onClose={() => setPickerOpen(false)}
      />
    </div>
  );
};
