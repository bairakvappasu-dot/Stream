import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  FolderOpen,
  HardDrive,
  History,
  Play,
  Trash2,
  Upload,
} from 'lucide-react';
import { db } from '@/db/database';
import { useAppStore } from '@/store/useAppStore';
import { useStrings } from '@/i18n/translations';
import { EmptyState } from '@/components/Skeletons';
import type { DownloadItem, HistoryItem, LocalFileItem, MediaItem, TrackItem } from '@/types';

type LibTab = 'downloads' | 'watchlist' | 'history' | 'device';

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const LibraryScreen: React.FC = () => {
  const lang = useAppStore((s) => s.settings.lang);
  const t = useStrings(lang);
  const navigate = useAppStore((s) => s.navigate);
  const playTrack = useAppStore((s) => s.playTrack);
  const setTab = useAppStore((s) => s.setTab);
  const showToast = useAppStore((s) => s.showToast);

  const [libTab, setLibTab] = useState<LibTab>('downloads');
  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  const [watchlist, setWatchlist] = useState<MediaItem[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [localFiles, setLocalFiles] = useState<LocalFileItem[]>([]);
  const [storageInfo, setStorageInfo] = useState<{ usedMb: string; quotaMb: string } | null>(null);

  const loadAll = async () => {
    const [dl, wl, hist, lf] = await Promise.all([
      db.downloads.reverse().sortBy('createdAt'),
      db.media.filter((m) => !!m.inWatchlist).toArray(),
      db.history.reverse().sortBy('updatedAt'),
      db.localFiles.reverse().sortBy('createdAt'),
    ]);
    setDownloads(dl);
    setWatchlist(wl);
    setHistory(hist);
    setLocalFiles(lf);

    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      setStorageInfo({
        usedMb: ((est.usage || 0) / (1024 * 1024)).toFixed(1),
        quotaMb: ((est.quota || 0) / (1024 * 1024)).toFixed(0),
      });
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handlePlayDownload = async (dl: DownloadItem) => {
    if (dl.itemType === 'track') {
      const tr = await db.tracks.get(dl.itemId);
      if (tr) playTrack(tr, [tr]);
      return;
    }
    if (dl.itemType === 'export') {
      const url = URL.createObjectURL(dl.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${dl.titleEn}.${dl.mimeType.includes('mp4') ? 'mp4' : dl.mimeType.includes('webm') ? 'webm' : 'wav'}`;
      a.click();
      return;
    }
    navigate({ name: 'player', mediaId: dl.itemId });
  };

  const handleDeleteDownload = async (id: string) => {
    await db.downloads.delete(id);
    await loadAll();
  };

  const handleDeviceImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    for (const file of files) {
      const isVideo = file.type.startsWith('video/');
      const title = file.name.replace(/\.[^.]+$/, '');
      const id = `dev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await db.localFiles.put({
        id,
        titleTa: title,
        titleEn: title,
        artist: 'Device Storage',
        album: 'On Device',
        mediaType: isVideo ? 'video' : 'audio',
        durationSec: 120,
        sizeBytes: file.size,
        mimeType: file.type || 'application/octet-stream',
        blob: file,
        createdAt: Date.now(),
      });
    }
    await loadAll();
    showToast(`${files.length} file(s) added to On Device`, 'emerald');
  };

  const playLocalFile = (lf: LocalFileItem) => {
    const url = URL.createObjectURL(lf.blob);
    const tr: TrackItem = {
      id: lf.id,
      titleTa: lf.titleTa,
      titleEn: lf.titleEn,
      artist: lf.artist,
      album: lf.album,
      category: 'indie',
      year: new Date().getFullYear(),
      durationSec: lf.durationSec,
      language: 'Tamil',
      accentColor: '#F59E0B',
      streamUrl: url,
      bitrateKbps: 320,
      sizeBytes: lf.sizeBytes,
      bpm: 100,
    };
    playTrack(tr, [tr]);
  };

  const totalDlSize = downloads.reduce((acc, d) => acc + d.sizeBytes, 0);

  return (
    <div className="space-y-5 pb-8">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">{t.library.title}</h1>
          <p className="text-xs text-neutral-500 font-mono-tabular">
            {t.library.storageUsed}: {formatBytes(totalDlSize)}
            {storageInfo ? ` (Device free quota: ${storageInfo.quotaMb} MB)` : ''}
          </p>
        </div>
        <label className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 text-xs font-semibold text-white cursor-pointer">
          <Upload className="w-4 h-4" />
          <span>Import</span>
          <input type="file" accept="audio/*,video/*" multiple onChange={(e) => void handleDeviceImport(e)} className="hidden" />
        </label>
      </div>

      {/* Sub-navigation */}
      <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-black/5 dark:bg-white/5 p-1">
        {(
          [
            ['downloads', t.library.downloads, HardDrive],
            ['watchlist', t.library.watchlist, Bookmark],
            ['history', t.library.history, History],
            ['device', t.library.onDevice, FolderOpen],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setLibTab(id)}
            className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium px-2 transition-colors ${
              libTab === id ? 'bg-white dark:bg-[#19221F] text-[#16A34A] shadow-sm font-semibold' : 'text-neutral-500'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {libTab === 'downloads' && (
        downloads.length === 0 ? (
          <EmptyState
            icon={<HardDrive className="w-8 h-8" />}
            title={t.library.downloads}
            description={t.library.emptyDownloads}
            actionLabel={t.common.emptyAction}
            onAction={() => setTab('music')}
          />
        ) : (
          <div className="divide-y divide-black/10 dark:divide-white/10 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816]">
            {downloads.map((dl) => (
              <div key={dl.id} className="flex items-center gap-3 p-3.5">
                <button
                  type="button"
                  onClick={() => void handlePlayDownload(dl)}
                  className="flex-1 min-w-0 text-left min-h-[44px] flex items-center gap-3"
                >
                  <span className="w-10 h-10 rounded-xl bg-[#16A34A]/15 text-[#16A34A] flex items-center justify-center shrink-0">
                    <Play className="w-4 h-4 fill-current" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{dl.titleTa}</p>
                    <p className="text-xs text-neutral-500 font-mono-tabular truncate">
                      {dl.itemType.toUpperCase()} · {formatBytes(dl.sizeBytes)} · {dl.subtitle || dl.quality}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteDownload(dl.id)}
                  aria-label="Delete download"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-red-500 hover:bg-red-500/10"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )
      )}

      {libTab === 'watchlist' && (
        watchlist.length === 0 ? (
          <EmptyState
            icon={<Bookmark className="w-8 h-8" />}
            title={t.library.watchlist}
            description="Bookmark Tamil movies or series from any title detail screen."
            actionLabel={t.common.emptyAction}
            onAction={() => setTab('home')}
          />
        ) : (
          <div className="divide-y divide-black/10 dark:divide-white/10 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816]">
            {watchlist.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => navigate({ name: 'detail', mediaId: m.id })}
                className="w-full min-h-[56px] flex items-center justify-between px-4 py-3 text-left"
              >
                <div>
                  <p className="text-sm font-semibold">{m.titleTa}</p>
                  <p className="text-xs text-neutral-500">{m.titleEn} · {m.year}</p>
                </div>
                <Play className="w-4 h-4 text-[#16A34A]" />
              </button>
            ))}
          </div>
        )
      )}

      {libTab === 'history' && (
        history.length === 0 ? (
          <EmptyState icon={<History className="w-8 h-8" />} title={t.library.history} description="Your watched movies and played Tamil tracks appear here." />
        ) : (
          <div className="divide-y divide-black/10 dark:divide-white/10 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816]">
            {history.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => {
                  if (h.itemType === 'media') navigate({ name: 'player', mediaId: h.itemId, episodeId: h.episodeId });
                  else setTab('music');
                }}
                className="w-full min-h-[56px] flex items-center justify-between px-4 py-3 text-left"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{h.titleTa}</p>
                  <p className="text-xs text-neutral-500 font-mono-tabular">
                    {h.itemType} · {new Date(h.updatedAt).toLocaleDateString()}
                  </p>
                </div>
                <Play className="w-4 h-4 text-[#16A34A] shrink-0" />
              </button>
            ))}
          </div>
        )
      )}

      {libTab === 'device' && (
        localFiles.length === 0 ? (
          <EmptyState
            icon={<FolderOpen className="w-8 h-8" />}
            title={t.library.onDevice}
            description={t.library.emptyOnDevice}
          />
        ) : (
          <div className="divide-y divide-black/10 dark:divide-white/10 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816]">
            {localFiles.map((lf) => (
              <div key={lf.id} className="flex items-center gap-3 p-3.5">
                <button
                  type="button"
                  onClick={() => playLocalFile(lf)}
                  className="flex-1 min-w-0 text-left min-h-[44px]"
                >
                  <p className="text-sm font-semibold truncate">{lf.titleTa}</p>
                  <p className="text-xs text-neutral-500 font-mono-tabular">
                    {lf.mediaType} · {formatBytes(lf.sizeBytes)}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await db.localFiles.delete(lf.id);
                    await loadAll();
                  }}
                  aria-label="Delete local file"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center text-red-500"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
};
