import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

export const CardRailSkeleton: React.FC<{ count?: number }> = ({ count = 5 }) => (
  <div className="flex gap-3 overflow-hidden">
    {Array.from({ length: count }).map((_, idx) => (
      <div key={idx} className="w-[144px] shrink-0 animate-pulse">
        <div className="aspect-[3/4] rounded-2xl bg-black/10 dark:bg-white/10" />
        <div className="mt-2 h-3.5 w-3/4 rounded bg-black/10 dark:bg-white/10" />
        <div className="mt-1.5 h-3 w-1/2 rounded bg-black/10 dark:bg-white/10" />
      </div>
    ))}
  </div>
);

export const ListRowSkeleton: React.FC<{ count?: number }> = ({ count = 5 }) => (
  <div className="space-y-3">
    {Array.from({ length: count }).map((_, idx) => (
      <div key={idx} className="flex items-center gap-3 animate-pulse py-1">
        <div className="w-12 h-12 rounded-xl bg-black/10 dark:bg-white/10 shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="h-3.5 w-2/3 rounded bg-black/10 dark:bg-white/10" />
          <div className="h-3 w-1/3 rounded bg-black/10 dark:bg-white/10" />
        </div>
      </div>
    ))}
  </div>
);

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon, title, description, actionLabel, onAction }) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-6 rounded-2xl border border-black/10 dark:border-white/10 bg-white/50 dark:bg-[#121816]">
    {icon && <div className="mb-3 text-neutral-400">{icon}</div>}
    <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{title}</h3>
    {description && (
      <p className="mt-1.5 text-sm text-neutral-500 dark:text-neutral-400 max-w-xs">{description}</p>
    )}
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-4 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#16A34A] text-white text-sm font-semibold hover:bg-[#15803D] transition-colors"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const ErrorState: React.FC<{
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}> = ({ message, onRetry, retryLabel = 'மீண்டும் முயற்சி / Retry' }) => (
  <div className="flex flex-col items-center justify-center text-center py-10 px-6 rounded-2xl border border-red-500/25 bg-red-500/5">
    <AlertCircle className="w-8 h-8 text-red-500 mb-2" />
    <p className="text-sm text-neutral-700 dark:text-neutral-200 max-w-sm">{message}</p>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition-colors"
      >
        <RotateCcw className="w-4 h-4" />
        <span>{retryLabel}</span>
      </button>
    )}
  </div>
);
