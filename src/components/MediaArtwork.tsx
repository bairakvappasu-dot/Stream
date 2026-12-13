import React, { useState } from 'react';
import { Film, Headphones, Mic } from 'lucide-react';

interface MediaArtworkProps {
  src?: string;
  titleTa: string;
  titleEn: string;
  subtitle?: string;
  accentColor?: string;
  aspect?: 'poster' | 'square' | 'wide';
  kind?: 'movie' | 'series' | 'short' | 'podcast' | 'audiobook' | 'track';
  className?: string;
}

export const MediaArtwork: React.FC<MediaArtworkProps> = ({
  src,
  titleTa,
  titleEn,
  subtitle,
  accentColor = '#16A34A',
  aspect = 'poster',
  kind = 'movie',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);
  const ratioClass =
    aspect === 'wide' ? 'aspect-video' : aspect === 'square' ? 'aspect-square' : 'aspect-[2/3]';

  if (src && !imgError) {
    return (
      <div className={`relative overflow-hidden bg-[#121816] ${ratioClass} ${className}`}>
        <img
          src={src}
          alt={`${titleTa} (${titleEn})`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  // Deterministic typographic Tamil poster/album artwork fallback
  const Icon = kind === 'track' ? Headphones : kind === 'podcast' || kind === 'audiobook' ? Mic : Film;

  return (
    <div
      className={`relative overflow-hidden flex flex-col justify-between p-3 bg-gradient-to-br from-[#141D1A] via-[#0F1513] to-[#0A0E0D] border border-white/10 ${ratioClass} ${className}`}
    >
      <div
        className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full opacity-20 blur-xl"
        style={{ backgroundColor: accentColor }}
      />
      <div className="flex items-center justify-between text-[11px] text-neutral-400">
        <span className="font-mono-tabular uppercase tracking-wider">{kind}</span>
        <Icon className="w-3.5 h-3.5" style={{ color: accentColor }} />
      </div>
      <div className="my-auto">
        <p className="text-sm font-bold leading-snug text-white line-clamp-2">{titleTa}</p>
        <p className="mt-0.5 text-[11px] text-neutral-400 line-clamp-1">{titleEn}</p>
      </div>
      {subtitle && (
        <p className="text-[11px] text-neutral-400 truncate border-t border-white/10 pt-1.5">
          {subtitle}
        </p>
      )}
    </div>
  );
};
