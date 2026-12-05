import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { useApp } from './AppContext';
import { detectPwaEnvironment, isRunningStandalone, type PwaEnvironmentInfo } from '../lib/pwa/platform';
import {
  clearOutdatedStaticCaches,
  fetchLatestVersionInfo,
  getInstalledVersionInfo,
  isDifferentBuild,
  listOfflineResources,
  removeOfflineResource,
  saveResourceForOffline,
  snapshotSafeFormDrafts,
  type AppVersionInfo,
  type OfflineSavedResource,
} from '../lib/pwa/version';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type PwaUpdateMode = 'auto' | 'deferred';
export type PwaSyncStatus = 'synced' | 'checking' | 'update_ready' | 'offline' | 'error';

interface PwaContextValue {
  // Platform & Install
  env: PwaEnvironmentInfo;
  isInstalled: boolean;
  /** True ONLY when Chromium fired beforeinstallprompt (real native install dialog available) */
  canTriggerNativeInstall: boolean;
  /** True on iOS Safari when not yet installed (manual Share -> Sur l'écran d'accueil guide) */
  showIOSInstallGuideOption: boolean;
  /** True when either native install OR iOS Safari guide is legitimately supported */
  canInstallHere: boolean;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  iosGuideOpen: boolean;
  setIosGuideOpen: (open: boolean) => void;
  showAmbientInstallBanner: boolean;
  dismissAmbientInstallBanner: () => void;
  visitCount: number;

  // Connectivity & Offline
  isOnline: boolean;
  wasRecentlyOffline: boolean;
  preservedDraftCount: number;
  offlineReady: boolean;
  offlineResources: OfflineSavedResource[];
  saveOfflineResource: (input: {
    id: string;
    url: string;
    title: string;
    category: string;
  }) => Promise<boolean>;
  deleteOfflineResource: (id: string) => Promise<void>;

  // Service Worker, Versioning & Dual Update Modes
  swRegistered: boolean;
  swScope: string | null;
  installedVersion: AppVersionInfo;
  latestVersion: AppVersionInfo | null;
  syncStatus: PwaSyncStatus;
  lastCheckedAt: string | null;
  updateAvailable: boolean;
  updateBannerVisible: boolean;
  updateApplying: boolean;
  updateMode: PwaUpdateMode;
  setUpdateMode: (mode: PwaUpdateMode) => void;
  autoApplyCountdownSec: number | null;
  cancelAutoApplyCountdown: () => void;

  // Sensitive Operation Shield
  isSensitiveOperationActive: boolean;
  sensitiveReason: string | null;
  isDirtyForm: boolean;
  acquireUpdateLock: (key: string, reason: string) => void;
  releaseUpdateLock: (key: string) => void;

  // Actions
  checkForUpdates: (opts?: { silent?: boolean }) => Promise<PwaSyncStatus>;
  applyUpdateNow: () => Promise<void>;
  deferUpdateForLater: () => void;
  purgePublicCaches: () => Promise<number>;
}

const UPDATE_MODE_KEY = 'ludo_pwa_update_mode_v1';
const VISITS_KEY = 'ludo_pwa_visits_v1';
const INSTALL_DISMISSED_KEY = 'ludo_pwa_install_dismissed_v1';
const UPDATE_DISMISSED_KEY = 'ludo_pwa_update_dismissed_v1';

const INSTALL_DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const UPDATE_DISMISS_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 hours
const PERIODIC_CHECK_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
const VISIBILITY_CHECK_MIN_GAP_MS = 5 * 60 * 1000; // 5 minutes

const PwaContext = createContext<PwaContextValue | null>(null);

