import React, { useState } from 'react';
import { Check, ExternalLink, MonitorPlay, Smartphone, X } from 'lucide-react';
import {
  EXTERNAL_PLAYERS,
  isMobileBrowser,
  type ExternalPlayerId,
} from '@/lib/externalPlayer';
import { savePlayerPrefs, type PlayerType } from '@/lib/playerPrefs';

export const ExternalPlayerPicker: React.FC<{
  open: boolean;
  streamUrl: string;
  currentChoice: PlayerType;
  onSelectBuiltin: () => void;
  onSelectExternal: (player: ExternalPlayerId, remember: boolean) => void;
  onClose: () => void;
}> = ({
  open,
  streamUrl,
  currentChoice,
  onSelectBuiltin,
  onSelectExternal,
  onClose,
}) => {
  const [rememberChoice, setRememberChoice] = useState(true);
  const mobile = isMobileBrowser();

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose Video Player"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-white/15 bg-[#0A0A0A] text-white p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-white" />
            <h2 className="text-sm font-bold">Open With Player</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close player picker"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-neutral-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!mobile && (
          <p className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-neutral-300">
            Android Intent links work on Android mobile devices. Use Built-in Player on desktop browsers.
          </p>
        )}

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              if (rememberChoice) {
                savePlayerPrefs({ playerType: 'builtin' });
              }
              onSelectBuiltin();
            }}
            className={`w-full flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
              currentChoice === 'builtin'
                ? 'border-white bg-white/10 text-white'
                : 'border-white/10 bg-[#141414] hover:border-white/30 text-white'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <MonitorPlay className="h-4 w-4 text-white shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold">Built-in Player</p>
                <p className="text-[11px] text-neutral-400">
                  Simple black &amp; white controls, gestures, subtitles &amp; audio tracks
                </p>
              </div>
            </div>
            {currentChoice === 'builtin' && <Check className="h-4 w-4 text-white shrink-0" />}
          </button>

          {EXTERNAL_PLAYERS.map((app) => {
            const active = currentChoice === app.id;
            return (
              <button
                key={app.id}
                type="button"
                disabled={!mobile || !streamUrl}
                onClick={() => {
                  if (rememberChoice) {
                    savePlayerPrefs({ playerType: app.id });
                  }
                  onSelectExternal(app.id, rememberChoice);
                }}
                className={`w-full flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors disabled:opacity-40 ${
                  active
                    ? 'border-white bg-white/10 text-white'
                    : 'border-white/10 bg-[#141414] hover:border-white/30 text-white'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ExternalLink className="h-4 w-4 text-white shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{app.name}</p>
                    <p className="truncate text-[11px] text-neutral-400">
                      {app.tagline} ({app.pkg})
                    </p>
                  </div>
                </div>
                {active && <Check className="h-4 w-4 text-white shrink-0" />}
              </button>
            );
          })}
        </div>

        <label className="flex items-center gap-2.5 text-xs text-neutral-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={rememberChoice}
            onChange={(e) => setRememberChoice(e.target.checked)}
            className="h-4 w-4 accent-white rounded"
          />
          <span>Remember my player choice</span>
        </label>
      </div>
    </div>
  );
};
