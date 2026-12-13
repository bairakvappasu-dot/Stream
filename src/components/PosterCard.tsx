import React, { useState } from 'react';
import { Film } from 'lucide-react';
import type { MediaItem } from '@/lib/types';

export const PosterCard: React.FC<{
  item: MediaItem;
  subtitle?: string;
  onClick: () => void;
}> = ({ item, subtitle, onClick }) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-full text-left rounded-2xl focus-visible:outline-2 focus-visible:outline-[#16A34A]"
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-2xl border border-white/10 bg-[#121816]">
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
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#121816] via-[#17211E] to-[#0D1311] p-3 text-center">
            <Film className="h-7 w-7 text-neutral-500" />
            <span className="line-clamp-3 text-xs font-medium text-neutral-400">
              {item.title}
            </span>
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/75 to-transparent" />
      </div>
      <p className="mt-2 line-clamp-2 text-sm font-medium leading-snug text-[#F2F5F4] group-hover:text-[#22C55E] transition-colors">
        {item.title}
      </p>
      {subtitle && (
        <p className="mt-0.5 truncate text-xs text-neutral-400">{subtitle}</p>
      )}
    </button>
  );
};

export const PosterGridSkeleton: React.FC<{ count?: number }> = ({ count = 6 }) => (
  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="space-y-2">
        <div className="aspect-[2/3] w-full animate-pulse rounded-2xl bg-white/10" />
        <div className="h-3.5 w-4/5 animate-pulse rounded bg-white/10" />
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
      <p className="text-sm font-medium text-red-200 break-words">{error}</p>
      <div className="flex flex-wrap gap-2">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[44px] rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap"
          >
            Retry
          </button>
        )}
        {(isProxy || onOpenSettings) && onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[44px] rounded-xl bg-[#16A34A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#15803D] transition-colors whitespace-nowrap"
          >
            Change Proxy in Settings
          </button>
        )}
      </div>
    </div>
  );
};
