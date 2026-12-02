import {RefreshCw, WifiOff, CheckCircle2, X} from 'lucide-react';
import React, {useEffect} from 'react';
import {useOnlineStatus, useServiceWorkerUpdate} from '../utils/usePWA';

export const ConnectivityBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  const {offlineReady, updateAvailable, applyUpdate, dismissOfflineReady} =
    useServiceWorkerUpdate();

  useEffect(() => {
    if (!offlineReady) return;
    const timer = window.setTimeout(dismissOfflineReady, 3500);
    return () => window.clearTimeout(timer);
  }, [offlineReady, dismissOfflineReady]);

  if (updateAvailable) {
    return (
      <div
        role="status"
        className="fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-[65] max-w-[calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px))] flex items-center gap-2.5 rounded-xl border border-emerald-400/50 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xl">
        <RefreshCw size={14} className="text-emerald-400 shrink-0" />
        <span className="truncate">Update downloaded via Wi-Fi</span>
        <button
          type="button"
          onClick={() => void applyUpdate()}
          className="min-h-[32px] rounded-lg bg-emerald-400 hover:bg-emerald-300 px-2.5 py-1 text-xs font-bold text-slate-950 whitespace-nowrap shrink-0">
          Reload Now
        </button>
      </div>
    );
  }

  if (!isOnline) {
    return (
      <div
        role="status"
        className="pointer-events-none fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] left-[calc(0.75rem+env(safe-area-inset-left,0px))] z-[65] max-w-[calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px))] flex items-center gap-2 rounded-lg border border-amber-400/40 bg-slate-900/95 px-3 py-1.5 text-xs font-semibold text-amber-200 shadow-lg">
        <WifiOff size={13} className="text-amber-400 shrink-0" />
        <span className="truncate">Offline Mode · Scores saved locally</span>
      </div>
    );
  }

  if (offlineReady) {
    return (
      <div
        role="status"
        className="fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] left-[calc(0.75rem+env(safe-area-inset-left,0px))] z-[65] max-w-[calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px))] flex items-center gap-2 rounded-lg border border-emerald-400/40 bg-slate-900/95 px-3 py-1.5 text-xs font-semibold text-emerald-200 shadow-lg">
        <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
        <span className="truncate">Ready for offline play</span>
        <button
          type="button"
          aria-label="Dismiss offline ready notice"
          onClick={dismissOfflineReady}
          className="p-0.5 text-slate-400 hover:text-white shrink-0">
          <X size={13} />
        </button>
      </div>
    );
  }

  return null;
};
