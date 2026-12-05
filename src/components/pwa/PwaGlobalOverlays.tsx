import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Download,
  PlusSquare,
  RefreshCw,
  Share,
  ShieldAlert,
  Sparkles,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { usePwa } from '../../context/PwaContext';

/**
 * Globally mounted PWA overlays:
 * 1. Offline & reconnect connectivity bar (with safe form draft preservation message)
 * 2. Update available notification card (dual auto/deferred mode, never disrupts live room or payment)
 * 3. Subtle ambient install invitation (shown only after >= 2 visits on supported browsers)
 * 4. Guided Safari iOS / iPadOS installation modal
 */
export function PwaGlobalOverlays() {
  const { navigate } = useApp();
  const {
    isOnline,
    wasRecentlyOffline,
    preservedDraftCount,
    updateBannerVisible,
    updateApplying,
    installedVersion,
    latestVersion,
    autoApplyCountdownSec,
    cancelAutoApplyCountdown,
    isSensitiveOperationActive,
    sensitiveReason,
    applyUpdateNow,
    deferUpdateForLater,
    showAmbientInstallBanner,
    dismissAmbientInstallBanner,
    canTriggerNativeInstall,
    showIOSInstallGuideOption,
    promptInstall,
    iosGuideOpen,
    setIosGuideOpen,
  } = usePwa();

  return (
    <>
      {/* 1. OFFLINE / RECONNECTED INDICATOR */}
      <AnimatePresence>
        {!isOnline && (
          <motion.div
            key="pwa-offline-bar"
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.2 }}
            role="status"
            aria-live="assertive"
            className="fixed top-3 left-1/2 -translate-x-1/2 z-[65] w-[calc(100%-1.5rem)] max-w-2xl rounded-2xl bg-[#0B1537] text-white border border-amber-400/50 shadow-[0_14px_40px_rgba(11,21,55,0.4)] px-4 py-3 flex items-start gap-3"
          >
            <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
              <WifiOff className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1 text-xs leading-relaxed">
              <p className="font-bold text-amber-200 flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                Mode hors connexion actif
              </p>
              <p className="text-slate-200 mt-0.5">
                Les pages publiques en cache et vos ressources sauvegardées restent accessibles. Les
                paiements, l’authentification, les données privées et les cours en direct
                nécessitent Internet.
              </p>
              {preservedDraftCount > 0 && (
                <p className="text-emerald-300 font-medium mt-1">
                  Brouillon sécurisé préservé localement ({preservedDraftCount} champ
                  {preservedDraftCount > 1 ? 's' : ''} non sensible
                  {preservedDraftCount > 1 ? 's' : ''}).
                </p>
              )}
            </div>
          </motion.div>
        )}

        {isOnline && wasRecentlyOffline && (
          <motion.div
            key="pwa-online-bar"
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.2 }}
            role="status"
            aria-live="polite"
            className="fixed top-3 left-1/2 -translate-x-1/2 z-[65] rounded-xl bg-emerald-700 text-white border border-emerald-400/40 shadow-lg px-4 py-2.5 flex items-center gap-2 text-xs font-semibold"
          >
            <Wifi className="w-4 h-4 shrink-0" />
            <span>Connexion Internet rétablie — Application synchronisée.</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. UPDATE AVAILABLE NOTIFICATION (non-intrusive, respects sensitive operations) */}
      <AnimatePresence>
        {updateBannerVisible && (
          <motion.aside
            key="pwa-update-banner"
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.22 }}
            role="dialog"
            aria-label="Mise à jour disponible"
            className="fixed bottom-4 left-4 z-[62] w-[calc(100%-2rem)] max-w-md rounded-2xl bg-[#0B1537] text-white border border-[#2563EB]/50 shadow-[0_20px_55px_rgba(7,13,31,0.45)] overflow-hidden"
          >
            <div className="h-1 w-full bg-gradient-to-r from-[#2563EB] via-[#60A5FA] to-[#C5A059]" />
            <div className="p-4 sm:p-5 space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#2563EB]/20 border border-[#60A5FA]/35 flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5 text-[#E5C787]" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold text-white">Nouvelle version prête</h2>
                      {latestVersion && (
                        <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-white/10 text-blue-200 border border-white/15">
                          v{installedVersion.version} → v{latestVersion.version}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Une nouvelle version de Ludo Academy est disponible. Vos fonctionnalités
                      bénéficient d’améliorations et de corrections.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={deferUpdateForLater}
                  aria-label="Fermer la notification de mise à jour"
                  className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isSensitiveOperationActive && sensitiveReason && (
                <div className="rounded-xl bg-amber-500/15 border border-amber-400/35 px-3 py-2 flex items-center gap-2 text-[11px] text-amber-200">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Redémarrage automatique suspendu : <strong>{sensitiveReason}</strong>.
                  </span>
                </div>
              )}

              {autoApplyCountdownSec !== null && !isSensitiveOperationActive && (
                <div className="rounded-xl bg-blue-500/15 border border-blue-400/35 px-3 py-2 flex items-center justify-between gap-2 text-[11px] text-blue-100">
                  <span className="tabular-nums">
                    Application automatique dans <strong>{autoApplyCountdownSec}s</strong>...
                  </span>
                  <button
                    type="button"
                    onClick={cancelAutoApplyCountdown}
                    className="text-[11px] font-semibold text-[#E5C787] hover:underline cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={updateApplying}
                  onClick={() => void applyUpdateNow()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-xl cursor-pointer transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${updateApplying ? 'animate-spin' : ''}`} />
                  <span>
                    {updateApplying ? 'Mise à jour...' : 'Mettre à jour maintenant'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={updateApplying}
                  onClick={deferUpdateForLater}
                  className="h-9 px-3.5 text-xs font-semibold text-slate-200 bg-white/10 hover:bg-white/15 border border-white/15 rounded-xl cursor-pointer transition-colors"
                >
                  Plus tard
                </button>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* 3. SUBTLE AMBIENT INSTALL INVITATION (after >= 2 visits, supported browsers only) */}
      <AnimatePresence>
        {showAmbientInstallBanner && (
          <motion.aside
            key="pwa-ambient-install"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.22 }}
            aria-label="Invitation à installer Ludo Academy"
            className="fixed bottom-4 left-4 z-[55] w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-white border border-slate-200 shadow-[0_18px_45px_rgba(11,21,55,0.16)] p-4 space-y-3"
          >
            <div className="flex items-start gap-3">
              <img
                src="/icon-192.png"
                alt="Icône officielle Ludo Academy"
                className="w-11 h-11 rounded-xl border border-slate-200 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#0B1537]">Installer Ludo Academy</p>
                    <p className="text-[11px] text-[#C5A059] font-medium">
                      Innover – Développer – Réussir
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={dismissAmbientInstallBanner}
                    aria-label="Fermer l’invitation d’installation"
                    className="text-slate-400 hover:text-[#0B1537] p-0.5 rounded cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                  Accédez en un clic depuis votre écran d’accueil avec mises à jour automatiques et
                  mode hors ligne sécurisé.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (canTriggerNativeInstall) {
                    void promptInstall();
                  } else if (showIOSInstallGuideOption) {
                    setIosGuideOpen(true);
                  }
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer transition-colors"
              >
                {canTriggerNativeInstall ? (
                  <Download className="w-3.5 h-3.5" />
                ) : (
                  <Share className="w-3.5 h-3.5" />
                )}
                <span>Installer</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  dismissAmbientInstallBanner();
                  navigate('/installer');
                }}
                className="h-9 px-3 text-xs font-semibold text-[#0B1537] bg-slate-100 hover:bg-slate-200/70 rounded-xl cursor-pointer transition-colors"
              >
                Détails
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* 4. IOS SAFARI GUIDED INSTALLATION MODAL */}
      <AnimatePresence>
        {iosGuideOpen && (
          <motion.div
            key="pwa-ios-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            className="fixed inset-0 z-[70] bg-[#0B1537]/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
            onClick={() => setIosGuideOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.97 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 bg-gradient-to-r from-[#0B1537] to-[#102A56] text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src="/apple-touch-icon.png"
                    alt="Icône Ludo Academy"
                    className="w-10 h-10 rounded-xl border border-[#C5A059]/45"
                  />
                  <div>
                    <h3 id="ios-install-title" className="text-sm font-bold">
                      Installer sur iPhone &amp; iPad
                    </h3>
                    <p className="text-[11px] text-blue-200">Safari · Ludo Academy</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIosGuideOpen(false)}
                  aria-label="Fermer"
                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <p className="text-xs font-semibold text-[#0B1537] bg-[#EFF6FF] border border-blue-200 rounded-xl px-3.5 py-2.5">
                  Appuyez sur Partager, puis Sur l’écran d’accueil.
                </p>

                <ol className="space-y-3 text-xs text-slate-700">
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-lg bg-[#0B1537] text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                      1
                    </span>
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[#0B1537] inline-flex items-center gap-1.5">
                        Appuyez sur le bouton Partager <Share className="w-3.5 h-3.5 text-[#2563EB]" />
                      </p>
                      <p className="text-slate-500">
                        Situé dans la barre d’outils en bas (iPhone) ou en haut (iPad) de Safari.
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-lg bg-[#0B1537] text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                      2
                    </span>
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[#0B1537] inline-flex items-center gap-1.5">
                        Sélectionnez « Sur l’écran d’accueil »{' '}
                        <PlusSquare className="w-3.5 h-3.5 text-[#2563EB]" />
                      </p>
                      <p className="text-slate-500">
                        Faites défiler légèrement le menu Safari si l’option n’apparaît pas tout de
                        suite.
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-lg bg-[#0B1537] text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                      3
                    </span>
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[#0B1537] inline-flex items-center gap-1.5">
                        Appuyez sur « Ajouter »{' '}
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      </p>
                      <p className="text-slate-500">
                        L’icône officielle <strong>Ludo Academy</strong> s’ajoute immédiatement sur
                        votre écran d’accueil.
                      </p>
                    </div>
                  </li>
                </ol>

                <button
                  type="button"
                  onClick={() => setIosGuideOpen(false)}
                  className="w-full h-10 rounded-xl bg-[#0B1537] hover:bg-[#102A56] text-white text-xs font-semibold cursor-pointer transition-colors"
                >
                  Compris
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