function readDismissedUpdate(): { buildId: string; at: number } | null {
  try {
    const raw = localStorage.getItem(UPDATE_DISMISSED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { buildId?: string; at?: number };
    if (typeof parsed.buildId === 'string' && typeof parsed.at === 'number') {
      return { buildId: parsed.buildId, at: parsed.at };
    }
  } catch {
    // ignore
  }
  return null;
}

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const { path, showToast } = useApp();

  const [env, setEnv] = useState<PwaEnvironmentInfo>(() => detectPwaEnvironment());
  const [isInstalled, setIsInstalled] = useState<boolean>(() => isRunningStandalone());
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const [installBannerDismissed, setInstallBannerDismissed] = useState<boolean>(() => {
    try {
      const ts = Number(localStorage.getItem(INSTALL_DISMISSED_KEY) || 0);
      return ts > 0 && Date.now() - ts < INSTALL_DISMISS_COOLDOWN_MS;
    } catch {
      return false;
    }
  });
  const [visitCount, setVisitCount] = useState<number>(1);

  // Connectivity
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [wasRecentlyOffline, setWasRecentlyOffline] = useState(false);
  const [preservedDraftCount, setPreservedDraftCount] = useState(0);
  const [offlineReady, setOfflineReady] = useState(false);
  const [offlineResources, setOfflineResources] = useState<OfflineSavedResource[]>(() =>
    listOfflineResources()
  );

  // Versioning & SW
  const installedVersion = useMemo(() => getInstalledVersionInfo(), []);
  const [latestVersion, setLatestVersion] = useState<AppVersionInfo | null>(null);
  const [syncStatus, setSyncStatus] = useState<PwaSyncStatus>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'synced'
  );
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [swRegistered, setSwRegistered] = useState(false);
  const [swScope, setSwScope] = useState<string | null>(null);
  const [swNeedRefresh, setSwNeedRefresh] = useState(false);
  const [versionMismatch, setVersionMismatch] = useState(false);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [updateApplying, setUpdateApplying] = useState(false);
  const [autoApplyCountdownSec, setAutoApplyCountdownSec] = useState<number | null>(null);
  const [autoCountdownCancelledForBuild, setAutoCountdownCancelledForBuild] = useState<
    string | null
  >(null);

  const [updateMode, setUpdateModeState] = useState<PwaUpdateMode>(() => {
    try {
      const saved = localStorage.getItem(UPDATE_MODE_KEY);
      return saved === 'deferred' ? 'deferred' : 'auto';
    } catch {
      return 'auto';
    }
  });

  // Sensitive operation protection (live classes, payments, auth, unsaved forms, explicit locks)
  const [isDirtyForm, setIsDirtyForm] = useState(false);
  const [customLocks, setCustomLocks] = useState<Record<string, string>>({});

  const updateSwFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const lastCheckTsRef = useRef<number>(0);

  const setUpdateMode = useCallback((mode: PwaUpdateMode) => {
    setUpdateModeState(mode);
    try {
      localStorage.setItem(UPDATE_MODE_KEY, mode);
    } catch {
      // ignore
    }
    if (mode === 'deferred') {
      setAutoApplyCountdownSec(null);
    }
  }, []);

  const acquireUpdateLock = useCallback((key: string, reason: string) => {
    setCustomLocks((prev) => (prev[key] === reason ? prev : { ...prev, [key]: reason }));
  }, []);

  const releaseUpdateLock = useCallback((key: string) => {
    setCustomLocks((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  // Increment real browser visit counter (once per browser session)
  useEffect(() => {
    try {
      const sessionMarked = sessionStorage.getItem('ludo_pwa_visit_counted');
      const current = Number(localStorage.getItem(VISITS_KEY) || 0);
      if (!sessionMarked) {
        const next = current + 1;
        localStorage.setItem(VISITS_KEY, String(next));
        sessionStorage.setItem('ludo_pwa_visit_counted', '1');
        setVisitCount(next);
      } else {
        setVisitCount(Math.max(1, current));
      }
    } catch {
      setVisitCount(1);
    }
  }, []);

  // Track installability & standalone display-mode transitions
  useEffect(() => {
    const refreshEnv = () => {
      const detected = detectPwaEnvironment();
      setEnv(detected);
      setIsInstalled(detected.isStandalone);
    };
    refreshEnv();

    const mq = window.matchMedia?.('(display-mode: standalone)');
    const handleMq = () => refreshEnv();
    mq?.addEventListener?.('change', handleMq);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setInstallBannerDismissed(true);
      showToast('Ludo Academy a été installée avec succès sur votre appareil.', 'success');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      mq?.removeEventListener?.('change', handleMq);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [showToast]);

  // Global unsaved form detection (clears cleanly on submit, reset, or route change)
  useEffect(() => {
    setIsDirtyForm(false);
  }, [path]);

  useEffect(() => {
    const isTrackableField = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      if (target.closest('[data-pwa-ignore-dirty="true"]')) return false;
      if (target.isContentEditable) return true;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        // Ignore pure search boxes without form submission risk
        if (target instanceof HTMLInputElement && target.type === 'search') return false;
        return Boolean(target.closest('form'));
      }
      return false;
    };

    const onInput = (e: Event) => {
      if (isTrackableField(e.target)) setIsDirtyForm(true);
    };
    const onSubmitOrReset = () => {
      setIsDirtyForm(false);
    };

    document.addEventListener('input', onInput, true);
    document.addEventListener('change', onInput, true);
    document.addEventListener('submit', onSubmitOrReset, true);
    document.addEventListener('reset', onSubmitOrReset, true);
    return () => {
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('change', onInput, true);
      document.removeEventListener('submit', onSubmitOrReset, true);
      document.removeEventListener('reset', onSubmitOrReset, true);
    };
  }, []);

  // Derive sensitive operation reason
  const sensitiveReason = useMemo<string | null>(() => {
    if (path.startsWith('/live/salle/')) return 'Cours en direct (LUDO LIVE CLASS) en cours';
    if (path === '/commande' || path.startsWith('/commande/') || path.startsWith('/paiement/')) {
      return 'Commande ou paiement en cours';
    }
    if (path === '/auth') return 'Authentification en cours';
    const customReasons = Object.values(customLocks);
    if (customReasons.length > 0) return customReasons[0];
    if (isDirtyForm) return 'Formulaire non enregistré en cours de saisie';
    return null;
  }, [path, customLocks, isDirtyForm]);

  const isSensitiveOperationActive = sensitiveReason !== null;

  // Register real VitePWA Service Worker (prompt mode — never force-reloads during live class/payment/form!)
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    if (!window.isSecureContext) return;

    try {
      const updateSW = registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, registration) {
          if (registration) {
            registrationRef.current = registration;
            setSwRegistered(true);
            setSwScope(registration.scope);
            if (registration.waiting) {
              setSwNeedRefresh(true);
              setSyncStatus('update_ready');
            }
          }
        },
        onRegisterError(err) {
          console.warn('Service Worker registration error:', err);
        },
        onNeedRefresh() {
          setSwNeedRefresh(true);
          setSyncStatus('update_ready');
          setUpdateBannerDismissed(false);
        },
        onOfflineReady() {
          setOfflineReady(true);
        },
      });
      updateSwFnRef.current = updateSW;
    } catch (err) {
      console.warn('registerSW skipped:', err);
    }
  }, []);

  // Centralized version + SW update checker
  const checkForUpdates = useCallback(
    async (opts?: { silent?: boolean }): Promise<PwaSyncStatus> => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncStatus('offline');
        return 'offline';
      }

      lastCheckTsRef.current = Date.now();
      if (!opts?.silent) setSyncStatus('checking');

      try {
        // 1. Trigger browser SW update check (downloads new SW + precache assets in background)
        if (registrationRef.current) {
          await registrationRef.current.update().catch(() => {});
          if (registrationRef.current.waiting) {
            setSwNeedRefresh(true);
          }
        }

        // 2. Fetch live release manifest with no-store
        const remote = await fetchLatestVersionInfo();
        const checkedIso = new Date().toISOString();
        setLastCheckedAt(checkedIso);

        if (remote) {
          setLatestVersion(remote);
          const mismatch = isDifferentBuild(installedVersion, remote);
          setVersionMismatch(mismatch);

          if (mismatch || registrationRef.current?.waiting || swNeedRefresh) {
            setSyncStatus('update_ready');
            // Check dismissal cooldown so we don't repeat the same notification every open
            const dismissed = readDismissedUpdate();
            const isCoolingDown =
              opts?.silent &&
              dismissed &&
              dismissed.buildId === remote.buildId &&
              Date.now() - dismissed.at < UPDATE_DISMISS_COOLDOWN_MS;
            if (!isCoolingDown) {
              setUpdateBannerDismissed(false);
            }
            return 'update_ready';
          }

          setSyncStatus('synced');
          return 'synced';
        }

        if (registrationRef.current?.waiting || swNeedRefresh) {
          setSyncStatus('update_ready');
          return 'update_ready';
        }

        setSyncStatus('synced');
        return 'synced';
      } catch {
        setSyncStatus('error');
        return 'error';
      }
    },
    [installedVersion, swNeedRefresh]
  );

  // Initial delayed check + periodic 30 min check + visibilitychange check
  useEffect(() => {
    const bootTimer = window.setTimeout(() => {
      void checkForUpdates({ silent: true });
    }, 3500);

    const interval = window.setInterval(() => {
      void checkForUpdates({ silent: true });
    }, PERIODIC_CHECK_INTERVAL_MS);

    const onVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        navigator.onLine &&
        Date.now() - lastCheckTsRef.current >= VISIBILITY_CHECK_MIN_GAP_MS
      ) {
        void checkForUpdates({ silent: true });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearTimeout(bootTimer);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [checkForUpdates]);

  // Connectivity listeners + safe draft snapshotting when dropping offline
  useEffect(() => {
    let reconnectTimer: number | null = null;

    const handleOffline = () => {
      setIsOnline(false);
      setSyncStatus('offline');
      const savedFields = snapshotSafeFormDrafts(path);
      setPreservedDraftCount(savedFields);
    };

    const handleOnline = () => {
      setIsOnline(true);
      setWasRecentlyOffline(true);
      setPreservedDraftCount(0);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      reconnectTimer = window.setTimeout(() => setWasRecentlyOffline(false), 4000);
      void checkForUpdates({ silent: true });
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
    };
  }, [path, checkForUpdates]);

  const updateAvailable = swNeedRefresh || versionMismatch;
  const activeTargetBuildId = latestVersion?.buildId || 'sw-waiting';

  // Apply update cleanly (activates waiting SW and performs controlled reload)
  const applyUpdateNow = useCallback(async () => {
    if (updateApplying) return;
    setUpdateApplying(true);
    setAutoApplyCountdownSec(null);
    try {
      localStorage.removeItem(UPDATE_DISMISSED_KEY);
    } catch {
      // ignore
    }
    try {
      await clearOutdatedStaticCaches();
      if (swNeedRefresh && updateSwFnRef.current) {
        await updateSwFnRef.current(true);
        // Safety fallback in case controllerchange doesn't fire reload within 1.5s
        window.setTimeout(() => {
          window.location.reload();
        }, 1500);
        return;
      }
      window.location.reload();
    } catch {
      window.location.reload();
    }
  }, [swNeedRefresh, updateApplying]);

  const deferUpdateForLater = useCallback(() => {
    setUpdateBannerDismissed(true);
    setAutoApplyCountdownSec(null);
    setAutoCountdownCancelledForBuild(activeTargetBuildId);
    try {
      localStorage.setItem(
        UPDATE_DISMISSED_KEY,
        JSON.stringify({ buildId: activeTargetBuildId, at: Date.now() })
      );
    } catch {
      // ignore
    }
  }, [activeTargetBuildId]);

  const cancelAutoApplyCountdown = useCallback(() => {
    setAutoApplyCountdownSec(null);
    setAutoCountdownCancelledForBuild(activeTargetBuildId);
  }, [activeTargetBuildId]);

  // Controlled Automatic Mode:
  // ONLY starts a 8-second gentle countdown when:
  // - updateAvailable is true
  // - updateMode === 'auto'
  // - NO sensitive operation is active (never interrupts live class, payment, auth, or dirty form!)
  // - user hasn't dismissed/cancelled for this buildId
  // - online (never reloads into a broken offline state if versionMismatch without waiting SW)
  useEffect(() => {
    const canAutoApply =
      updateAvailable &&
      updateMode === 'auto' &&
      !isSensitiveOperationActive &&
      !updateBannerDismissed &&
      !updateApplying &&
      autoCountdownCancelledForBuild !== activeTargetBuildId &&
      (swNeedRefresh || isOnline);

    if (!canAutoApply) {
      setAutoApplyCountdownSec(null);
      return;
    }

    setAutoApplyCountdownSec(8);
    const tick = window.setInterval(() => {
      setAutoApplyCountdownSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.clearInterval(tick);
          void applyUpdateNow();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(tick);
  }, [
    updateAvailable,
    updateMode,
    isSensitiveOperationActive,
    updateBannerDismissed,
    updateApplying,
    autoCountdownCancelledForBuild,
    activeTargetBuildId,
    swNeedRefresh,
    isOnline,
    applyUpdateNow,
  ]);

  // Never show the floating update banner mid-videoconference or mid-payment — wait until finished!
  const updateBannerVisible =
    updateAvailable &&
    !updateBannerDismissed &&
    !path.startsWith('/live/salle/') &&
    !path.startsWith('/paiement/') &&
    path !== '/commande' &&
    !path.startsWith('/commande/');

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
        setInstallBannerDismissed(true);
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      return 'unavailable';
    }
  }, [deferredPrompt]);

  const dismissAmbientInstallBanner = useCallback(() => {
    setInstallBannerDismissed(true);
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, String(Date.now()));
    } catch {
      // ignore
    }
  }, []);

  const canTriggerNativeInstall = !isInstalled && deferredPrompt !== null;
  const showIOSInstallGuideOption = !isInstalled && env.isIOSSafari;
  const canInstallHere = canTriggerNativeInstall || showIOSInstallGuideOption;

  // Ambient subtle invitation shown ONLY after >= 2 visits, on non-sensitive public pages, when supported & not dismissed
  const showAmbientInstallBanner =
    canInstallHere &&
    !installBannerDismissed &&
    !updateBannerVisible &&
    visitCount >= 2 &&
    path !== '/installer' &&
    path !== '/admin' &&
    path !== '/auth' &&
    path !== '/commande' &&
    !path.startsWith('/commande/') &&
    !path.startsWith('/paiement/') &&
    !path.startsWith('/live/salle/');

  const saveOfflineResource = useCallback(
    async (input: { id: string; url: string; title: string; category: string }) => {
      const saved = await saveResourceForOffline(input);
      if (!saved) return false;
      setOfflineResources(listOfflineResources());
      return true;
    },
    []
  );

  const deleteOfflineResource = useCallback(async (id: string) => {
    await removeOfflineResource(id);
    setOfflineResources(listOfflineResources());
  }, []);

  const purgePublicCaches = useCallback(async () => {
    const count = await clearOutdatedStaticCaches();
    return count;
  }, []);

  const value: PwaContextValue = {
    env,
    isInstalled,
    canTriggerNativeInstall,
    showIOSInstallGuideOption,
    canInstallHere,
    promptInstall,
    iosGuideOpen,
    setIosGuideOpen,
    showAmbientInstallBanner,
    dismissAmbientInstallBanner,
    visitCount,

    isOnline,
    wasRecentlyOffline,
    preservedDraftCount,
    offlineReady,
    offlineResources,
    saveOfflineResource,
    deleteOfflineResource,

    swRegistered,
    swScope,
    installedVersion,
    latestVersion,
    syncStatus,
    lastCheckedAt,
    updateAvailable,
    updateBannerVisible,
    updateApplying,
    updateMode,
    setUpdateMode,
    autoApplyCountdownSec,
    cancelAutoApplyCountdown,

    isSensitiveOperationActive,
    sensitiveReason,
    isDirtyForm,
    acquireUpdateLock,
    releaseUpdateLock,

    checkForUpdates,
    applyUpdateNow,
    deferUpdateForLater,
    purgePublicCaches,
  };

  return <PwaContext.Provider value={value}>{children}</PwaContext.Provider>;
}

export function usePwa(): PwaContextValue {
  const ctx = useContext(PwaContext);
  if (!ctx) throw new Error('usePwa must be used within PwaProvider');
  return ctx;
}
