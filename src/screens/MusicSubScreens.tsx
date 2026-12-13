import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Play,
  Repeat,
  Shuffle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { db } from '@/db/database';
import { useAppStore } from '@/store/useAppStore';
import { useStrings } from '@/i18n/translations';
import { geminiSummarizePodcastOrSuggestTracks } from '@/services/geminiService';
import { MediaArtwork } from '@/components/MediaArtwork';
import { EmptyState } from '@/components/Skeletons';
import type { PlaylistItem, TrackItem } from '@/types';

export const PlaylistScreen: React.FC<{ playlistId: string }> = ({ playlistId }) => {
  const goBack = useAppStore((s) => s.goBack);
  const playTrack = useAppStore((s) => s.playTrack);
  const [playlist, setPlaylist] = useState<PlaylistItem | null>(null);
  const [tracks, setTracks] = useState<TrackItem[]>([]);

  useEffect(() => {
    (async () => {
      const [pl, all] = await Promise.all([db.playlists.get(playlistId), db.tracks.toArray()]);
      setPlaylist(pl || null);
      if (pl) {
        setTracks(all.filter((tr) => pl.trackIds.includes(tr.id)));
      }
    })();
  }, [playlistId]);

  if (!playlist) return <EmptyState title="Playlist not found" actionLabel="Back" onAction={goBack} />;

  return (
    <div className="space-y-5 pb-8">
      <div className="flex items-center gap-3">
        <button type="button" onClick={goBack} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-lg font-bold truncate">{playlist.nameTa}</h1>
          <p className="text-xs text-neutral-500">{playlist.nameEn} · {tracks.length} tracks</p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => tracks[0] && playTrack(tracks[0], tracks)}
        className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#F59E0B] px-5 text-sm font-semibold text-black"
      >
        <Play className="w-4 h-4 fill-current" />
        <span>அனைத்தையும் இயக்கு</span>
      </button>

      <div className="divide-y divide-black/10 dark:divide-white/10 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816]">
        {tracks.map((tr) => (
          <button
            key={tr.id}
            type="button"
            onClick={() => playTrack(tr, tracks)}
            className="w-full min-h-[56px] flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-black/5 dark:hover:bg-white/5"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">{tr.titleTa}</p>
              <p className="text-xs text-neutral-500 truncate">{tr.artist} · {tr.album}</p>
            </div>
            <Play className="w-4 h-4 text-[#F59E0B] shrink-0" />
          </button>
        ))}
      </div>
    </div>
  );
};

export const ArtistOrAlbumScreen: React.FC<{ mode: 'artist' | 'album'; name: string }> = ({
  mode,
  name,
}) => {
  const goBack = useAppStore((s) => s.goBack);
  const playTrack = useAppStore((s) => s.playTrack);
  const [tracks, setTracks] = useState<TrackItem[]>([]);

  useEffect(() => {
    (async () => {
      const all = await db.tracks.toArray();
      setTracks(all.filter((tr) => (mode === 'artist' ? tr.artist === name : tr.album === name)));
    })();
  }, [mode, name]);

  return (
    <div className="space-y-5 pb-8">
      <div className="flex items-center gap-3">
        <button type="button" onClick={goBack} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <p className="text-xs uppercase text-[#F59E0B] font-semibold">{mode}</p>
          <h1 className="text-lg font-bold">{name}</h1>
        </div>
      </div>

      <div className="divide-y divide-black/10 dark:divide-white/10 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816]">
        {tracks.map((tr) => (
          <button
            key={tr.id}
            type="button"
            onClick={() => playTrack(tr, tracks)}
            className="w-full min-h-[56px] flex items-center justify-between gap-3 px-4 py-3 text-left"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">{tr.titleTa}</p>
              <p className="text-xs text-neutral-500 truncate">{tr.album} · {tr.year}</p>
            </div>
            <Play className="w-4 h-4 text-[#F59E0B]" />
          </button>
        ))}
      </div>
    </div>
  );
};

