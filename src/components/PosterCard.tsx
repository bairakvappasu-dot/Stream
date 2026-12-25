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
      className={`group text-left focus-visible:outline-2 focus-visible:outline-[#3B82F6] rounded-xl ${
        compact ? 'w-[122px] sm:w-[144px] md:w-[158px] shrink-0' : 'w-full'
      }`}
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#141414]">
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
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-100 via-slate-50 to-slate-200 dark:from-[#18181b] dark:via-[#141414] dark:to-[#0a0a0a] p-3 text-center">
            <Film className="h-6 w-6 text-slate-400 dark:text-neutral-600" />
            <span className="line-clamp-3 text-[11px] font-medium text-slate-600 dark:text-neutral-400">
              {item.title}
            </span>
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/75 to-transparent" />
      </div>
      <p className="mt-1.5 line-clamp-2 text-xs sm:text-[13px] font-medium leading-snug text-slate-900 dark:text-neutral-200 group-hover:text-black dark:group-hover:text-white transition-colors">
        {item.title}
      </p>
      {subtitle && (
        <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-neutral-500">{subtitle}</p>
      )}
    </button>
  );
};

export const PosterGridSkeleton: React.FC<{ count?: number }> = ({ count = 6 }) => (
  <div className="flex gap-2.5 overflow-hidden sm:gap-3">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="w-[122px] sm:w-[144px] md:w-[158px] shrink-0 space-y-2">
        <div className="aspect-[2/3] w-full animate-pulse rounded-xl bg-slate-200 dark:bg-white/10" />
        <div className="h-3 w-4/5 animate-pulse rounded bg-slate-200 dark:bg-white/10" />
      </div>
    ))}
  </div>
);

export const ErrorBanner: React.FC<{
  error: string;
  onRetry?: () => void;
  onOpenSettings?: () => void;
}> = ({ error, onRetry, onOpenSettings }) => {
  const isProxy = error.toLowerCase().includes('proxy');
  return (
    <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 space-y-3">
      <p className="text-sm font-medium text-red-700 dark:text-red-200 break-words">{error}</p>
      <div className="flex flex-wrap gap-2">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[40px] rounded-xl bg-slate-900/10 dark:bg-white/10 px-4 py-2 text-xs font-semibold text-slate-900 dark:text-white hover:bg-slate-900/20 dark:hover:bg-white/20 transition-colors whitespace-nowrap"
          >
            Retry
          </button>
        )}
        {(isProxy || onOpenSettings) && onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[40px] rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap"
          >
            Open Settings
          </button>
        )}
      </div>
    </div>
  );
};
