import React from 'react';
import { ListMusic, Pause, Play, SkipForward, X } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { MediaArtwork } from '@/components/MediaArtwork';

export const MiniPlayer: React.FC = () => {
  const currentTrack = useAppStore((s) => s.currentTrack);
  const isPlaying = useAppStore((s) => s.isPlaying);
  const positionSec = useAppStore((s) => s.positionSec);
  const durationSec = useAppStore((s) => s.durationSec);
  const togglePlayPause = useAppStore((s) => s.togglePlayPause);
  const nextTrack = useAppStore((s) => s.nextTrack);
  const stopPlayback = useAppStore((s) => s.stopPlayback);
  const navigate = useAppStore((s) => s.navigate);

  if (!currentTrack) return null;

  const progress = Math.min(100, (positionSec / Math.max(1, durationSec)) * 100);

  return (
    <div className="bg-white/95 dark:bg-[#141C1A]/95 backdrop-blur-md border-t border-black/10 dark:border-white/10">
      <div className="h-[2px] w-full bg-black/10 dark:bg-white/10">
        <div className="h-full bg-[#F59E0B] transition-all duration-150" style={{ width: `${progress}%` }} />
      </div>
      <div className="mx-auto max-w-6xl px-3 h-14 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => navigate({ name: 'lyrics' })}
          className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
        >
          <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0">
            <MediaArtwork
              src={currentTrack.coverUrl}
              titleTa={currentTrack.titleTa}
              titleEn={currentTrack.titleEn}
              aspect="square"
              kind="track"
              accentColor="#F59E0B"
            />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold truncate">{currentTrack.titleTa}</p>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
              {currentTrack.artist}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate({ name: 'queue' })}
          aria-label="Queue"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-neutral-500 hover:text-[#F59E0B]"
        >
          <ListMusic className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={togglePlayPause}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-[#F59E0B] text-black"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
        </button>

        <button
          type="button"
          onClick={nextTrack}
          aria-label="Next track"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center"
        >
          <SkipForward className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={stopPlayback}
          aria-label="Close mini player"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-neutral-400"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