export const QueueScreen: React.FC = () => {
  const goBack = useAppStore((s) => s.goBack);
  const queue = useAppStore((s) => s.queue);
  const queueIndex = useAppStore((s) => s.queueIndex);
  const shuffle = useAppStore((s) => s.shuffle);
  const repeatMode = useAppStore((s) => s.repeatMode);
  const toggleShuffle = useAppStore((s) => s.toggleShuffle);
  const cycleRepeat = useAppStore((s) => s.cycleRepeat);
  const playTrack = useAppStore((s) => s.playTrack);
  const reorderQueue = useAppStore((s) => s.reorderQueue);
  const removeFromQueue = useAppStore((s) => s.removeFromQueue);
  const lang = useAppStore((s) => s.settings.lang);
  const t = useStrings(lang);

  return (
    <div className="space-y-4 pb-8">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button type="button" onClick={goBack} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-lg font-bold">{t.music.queue}</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleShuffle}
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border ${
              shuffle ? 'border-[#F59E0B] text-[#F59E0B]' : 'border-black/10 dark:border-white/10'
            }`}
            aria-label="Shuffle"
          >
            <Shuffle className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={cycleRepeat}
            className={`min-h-[44px] px-3 flex items-center gap-1 rounded-xl border text-xs font-medium ${
              repeatMode !== 'off' ? 'border-[#F59E0B] text-[#F59E0B]' : 'border-black/10 dark:border-white/10'
            }`}
          >
            <Repeat className="w-4 h-4" />
            <span>{repeatMode}</span>
          </button>
        </div>
      </div>

      {queue.length === 0 ? (
        <EmptyState title={t.common.emptyTitle} description="Start playing any Tamil track to build a queue." />
      ) : (
        <div className="divide-y divide-black/10 dark:divide-white/10 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816]">
          {queue.map((tr, idx) => (
            <div key={`${tr.id}-${idx}`} className="flex items-center gap-2 px-3 py-2.5">
              <button
                type="button"
                onClick={() => playTrack(tr, queue)}
                className="flex-1 min-w-0 text-left min-h-[44px] flex flex-col justify-center"
              >
                <p className={`text-sm font-semibold truncate ${idx === queueIndex ? 'text-[#F59E0B]' : ''}`}>
                  {tr.titleTa}
                </p>
                <p className="text-xs text-neutral-500 truncate">{tr.artist}</p>
              </button>
              <button
                type="button"
                onClick={() => reorderQueue(idx, idx - 1)}
                aria-label="Move up"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/5"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => reorderQueue(idx, idx + 1)}
                aria-label="Move down"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/5"
              >
                <ArrowDown className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => removeFromQueue(idx)}
                aria-label="Remove"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-red-500 hover:bg-red-500/10"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const LyricsScreen: React.FC = () => {
  const goBack = useAppStore((s) => s.goBack);
  const currentTrack = useAppStore((s) => s.currentTrack);
  const positionSec = useAppStore((s) => s.positionSec);
  const [aiSuggestion, setAiSuggestion] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  if (!currentTrack) {
    return <EmptyState title="No track active" actionLabel="Back" onAction={goBack} />;
  }

  const lines = (currentTrack.lrcLyrics || '').split('\n').map((line) => {
    const m = line.match(/^\[(\d{2}):(\d{2})(?:\.\d{2})?\]\s*(.*)$/);
    if (!m) return { sec: 0, text: line };
    return { sec: Number(m[1]) * 60 + Number(m[2]), text: m[3] };
  });

  const activeIdx = lines.reduce((acc, l, idx) => (positionSec >= l.sec ? idx : acc), 0);

  const handleAiSuggest = async () => {
    setAiBusy(true);
    try {
      const mode = currentTrack.category === 'podcast' || currentTrack.category === 'audiobook' ? 'podcast' : 'tracks';
      const { text } = await geminiSummarizePodcastOrSuggestTracks(
        mode,
        `${currentTrack.titleTa} (${currentTrack.titleEn})`,
        `${currentTrack.artist} · ${currentTrack.album}`
      );
      setAiSuggestion(text);
    } catch (err) {
      setAiSuggestion(
        err instanceof Error && err.message === 'GEMINI_NOT_CONFIGURED'
          ? 'Settings > Secrets-ல் GEMINI_API_KEY-ஐ சேர்க்கவும்.'
          : 'AI பரிந்துரை இப்போது கிடைக்கவில்லை.'
      );
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="flex items-center justify-between">
        <button type="button" onClick={goBack} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => void handleAiSuggest()}
          disabled={aiBusy}
          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#F59E0B] px-3.5 text-xs font-semibold text-black"
        >
          <Sparkles className="w-4 h-4" />
          <span>{aiBusy ? '...' : currentTrack.category === 'podcast' ? 'Summarise Podcast' : 'Similar Tamil Tracks'}</span>
        </button>
      </div>

      <div className="flex items-center gap-4">
        <div className="w-20 h-20 rounded-2xl overflow-hidden shrink-0">
          <MediaArtwork
            src={currentTrack.coverUrl}
            titleTa={currentTrack.titleTa}
            titleEn={currentTrack.titleEn}
            aspect="square"
            kind="track"
            accentColor="#F59E0B"
          />
        </div>
        <div>
          <h1 className="text-lg font-bold">{currentTrack.titleTa}</h1>
          <p className="text-sm text-neutral-500">{currentTrack.artist} · {currentTrack.album}</p>
        </div>
      </div>

      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-5 space-y-3">
        {lines.map((l, idx) => (
          <p
            key={idx}
            className={`text-base leading-relaxed transition-colors ${
              idx === activeIdx ? 'text-[#F59E0B] font-bold' : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            {l.text}
          </p>
        ))}
      </div>

      {aiSuggestion && (
        <div className="rounded-2xl border border-[#F59E0B]/30 bg-[#F59E0B]/10 p-4 text-sm whitespace-pre-wrap">
          {aiSuggestion}
        </div>
      )}
    </div>
  );
};
