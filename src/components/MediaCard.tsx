import React from 'react';
import { CheckCircle2, Play } from 'lucide-react';
import { MediaArtwork } from '@/components/MediaArtwork';
import type { MediaItem } from '@/types';

export function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${Math.max(1, m)}m`;
}

interface MediaCardProps {
  item: MediaItem;
  isDownloaded?: boolean;
  onSelect: (item: MediaItem) => void;
  onPlay?: (item: MediaItem) => void;
  compact?: boolean;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  item,
  isDownloaded,
  onSelect,
  onPlay,
  compact = false,
}) => {
  return (
    <div
      className={`group text-left transition-transform duration-150 ${
        compact ? 'w-[122px] sm:w-[140px] shrink-0' : 'w-full'
      }`}
    >
      <div className="relative rounded-lg overflow-hidden border border-white/10 bg-[#121816] shadow-md">
        <button
          type="button"
          onClick={() => onSelect(item)}
          className="block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16A34A] active:scale-[0.98]"
        >
          <MediaArtwork
            src={item.posterUrl}
            titleTa={item.titleTa}
            titleEn={item.titleEn}
            subtitle={item.director}
            accentColor={item.accentColor}
            aspect="poster"
            kind={item.kind}
          />
        </button>

        {isDownloaded && (
          <span
            aria-label="Downloaded"
            className="pointer-events-none absolute top-1.5 right-1.5 rounded bg-[#16A34A]/90 p-1 text-white shadow"
          >
            <CheckCircle2 className="w-3 h-3" />
          </span>
        )}

        {onPlay && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPlay(item);
            }}
            aria-label={`Play ${item.titleEn}`}
            className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 text-black flex items-center justify-center shadow-xl"
          >
            <Play className="w-4 h-4 fill-current ml-0.5" />
          </button>
        )}

        {item.recentlyAdded && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#DC2626] px-1.5 py-0.5 text-center text-[10px] font-bold tracking-tight text-white">
            Recently added
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => onSelect(item)}
        className="mt-1.5 px-0.5 w-full text-left focus-visible:outline-2 focus-visible:outline-[#16A34A] rounded"
      >
        <h3 className="text-xs font-semibold leading-snug text-neutral-900 dark:text-neutral-100 line-clamp-1 group-hover:text-[#16A34A] transition-colors">
          {item.titleTa}
        </h3>
        <p className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono-tabular line-clamp-1">
          {item.year} · ★ {item.rating.toFixed(1)}
          {item.streamUrl ? ' · LIVE' : item.archiveId ? ' · MP4' : item.kind === 'series' ? ' · SERIES' : ''}
        </p>
      </button>
    </div>
  );
};
