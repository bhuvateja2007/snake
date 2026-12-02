import {Download, Share, Smartphone, X} from 'lucide-react';
import React, {useState} from 'react';
import {usePWAInstall} from '../utils/usePWA';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'full';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'full',
}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install();
        }}
        className={`min-h-[44px] rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 font-bold text-xs sm:text-sm px-3.5 py-2 flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
          variant === 'full' ? 'w-full' : ''
        }`}>
        <Download size={16} />
        <span>Install Offline App</span>
      </button>
    );
  }

  // iOS Safari or fallback mobile install instructions
  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`min-h-[44px] rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-700 text-slate-200 font-semibold text-xs sm:text-sm px-3.5 py-2 flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
          variant === 'full' ? 'w-full' : ''
        }`}>
        <Smartphone size={16} />
        <span>{isIOS ? 'Add to iPhone Home Screen' : 'Install for Offline Play'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title">
          <div className="w-full max-w-sm max-h-[calc(100dvh-24px)] overflow-y-auto touch-pan-y overscroll-contain rounded-2xl border border-slate-700 bg-slate-900 p-5 text-white shadow-2xl flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3
                id="pwa-install-guide-title"
                className="text-lg font-bold text-white">
                Play Offline on Mobile
              </h3>
              <button
                type="button"
                aria-label="Close install instructions"
                onClick={() => setShowGuide(false)}
                className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-slate-300 hover:bg-slate-800">
                <X size={18} />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-sm text-slate-300 space-y-2 list-decimal list-inside">
                <li>
                  Tap the <strong className="text-white inline-flex items-center gap-1">Share <Share size={14} /></strong> button in Safari.
                </li>
                <li>
                  Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                </li>
                <li>
                  Launch <strong className="text-white">Chroma Snake</strong> anytime, even with no internet.
                </li>
              </ol>
            ) : (
              <ol className="text-sm text-slate-300 space-y-2 list-decimal list-inside">
                <li>
                  Open your browser menu (<strong className="text-white">⋮</strong>) in Chrome or Edge.
                </li>
                <li>
                  Tap <strong className="text-white">Install App</strong> or <strong className="text-white">Add to Home screen</strong>.
                </li>
                <li>
                  Once cached, the game runs offline and auto-updates whenever you reconnect to Wi-Fi.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="min-h-[44px] w-full rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm px-4 py-2 transition-colors">
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
