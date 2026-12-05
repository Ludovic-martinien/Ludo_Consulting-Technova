import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CloudOff,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { usePwa } from '../../context/PwaContext';
import { formatDateTime } from '../../lib/format';
import { getStorageEstimate } from '../../lib/pwa/version';
import { PWAInstallButton } from './PWAInstallButton';

interface PwaVersionSettingsCardProps {
  variant?: 'default' | 'admin' | 'compact';
  showInstallPageLink?: boolean;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 Ko';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export function PwaVersionSettingsCard({
  variant = 'default',
  showInstallPageLink = true,
}: PwaVersionSettingsCardProps) {
  const { navigate, showToast, lang } = useApp();
  const {
    env,
    isInstalled,
    isOnline,
    swRegistered,
    installedVersion,
    latestVersion,
    syncStatus,
    lastCheckedAt,
    updateAvailable,
    updateApplying,
    updateMode,
    setUpdateMode,
    isSensitiveOperationActive,
    sensitiveReason,
    offlineResources,
    deleteOfflineResource,
    checkForUpdates,
    applyUpdateNow,
    purgePublicCaches,
  } = usePwa();

  const [checking, setChecking] = useState(false);
  const [purging, setPurging] = useState(false);
  const [storage, setStorage] = useState<{ usageBytes: number; quotaBytes: number; cacheCount: number }>({
    usageBytes: 0,
    quotaBytes: 0,
    cacheCount: 0,
  });

  const refreshStorage = async () => {
    const est = await getStorageEstimate();
    setStorage(est);
  };

  useEffect(() => {
    void refreshStorage();
  }, [offlineResources.length, swRegistered]);

  const handleCheck = async () => {
    setChecking(true);
    const result = await checkForUpdates({ silent: false });
    setChecking(false);
    if (result === 'update_ready') {
      showToast('Une nouvelle version de Ludo Academy est prête à être appliquée.', 'success');
    } else if (result === 'synced') {
      showToast(`Ludo Academy est à jour (v${installedVersion.version}).`, 'info');
    } else if (result === 'offline') {
      showToast('Vérification impossible hors connexion.', 'info');
    } else {
      showToast('Impossible de vérifier la version pour le moment.', 'error');
    }
  };

  const handlePurgeCache = async () => {
    setPurging(true);
    const removed = await purgePublicCaches();
    await refreshStorage();
    setPurging(false);
    showToast(
      removed > 0
        ? `Cache public vidé (${removed} espace${removed > 1 ? 's' : ''}). Les données privées ne sont jamais mises en cache.`
        : 'Aucun cache public temporaire à vider.',
      'info'
    );
  };

  const syncMeta = (() => {
    if (!isOnline || syncStatus === 'offline') {
      return {
        label: 'Hors connexion',
        tone: 'bg-amber-50 text-amber-800 border-amber-200',
        icon: <CloudOff className="w-3.5 h-3.5" />,
      };
    }
    if (syncStatus === 'checking' || checking) {
      return {
        label: 'Vérification en cours...',
        tone: 'bg-blue-50 text-[#1D4ED8] border-blue-200',
        icon: <RefreshCw className="w-3.5 h-3.5 animate-spin" />,
      };
    }
    if (updateAvailable || syncStatus === 'update_ready') {
      return {
        label: 'Mise à jour prête',
        tone: 'bg-blue-50 text-[#1D4ED8] border-[#2563EB]/40',
        icon: <Sparkles className="w-3.5 h-3.5" />,
      };
    }
    if (syncStatus === 'error') {
      return {
        label: 'Vérification différée',
        tone: 'bg-slate-100 text-slate-700 border-slate-200',
        icon: <Clock className="w-3.5 h-3.5" />,
      };
    }
    return {
      label: 'Synchronisée',
      tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
    };
  })();

  const cardClass =
    variant === 'admin'
      ? 'v7-glass-card rounded-2xl p-6 space-y-6'
      : 'bg-white border border-slate-200 rounded-2xl p-6 space-y-6';

  return (
    <section className={cardClass} aria-label="Application, version et mises à jour">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <img
            src="/icon-192.png"
            alt="Logo Ludo Academy"
            className="w-11 h-11 rounded-xl border border-slate-200 shrink-0"
          />
          <div>
            <h2 className="text-base font-bold text-[#0B1537]">
              Application PWA &amp; gestion des versions
            </h2>
            <p className="text-xs text-slate-500">
              Ludo_Consulting-Academy · {env.browserLabel} sur {env.platformLabel}
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-semibold self-start sm:self-auto ${syncMeta.tone}`}
        >
          {syncMeta.icon}
          {syncMeta.label}
        </span>
      </div>

      {/* 5 Required Versioning Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5">
          <p className="text-[11px] text-slate-500">Version installée</p>
          <p className="text-sm font-bold font-mono text-[#0B1537] mt-1 tabular-nums">
            v{installedVersion.version}
          </p>
          <p className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
            Build : {installedVersion.buildId}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5">
          <p className="text-[11px] text-slate-500">Dernière version disponible</p>
          <p className="text-sm font-bold font-mono text-[#0B1537] mt-1 tabular-nums">
            {latestVersion ? `v${latestVersion.version}` : `v${installedVersion.version}`}
          </p>
          <p className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
            {latestVersion
              ? `Build : ${latestVersion.buildId}`
              : isOnline
                ? 'Vérification initiale...'
                : 'Non vérifiable hors ligne'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5">
          <p className="text-[11px] text-slate-500">Date de publication</p>
          <p className="text-sm font-bold text-[#0B1537] mt-1 tabular-nums">
            {formatDateTime(latestVersion?.publishedAt || installedVersion.publishedAt, lang)}
          </p>
          <p className="text-[10px] font-mono text-slate-400 mt-0.5">
            Commit : {(latestVersion?.commitSha || installedVersion.commitSha).slice(0, 8)} ·{' '}
            {latestVersion?.environment || installedVersion.environment}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5">
          <p className="text-[11px] text-slate-500">État de synchronisation</p>
          <p className="text-sm font-bold text-[#0B1537] mt-1">{syncMeta.label}</p>
          <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
            {lastCheckedAt
              ? `Dernier contrôle : ${formatDateTime(lastCheckedAt, lang)}`
              : 'Service Worker actif'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5">
          <p className="text-[11px] text-slate-500">État de mise à jour</p>
          <p
            className={`text-sm font-bold mt-1 ${
              updateAvailable ? 'text-[#2563EB]' : 'text-emerald-700'
            }`}
          >
            {updateAvailable ? 'Nouvelle version disponible' : 'Application à jour'}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">
            {swRegistered ? 'Service Worker enregistré' : 'Mode navigateur standard'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5">
          <p className="text-[11px] text-slate-500">État d’installation</p>
          <p className="text-sm font-bold text-[#0B1537] mt-1">
            {isInstalled ? 'Installée (fenêtre dédiée)' : 'Navigateur web'}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">
            {isInstalled
              ? 'Mises à jour sans réinstallation'
              : env.isPlatformInstallSupported
                ? 'Appareil compatible PWA'
                : 'Consultez la page d’installation'}
          </p>
        </div>
      </div>

      {/* Update mode selector (Auto vs Deferred) */}
      <div className="rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-[#0B1537]">Politique de mise à jour</p>
            <p className="text-[11px] text-slate-500">
              Les paiements, cours en direct et formulaires non enregistrés ne sont jamais
              interrompus.
            </p>
          </div>
          {isSensitiveOperationActive && sensitiveReason && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
              <ShieldCheck className="w-3.5 h-3.5" />
              Protection active : {sensitiveReason}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setUpdateMode('auto');
              showToast('Mode de mise à jour automatique sécurisé activé.', 'info');
            }}
            className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
              updateMode === 'auto'
                ? 'border-[#2563EB] bg-[#EFF6FF]/60 ring-1 ring-[#2563EB]/20'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0B1537]">Mode automatique (recommandé)</span>
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                  updateMode === 'auto'
                    ? 'border-[#2563EB] bg-[#2563EB]'
                    : 'border-slate-300 bg-white'
                }`}
              >
                {updateMode === 'auto' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
              Télécharge en arrière-plan et applique la mise à jour avec compte à rebours annulable
              uniquement hors opération sensible.
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setUpdateMode('deferred');
              showToast('Mode de mise à jour différé activé.', 'info');
            }}
            className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
              updateMode === 'deferred'
                ? 'border-[#2563EB] bg-[#EFF6FF]/60 ring-1 ring-[#2563EB]/20'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0B1537]">Mode différé (manuel)</span>
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                  updateMode === 'deferred'
                    ? 'border-[#2563EB] bg-[#2563EB]'
                    : 'border-slate-300 bg-white'
                }`}
              >
                {updateMode === 'deferred' && (
                  <span className="w-1.5 h-1.5 rounded-full bg-white" />
                )}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
              Télécharge en arrière-plan et affiche une notification discrète pour vous laisser
              choisir le moment de redémarrer.
            </p>
          </button>
        </div>
      </div>

      {/* Actions row */}
      <div className="flex flex-wrap items-center gap-2.5">
        {updateAvailable && (
          <button
            type="button"
            disabled={updateApplying}
            onClick={() => void applyUpdateNow()}
            className="inline-flex items-center gap-2 h-10 px-4 text-xs font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer disabled:opacity-60 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${updateApplying ? 'animate-spin' : ''}`} />
            {updateApplying ? 'Application...' : 'Mettre à jour maintenant'}
          </button>
        )}

        <button
          type="button"
          disabled={checking || !isOnline}
          onClick={() => void handleCheck()}
          className="inline-flex items-center gap-2 h-10 px-4 text-xs font-semibold text-[#0B1537] bg-white hover:bg-slate-50 border border-slate-200 hover:border-[#2563EB]/50 rounded-xl cursor-pointer disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#2563EB] ${checking ? 'animate-spin' : ''}`} />
          Vérifier les mises à jour
        </button>

        <PWAInstallButton variant="outline" />

        {showInstallPageLink && (
          <button
            type="button"
            onClick={() => navigate('/installer')}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-semibold text-[#2563EB] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-xl cursor-pointer transition-colors"
          >
            <Smartphone className="w-3.5 h-3.5" />
            Guide d’installation
          </button>
        )}

        <button
          type="button"
          disabled={purging}
          onClick={() => void handlePurgeCache()}
          className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-semibold text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl cursor-pointer disabled:opacity-50 transition-colors sm:ml-auto"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Vider le cache public
        </button>
      </div>

      {/* Offline storage footer */}
      {variant !== 'compact' && (
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#0B1537]">
              <HardDrive className="w-3.5 h-3.5 text-[#2563EB]" />
              Stockage local sécurisé
            </span>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              {formatBytes(storage.usageBytes)} utilisés · {storage.cacheCount} cache
              {storage.cacheCount > 1 ? 's' : ''} · {offlineResources.length} ressource
              {offlineResources.length > 1 ? 's' : ''} hors ligne
            </span>
          </div>

          {offlineResources.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
              {offlineResources.map((res) => (
                <li
                  key={res.id}
                  className="px-3.5 py-2.5 bg-white flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0B1537] truncate">{res.title}</p>
                    <p className="text-[10px] text-slate-400">
                      {res.category} · {formatBytes(res.sizeBytes)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteOfflineResource(res.id)}
                    className="text-[11px] font-semibold text-red-600 hover:underline cursor-pointer shrink-0"
                  >
                    Retirer
                  </button>
                </li>
              ))}
            </ul>
          )}

          <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>
              Sécurité : aucune donnée privée, paiement, authentification ou visioconférence n’est
              mise en cache. Les ressources hors ligne sont automatiquement effacées à la
              déconnexion.
            </span>
          </p>
        </div>
      )}
    </section>
  );
}
