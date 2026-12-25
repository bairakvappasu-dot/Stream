import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Loader2,
  Server,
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
  const [externalLaunched, setExternalLaunched] = useState<string | null>(null);

  const sourceLabel = provider?.name || 'Network Stream';
  const providerHistoryId = provider?.internalName || 'network-stream';
  const activeLink = links[selectedIndex] || null;
  const activeServerInfo = activeLink ? formatServerInfo(activeLink, selectedIndex) : null;

  const currentEpisodeIdx = useMemo(
    () => episodes.findIndex((e) => e.url === episodeUrl),
    [episodes, episodeUrl]
  );
  const prevEpisode = currentEpisodeIdx > 0 ? episodes[currentEpisodeIdx - 1] : null;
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
      setExternalLaunched(player === 'mx' ? 'MX Player' : player.toUpperCase());
    }
  };

  return (
    <div className="min-h-[100dvh] bg-black text-white lg:space-y-4 lg:pb-10 lg:px-6 lg:pt-4">
      {externalLaunched && (
        <div className="sm:rounded-xl border-b sm:border border-white/15 bg-[#111111] px-4 py-2.5 text-xs text-neutral-200 flex flex-wrap items-center justify-between gap-2">
          <span>Opening in {externalLaunched}...</span>
          <div className="flex items-center gap-3">
            {activeLink && (
              <button
                type="button"
                onClick={() =>
                  launchExternalPlayer(
                    prefs.playerType === 'builtin' ? 'mx' : prefs.playerType,
                    activeLink.url
                  )
                }
                className="font-semibold text-white underline"
              >
                Retry {externalLaunched}
              </button>
            )}
            <button
              type="button"
              onClick={() => setExternalLaunched(null)}
              className="font-semibold text-neutral-300 hover:text-white underline"
            >
              Use Built-in
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex h-[100dvh] sm:h-auto sm:aspect-video w-full sm:rounded-xl border-0 sm:border sm:border-white/10 bg-black flex-col items-center justify-center gap-3 px-4">
          <Loader2 className="h-7 w-7 animate-spin text-white" />
          <span className="text-xs text-neutral-400">
            Resolving servers &amp; stream links...
          </span>
        </div>
      ) : error ? (
        <div className="p-4 sm:p-0 space-y-4">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#111111] px-3.5 text-xs font-semibold text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
          <ErrorBanner
            error={error}
            onRetry={() => void fetchLinks()}
            onOpenSettings={onOpenSettings}
          />
        </div>
      ) : !activeLink ? (
        <div className="flex h-[100dvh] sm:h-auto flex-col items-center justify-center gap-3 p-8 text-center">
          <p className="text-sm font-semibold text-white">No stream links found</p>
          <p className="text-xs text-neutral-400">
            {sourceLabel} returned 0 playable links for this URL.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void fetchLinks()}
              className="min-h-[42px] rounded-lg bg-white px-5 text-xs font-semibold text-black hover:bg-neutral-200"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={onBack}
              className="min-h-[42px] rounded-lg border border-white/20 px-5 text-xs font-semibold text-white hover:bg-white/10"
            >
              Back
            </button>
          </div>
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
            episodes={episodes}
            currentEpisodeUrl={episodeUrl}
            onSelectEpisode={onSwitchEpisode}
            onPrevEpisode={prevEpisode && onSwitchEpisode ? () => onSwitchEpisode(prevEpisode) : undefined}
            onNextEpisode={nextEpisode && onSwitchEpisode ? () => onSwitchEpisode(nextEpisode) : undefined}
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

          {/* Server Selector Strip (Desktop / Below Player) */}
          {links.length > 1 && (
            <section className="hidden sm:block rounded-xl border border-white/10 bg-[#111111] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-neutral-300">
                <Server className="h-4 w-4 text-white" />
                <span>Servers ({links.length})</span>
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
                      className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-white text-black'
                          : 'border border-white/15 bg-black text-neutral-300 hover:text-white'
                      }`}
                    >
                      {info.serverName} · {info.qualityLabel} · {info.formatLabel}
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
