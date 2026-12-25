import React, { useState } from 'react';
import { Film } from 'lucide-react';
import type { MediaItem } from '@/lib/types';

export const PosterCard: React.FC<{
  item: MediaItem;
  subtitle?: string;
  compact?: boolean;
  onClick: () => void;
}> = ({ item, subtitle, compact = false, onClick }) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group text-left focus-visible:outline-2 focus-visible:outline-white rounded-xl ${
        compact ? 'w-[122px] sm:w-[144px] md:w-[158px] shrink-0' : 'w-full'
      }`}
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-black/10 dark:border-white/10 bg-neutral-100 dark:bg-[#111111]">
        {item.poster && !imgFailed ? (
          <img
            src={item.poster}
            alt={item.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-neutral-100 dark:bg-[#111111] p-3 text-center">
            <Film className="h-6 w-6 text-neutral-400 dark:text-neutral-600" />
            <span className="line-clamp-3 text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
              {item.title}
            </span>
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/75 to-transparent" />
      </div>
      <p className="mt-1.5 line-clamp-2 text-xs sm:text-[13px] font-medium leading-snug text-black dark:text-neutral-200 group-hover:opacity-80 transition-opacity">
        {item.title}
      </p>
      {subtitle && (
        <p className="mt-0.5 truncate text-[11px] text-neutral-500">{subtitle}</p>
      )}
    </button>
  );
};

export const PosterGridSkeleton: React.FC<{ count?: number }> = ({ count = 6 }) => (
  <div className="flex gap-2.5 overflow-hidden sm:gap-3">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="w-[122px] sm:w-[144px] md:w-[158px] shrink-0 space-y-2">
        <div className="aspect-[2/3] w-full animate-pulse rounded-xl bg-neutral-200 dark:bg-white/10" />
        <div className="h-3 w-4/5 animate-pulse rounded bg-neutral-200 dark:bg-white/10" />
      </div>
    ))}
  </div>
);

export const ErrorBanner: React.FC<{
  error: string;
  onRetry?: () => void;
  onOpenSettings?: () => void;
}> = ({ error, onRetry, onOpenSettings }) => {
  return (
    <div className="rounded-2xl border border-black/20 dark:border-white/20 bg-neutral-100 dark:bg-[#111111] p-4 space-y-3">
      <p className="text-sm font-medium text-black dark:text-white break-words">{error}</p>
      <div className="flex flex-wrap gap-2">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[40px] rounded-xl border border-black/20 dark:border-white/20 bg-white dark:bg-[#1A1A1A] px-4 py-2 text-xs font-semibold text-black dark:text-white hover:opacity-80 transition-opacity whitespace-nowrap"
          >
            Retry
          </button>
        )}
        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[40px] rounded-xl bg-black text-white dark:bg-white dark:text-black px-4 py-2 text-xs font-semibold hover:opacity-85 transition-opacity whitespace-nowrap"
          >
            Open Settings
          </button>
        )}
      </div>
    </div>
  );
};
