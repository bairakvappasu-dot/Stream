import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FolderPlus,
  ListMusic,
  Play,
  Sliders,
  Volume2,
} from 'lucide-react';
import { db } from '@/db/database';
import { useAppStore } from '@/store/useAppStore';
import { useStrings } from '@/i18n/translations';
import { audioEngine, EQ_PRESETS } from '@/services/audioPlayerEngine';
import { synthesizeTrackWavBlob } from '@/services/syntheticMedia';
import { MediaArtwork } from '@/components/MediaArtwork';
import { EmptyState, ListRowSkeleton } from '@/components/Skeletons';
import type { PlaylistItem, TrackCategory, TrackItem } from '@/types';

const EQ_LABELS = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];

export const MusicScreen: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const playTrack = useAppStore((s) => s.playTrack);
  const currentTrack = useAppStore((s) => s.currentTrack);
  const navigate = useAppStore((s) => s.navigate);
  const sleepTimerMin = useAppStore((s) => s.sleepTimerMin);
  const setSleepTimer = useAppStore((s) => s.setSleepTimer);
  const showToast = useAppStore((s) => s.showToast);
  const t = useStrings(settings.lang);

  const [tracks, setTracks] = useState<TrackItem[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistItem[]>([]);
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<'all' | TrackCategory>('all');
  const [searchText, setSearchText] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(30);

  const [showEqPanel, setShowEqPanel] = useState(false);
  const [downloadModalTrack, setDownloadModalTrack] = useState<TrackItem | null>(null);
  const [selectedBitrate, setSelectedBitrate] = useState<128 | 192 | 320>(192);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadMusicData = async () => {
    const [tr, pl, dl] = await Promise.all([
      db.tracks.toArray(),
      db.playlists.toArray(),
      db.downloads.toArray(),
    ]);
    setTracks(tr);
    setPlaylists(pl);
    setDownloadedIds(new Set(dl.map((d) => d.itemId)));
    setLoading(false);
  };

  useEffect(() => {
    void loadMusicData();
  }, []);

  const filteredTracks = useMemo(() => {
    return tracks.filter((tr) => {
      if (settings.tamilOnlyMusic && tr.language !== 'Tamil') return false;
      if (settings.offlineOnly && !downloadedIds.has(tr.id)) return false;
      if (category !== 'all' && tr.category !== category) return false;
      if (searchText.trim()) {
        const q = searchText.toLowerCase();
        return (
          tr.titleTa.toLowerCase().includes(q) ||
          tr.titleEn.toLowerCase().includes(q) ||
          tr.artist.toLowerCase().includes(q) ||
          tr.album.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [tracks, settings.tamilOnlyMusic, settings.offlineOnly, downloadedIds, category, searchText]);

  const artists = useMemo(() => Array.from(new Set(tracks.map((tr) => tr.artist))).slice(0, 10), [tracks]);
  const albums = useMemo(() => Array.from(new Set(tracks.map((tr) => tr.album))).slice(0, 10), [tracks]);

  const handleConfirmDownload = async () => {
    if (!downloadModalTrack) return;
    const track = downloadModalTrack;
    setDownloadModalTrack(null);
    setDownloadingId(track.id);
    try {
      const blob = synthesizeTrackWavBlob(track, 20);
      await db.downloads.put({
        id: `dl-${track.id}`,
        itemId: track.id,
        itemType: 'track',
        titleTa: track.titleTa,
        titleEn: track.titleEn,
        subtitle: `${track.artist} · ${selectedBitrate} kbps`,
        mimeType: blob.type,
        sizeBytes: blob.size,
        bitrateKbps: selectedBitrate,
        blob,
        coverUrl: track.coverUrl,
        accentColor: '#F59E0B',
        createdAt: Date.now(),
      });
      setDownloadedIds((prev) => new Set(prev).add(track.id));
      showToast(`${track.titleTa} — ${t.common.downloaded}`, 'amber');
    } catch {
      showToast(t.errors.storageFull, 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadPlaylist = async (pl: PlaylistItem) => {
    const plTracks = tracks.filter((tr) => pl.trackIds.includes(tr.id)).slice(0, 6);
    for (const tr of plTracks) {
      if (!downloadedIds.has(tr.id)) {
        const blob = synthesizeTrackWavBlob(tr, 16);
        await db.downloads.put({
          id: `dl-${tr.id}`,
          itemId: tr.id,
          itemType: 'track',
          titleTa: tr.titleTa,
          titleEn: tr.titleEn,
          subtitle: `${tr.artist} · 192 kbps`,
          mimeType: blob.type,
          sizeBytes: blob.size,
          bitrateKbps: 192,
          blob,
          coverUrl: tr.coverUrl,
          accentColor: '#F59E0B',
          createdAt: Date.now(),
        });
      }
    }
    await loadMusicData();
    showToast(`${pl.nameTa} (${plTracks.length} tracks) — ${t.common.downloaded}`, 'amber');
  };

  const handleImportLocalAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    for (const file of files) {
      const base = file.name.replace(/\.[^.]+$/, '');
      const parts = base.split(' - ');
      const artist = parts.length > 1 ? parts[0].trim() : 'On Device Artist';
      const title = parts.length > 1 ? parts.slice(1).join(' - ').trim() : base;
      const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      await db.localFiles.put({
        id,
        titleTa: title,
        titleEn: title,
        artist,
        album: 'On Device',
        mediaType: 'audio',
        durationSec: 180,
        sizeBytes: file.size,
        mimeType: file.type || 'audio/mpeg',
        blob: file,
        createdAt: Date.now(),
      });

      const blobUrl = URL.createObjectURL(file);
      const trackItem: TrackItem = {
        id,
        titleTa: title,
        titleEn: title,
        artist,
        album: 'On Device',
        category: 'indie',
        year: new Date().getFullYear(),
        durationSec: 180,
        language: 'Tamil',
        accentColor: '#F59E0B',
        streamUrl: blobUrl,
        bitrateKbps: 320,
        sizeBytes: file.size,
        bpm: 100,
      };
      await db.tracks.put(trackItem);
    }

    await loadMusicData();
    showToast(`${files.length} audio file(s) imported`, 'amber');
  };

  const estSizeMb = (tr: TrackItem, kbps: number) =>
    ((tr.durationSec * kbps * 1000) / 8 / (1024 * 1024)).toFixed(1);

  return (
    <div className="space-y-6 pb-8">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{t.music.title}</h1>
          <p className="text-xs text-neutral-500 font-mono-tabular">
            {filteredTracks.length} tracks · {downloadedIds.size} offline
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 px-3 text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5">
            <FolderPlus className="w-4 h-4 text-[#F59E0B]" />
            <span>{t.music.importDevice}</span>
            <input type="file" accept="audio/*" multiple onChange={(e) => void handleImportLocalAudio(e)} className="hidden" />
          </label>
          <button
            type="button"
            onClick={() => setShowEqPanel((v) => !v)}
            className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-xl px-3 text-xs font-semibold ${
              showEqPanel ? 'bg-[#F59E0B] text-black' : 'border border-black/10 dark:border-white/10'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>EQ</span>
          </button>
          <button
            type="button"
            onClick={() => navigate({ name: 'queue' })}
            aria-label={t.music.queue}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10"
          >
            <ListMusic className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Equalizer, Crossfade, Gapless & Sleep Timer Panel */}
      {showEqPanel && (
        <section className="rounded-2xl border border-[#F59E0B]/30 bg-white dark:bg-[#121816] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-[#F59E0B]" />
              <span>{t.music.equalizer}</span>
            </h2>
            <select
              value={settings.eqPreset}
              onChange={(e) => {
                const preset = e.target.value;
                const bands = EQ_PRESETS[preset] || settings.eqBands;
                audioEngine.applyEqBands(bands);
                void updateSettings({ eqPreset: preset, eqBands: bands });
              }}
              className="min-h-[38px] rounded-lg border border-black/10 dark:border-white/10 bg-transparent px-2.5 text-xs"
            >
              {Object.keys(EQ_PRESETS).map((name) => (
                <option key={name} value={name} className="bg-[#121816]">
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-10 gap-1.5 items-end pt-2">
            {settings.eqBands.map((val, idx) => (
              <div key={EQ_LABELS[idx]} className="flex flex-col items-center gap-1">
                <span className="text-[10px] font-mono-tabular text-neutral-400">{val > 0 ? `+${val}` : val}</span>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={1}
                  value={val}
                  onChange={(e) => {
                    const next = [...settings.eqBands];
                    next[idx] = Number(e.target.value);
                    audioEngine.applyEqBands(next);
                    void updateSettings({ eqBands: next, eqPreset: 'Custom' });
                  }}
                  className="h-20 w-4 accent-[#F59E0B] [writing-mode:vertical-lr] rotate-180 cursor-pointer"
                  aria-label={`${EQ_LABELS[idx]} Hz`}
                />
                <span className="text-[10px] font-mono-tabular text-neutral-500">{EQ_LABELS[idx]}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-black/10 dark:border-white/10 text-xs">
            <label className="flex items-center justify-between gap-2">
              <span>{t.music.crossfade}: {settings.crossfadeSec}s</span>
              <input
                type="range"
                min={0}
                max={6}
                step={1}
                value={settings.crossfadeSec}
                onChange={(e) => void updateSettings({ crossfadeSec: Number(e.target.value) })}
                className="w-24 accent-[#F59E0B]"
              />
            </label>
            <button
              type="button"
              onClick={() => void updateSettings({ gaplessPlayback: !settings.gaplessPlayback })}
              className={`min-h-[38px] rounded-lg px-3 font-medium ${
                settings.gaplessPlayback ? 'bg-[#F59E0B]/20 text-[#F59E0B]' : 'bg-black/5 dark:bg-white/5'
              }`}
            >
              {t.music.gapless}: {settings.gaplessPlayback ? 'ON' : 'OFF'}
            </button>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {t.music.sleepTimer}:
              </span>
              <select
                value={sleepTimerMin ?? 0}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setSleepTimer(v === 0 ? null : v);
                }}
                className="min-h-[36px] rounded-lg bg-black/5 dark:bg-white/5 px-2"
              >
                <option value={0}>Off</option>
                <option value={15}>15m</option>
                <option value={30}>30m</option>
                <option value={60}>60m</option>
              </select>
            </div>
          </div>
        </section>
      )}

      {/* Search & Filter Toggles */}
      <div className="space-y-2.5">
        <input
          type="search"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="பாடல், பாடகர், ஆல்பம் தேடு..."
          className="w-full min-h-[44px] rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] px-4 text-sm focus:outline-none focus:border-[#F59E0B]"
        />
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {(
            [
              ['all', t.common.all],
              ['cinema', 'சினிமா'],
              ['indie', 'இன்டீ'],
              ['devotional', 'பக்தி'],
              ['folk', 'நாட்டுப்புறம்'],
              ['podcast', 'பாட்காஸ்ட்'],
              ['audiobook', 'ஒலிப்புத்தகம்'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setCategory(id)}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                category === id ? 'bg-[#F59E0B] text-black font-semibold' : 'bg-black/5 dark:bg-white/5'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void updateSettings({ tamilOnlyMusic: !settings.tamilOnlyMusic })}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
              settings.tamilOnlyMusic ? 'bg-amber-500/20 text-[#F59E0B] border border-[#F59E0B]/40' : 'bg-black/5 dark:bg-white/5'
            }`}
          >
            {t.common.tamilOnly}
          </button>
          <button
            type="button"
            onClick={() => void updateSettings({ offlineOnly: !settings.offlineOnly })}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
              settings.offlineOnly ? 'bg-[#16A34A] text-white' : 'bg-black/5 dark:bg-white/5'
            }`}
          >
            {t.music.offlineMode}
          </button>
        </div>
      </div>

      {/* Playlists Rail */}
      <section className="space-y-2.5">
        <h2 className="text-base font-bold">{t.music.playlists}</h2>
        <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
          {playlists.map((pl) => (
            <div
              key={pl.id}
              className="w-44 shrink-0 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] overflow-hidden"
            >
              <button
                type="button"
                onClick={() => navigate({ name: 'playlist', playlistId: pl.id })}
                className="w-full text-left"
              >
                <MediaArtwork
                  src={pl.coverUrl}
                  titleTa={pl.nameTa}
                  titleEn={pl.nameEn}
                  aspect="square"
                  kind="track"
                  accentColor={pl.accentColor}
                />
                <div className="p-2.5">
                  <p className="text-sm font-semibold truncate">{pl.nameTa}</p>
                  <p className="text-[11px] text-neutral-500 truncate">{pl.trackIds.length} tracks</p>
                </div>
              </button>
              <div className="px-2.5 pb-2.5">
                <button
                  type="button"
                  onClick={() => void handleDownloadPlaylist(pl)}
                  className="w-full min-h-[36px] rounded-lg bg-black/5 dark:bg-white/5 text-xs font-medium hover:bg-[#F59E0B]/20 hover:text-[#F59E0B] transition-colors"
                >
                  {t.common.download}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Artists & Albums quick chips */}
      <section className="space-y-2">
        <h2 className="text-base font-bold">{t.music.artists} & {t.music.albums}</h2>
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {artists.map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => navigate({ name: 'artist', artistName: a })}
              className="min-h-[40px] px-3.5 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] text-xs font-medium whitespace-nowrap shrink-0 hover:border-[#F59E0B]"
            >
              {a}
            </button>
          ))}
          {albums.slice(0, 5).map((al) => (
            <button
              key={al}
              type="button"
              onClick={() => navigate({ name: 'album', albumName: al })}
              className="min-h-[40px] px-3.5 rounded-xl border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 text-xs whitespace-nowrap shrink-0 hover:border-[#F59E0B]"
            >
              {al}
            </button>
          ))}
        </div>
      </section>

      {/* Tracks List */}
      <section className="space-y-2.5">
        {loading ? (
          <ListRowSkeleton count={6} />
        ) : filteredTracks.length === 0 ? (
          <EmptyState
            title={t.common.emptyTitle}
            description="No tracks match the current filter."
            actionLabel={t.common.all}
            onAction={() => {
              setCategory('all');
              setSearchText('');
              void updateSettings({ offlineOnly: false });
            }}
          />
        ) : (
          <div className="divide-y divide-black/10 dark:divide-white/10 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816]">
            {filteredTracks.slice(0, visibleLimit).map((tr) => {
              const isActive = currentTrack?.id === tr.id;
              const isDl = downloadedIds.has(tr.id);
              return (
                <div key={tr.id} className="flex items-center gap-3 p-3">
                  <button
                    type="button"
                    onClick={() => playTrack(tr, filteredTracks)}
                    className="flex-1 min-w-0 flex items-center gap-3 text-left min-h-[44px]"
                  >
                    <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 relative">
                      <MediaArtwork
                        src={tr.coverUrl}
                        titleTa={tr.titleTa}
                        titleEn={tr.titleEn}
                        aspect="square"
                        kind="track"
                        accentColor={tr.accentColor}
                      />
                      <span className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-0 hover:opacity-100">
                        <Play className="w-4 h-4 text-white fill-current" />
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-semibold truncate ${isActive ? 'text-[#F59E0B]' : ''}`}>
                        {tr.titleTa}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                        {tr.artist} · {tr.album} · {Math.floor(tr.durationSec / 60)}:
                        {String(tr.durationSec % 60).padStart(2, '0')}
                      </p>
                    </div>
                  </button>

                  {isDl ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#16A34A] px-2">
                      <CheckCircle2 className="w-4 h-4" />
                      <span className="hidden sm:inline">{t.common.downloaded}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDownloadModalTrack(tr)}
                      disabled={downloadingId === tr.id}
                      aria-label={`Download ${tr.titleTa}`}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-neutral-500 hover:text-[#F59E0B]"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
            {filteredTracks.length > visibleLimit && (
              <button
                type="button"
                onClick={() => setVisibleLimit((v) => v + 40)}
                className="w-full min-h-[48px] text-xs font-semibold text-[#F59E0B] hover:bg-black/5 dark:hover:bg-white/5"
              >
                மேலும் காட்டு ({filteredTracks.length - visibleLimit} remaining)
              </button>
            )}
          </div>
        )}
      </section>

      {/* Bitrate & Storage Size Confirmation Modal */}
      {downloadModalTrack && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#131917] border border-black/10 dark:border-white/10 p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold">{t.music.chooseBitrate}</h3>
              <p className="text-xs text-neutral-500 mt-0.5">{downloadModalTrack.titleTa}</p>
            </div>
            <div className="space-y-2">
              {([128, 192, 320] as const).map((br) => (
                <button
                  key={br}
                  type="button"
                  onClick={() => setSelectedBitrate(br)}
                  className={`w-full min-h-[44px] flex items-center justify-between px-3.5 rounded-xl border text-xs font-medium ${
                    selectedBitrate === br
                      ? 'border-[#F59E0B] bg-[#F59E0B]/10 text-[#F59E0B]'
                      : 'border-black/10 dark:border-white/10'
                  }`}
                >
                  <span>{br} kbps {br === 320 ? '(Studio HQ)' : br === 192 ? '(Balanced)' : '(Data Saver)'}</span>
                  <span className="font-mono-tabular">~{estSizeMb(downloadModalTrack, br)} MB</span>
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDownloadModalTrack(null)}
                className="flex-1 min-h-[44px] rounded-xl bg-black/5 dark:bg-white/10 text-sm font-medium"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDownload()}
                className="flex-1 min-h-[44px] rounded-xl bg-[#F59E0B] text-black text-sm font-semibold"
              >
                {t.common.download}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
