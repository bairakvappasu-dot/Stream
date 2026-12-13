import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { useAppStore } from '@/store/useAppStore';
import { useStrings } from '@/i18n/translations';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const lang = useAppStore((s) => s.settings.lang);
  const t = useStrings(lang);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#16A34A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#15803D] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16A34A]"
      >
        <Download className="w-4 h-4" />
        <span>{compact ? 'PWA' : t.common.installApp}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 px-3 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 text-[#16A34A]" />
          <span>{t.common.installApp}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#131917] border border-black/10 dark:border-white/10 p-5 shadow-2xl">
              <h3 className="text-base font-semibold">SPIDY STREAM — iOS PWA</h3>
              <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">
                1. Safari கீழ்ப் பட்டையில் <strong>Share</strong> பொத்தானை அழுத்தவும்.
                <br />
                2. <strong>Add to Home Screen</strong> என்பதைத் தேர்வு செய்யவும்.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full min-h-[44px] rounded-xl bg-[#16A34A] text-white text-sm font-semibold"
              >
                {t.common.close}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
