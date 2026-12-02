import {useCallback, useEffect, useState} from 'react';
import {registerSW} from 'virtual:pwa-register';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'; platform: string}>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as {standalone?: boolean}).standalone ===
        true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const {outcome} = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function useServiceWorkerUpdate() {
  const [offlineReady, setOfflineReady] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateFn, setUpdateFn] = useState<
    ((reloadPage?: boolean) => Promise<void>) | null
  >(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    let isMounted = true;
    let swReg: ServiceWorkerRegistration | undefined;
    let pollIntervalId: number | null = null;
    let listenersAttached = false;

    const triggerUpdateCheck = () => {
      if (navigator.onLine && swReg) {
        void swReg.update().catch(() => {});
      }
    };

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        triggerUpdateCheck();
      }
    };

    const attachUpdateListeners = () => {
      if (!isMounted || listenersAttached) return;
      listenersAttached = true;
      window.addEventListener('online', triggerUpdateCheck);
      document.addEventListener('visibilitychange', handleVisibilityChange);
      pollIntervalId = window.setInterval(triggerUpdateCheck, 20 * 60 * 1000);
    };

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        if (isMounted) setUpdateAvailable(true);
      },
      onNeedReload() {
        // Under registerType: 'autoUpdate', vite-plugin-pwa calls onNeedReload when
        // a newly activated SW is ready; notify the user instead of force-reloading mid-run.
        if (isMounted) setUpdateAvailable(true);
      },
      onOfflineReady() {
        if (isMounted) setOfflineReady(true);
      },
      onRegisteredSW(_swUrl, registration) {
        swReg = registration;
        // Check for fresh builds on Wi-Fi reconnect, tab focus, and every 20m
        if (registration && isMounted) {
          attachUpdateListeners();
        }
      },
    });

    setUpdateFn(() => updateSW);

    return () => {
      isMounted = false;
      if (listenersAttached) {
        window.removeEventListener('online', triggerUpdateCheck);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        if (pollIntervalId !== null) {
          window.clearInterval(pollIntervalId);
          pollIntervalId = null;
        }
        listenersAttached = false;
      }
    };
  }, []);

  const applyUpdate = useCallback(async () => {
    if (updateFn) {
      await updateFn(true);
    }
    window.location.reload();
  }, [updateFn]);

  return {
    offlineReady,
    updateAvailable,
    applyUpdate,
    dismissOfflineReady: () => setOfflineReady(false),
  };
}
