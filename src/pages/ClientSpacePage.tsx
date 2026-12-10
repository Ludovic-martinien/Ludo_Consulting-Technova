import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  Check,
  Download,
  FileText,
  GraduationCap,
  Lock,
  LogOut,
  Shield,
  ShieldCheck,
  ShoppingBag,
  User as UserIcon,
  Video,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LudoAcademyTutorPanel } from '../components/LudoAcademyTutorPanel';
import { PwaVersionSettingsCard } from '../components/pwa/PwaVersionSettingsCard';
import {
  enrollmentStatusLabel,
  formatDate,
  formatDateTime,
  formatXaf,
  paymentMethodLabel,
  paymentStatusMeta,
  requestStatusLabel,
} from '../lib/format';
import { resolveApiUrl } from '../lib/apiUrl';
import { pickLang } from '../lib/i18n';
import type {
  EnrollmentRecord,
  NotificationRecord,
  OrderRecord,
  PaymentMethod,
  PaymentRecord,
  ServiceRequestRecord,
} from '../types/platform';

interface DashboardPayload {
  orders: OrderRecord[];
  enrollments: EnrollmentRecord[];
  payments: PaymentRecord[];
  serviceRequests: ServiceRequestRecord[];
  notifications: NotificationRecord[];
  paymentInstructions: {
    airtelMoney: string | null;
    moovMoney: string | null;
    bankTransfer: string | null;
    noticeFr: string | null;
    noticeEn: string | null;
  };
}

type TabKey = 'enrollments' | 'ai_tutor' | 'orders' | 'quotes' | 'notifications' | 'profile';

