import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Download,
  Lock,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaFrame } from '../components/MediaFrame';
import { pickAssetAlt, resolveCourseImage } from '../config/imageAssets';
import { enrollmentStatusLabel, formatDate, formatXaf, paymentStatusMeta } from '../lib/format';
import { resolveApiUrl } from '../lib/apiUrl';
import { pickLang } from '../lib/i18n';
import type { Course, PaymentMethod } from '../types/platform';

export function CourseDetailPage({ slug }: { slug: string }) {
  const { navigate, lang, t, profile, signInWithGoogle, apiFetch, showToast, settings } = useApp();
  const [course, setCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('airtel_money');
  const [enrolling, setEnrolling] = useState(false);
  const [activeLessonId, setActiveLessonId] = useState<number | null>(null);

  const loadCourse = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<Course>(`/api/public/courses/${encodeURIComponent(slug)}`);
      setCourse(data);
      const openSession = data.sessions?.find((s) => s.status === 'open' || s.status === 'planned');
      setSelectedSessionId(openSession?.id ?? null);
      const firstReadable = data.lessons?.find((l) => !l.locked);
      setActiveLessonId(firstReadable?.id ?? null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Formation introuvable.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCourse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, profile?.id]);

  const handleEnroll = async () => {
    if (!course) return;
    if (!profile) {
      const signed = await signInWithGoogle();
      if (!signed) return;
    }

    setEnrolling(true);
    try {
      const res = await apiFetch<{
        enrollment: { enrollmentNumber: string };
        payment: { id: number; transactionReference: string };
      }>('/api/enrollments', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          courseId: course.id,
          sessionId: selectedSessionId,
          paymentMethod,
        }),
      });

      if (paymentMethod === 'saspay') {
        try {
          const checkoutRes = await apiFetch<{ checkoutUrl: string }>(
            `/api/payments/${res.payment.id}/saspay/checkout`,
            {
              method: 'POST',
              requireAuth: true,
              body: JSON.stringify({}),
            }
          );
          if (checkoutRes.checkoutUrl) {
            window.location.assign(checkoutRes.checkoutUrl);
            return;
          }
        } catch (sasErr) {
          showToast(
            sasErr instanceof Error
              ? sasErr.message
              : lang === 'fr'
                ? 'Inscription enregistrée, mais la redirection SasPay a échoué. Reprenez depuis votre suivi.'
                : 'Enrollment saved, but SasPay redirect failed.',
            'error'
          );
          navigate(`/commande/${encodeURIComponent(res.payment.transactionReference)}`);
          return;
        }
      }

      showToast(
        lang === 'fr'
          ? `Inscription ${res.enrollment.enrollmentNumber} enregistrée. Poursuivez votre règlement (réf. ${res.payment.transactionReference}).`
          : `Enrollment ${res.enrollment.enrollmentNumber} submitted. Complete payment (ref. ${res.payment.transactionReference}).`,
        'success'
      );
      navigate(`/commande/${encodeURIComponent(res.payment.transactionReference)}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Impossible de finaliser l’inscription.', 'error');
    } finally {
      setEnrolling(false);
    }
  };

  const handleDownloadResource = async (resourceId: number) => {
    try {
      const res = await apiFetch<{ downloadUrl: string; fileName: string }>('/api/downloads/token', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({ kind: 'resource', itemId: resourceId }),
      });
      const link = document.createElement('a');
      link.href = resolveApiUrl(res.downloadUrl);
      link.download = res.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Téléchargement refusé.', 'error');
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-6">
        <div className="h-8 w-40 bg-slate-200 rounded animate-pulse" />
        <div className="h-64 bg-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !course) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-24 text-center space-y-4">
        <h1 className="text-2xl font-bold text-[#0B132B]">
          {lang === 'fr' ? 'Formation introuvable' : 'Course not found'}
        </h1>
        <p className="text-sm text-slate-600">{error}</p>
        <button
          type="button"
          onClick={() => navigate('/academy')}
          className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium text-white bg-[#2563EB] rounded-lg cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {lang === 'fr' ? 'Retour à Ludo Academy' : 'Back to Ludo Academy'}
        </button>
      </div>
    );
  }

  const activeLesson = course.lessons?.find((l) => l.id === activeLessonId && !l.locked);

  return (
    <div className="bg-[#F8FAFC] pb-20">
      <section className="bg-[#0B132B] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <button
            type="button"
            onClick={() => navigate('/academy')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white mb-6 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {lang === 'fr' ? 'Catalogue Ludo Academy' : 'Ludo Academy catalog'}
          </button>

          <div className="flex flex-wrap items-center gap-2 text-xs text-[#C5A059] mb-3">
            <span>{course.category}</span>
            <span aria-hidden="true" className="text-white/30">·</span>
            <span className="text-slate-300">{course.level}</span>
            <span aria-hidden="true" className="text-white/30">·</span>
            <span className="text-slate-300">{course.duration}</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight max-w-4xl leading-tight">
            {pickLang(lang, course.title, course.titleEn)}
          </h1>
          <p className="mt-4 text-base text-slate-300 max-w-3xl leading-relaxed">
            {pickLang(lang, course.description, course.descriptionEn)}
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 grid grid-cols-1 lg:grid-cols-12 gap-10">
        {/* Main pedagogical details */}
        <div className="lg:col-span-8 space-y-10">
          {/* Objectives */}
          {course.objectives.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl p-7 sm:p-8 space-y-4">
              <h2 className="text-xl font-bold text-[#0B132B]">
                {lang === 'fr' ? 'Objectifs pédagogiques' : 'Learning objectives'}
              </h2>
              <ul className="space-y-3 text-sm sm:text-[15px] text-slate-700">
                {course.objectives.map((obj, idx) => (
                  <li key={idx} className="flex items-start gap-3">
                    <Check className="w-4 h-4 text-[#2563EB] mt-1 shrink-0" />
                    <span>{obj}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Program / Modules */}
          {course.program.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl p-7 sm:p-8 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-xl font-bold text-[#0B132B]">
                  {lang === 'fr' ? 'Programme et modules' : 'Curriculum & modules'}
                </h2>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {course.program.length} {lang === 'fr' ? 'modules' : 'modules'}
                </span>
              </div>
              <div className="divide-y divide-slate-200">
                {course.program.map((mod, idx) => (
                  <div key={idx} className="py-5 first:pt-1 last:pb-1 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <h3 className="text-base font-semibold text-[#0B132B]">{mod.title}</h3>
                      {mod.duration && (
                        <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                          {mod.duration}
                        </span>
                      )}
                    </div>
                    {mod.topics.length > 0 && (
                      <ul className="space-y-1.5 text-sm text-slate-600 pl-4 list-disc marker:text-[#C5A059]">
                        {mod.topics.map((topic, tIdx) => (
                          <li key={tIdx}>{topic}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Lessons Preview / Unlocked Content */}
          {(course.lessons?.length || 0) > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl p-7 sm:p-8 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-xl font-bold text-[#0B132B]">
                  {lang === 'fr' ? 'Contenu des leçons' : 'Course lessons'}
                </h2>
                <span className="text-xs text-slate-500">
                  {course.hasAccess
                    ? lang === 'fr'
                      ? 'Accès complet débloqué'
                      : 'Full access unlocked'
                    : lang === 'fr'
                      ? 'Aperçu gratuit disponible · Accès complet après validation'
                      : 'Free preview available · Full access after confirmation'}
                </span>
              </div>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                {course.lessons!.map((lesson) => {
                  const isSelected = activeLessonId === lesson.id;
                  return (
                    <div key={lesson.id}>
                      <button
                        type="button"
                        disabled={lesson.locked}
                        onClick={() => setActiveLessonId(isSelected ? null : lesson.id)}
                        className={`w-full px-5 py-4 text-left flex items-center justify-between gap-4 transition-colors ${
                          lesson.locked
                            ? 'bg-slate-50/70 text-slate-500 cursor-not-allowed'
                            : isSelected
                              ? 'bg-[#F8FAFC] text-[#0B132B] cursor-pointer'
                              : 'bg-white hover:bg-slate-50 text-[#0B132B] cursor-pointer'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{lesson.title}</p>
                          <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                            <Clock className="w-3 h-3" />
                            <span className="font-mono tabular-nums">{lesson.durationMinutes ?? 30} min</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {lesson.isPreview
                                ? lang === 'fr'
                                  ? 'Aperçu ouvert'
                                  : 'Open preview'
                                : lesson.locked
                                  ? lang === 'fr'
                                    ? 'Réservé aux inscrits confirmés'
                                    : 'Enrolled learners only'
                                  : lang === 'fr'
                                    ? 'Accessible'
                                    : 'Unlocked'}
                            </span>
                          </p>
                        </div>
                        {lesson.locked ? (
                          <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                        ) : (
                          <span className="text-xs font-semibold text-[#2563EB] shrink-0">
                            {isSelected
                              ? lang === 'fr'
                                ? 'Masquer'
                                : 'Hide'
                              : lang === 'fr'
                                ? 'Lire'
                                : 'Read'}
                          </span>
                        )}
                      </button>
                      {isSelected && activeLesson && activeLesson.id === lesson.id && (
                        <div className="px-5 py-4 bg-[#F8FAFC] border-t border-slate-200 text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                          {activeLesson.content}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Resources */}
          {(course.resources?.length || 0) > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl p-7 sm:p-8 space-y-4">
              <h2 className="text-xl font-bold text-[#0B132B]">
                {lang === 'fr' ? 'Ressources pédagogiques' : 'Downloadable resources'}
              </h2>
              <ul className="divide-y divide-slate-200">
                {course.resources!.map((res) => {
                  const unlocked = course.hasAccess || res.visibility === 'public';
                  return (
                    <li key={res.id} className="py-4 first:pt-1 last:pb-1 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[#0B132B]">{res.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {res.fileType}
                          {res.description ? ` · ${res.description}` : ''}
                        </p>
                      </div>
                      {unlocked ? (
                        <button
                          type="button"
                          onClick={() => handleDownloadResource(res.id)}
                          className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-[#0B132B] hover:bg-[#2563EB] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {lang === 'fr' ? 'Télécharger' : 'Download'}
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap">
                          <Lock className="w-3.5 h-3.5" />
                          {lang === 'fr' ? 'Après confirmation' : 'After confirmation'}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>

        {/* Sticky Enrollment Sidebar */}
        <aside className="lg:col-span-4">
          <div className="lg:sticky lg:top-24 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {(() => {
              const coverMeta = resolveCourseImage(course);
              return (
                <MediaFrame
                  src={coverMeta.src}
                  alt={pickAssetAlt(coverMeta, lang, pickLang(lang, course.title, course.titleEn))}
                  width={coverMeta.width}
                  height={coverMeta.height}
                  priority
                  hoverZoom
                  aspectClass="aspect-[16/10]"
                />
              );
            })()}
            <div className="p-6 space-y-5">
              <div className="space-y-1">
                <p className="text-xs text-slate-500">
                  {course.isDemo ? t.configurablePrice : lang === 'fr' ? 'Tarif' : 'Tuition'}
                </p>
                <p className="text-2xl font-mono font-bold tabular-nums text-[#0B132B]">
                  {formatXaf(course.price, lang)}
                </p>
              </div>

              {course.myEnrollment ? (
                <div className="p-4 bg-[#F8FAFC] border border-slate-200 rounded-lg space-y-2.5 text-sm">
                  <p className="font-semibold text-[#0B132B]">
                    {lang === 'fr' ? 'Votre inscription existe déjà' : 'You already have an enrollment'}
                  </p>
                  <p className="text-xs font-mono text-slate-600">
                    {course.myEnrollment.enrollmentNumber}
                  </p>
                  <p className={`text-xs font-medium ${paymentStatusMeta(course.myEnrollment.paymentStatus, lang).textClass}`}>
                    {enrollmentStatusLabel(course.myEnrollment.enrollmentStatus, lang)} ·{' '}
                    {paymentStatusMeta(course.myEnrollment.paymentStatus, lang).label}
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('/espace')}
                    className="w-full mt-2 h-10 px-4 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                  >
                    {lang === 'fr' ? 'Ouvrir mon espace apprenant' : 'Open learner space'}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {(course.sessions?.length || 0) > 0 && (
                    <div>
                      <label htmlFor="session-select" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                        {lang === 'fr' ? 'Session souhaitée' : 'Preferred session'}
                      </label>
                      <select
                        id="session-select"
                        value={selectedSessionId ?? ''}
                        onChange={(e) => setSelectedSessionId(e.target.value ? Number(e.target.value) : null)}
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-[#0B132B]"
                      >
                        {course.sessions!.map((s) => (
                          <option key={s.id} value={s.id} disabled={s.status === 'full' || s.status === 'cancelled'}>
                            {s.title} — {s.startDate ? formatDate(s.startDate, lang) : lang === 'fr' ? 'Date à définir' : 'TBD'} ({s.seatsRemaining ?? s.capacity} places)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label htmlFor="enroll-payment-method" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                      {lang === 'fr' ? 'Mode de règlement' : 'Payment method'}
                    </label>
                    <select
                      id="enroll-payment-method"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-[#0B132B]"
                    >
                      <option value="saspay">
                        {lang === 'fr'
                          ? 'SasPay (Mobile Money & Carte en ligne)'
                          : 'SasPay (Online Mobile Money & Card)'}
                      </option>
                      <option value="airtel_money">Airtel Money (manuel)</option>
                      <option value="moov_money">Moov Money (manuel)</option>
                      <option value="bank_transfer">
                        {lang === 'fr' ? 'Virement bancaire (manuel)' : 'Bank transfer (manual)'}
                      </option>
                      <option value="bank_card">
                        {lang === 'fr' ? 'Carte bancaire (agrégateur à venir)' : 'Bank card (aggregator pending)'}
                      </option>
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={enrolling}
                    onClick={handleEnroll}
                    className="w-full h-11 px-4 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    {enrolling
                      ? paymentMethod === 'saspay'
                        ? lang === 'fr'
                          ? 'Redirection vers SasPay...'
                          : 'Redirecting to SasPay...'
                        : lang === 'fr'
                          ? 'Enregistrement...'
                          : 'Submitting...'
                      : profile
                        ? course.status === 'coming_soon'
                          ? lang === 'fr'
                            ? 'Se pré-inscrire (liste d’attente)'
                            : 'Pre-register (waitlist)'
                          : paymentMethod === 'saspay'
                            ? lang === 'fr'
                              ? 'S’inscrire & payer via SasPay'
                              : 'Enroll & pay with SasPay'
                            : t.enrollNow
                        : lang === 'fr'
                          ? 'Se connecter pour s’inscrire'
                          : 'Sign in to enroll'}
                  </button>

                  <div className="p-3.5 bg-[#F8FAFC] border border-slate-200 rounded-lg text-xs text-slate-600 space-y-1.5">
                    <div className="flex items-center gap-1.5 font-semibold text-[#0B132B]">
                      <ShieldCheck className="w-4 h-4 text-[#C5A059] shrink-0" />
                      <span>
                        {paymentMethod === 'saspay'
                          ? lang === 'fr'
                            ? 'Passerelle en ligne SasPay'
                            : 'SasPay online gateway'
                          : t.manualModeTitle}
                      </span>
                    </div>
                    <p className="leading-relaxed">
                      {paymentMethod === 'saspay'
                        ? lang === 'fr'
                          ? 'Vous serez redirigé vers la page de paiement sécurisée SasPay. Votre formation se débloque automatiquement dès confirmation vérifiée par le serveur.'
                          : 'You will be redirected to SasPay secure checkout. Course access unlocks automatically after server verification.'
                        : pickLang(lang, settings?.manualPaymentNoticeFr, settings?.manualPaymentNoticeEn)}
                    </p>
                  </div>
                </div>
              )}

              <dl className="pt-4 border-t border-slate-200 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    {lang === 'fr' ? 'Durée' : 'Duration'}
                  </dt>
                  <dd className="text-[#0B132B] font-medium text-right">{course.duration}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    {lang === 'fr' ? 'Niveau' : 'Level'}
                  </dt>
                  <dd className="text-[#0B132B] font-medium text-right">{course.level}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    {lang === 'fr' ? 'Calendrier' : 'Schedule'}
                  </dt>
                  <dd className="text-[#0B132B] font-medium text-right">
                    {course.sessions?.[0]?.startDate
                      ? formatDate(course.sessions[0].startDate, lang)
                      : lang === 'fr'
                        ? 'À définir (admin)'
                        : 'Configurable'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
