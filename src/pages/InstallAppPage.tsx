import { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  Laptop,
  Lock,
  Monitor,
  PlusSquare,
  RefreshCw,
  Share,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  Video,
  WifiOff,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePwa } from '../context/PwaContext';
import { PWAInstallButton } from '../components/pwa/PWAInstallButton';
import { PwaVersionSettingsCard } from '../components/pwa/PwaVersionSettingsCard';

type GuideTab = 'android' | 'ios' | 'windows';

const PUBLIC_OFFLINE_PRESETS = [
  {
    id: 'pub-courses-catalog',
    url: '/api/public/courses',
    title: 'Catalogue des formations (Ludo Academy)',
    category: 'Catalogue public',
  },
  {
    id: 'pub-services-catalog',
    url: '/api/public/services',
    title: 'Services numériques (Ludo Tech)',
    category: 'Catalogue public',
  },
  {
    id: 'pub-products-catalog',
    url: '/api/public/products',
    title: 'Produits numériques (Ludo Shop)',
    category: 'Catalogue public',
  },
  {
    id: 'pub-home-summary',
    url: '/api/public/home',
    title: 'Présentation & page d’accueil',
    category: 'Page publique',
  },
];

export function InstallAppPage() {
  const { showToast, navigate } = useApp();
  const {
    env,
    isInstalled,
    canTriggerNativeInstall,
    showIOSInstallGuideOption,
    isOnline,
    offlineResources,
    saveOfflineResource,
    deleteOfflineResource,
    installedVersion,
  } = usePwa();

  const [activeGuide, setActiveGuide] = useState<GuideTab>(() =>
    env.isIOS ? 'ios' : env.isAndroid ? 'android' : 'windows'
  );
  const [savingId, setSavingId] = useState<string | null>(null);

  const handleSavePreset = async (preset: (typeof PUBLIC_OFFLINE_PRESETS)[number]) => {
    if (!isOnline) {
      showToast('Une connexion Internet est requise pour télécharger cette ressource.', 'info');
      return;
    }
    setSavingId(preset.id);
    const ok = await saveOfflineResource(preset);
    setSavingId(null);
    if (ok) {
      showToast(`« ${preset.title} » sauvegardé pour consultation hors ligne.`, 'success');
    } else {
      showToast('Impossible de sauvegarder cette ressource hors ligne.', 'error');
    }
  };

  const benefits = [
    {
      icon: Zap,
      title: 'Accès instantané en un geste',
      desc: 'Lancez Ludo Academy directement depuis l’écran d’accueil de votre téléphone ou le menu Démarrer Windows.',
    },
    {
      icon: Monitor,
      title: 'Fenêtre dédiée sans distraction',
      desc: 'Interface épurée proche d’une application native, sans barre d’adresse ni onglets superflus.',
    },
    {
      icon: RefreshCw,
      title: 'Mises à jour automatiques',
      desc: 'Une seule installation : chaque nouvelle version web est détectée et appliquée sans jamais réinstaller.',
    },
    {
      icon: Video,
      title: 'Respect total des cours & paiements',
      desc: 'Aucune mise à jour n’interrompt une visioconférence LUDO LIVE CLASS, un paiement ou un formulaire en cours.',
    },
    {
      icon: WifiOff,
      title: 'Mode hors ligne maîtrisé',
      desc: 'Consultez les pages publiques et catalogues sauvegardés même lorsque le réseau mobile est coupé.',
    },
    {
      icon: ShieldCheck,
      title: 'Confidentialité préservée',
      desc: 'Les données privées, paiements et sessions ne sont jamais mis en cache de manière partagée.',
    },
  ];

  const compatibilityRows = [
    {
      platform: 'Android',
      browsers: 'Google Chrome, Microsoft Edge, Samsung Internet, Opera',
      support: 'Installation directe (bouton + icône adaptative)',
      standalone: 'Oui',
      badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    {
      platform: 'Windows (10 / 11)',
      browsers: 'Google Chrome, Microsoft Edge',
      support: 'Installation directe (Menu Démarrer & barre des tâches)',
      standalone: 'Oui',
      badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    {
      platform: 'iPhone & iPad (iOS / iPadOS)',
      browsers: 'Safari (iOS 16.4+ recommandé)',
      support: 'Installation guidée (Partager → Sur l’écran d’accueil)',
      standalone: 'Oui',
      badge: 'bg-blue-50 text-[#1D4ED8] border-blue-200',
    },
    {
      platform: 'macOS / Linux',
      browsers: 'Chrome, Edge (Safari macOS Sonoma+ via Fichier → Ajouter au Dock)',
      support: 'Installation bureau prise en charge',
      standalone: 'Oui',
      badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    {
      platform: 'Firefox Desktop / Navigateurs intégrés',
      browsers: 'Mozilla Firefox PC, vues intégrées WhatsApp / Facebook / Instagram',
      support: 'Non pris en charge — ouvrir dans Chrome, Edge ou Safari',
      standalone: 'Non',
      badge: 'bg-slate-100 text-slate-600 border-slate-200',
    },
  ];

  return (
    <div className="bg-[#F8FAFC] min-h-[80vh] pb-20">
      {/* Hero section — midnight navy brand identity */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#060D22] via-[#0B1537] to-[#102A56] text-white border-b border-white/10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-0 w-[420px] h-[420px] rounded-full bg-[#2563EB]/18 blur-3xl"
        />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 relative">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-8 space-y-5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#E5C787]">
                <Smartphone className="w-4 h-4" />
                <span>Application Web Progressive (PWA) · v{installedVersion.version}</span>
              </div>
              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-[1.1]">
                Installer Ludo_Consulting-Academy
              </h1>
              <p className="text-sm sm:text-base text-slate-300 max-w-2xl leading-relaxed">
                Emportez <strong className="text-white">Ludo Academy</strong> partout : Android,
                iPhone, iPad et Windows. Une seule installation officielle depuis votre navigateur,
                avec des mises à jour automatiques et sécurisées.
              </p>

              {/* Status + strict conditional install button */}
              <div className="pt-2 flex flex-wrap items-center gap-3">
                {isInstalled ? (
                  <div className="inline-flex items-center gap-2.5 px-4 py-3 rounded-xl bg-emerald-500/18 border border-emerald-400/40 text-emerald-200 text-sm font-semibold">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <span>Ludo Academy est déjà installée sur cet appareil</span>
                  </div>
                ) : canTriggerNativeInstall || showIOSInstallGuideOption ? (
                  <PWAInstallButton variant="primary" />
                ) : null}

                <button
                  type="button"
                  onClick={() => navigate('/academy')}
                  className="inline-flex items-center justify-center gap-2 h-11 px-5 text-sm font-semibold text-white bg-white/10 hover:bg-white/15 border border-white/20 rounded-xl cursor-pointer transition-colors"
                >
                  <BookOpen className="w-4 h-4" />
                  Explorer les formations
                </button>
              </div>

              {/* Honest contextual guidance when native prompt isn't directly available */}
              {!isInstalled && !canTriggerNativeInstall && !showIOSInstallGuideOption && (
                <div className="rounded-xl bg-white/8 border border-white/15 p-4 text-xs text-slate-200 flex items-start gap-3 max-w-2xl">
                  <AlertTriangle className="w-4 h-4 text-[#E5C787] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    {env.isInAppWebView ? (
                      <>
                        <p className="font-bold text-white">
                          Navigateur intégré détecté (WhatsApp / réseau social)
                        </p>
                        <p className="text-slate-300">
                          L’installation directe est bloquée dans les fenêtres intégrées. Appuyez
                          sur le menu <strong className="text-white">⋮</strong> ou{' '}
                          <strong className="text-white">Partager</strong> puis choisissez{' '}
                          <strong className="text-white">
                            « Ouvrir dans Chrome / Safari / Edge »
                          </strong>
                          .
                        </p>
                      </>
                    ) : env.isIOSOtherBrowser ? (
                      <>
                        <p className="font-bold text-white">
                          Ouvrez cette page dans Safari sur votre iPhone / iPad
                        </p>
                        <p className="text-slate-300">
                          Sur iOS, l’ajout sur l’écran d’accueil fonctionne de manière optimale avec{' '}
                          <strong className="text-white">Safari</strong> (Partager → Sur l’écran
                          d’accueil).
                        </p>
                      </>
                    ) : env.browser === 'firefox' && !env.isAndroid ? (
                      <>
                        <p className="font-bold text-white">
                          Mozilla Firefox sur ordinateur ne prend pas en charge l’installation PWA
                        </p>
                        <p className="text-slate-300">
                          Vous pouvez continuer à utiliser le site normalement ici, ou ouvrir cette
                          adresse dans <strong className="text-white">Google Chrome</strong> ou{' '}
                          <strong className="text-white">Microsoft Edge</strong> pour installer
                          l’application.
                        </p>
                      </>
                    ) : env.isPlatformInstallSupported ? (
                      <>
                        <p className="font-bold text-white">
                          Navigateur compatible détecté ({env.browserLabel} · {env.platformLabel})
                        </p>
                        <p className="text-slate-300">
                          Si le bouton automatique n’apparaît pas encore, utilisez l’icône
                          d’installation dans la barre d’adresse de votre navigateur ou suivez les
                          étapes ci-dessous. L’application peut aussi être déjà installée sur votre
                          appareil.
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="font-bold text-white">
                          Installation directe non prise en charge sur {env.browserLabel}
                        </p>
                        <p className="text-slate-300">
                          Ouvrez Ludo Academy dans{' '}
                          <strong className="text-white">Google Chrome</strong>,{' '}
                          <strong className="text-white">Microsoft Edge</strong> ou{' '}
                          <strong className="text-white">Safari (iPhone / iPad)</strong> pour
                          l’installer.
                        </p>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Official App Icon Showcase */}
            <div className="lg:col-span-4 flex justify-center lg:justify-end">
              <div className="bg-white/6 border border-white/15 backdrop-blur-md rounded-3xl p-7 text-center space-y-4 w-full max-w-xs shadow-[0_24px_60px_rgba(0,0,0,0.35)]">
                <img
                  src="/icon-512.png"
                  alt="Icône officielle Ludo_Consulting-Academy"
                  className="w-28 h-28 rounded-[26px] mx-auto border border-[#C5A059]/45 shadow-xl"
                />
                <div className="space-y-1">
                  <p className="text-base font-bold text-white">Ludo Academy</p>
                  <p className="text-[11px] font-mono text-[#E5C787] uppercase tracking-widest">
                    Innover · Développer · Réussir
                  </p>
                </div>
                <div className="pt-3 border-t border-white/10 grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-xl bg-white/5 px-2.5 py-2">
                    <p className="text-slate-400">Appareil</p>
                    <p className="font-semibold text-white truncate">{env.platformLabel}</p>
                  </div>
                  <div className="rounded-xl bg-white/5 px-2.5 py-2">
                    <p className="text-slate-400">Statut</p>
                    <p
                      className={`font-semibold truncate ${
                        isInstalled ? 'text-emerald-300' : 'text-blue-200'
                      }`}
                    >
                      {isInstalled ? 'Installée' : 'Web actif'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 space-y-12">
        {/* 1. Advantages */}
        <section className="space-y-5">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#0B1537]">
              Pourquoi installer Ludo Academy ?
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Une expérience fluide et professionnelle sur tous vos appareils, sans passage par un
              store ni réinstallation manuelle.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {benefits.map((b) => {
              const Icon = b.icon;
              return (
                <div
                  key={b.title}
                  className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5 hover:border-[#60A5FA] transition-colors"
                >
                  <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] border border-blue-200/80 text-[#2563EB] flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-bold text-[#0B1537]">{b.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{b.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* 2. Browser-specific installation guides */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-[#0B1537]">
                Instructions d’installation par appareil
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Votre appareil détecté : <strong>{env.platformLabel}</strong> ({env.browserLabel}).
              </p>
            </div>
            <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 gap-1 self-start sm:self-auto">
              {(
                [
                  { id: 'android', label: 'Android', icon: Smartphone },
                  { id: 'ios', label: 'iPhone / iPad', icon: Tablet },
                  { id: 'windows', label: 'Windows / PC', icon: Laptop },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveGuide(tab.id)}
                    className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      activeGuide === tab.id
                        ? 'bg-[#0B1537] text-white'
                        : 'text-slate-600 hover:text-[#0B1537]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-6">
            {activeGuide === 'android' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#0B1537] text-white text-xs font-bold">
                    1
                  </span>
                  <h3 className="text-sm font-bold text-[#0B1537]">Ouvrir dans Chrome ou Edge</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Accédez à Ludo Academy depuis <strong>Google Chrome</strong>,{' '}
                    <strong>Microsoft Edge</strong> ou <strong>Samsung Internet</strong>.
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#0B1537] text-white text-xs font-bold">
                    2
                  </span>
                  <h3 className="text-sm font-bold text-[#0B1537]">
                    Appuyer sur « Installer Ludo Academy »
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Cliquez sur le bouton d’installation affiché en haut, ou ouvrez le menu{' '}
                    <strong>⋮</strong> puis <strong>« Installer l’application »</strong>.
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#2563EB] text-white text-xs font-bold">
                    3
                  </span>
                  <h3 className="text-sm font-bold text-[#0B1537]">Confirmer l’installation</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    L’icône officielle adaptative apparaît sur votre écran d’accueil et s’ouvre en
                    mode application autonome.
                  </p>
                </div>
              </div>
            )}

            {activeGuide === 'ios' && (
              <div className="space-y-4">
                <div className="rounded-xl bg-[#EFF6FF] border border-blue-200 px-4 py-3 text-xs font-semibold text-[#0B1537]">
                  Sur Safari (iPhone et iPad) : « Appuyez sur Partager, puis Sur l’écran d’accueil ».
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                    <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#0B1537] text-white text-xs font-bold">
                      1
                    </span>
                    <h3 className="text-sm font-bold text-[#0B1537] inline-flex items-center gap-1.5">
                      Ouvrir le menu Partager <Share className="w-3.5 h-3.5 text-[#2563EB]" />
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Dans <strong>Safari</strong>, appuyez sur l’icône Partager (carré avec flèche
                      vers le haut).
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                    <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#0B1537] text-white text-xs font-bold">
                      2
                    </span>
                    <h3 className="text-sm font-bold text-[#0B1537] inline-flex items-center gap-1.5">
                      Sur l’écran d’accueil <PlusSquare className="w-3.5 h-3.5 text-[#2563EB]" />
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Faites défiler la liste d’actions Safari et sélectionnez{' '}
                      <strong>« Sur l’écran d’accueil »</strong>.
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                    <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#2563EB] text-white text-xs font-bold">
                      3
                    </span>
                    <h3 className="text-sm font-bold text-[#0B1537]">Valider avec « Ajouter »</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Conservez le nom <strong>Ludo Academy</strong> et appuyez sur{' '}
                      <strong>Ajouter</strong> en haut à droite.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {activeGuide === 'windows' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#0B1537] text-white text-xs font-bold">
                    1
                  </span>
                  <h3 className="text-sm font-bold text-[#0B1537]">
                    Utiliser Chrome ou Microsoft Edge
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Ouvrez Ludo Academy dans <strong>Google Chrome</strong> ou{' '}
                    <strong>Microsoft Edge</strong> sous Windows 10/11 (ou macOS / Linux).
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#0B1537] text-white text-xs font-bold">
                    2
                  </span>
                  <h3 className="text-sm font-bold text-[#0B1537] inline-flex items-center gap-1.5">
                    Cliquer sur Installer <ExternalLink className="w-3.5 h-3.5 text-[#2563EB]" />
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Utilisez le bouton <strong>« Installer Ludo Academy »</strong> ou l’icône
                    d’installation située à droite de la barre d’adresse.
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#2563EB] text-white text-xs font-bold">
                    3
                  </span>
                  <h3 className="text-sm font-bold text-[#0B1537]">Épingler sur votre bureau</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    L’application s’ajoute au <strong>menu Démarrer</strong> et peut être épinglée à
                    la barre des tâches dans sa propre fenêtre dédiée.
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 3. Compatibility table */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h2 className="text-base font-bold text-[#0B1537]">Matrice de compatibilité</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Le bouton d’installation est automatiquement masqué lorsque le navigateur ne supporte
              pas cette fonctionnalité.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-3">Plateforme</th>
                  <th className="px-4 py-3">Navigateurs</th>
                  <th className="px-4 py-3">Mode d’installation</th>
                  <th className="px-6 py-3 text-right">Fenêtre dédiée</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {compatibilityRows.map((row) => (
                  <tr key={row.platform}>
                    <td className="px-6 py-3.5 font-bold text-[#0B1537] whitespace-nowrap">
                      {row.platform}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">{row.browsers}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium ${row.badge}`}
                      >
                        {row.support}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-right font-semibold text-[#0B1537]">
                      {row.standalone}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 4. Explicit public offline resources */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#0B1537]">
                Consultation hors ligne sécurisée
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Téléchargez explicitement des catalogues publics non sensibles pour les consulter
                même sans connexion.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
              <Lock className="w-3.5 h-3.5 text-emerald-600" />
              Aucune donnée privée stockée
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {PUBLIC_OFFLINE_PRESETS.map((preset) => {
              const saved = offlineResources.find((r) => r.id === preset.id);
              const busy = savingId === preset.id;
              return (
                <div
                  key={preset.id}
                  className="rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-3 bg-slate-50/60"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#0B1537] truncate">{preset.title}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {saved
                        ? 'Disponible hors connexion'
                        : `${preset.category} · Téléchargement à la demande`}
                    </p>
                  </div>
                  {saved ? (
                    <button
                      type="button"
                      onClick={() => void deleteOfflineResource(preset.id)}
                      className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-white border border-slate-200 hover:border-red-200 hover:text-red-600 text-[11px] font-semibold text-slate-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Retirer
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy || !isOnline}
                      onClick={() => void handleSavePreset(preset)}
                      className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-[#0B1537] hover:bg-[#102A56] text-[11px] font-semibold text-white cursor-pointer disabled:opacity-45 shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {busy ? '...' : 'Sauvegarder'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 5. Centralized Versioning & Update Mode Control */}
        <PwaVersionSettingsCard showInstallPageLink={false} />
      </div>
    </div>
  );
}