export function ClientSpacePage() {
  const {
    lang,
    profile,
    authLoading,
    navigate,
    apiFetch,
    showToast,
    refreshProfile,
    signOutUser,
  } = useApp();

  const [tab, setTab] = useState<TabKey>('enrollments');
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Proof submission state
  const [proofTarget, setProofTarget] = useState<PaymentRecord | null>(null);
  const [proofRef, setProofRef] = useState('');
  const [proofNote, setProofNote] = useState('');
  const [proofMethod, setProofMethod] = useState<PaymentMethod>('airtel_money');
  const [proofBusy, setProofBusy] = useState(false);

  // Profile form state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);

  // Lesson viewer state
  const [openLessonKey, setOpenLessonKey] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await apiFetch<DashboardPayload>('/api/me/dashboard', { requireAuth: true });
      setData(payload);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement de votre espace.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (!authLoading && !profile) {
      navigate('/auth', { replace: true });
      return;
    }
    if (profile) {
      setFullName(profile.fullName || '');
      setPhone(profile.phone || '');
      void loadDashboard();
    }
  }, [authLoading, profile, navigate, loadDashboard]);

  const openProofForm = (p: PaymentRecord) => {
    setProofTarget(p);
    setProofRef(p.clientProofReference || '');
    setProofNote(p.clientProofNote || '');
    setProofMethod(p.paymentMethod);
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proofTarget) return;
    setProofBusy(true);
    try {
      await apiFetch(`/api/payments/${proofTarget.id}/submit-proof`, {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          clientProofReference: proofRef,
          clientProofNote: proofNote,
          paymentMethod: proofMethod,
        }),
      });
      showToast(
        lang === 'fr'
          ? 'Référence transmise. Un administrateur va vérifier votre paiement.'
          : 'Reference submitted. An administrator will verify your payment.',
        'success'
      );
      setProofTarget(null);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Impossible d’envoyer la référence.', 'error');
    } finally {
      setProofBusy(false);
    }
  };

  const handleDownload = async (kind: 'product' | 'resource', itemId: number) => {
    try {
      const res = await apiFetch<{ downloadUrl: string; fileName: string }>('/api/downloads/token', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({ kind, itemId }),
      });
      const a = document.createElement('a');
      a.href = resolveApiUrl(res.downloadUrl);
      a.download = res.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast(
        lang === 'fr'
          ? 'Lien temporaire signé généré (valide 2 minutes).'
          : 'Temporary signed link issued (valid 2 minutes).',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Téléchargement non autorisé.', 'error');
    }
  };

  const toggleLessonComplete = async (enrollmentId: number, lessonId: number, completed: boolean) => {
    try {
      await apiFetch(`/api/enrollments/${enrollmentId}/progress`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ lessonId, completed }),
      });
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur de progression.', 'error');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileBusy(true);
    try {
      await apiFetch('/api/me', {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ fullName, phone }),
      });
      await refreshProfile();
      showToast(lang === 'fr' ? 'Profil mis à jour.' : 'Profile updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur de sauvegarde.', 'error');
    } finally {
      setProfileBusy(false);
    }
  };

  const handleMarkNotificationsRead = async () => {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST', requireAuth: true });
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur.', 'error');
    }
  };

  if (authLoading || !profile) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20">
        <div className="h-48 bg-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  const unreadNotifs = (data?.notifications || []).filter((n) => !n.isRead).length;

  const tabs: Array<{ key: TabKey; label: string; count?: number; icon: React.ReactNode }> = [
    {
      key: 'enrollments',
      label: lang === 'fr' ? 'Formations' : 'Courses',
      count: data?.enrollments.length,
      icon: <BookOpen className="w-4 h-4" />,
    },
    {
      key: 'ai_tutor',
      label: lang === 'fr' ? 'Assistant IA Academy' : 'AI Academy Tutor',
      icon: <GraduationCap className="w-4 h-4" />,
    },
    {
      key: 'orders',
      label: lang === 'fr' ? 'Commandes' : 'Orders',
      count: data?.orders.length,
      icon: <ShoppingBag className="w-4 h-4" />,
    },
    {
      key: 'quotes',
      label: lang === 'fr' ? 'Demandes de devis' : 'Quotes',
      count: data?.serviceRequests.length,
      icon: <FileText className="w-4 h-4" />,
    },
    {
      key: 'notifications',
      label: lang === 'fr' ? 'Notifications' : 'Notifications',
      count: unreadNotifs || undefined,
      icon: <Bell className="w-4 h-4" />,
    },
    {
      key: 'profile',
      label: lang === 'fr' ? 'Profil' : 'Profile',
      icon: <UserIcon className="w-4 h-4" />,
    },
  ];

  return (
    <div className="bg-[#F8FAFC] min-h-[70vh] pb-20">
      {/* Top workspace band */}
      <section className="bg-[#0B132B] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <p className="text-xs text-[#C5A059] font-medium">
              {lang === 'fr' ? 'Espace personnel client & apprenant' : 'Personal client & learner space'} ·{' '}
              <span className="text-slate-300 font-mono">{profile.role}</span>
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              {profile.fullName || profile.email}
            </h1>
            <p className="text-xs text-slate-400">{profile.email}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/live')}
              className="inline-flex items-center gap-2 h-10 px-4 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Video className="w-4 h-4" />
              {lang === 'fr' ? 'Mes cours en direct' : 'Live Classes'}
            </button>
            {(profile.role === 'instructor' || profile.role === 'admin') && (
              <button
                type="button"
                onClick={() => navigate('/live/enseignant')}
                className="inline-flex items-center gap-2 h-10 px-4 text-xs font-semibold text-white bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <GraduationCap className="w-4 h-4" />
                {lang === 'fr' ? 'Espace enseignant' : 'Teacher Space'}
              </button>
            )}
            {profile.role === 'admin' && (
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="inline-flex items-center gap-2 h-10 px-4 text-xs font-semibold text-[#0B132B] bg-[#C5A059] hover:bg-[#d3b06b] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Shield className="w-4 h-4" />
                {lang === 'fr' ? 'Tableau de bord Admin' : 'Admin Dashboard'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="inline-flex items-center gap-2 h-10 px-4 text-xs font-medium text-slate-200 border border-white/20 hover:border-white/40 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              {lang === 'fr' ? 'Déconnexion' : 'Sign out'}
            </button>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        {/* Segmented tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200" role="tablist">
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === item.key
                  ? 'border-[#2563EB] text-[#0B132B]'
                  : 'border-transparent text-slate-600 hover:text-[#0B132B]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.count !== undefined && item.count > 0 && (
                <span className="text-xs font-mono tabular-nums text-slate-500">({item.count})</span>
              )}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-4 bg-white border border-red-200 rounded-lg text-sm text-red-700">{error}</div>
        )}

        {/* Manual payment instructions notice when user has pending manual payments */}
        {(data?.payments || []).some(
          (p) =>
            p.paymentMethod !== 'saspay' &&
            p.provider !== 'saspay' &&
            (p.paymentStatus === 'pending' || p.paymentStatus === 'processing')
        ) && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0B132B]">
              <ShieldCheck className="w-4 h-4 text-[#C5A059]" />
              <span>
                {lang === 'fr'
                  ? 'Instructions — Mode paiement manuel actif'
                  : 'Instructions — Manual payment mode active'}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {pickLang(lang, data?.paymentInstructions.noticeFr, data?.paymentInstructions.noticeEn)}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 text-xs text-slate-600">
              <div className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg">
                <p className="font-semibold text-[#0B132B] mb-1">Airtel Money</p>
                <p className="leading-relaxed">{data?.paymentInstructions.airtelMoney}</p>
              </div>
              <div className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg">
                <p className="font-semibold text-[#0B132B] mb-1">Moov Money</p>
                <p className="leading-relaxed">{data?.paymentInstructions.moovMoney}</p>
              </div>
              <div className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg">
                <p className="font-semibold text-[#0B132B] mb-1">
                  {lang === 'fr' ? 'Virement / Carte' : 'Bank transfer / Card'}
                </p>
                <p className="leading-relaxed">{data?.paymentInstructions.bankTransfer}</p>
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <div className="h-56 bg-slate-200/70 rounded-xl animate-pulse" />
        ) : (
          <>
            {/* TAB: ENROLLMENTS / LEARNER SPACE */}
            {tab === 'enrollments' && (
              <div className="space-y-6">
                {data?.enrollments.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4">
                    <p className="text-sm text-slate-600">
                      {lang === 'fr'
                        ? 'Vous n’êtes inscrit(e) à aucune formation pour le moment.'
                        : 'You have no course enrollments yet.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('/academy')}
                      className="h-10 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                    >
                      {lang === 'fr' ? 'Explorer Ludo Academy' : 'Browse Ludo Academy'}
                    </button>
                  </div>
                ) : (
                  data!.enrollments.map((enr) => {
                    const pMeta = paymentStatusMeta(enr.paymentStatus, lang);
                    return (
                      <article
                        key={enr.id}
                        className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6"
                      >
                        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-5 border-b border-slate-200">
                          <div className="space-y-1.5">
                            <p className="text-xs text-slate-500 font-mono">
                              {enr.enrollmentNumber} · {formatDate(enr.createdAt, lang)}
                            </p>
                            <h2 className="text-xl font-bold text-[#0B132B]">
                              {enr.course
                                ? pickLang(lang, enr.course.title, enr.course.titleEn)
                                : `Formation #${enr.courseId}`}
                            </h2>
                            <p className="text-xs text-slate-600">
                              {enr.session
                                ? `${enr.session.title} · ${enr.session.startDate ? formatDate(enr.session.startDate, lang) : lang === 'fr' ? 'Date à définir' : 'TBD'}`
                                : lang === 'fr'
                                  ? 'Session à planifier'
                                  : 'Session TBD'}
                            </p>
                          </div>

                          <div className="text-left lg:text-right space-y-1.5 shrink-0">
                            <p className="text-sm font-mono font-bold tabular-nums text-[#0B132B]">
                              {formatXaf(enr.amountDue, lang)}
                            </p>
                            <p className={`text-xs font-semibold ${pMeta.textClass}`}>
                              {pMeta.label} · {enrollmentStatusLabel(enr.enrollmentStatus, lang)}
                            </p>
                            {enr.payment && (
                              <div className="mt-1.5 flex flex-wrap lg:justify-end gap-2">
                                {['pending', 'initiated', 'failed', 'processing'].includes(
                                  enr.payment.paymentStatus
                                ) ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate(
                                        `/commande/${encodeURIComponent(enr.payment!.transactionReference)}`
                                      )
                                    }
                                    className="inline-flex items-center h-9 px-3.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                                  >
                                    {enr.payment.paymentMethod === 'saspay' ||
                                    enr.payment.provider === 'saspay'
                                      ? lang === 'fr'
                                        ? 'Finaliser via SasPay'
                                        : 'Complete via SasPay'
                                      : enr.payment.paymentStatus === 'processing'
                                        ? lang === 'fr'
                                          ? 'Suivre la vérification'
                                          : 'Track verification'
                                        : lang === 'fr'
                                          ? 'Payer / Joindre reçu'
                                          : 'Pay / Upload receipt'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate(
                                        `/commande/${encodeURIComponent(enr.payment!.transactionReference)}`
                                      )
                                    }
                                    className="inline-flex items-center h-9 px-3.5 text-xs font-semibold text-[#0B132B] bg-white border border-slate-300 hover:border-[#2563EB] rounded-lg cursor-pointer"
                                  >
                                    {lang === 'fr' ? 'Voir le suivi & reçu' : 'View tracking & receipt'}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Progress bar */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-600 font-medium">
                              {lang === 'fr' ? 'Progression pédagogique' : 'Learning progress'}
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-[#0B132B]">
                              {enr.progress}%
                            </span>
                          </div>
                          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#2563EB] transition-all duration-200"
                              style={{ width: `${Math.min(100, Math.max(0, enr.progress))}%` }}
                            />
                          </div>
                        </div>

                        {/* Lessons list */}
                        {(enr.lessons?.length || 0) > 0 && (
                          <div className="space-y-3">
                            <h3 className="text-sm font-bold text-[#0B132B]">
                              {lang === 'fr' ? 'Leçons du parcours' : 'Course lessons'}
                            </h3>
                            <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 overflow-hidden">
                              {enr.lessons!.map((lesson) => {
                                const done = (enr.completedLessonIds || []).includes(lesson.id);
                                const lKey = `${enr.id}-${lesson.id}`;
                                const opened = openLessonKey === lKey;
                                return (
                                  <div key={lesson.id}>
                                    <div className="px-4 py-3 flex items-center justify-between gap-3 bg-white">
                                      <div className="flex items-center gap-3 min-w-0">
                                        {enr.isUnlocked ? (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void toggleLessonComplete(enr.id, lesson.id, !done)
                                            }
                                            aria-label={
                                              done
                                                ? 'Marquer comme non terminée'
                                                : 'Marquer comme terminée'
                                            }
                                            className={`w-5 h-5 rounded border inline-flex items-center justify-center shrink-0 cursor-pointer ${
                                              done
                                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                                : 'border-slate-300 hover:border-[#2563EB]'
                                            }`}
                                          >
                                            {done && <Check className="w-3.5 h-3.5" />}
                                          </button>
                                        ) : (
                                          <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                                        )}
                                        <span className="text-sm text-[#0B132B] truncate">
                                          {lesson.title}
                                        </span>
                                      </div>
                                      {!lesson.locked ? (
                                        <button
                                          type="button"
                                          onClick={() => setOpenLessonKey(opened ? null : lKey)}
                                          className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap cursor-pointer"
                                        >
                                          {opened
                                            ? lang === 'fr'
                                              ? 'Fermer'
                                              : 'Close'
                                            : lang === 'fr'
                                              ? 'Ouvrir'
                                              : 'Open'}
                                        </button>
                                      ) : (
                                        <span className="text-xs text-slate-400 whitespace-nowrap">
                                          {lang === 'fr' ? 'Verrouillée' : 'Locked'}
                                        </span>
                                      )}
                                    </div>
                                    {opened && lesson.content && (
                                      <div className="px-5 py-4 bg-[#F8FAFC] border-t border-slate-200 text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                                        {lesson.content}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Resources */}
                        {(enr.resources?.length || 0) > 0 && (
                          <div className="space-y-3">
                            <h3 className="text-sm font-bold text-[#0B132B]">
                              {lang === 'fr' ? 'Ressources téléchargeables' : 'Resources'}
                            </h3>
                            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                              {enr.resources!.map((r) => (
                                <div
                                  key={r.id}
                                  className="px-4 py-3 flex items-center justify-between gap-4"
                                >
                                  <div>
                                    <p className="text-sm font-medium text-[#0B132B]">{r.title}</p>
                                    <p className="text-xs text-slate-500">{r.fileType}</p>
                                  </div>
                                  {r.unlocked ? (
                                    <button
                                      type="button"
                                      onClick={() => void handleDownload('resource', r.id)}
                                      className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-white bg-[#0B132B] hover:bg-[#2563EB] rounded-md cursor-pointer"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      {lang === 'fr' ? 'Télécharger' : 'Download'}
                                    </button>
                                  ) : (
                                    <span className="text-xs text-slate-400 inline-flex items-center gap-1">
                                      <Lock className="w-3.5 h-3.5" />
                                      {lang === 'fr' ? 'Après validation' : 'After approval'}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            )}

            {/* TAB: ORDERS & SECURE DOWNLOADS */}
            {tab === 'orders' && (
              <div className="space-y-6">
                {data?.orders.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4">
                    <p className="text-sm text-slate-600">
                      {lang === 'fr'
                        ? 'Vous n’avez pas encore passé de commande sur Ludo Digital Market.'
                        : 'You have not placed any orders yet.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('/market')}
                      className="h-10 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                    >
                      {lang === 'fr' ? 'Visiter la boutique' : 'Visit market'}
                    </button>
                  </div>
                ) : (
                  data!.orders.map((order) => {
                    const pMeta = paymentStatusMeta(order.orderStatus, lang);
                    const paid = order.orderStatus === 'paid';
                    return (
                      <article
                        key={order.id}
                        className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7 space-y-5"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200">
                          <div>
                            <p className="text-sm font-mono font-bold text-[#0B132B]">
                              {order.orderNumber}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {formatDateTime(order.createdAt, lang)}
                              {order.payment
                                ? ` · Réf. paiement ${order.payment.transactionReference} · ${paymentMethodLabel(order.payment.paymentMethod, lang)}`
                                : ''}
                            </p>
                            {order.payment?.clientProofReference && (
                              <p className="text-xs text-[#2563EB] mt-1 font-mono">
                                {lang === 'fr' ? 'Réf. transmise : ' : 'Submitted ref.: '}
                                {order.payment.clientProofReference}
                              </p>
                            )}
                            {order.payment?.adminNote && (
                              <p className="text-xs text-slate-600 mt-1">
                                {lang === 'fr' ? 'Note admin : ' : 'Admin note: '}
                                {order.payment.adminNote}
                              </p>
                            )}
                          </div>
                          <div className="sm:text-right space-y-1.5">
                            <p className="text-lg font-mono font-bold tabular-nums text-[#0B132B]">
                              {formatXaf(order.totalAmount, lang)}
                            </p>
                            <p className={`text-xs font-semibold ${pMeta.textClass}`}>{pMeta.label}</p>
                            {order.payment && (
                              <div className="flex flex-wrap sm:justify-end gap-2 pt-1">
                                {['pending', 'initiated', 'processing', 'failed'].includes(
                                  order.payment.paymentStatus
                                ) ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        navigate(
                                          `/commande/${encodeURIComponent(order.payment!.transactionReference)}`
                                        )
                                      }
                                      className="inline-flex items-center h-9 px-3.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                                    >
                                      {order.payment.paymentMethod === 'saspay' ||
                                      order.payment.provider === 'saspay'
                                        ? lang === 'fr'
                                          ? 'Finaliser via SasPay'
                                          : 'Complete via SasPay'
                                        : order.payment.paymentStatus === 'processing'
                                          ? lang === 'fr'
                                            ? 'Suivre le paiement'
                                            : 'Track payment'
                                          : lang === 'fr'
                                            ? 'Payer / Joindre reçu'
                                            : 'Pay / Upload proof'}
                                    </button>
                                    {order.payment.paymentMethod !== 'saspay' &&
                                      order.payment.provider !== 'saspay' && (
                                        <button
                                          type="button"
                                          onClick={() => openProofForm(order.payment!)}
                                          className="inline-flex items-center h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                                        >
                                          {lang === 'fr' ? 'Réf. rapide' : 'Quick ref.'}
                                        </button>
                                      )}
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate(
                                        `/commande/${encodeURIComponent(order.payment!.transactionReference)}`
                                      )
                                    }
                                    className="inline-flex items-center h-9 px-3.5 text-xs font-semibold text-[#0B132B] bg-white border border-slate-300 hover:border-[#2563EB] rounded-lg cursor-pointer"
                                  >
                                    {lang === 'fr' ? 'Reçu & suivi' : 'Receipt & tracking'}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        <ul className="divide-y divide-slate-200">
                          {order.items.map((item, idx) => (
                            <li
                              key={item.id ?? idx}
                              className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div>
                                <p className="text-sm font-semibold text-[#0B132B]">
                                  {item.productTitle}
                                </p>
                                <p className="text-xs text-slate-500 font-mono tabular-nums">
                                  Qté {item.quantity} × {formatXaf(item.unitPrice, lang)} ={' '}
                                  {formatXaf(item.subtotal, lang)}
                                  {item.fileFormat ? ` · ${item.fileFormat}` : ''}
                                </p>
                              </div>
                              {paid && item.productId ? (
                                <button
                                  type="button"
                                  onClick={() => void handleDownload('product', item.productId!)}
                                  className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg self-start sm:self-auto whitespace-nowrap cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  {lang === 'fr' ? 'Télécharger (sécurisé)' : 'Secure download'}
                                </button>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap">
                                  <Lock className="w-3.5 h-3.5" />
                                  {lang === 'fr'
                                    ? 'Disponible après confirmation'
                                    : 'Unlocks after payment approval'}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </article>
                    );
                  })
                )}
              </div>
            )}

            {/* TAB: SERVICE REQUESTS */}
            {tab === 'quotes' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                {data?.serviceRequests.length === 0 ? (
                  <div className="p-12 text-center space-y-4">
                    <p className="text-sm text-slate-600">
                      {lang === 'fr'
                        ? 'Aucune demande de devis associée à votre compte.'
                        : 'No quote requests linked to your account yet.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('/solutions')}
                      className="h-10 px-5 text-sm font-semibold text-white bg-[#2563EB] rounded-lg cursor-pointer"
                    >
                      {lang === 'fr' ? 'Demander un devis' : 'Request a quote'}
                    </button>
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse min-w-[640px]">
                    <thead>
                      <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-medium text-slate-500">
                        <th className="py-3.5 px-5">{lang === 'fr' ? 'Référence' : 'Reference'}</th>
                        <th className="py-3.5 px-5">{lang === 'fr' ? 'Service' : 'Service'}</th>
                        <th className="py-3.5 px-5">{lang === 'fr' ? 'Délai' : 'Deadline'}</th>
                        <th className="py-3.5 px-5">{lang === 'fr' ? 'Statut' : 'Status'}</th>
                        <th className="py-3.5 px-5 text-right">{lang === 'fr' ? 'Date' : 'Date'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {data!.serviceRequests.map((req) => (
                        <tr key={req.id}>
                          <td className="py-4 px-5 font-mono text-xs font-semibold text-[#0B132B]">
                            {req.referenceCode}
                          </td>
                          <td className="py-4 px-5 text-slate-700">{req.serviceType}</td>
                          <td className="py-4 px-5 text-xs text-slate-600">{req.requestedDeadline}</td>
                          <td className="py-4 px-5 text-xs font-semibold text-[#2563EB]">
                            {requestStatusLabel(req.requestStatus, lang)}
                          </td>
                          <td className="py-4 px-5 text-right text-xs text-slate-500 tabular-nums">
                            {formatDate(req.createdAt, lang)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* TAB: NOTIFICATIONS */}
            {tab === 'notifications' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#0B132B]">
                    {lang === 'fr' ? 'Historique des notifications' : 'Notifications history'}
                  </h2>
                  {unreadNotifs > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleMarkNotificationsRead()}
                      className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                    >
                      {lang === 'fr' ? 'Tout marquer comme lu' : 'Mark all as read'}
                    </button>
                  )}
                </div>
                {data?.notifications.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">
                    {lang === 'fr' ? 'Aucune notification.' : 'No notifications yet.'}
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-200">
                    {data!.notifications.map((n) => {
                      const hasSafeLiveAction =
                        typeof n.actionUrl === 'string' &&
                        n.actionUrl.startsWith('/live/salle/') &&
                        !n.actionUrl.startsWith('//');
                      return (
                        <li key={n.id} className={`px-6 py-4 ${n.isRead ? 'bg-white' : 'bg-blue-50/40'}`}>
                          <div className="flex items-start justify-between gap-4">
                            <p className="text-sm font-semibold text-[#0B132B]">{n.title}</p>
                            <span className="text-xs text-slate-400 font-mono whitespace-nowrap">
                              {formatDateTime(n.createdAt, lang)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 mt-1 leading-relaxed">{n.message}</p>
                          {hasSafeLiveAction && (
                            <div className="mt-3">
                              <button
                                type="button"
                                onClick={() => navigate(n.actionUrl!)}
                                className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg shadow-xs cursor-pointer transition-colors"
                              >
                                <Video className="w-3.5 h-3.5" />
                                <span>
                                  {n.actionLabel?.trim() ||
                                    (lang === 'fr' ? 'Rejoindre le direct' : 'Join live class')}
                                </span>
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {/* TAB: LUDO AI ACADEMY TUTOR */}
            {tab === 'ai_tutor' && (
              <LudoAcademyTutorPanel
                enrollments={data?.enrollments || []}
                apiFetch={apiFetch}
                showToast={showToast}
              />
            )}

            {/* TAB: PROFILE */}
            {tab === 'profile' && (
              <>
              <div className="max-w-xl bg-white border border-slate-200 rounded-xl p-7 space-y-6">
                <h2 className="text-lg font-bold text-[#0B132B]">
                  {lang === 'fr' ? 'Mon profil personnel' : 'Personal profile'}
                </h2>
                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div>
                    <label htmlFor="p-name" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                      {lang === 'fr' ? 'Nom complet' : 'Full name'}
                    </label>
                    <input
                      id="p-name"
                      type="text"
                      required
                      minLength={2}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full h-11 px-3.5 text-sm border border-slate-300 rounded-lg bg-white text-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label htmlFor="p-email" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                      E-mail
                    </label>
                    <input
                      id="p-email"
                      type="email"
                      readOnly
                      value={profile.email}
                      className="w-full h-11 px-3.5 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="p-phone" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                      {lang === 'fr' ? 'Téléphone / WhatsApp' : 'Phone / WhatsApp'}
                    </label>
                    <input
                      id="p-phone"
                      type="tel"
                      placeholder="+241 ..."
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full h-11 px-3.5 text-sm border border-slate-300 rounded-lg bg-white text-[#0B132B]"
                    />
                  </div>
                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={profileBusy}
                      className="h-10 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg cursor-pointer"
                    >
                      {profileBusy
                        ? lang === 'fr'
                          ? 'Enregistrement...'
                          : 'Saving...'
                        : lang === 'fr'
                          ? 'Enregistrer le profil'
                          : 'Save profile'}
                    </button>
                  </div>
                </form>
              </div>
              <div className="max-w-4xl mt-6">
                <PwaVersionSettingsCard />
              </div>
              </>
            )}
          </>
        )}
      </div>

      {/* Manual Payment Proof Modal */}
      {proofTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-[#0B132B]/55" onClick={() => setProofTarget(null)} />
          <div className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-7 space-y-5 shadow-xl">
            <div className="space-y-1">
              <p className="text-xs font-mono text-[#A9833C]">{proofTarget.transactionReference}</p>
              <h2 className="text-xl font-bold text-[#0B132B]">
                {lang === 'fr' ? 'Transmettre une référence de paiement manuel' : 'Submit manual payment reference'}
              </h2>
              <p className="text-xs text-slate-600">
                {lang === 'fr'
                  ? `Montant attendu : ${formatXaf(proofTarget.amount, lang)}. Après envoi, le statut passe en « En cours de vérification » jusqu’à confirmation par un administrateur.`
                  : `Amount due: ${formatXaf(proofTarget.amount, lang)}. Status moves to "Under verification" until an administrator confirms receipt.`}
              </p>
            </div>

            <form onSubmit={handleSubmitProof} className="space-y-4">
              <div>
                <label htmlFor="pf-method" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                  {lang === 'fr' ? 'Canal utilisé' : 'Payment channel'}
                </label>
                <select
                  id="pf-method"
                  value={proofMethod}
                  onChange={(e) => setProofMethod(e.target.value as PaymentMethod)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="airtel_money">Airtel Money</option>
                  <option value="moov_money">Moov Money</option>
                  <option value="bank_transfer">Virement bancaire</option>
                  <option value="other">Autre moyen convenu</option>
                </select>
              </div>
              <div>
                <label htmlFor="pf-ref" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                  {lang === 'fr' ? 'Référence / ID de transaction SMS *' : 'Transaction ID / SMS reference *'}
                </label>
                <input
                  id="pf-ref"
                  type="text"
                  required
                  minLength={3}
                  placeholder="Ex. MP260412.1422.A84912"
                  value={proofRef}
                  onChange={(e) => setProofRef(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label htmlFor="pf-note" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                  {lang === 'fr' ? 'Précision / justificatif (facultatif)' : 'Details / note (optional)'}
                </label>
                <textarea
                  id="pf-note"
                  rows={2}
                  placeholder={
                    lang === 'fr'
                      ? 'Ex. Nom et numéro émetteur, date et heure du transfert...'
                      : 'E.g. Sender phone number, transfer date and time...'
                  }
                  value={proofNote}
                  onChange={(e) => setProofNote(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setProofTarget(null)}
                  className="h-10 px-4 text-xs font-medium text-slate-600 hover:text-[#0B132B] cursor-pointer"
                >
                  {lang === 'fr' ? 'Annuler' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={proofBusy}
                  className="h-10 px-5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {proofBusy
                    ? lang === 'fr'
                      ? 'Envoi...'
                      : 'Submitting...'
                    : lang === 'fr'
                      ? 'Envoyer pour vérification'
                      : 'Submit for review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
