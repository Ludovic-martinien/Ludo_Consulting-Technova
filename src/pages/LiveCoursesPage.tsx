import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BookOpen,
  Calendar,
  Clock,
  FileText,
  Film,
  GraduationCap,
  Lock,
  Play,
  RefreshCw,
  ShieldCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import { MediaFrame } from '../components/MediaFrame';
import { SECTION_IMAGES } from '../config/imageAssets';
import { useApp } from '../context/AppContext';
import { resolveApiUrl } from '../lib/apiUrl';
import type {
  LiveAuthorizedCourseHint,
  LiveRecordingItem,
  LiveSessionSummary,
} from '../lib/liveClass/types';

interface PendingEnrollmentItem {
  enrollmentId: number;
  enrollmentNumber: string;
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  paymentStatus: string;
  enrollmentStatus: string;
}

interface LiveNotificationItem {
  id: number;
  title: string;
  message: string;
  actionUrl: string;
  actionLabel: string;
  isRead: boolean;
  createdAt: string;
}

interface MyLiveCoursesPayload {
  authorizedCourses: LiveAuthorizedCourseHint[];
  pendingEnrollments: PendingEnrollmentItem[];
  sessions: LiveSessionSummary[];
  liveNow: LiveSessionSummary[];
  upcoming: LiveSessionSummary[];
  ended: LiveSessionSummary[];
  recordings: LiveRecordingItem[];
  unreadNotifications: number;
  liveNotifications?: LiveNotificationItem[];
  canTeach: boolean;
}

type FilterTab = 'all' | 'live' | 'upcoming' | 'ended' | 'recordings';

function formatCountdown(targetIso: string, nowMs: number): string {
  const diff = new Date(targetIso).getTime() - nowMs;
  if (diff <= 0) return 'Début imminent';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `Dans ${days}j ${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`;
  if (hours > 0) return `Dans ${hours}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  return `Dans ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

function formatDurationMin(mins: number): string {
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const r = mins % 60;
  return r > 0 ? `${h}h ${r}min` : `${h}h`;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 o';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export function LiveCoursesPage() {
  const { profile, authLoading, navigate, apiFetch, showToast } = useApp();
  const [data, setData] = useState<MyLiveCoursesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<FilterTab>('all');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [liveAlert, setLiveAlert] = useState<{
    sessionCode: string;
    title: string;
    courseTitle: string;
    teacherName?: string;
  } | null>(null);

  // Recording player modal
  const [activeRec, setActiveRec] = useState<{
    title: string;
    url: string;
    mimeType: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await apiFetch<MyLiveCoursesPayload>('/api/live/my-courses', {
        requireAuth: true,
      });
      setData(payload);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger vos cours en direct.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (!authLoading && profile) {
      void loadData();
    } else if (!authLoading && !profile) {
      setLoading(false);
    }
  }, [authLoading, profile, loadData]);

  // Live 1-second tick for countdown timers
  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  // Real-time SSE notification stream when a teacher starts a live session for an authorized course
  useEffect(() => {
    if (!profile) return;
    let closed = false;
    let es: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const scheduleReconnect = () => {
      if (closed || reconnectTimer !== null) return;
      const delayMs = Math.min(30_000, 3_000 * Math.pow(2, attempt));
      attempt = Math.min(attempt + 1, 4);
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        void connectStream();
      }, delayMs);
    };

    const connectStream = async () => {
      if (closed) return;
      es?.close();
      es = null;
      try {
        const res = await apiFetch<{ token: string }>('/api/live/notifications/stream-token', {
          method: 'POST',
          requireAuth: true,
        });
        if (closed || !res.token) return;
        const stream = new EventSource(
          resolveApiUrl(`/api/live/notifications/stream?token=${encodeURIComponent(res.token)}`)
        );
        es = stream;
        stream.onopen = () => {
          attempt = 0;
        };
        stream.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data) as {
              type?: string;
              payload?: {
                sessionCode?: string;
                title?: string;
                courseTitle?: string;
                teacherName?: string;
              };
            };
            if (msg.type === 'live:session_started' && msg.payload?.sessionCode) {
              setLiveAlert({
                sessionCode: msg.payload.sessionCode,
                title: msg.payload.title || 'Session en direct',
                courseTitle: msg.payload.courseTitle || 'Votre formation',
                teacherName: msg.payload.teacherName || undefined,
              });
              showToast(
                `Cours démarré : « ${msg.payload.title} » (${msg.payload.courseTitle})`,
                'success'
              );
              void loadData();
            } else if (msg.type === 'live:session_scheduled') {
              void loadData();
            }
          } catch {
            // ignore
          }
        };
        stream.onerror = () => {
          if (closed) return;
          // If the token expired or Cloud Run dropped the stream permanently, refresh token with backoff
          if (stream.readyState === EventSource.CLOSED) {
            scheduleReconnect();
          }
        };
      } catch {
        // Silent if offline; retry with capped backoff
        scheduleReconnect();
      }
    };

    void connectStream();

    return () => {
      closed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      es?.close();
    };
  }, [profile, apiFetch, loadData, showToast]);

  const filteredSessions = useMemo(() => {
    const base =
      tab === 'live'
        ? data?.liveNow || []
        : tab === 'upcoming'
          ? data?.upcoming || []
          : tab === 'ended'
            ? data?.ended || []
            : data?.sessions || [];
    if (courseFilter === 'all') return base;
    return base.filter((s) => String(s.courseId) === courseFilter);
  }, [data, tab, courseFilter]);

  const filteredRecordings = useMemo(() => {
    const list = data?.recordings || [];
    if (courseFilter === 'all') return list;
    return list.filter((r) => String(r.courseId) === courseFilter);
  }, [data, courseFilter]);

  const handleOpenRecording = async (rec: LiveRecordingItem) => {
    try {
      const res = await apiFetch<{ url: string; title: string; mimeType: string }>(
        `/api/live/recordings/${rec.id}/token`,
        { method: 'POST', requireAuth: true }
      );
      setActiveRec({ ...res, url: resolveApiUrl(res.url) });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Accès refusé à cet enregistrement.', 'error');
    }
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinCodeInput.trim();
    if (!clean) return;
    navigate(`/live/salle/${encodeURIComponent(clean)}`);
  };

  // Visitor prompt (visitors can NEVER enter private rooms)
  if (!authLoading && !profile) {
    return (
      <div className="bg-[#F5F7FB] min-h-[75vh]">
        <section className="bg-[#0B1537] text-white border-b border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-6 space-y-5">
                <p className="text-xs font-medium text-[#60A5FA]">
                  LUDO_CONSULTING-ACADEMY · LUDO LIVE CLASS
                </p>
                <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-balance">
                  Apprendre ensemble, en direct, sans frontières.
                </h1>
                <p className="text-base text-slate-300 leading-relaxed">
                  Les salles de visioconférence sont strictement privées et réservées aux apprenants inscrits à chaque formation. Connectez-vous pour accéder automatiquement à vos sessions autorisées.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => navigate('/auth')}
                    className="inline-flex items-center gap-2 h-11 px-6 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl transition-colors cursor-pointer"
                  >
                    <span>Se connecter à mon espace</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/academy')}
                    className="inline-flex items-center gap-2 h-11 px-5 text-sm font-medium text-slate-200 border border-white/20 hover:border-white/40 rounded-xl transition-colors cursor-pointer"
                  >
                    <span>Découvrir les formations</span>
                  </button>
                </div>
              </div>
              <div className="lg:col-span-6">
                <MediaFrame
                  src={SECTION_IMAGES.liveClass.src}
                  alt={SECTION_IMAGES.liveClass.altFr}
                  width={SECTION_IMAGES.liveClass.width}
                  height={SECTION_IMAGES.liveClass.height}
                  priority
                  hoverZoom
                  aspectClass="aspect-[16/9]"
                  className="rounded-2xl border border-white/12"
                  imgClassName="object-[center_18%]"
                />
              </div>
            </div>
          </div>
        </section>

        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-2.5">
              <Video className="w-5 h-5 text-[#2563EB]" />
              <h2 className="text-base font-semibold text-[#0B1537]">Salles virtuelles intégrées</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Audio, vidéo HD, partage d’écran, présentation de PDF, tableau blanc collaboratif, Q&R et sondages en temps réel.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-2.5">
              <Lock className="w-5 h-5 text-[#2563EB]" />
              <h2 className="text-base font-semibold text-[#0B1537]">Isolation stricte par formation</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Vérification déterministe côté serveur de vos inscriptions, horaires et jetons d’accès temporaires avant toute connexion.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-2.5">
              <ShieldCheck className="w-5 h-5 text-[#2563EB]" />
              <h2 className="text-base font-semibold text-[#0B1537]">LUDO AI CLASS GUARD</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Assistant intelligent dédié à l’accompagnement technique, aux règles de salle et à la détection d’anomalies d’accès.
              </p>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="bg-[#F5F7FB] min-h-[80vh] pb-20">
      {/* Hero Workspace Header */}
      <section className="bg-gradient-to-br from-[#0B1537] via-[#102A56] to-[#0B1537] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-[#60A5FA]">
              <span>LUDO LIVE CLASS</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="text-slate-300">Apprendre ensemble, en direct, sans frontières.</span>
            </p>
            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight">Mes cours en direct</h1>
            <p className="text-sm text-slate-300">
              Retrouvez uniquement les visioconférences, supports et enregistrements des formations auxquelles votre compte est autorisé.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {data?.canTeach && (
              <button
                type="button"
                onClick={() => navigate('/live/enseignant')}
                className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold text-[#0B1537] bg-white hover:bg-[#EFF6FF] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                <GraduationCap className="w-4 h-4 text-[#2563EB]" />
                <span>Espace enseignant</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/espace')}
              className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium text-white border border-white/20 hover:border-white/40 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Mon espace</span>
            </button>
            <button
              type="button"
              onClick={() => void loadData()}
              aria-label="Actualiser les cours"
              className="inline-flex items-center justify-center w-10 h-10 text-slate-200 border border-white/20 hover:border-white/40 rounded-xl transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        {/* Real-time session started banner */}
        {liveAlert && (
          <div className="rounded-2xl bg-[#0B1537] text-white border border-[#2563EB]/50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg">
            <div className="flex items-start gap-3">
              <Bell className="w-5 h-5 text-[#60A5FA] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold">
                  {liveAlert.teacherName
                    ? `${liveAlert.teacherName} vient de démarrer « ${liveAlert.title} »`
                    : `Votre enseignant vient de démarrer « ${liveAlert.title} »`}
                </p>
                <p className="text-xs text-slate-300 mt-0.5">{liveAlert.courseTitle}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => navigate(`/live/salle/${encodeURIComponent(liveAlert.sessionCode)}`)}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Video className="w-3.5 h-3.5" />
                Rejoindre le direct
              </button>
              <button
                type="button"
                onClick={() => setLiveAlert(null)}
                aria-label="Fermer l’alerte"
                className="w-9 h-9 inline-flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Recent live class invitations & notifications with direct join CTA */}
        {data?.liveNotifications && data.liveNotifications.length > 0 && (
          <section className="bg-white border border-blue-200/80 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-3 bg-[#EFF6FF]/70 border-b border-blue-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0B1537]">
                <Bell className="w-4 h-4 text-[#2563EB]" />
                <span>Notifications de cours en direct</span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/espace')}
                className="text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
              >
                Tout voir dans Mon espace
              </button>
            </div>
            <ul className="divide-y divide-slate-100">
              {data.liveNotifications.slice(0, 3).map((notif) => {
                const safeAction =
                  notif.actionUrl.startsWith('/live/salle/') && !notif.actionUrl.startsWith('//');
                return (
                  <li
                    key={notif.id}
                    className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      notif.isRead ? 'bg-white' : 'bg-blue-50/30'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-bold text-[#0B1537] truncate">{notif.title}</p>
                      <p className="text-xs text-slate-600 line-clamp-2">{notif.message}</p>
                    </div>
                    {safeAction && (
                      <button
                        type="button"
                        onClick={() => navigate(notif.actionUrl)}
                        className="inline-flex items-center justify-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer shrink-0 whitespace-nowrap transition-colors"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>{notif.actionLabel || 'Rejoindre le direct'}</span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Quick real summary strip + join by code */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
              <p className="text-xs text-slate-500">Formations autorisées</p>
              <p className="text-2xl font-bold text-[#0B1537] tabular-nums mt-1">
                {data?.authorizedCourses.length ?? 0}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
              <p className="text-xs text-slate-500">En direct</p>
              <p className="text-2xl font-bold text-[#2563EB] tabular-nums mt-1">
                {data?.liveNow.length ?? 0}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
              <p className="text-xs text-slate-500">À venir</p>
              <p className="text-2xl font-bold text-[#0B1537] tabular-nums mt-1">
                {data?.upcoming.length ?? 0}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
              <p className="text-xs text-slate-500">Enregistrements</p>
              <p className="text-2xl font-bold text-[#0B1537] tabular-nums mt-1">
                {data?.recordings.length ?? 0}
              </p>
            </div>
          </div>

          <form
            onSubmit={handleJoinByCode}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-2.5"
          >
            <label htmlFor="live-code-input" className="text-xs font-medium text-slate-600">
              Rejoindre par code de session (vérifié côté serveur)
            </label>
            <div className="flex gap-2">
              <input
                id="live-code-input"
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value)}
                placeholder="ex. LIVE-20261205-..."
                className="flex-1 min-w-0 h-10 px-3 text-sm font-mono text-[#0B1537] bg-[#F5F7FB] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
              <button
                type="submit"
                disabled={!joinCodeInput.trim()}
                className="h-10 px-4 text-xs font-semibold text-white bg-[#0B1537] hover:bg-[#102A56] disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Vérifier
              </button>
            </div>
          </form>
        </div>

        {/* Pending enrollments notice */}
        {data && data.pendingEnrollments.length > 0 && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm text-amber-950 space-y-0.5">
              <p className="font-semibold">Inscription en attente de confirmation</p>
              <p className="text-xs text-amber-800">
                {data.pendingEnrollments
                  .map((p) => `${p.courseTitle} (${p.paymentStatus === 'processing' ? 'vérification en cours' : 'paiement en attente'})`)
                  .join(' · ')}
                . Les salles s’ouvrent automatiquement dès validation de votre paiement.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/espace')}
              className="h-9 px-3.5 text-xs font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              Suivre mes paiements
            </button>
          </div>
        )}

        {/* Filter bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto">
            {(
              [
                { id: 'all', label: 'Toutes', count: data?.sessions.length ?? 0 },
                { id: 'live', label: 'En direct', count: data?.liveNow.length ?? 0 },
                { id: 'upcoming', label: 'À venir', count: data?.upcoming.length ?? 0 },
                { id: 'ended', label: 'Terminés', count: data?.ended.length ?? 0 },
                { id: 'recordings', label: 'Enregistrements', count: data?.recordings.length ?? 0 },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === item.id
                    ? 'bg-white text-[#0B1537] shadow-sm'
                    : 'text-slate-600 hover:text-[#0B1537]'
                }`}
              >
                {item.label}{' '}
                <span className="font-mono tabular-nums text-slate-400 ml-1">{item.count}</span>
              </button>
            ))}
          </div>

          {data && data.authorizedCourses.length > 1 && (
            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              aria-label="Filtrer par formation"
              className="h-10 px-3 text-sm bg-white border border-slate-200 rounded-xl text-[#0B1537] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            >
              <option value="all">Toutes mes formations</option>
              {data.authorizedCourses.map((c) => (
                <option key={c.courseId} value={String(c.courseId)}>
                  {c.title}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Loading / Error states */}
        {loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((k) => (
              <div key={k} className="h-56 bg-white border border-slate-200 rounded-2xl animate-pulse" />
            ))}
          </div>
        )}

        {!loading && error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-6 text-sm text-red-800 flex items-center justify-between gap-4">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadData()}
              className="h-9 px-4 text-xs font-semibold bg-white border border-red-200 rounded-lg cursor-pointer"
            >
              Réessayer
            </button>
          </div>
        )}

        {/* Sessions Grid */}
        {!loading && !error && tab !== 'recordings' && (
          <>
            {data && data.authorizedCourses.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-4 max-w-xl mx-auto">
                <BookOpen className="w-8 h-8 text-[#2563EB] mx-auto" />
                <h2 className="text-lg font-bold text-[#0B1537]">
                  Aucune formation active rattachée à votre compte
                </h2>
                <p className="text-sm text-slate-600">
                  Inscrivez-vous à une formation sur LUDO ACADEMY ou contactez notre équipe pour valider votre inscription et accéder aux salles de visioconférence privées.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/academy')}
                  className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer"
                >
                  <span>Parcourir les formations</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ) : filteredSessions.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
                <Calendar className="w-7 h-7 text-slate-400 mx-auto" />
                <h2 className="text-base font-semibold text-[#0B1537]">
                  Aucune session dans cette catégorie
                </h2>
                <p className="text-sm text-slate-500 max-w-md mx-auto">
                  Dès qu’un enseignant programme ou démarre une visioconférence pour vos formations autorisées, elle apparaît ici avec une notification.
                </p>
                {data?.canTeach && (
                  <button
                    type="button"
                    onClick={() => navigate('/live/enseignant')}
                    className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer mt-2"
                  >
                    <span>Programmer un cours en direct</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredSessions.map((s) => {
                  const isLive = s.status === 'live';
                  const isScheduled = s.status === 'scheduled';
                  const startDt = new Date(s.scheduledStartAt);
                  const canJoinLive =
                    s.canJoinNow ||
                    (isScheduled &&
                      (s.isAdmin ||
                        s.isAssignedTeacher ||
                        nowMs >= startDt.getTime() - (s.earlyJoinMinutes || 15) * 60_000));

                  return (
                    <article
                      key={s.id}
                      className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-5 hover:border-[#2563EB]/40 transition-colors"
                    >
                      <div className="space-y-3">
                        {/* Unboxed clean status metadata */}
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span
                            className={`inline-flex items-center gap-1.5 font-semibold ${
                              isLive
                                ? 'text-red-600'
                                : isScheduled
                                  ? 'text-[#2563EB]'
                                  : 'text-slate-500'
                            }`}
                          >
                            {isLive && (
                              <span
                                className="w-2 h-2 rounded-full bg-red-600 animate-pulse"
                                aria-hidden="true"
                              />
                            )}
                            {isLive
                              ? 'En direct'
                              : isScheduled
                                ? 'À venir'
                                : s.status === 'cancelled'
                                  ? 'Annulé'
                                  : 'Terminé'}
                          </span>
                          <span className="font-mono text-slate-400 tabular-nums">
                            {s.sessionCode}
                          </span>
                        </div>

                        <div>
                          <p className="text-xs font-medium text-slate-500 line-clamp-1">
                            {s.courseTitle}
                          </p>
                          <h3 className="text-lg font-bold text-[#0B1537] mt-0.5 leading-snug">
                            {s.title}
                          </h3>
                        </div>

                        {s.description && (
                          <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                            {s.description}
                          </p>
                        )}

                        <dl className="pt-2 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                          <div className="flex items-center justify-between gap-2">
                            <dt className="text-slate-500">Enseignant</dt>
                            <dd className="font-medium text-[#0B1537] truncate">{s.teacherName}</dd>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <dt className="text-slate-500">Date & heure</dt>
                            <dd className="font-medium text-[#0B1537] tabular-nums">
                              {startDt.toLocaleDateString('fr-FR', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}{' '}
                              ·{' '}
                              {startDt.toLocaleTimeString('fr-FR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <dt className="text-slate-500">Durée · Participants</dt>
                            <dd className="tabular-nums text-slate-700 inline-flex items-center gap-1.5">
                              <span>{formatDurationMin(s.durationMinutes)}</span>
                              <span aria-hidden="true">·</span>
                              <Users className="w-3.5 h-3.5 text-slate-400" />
                              <span>{s.connectedCount}</span>
                            </dd>
                          </div>
                          {(s.documentsCount > 0 || s.recordingsCount > 0) && (
                            <div className="flex items-center justify-between gap-2">
                              <dt className="text-slate-500">Ressources</dt>
                              <dd className="tabular-nums text-slate-700 inline-flex items-center gap-2">
                                {s.documentsCount > 0 && (
                                  <span className="inline-flex items-center gap-1">
                                    <FileText className="w-3.5 h-3.5 text-slate-400" />
                                    {s.documentsCount} doc{s.documentsCount > 1 ? 's' : ''}
                                  </span>
                                )}
                                {s.recordingsCount > 0 && (
                                  <span className="inline-flex items-center gap-1">
                                    <Film className="w-3.5 h-3.5 text-slate-400" />
                                    {s.recordingsCount} vidéo{s.recordingsCount > 1 ? 's' : ''}
                                  </span>
                                )}
                              </dd>
                            </div>
                          )}
                        </dl>
                      </div>

                      <div className="space-y-2.5 pt-1">
                        {isScheduled && (
                          <div className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-[#EFF6FF] text-[#102A56]">
                            <span className="inline-flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-[#2563EB]" />
                              Compte à rebours
                            </span>
                            <span className="font-mono font-semibold tabular-nums">
                              {formatCountdown(s.scheduledStartAt, nowMs)}
                            </span>
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={!canJoinLive}
                          onClick={() => navigate(`/live/salle/${encodeURIComponent(s.sessionCode)}`)}
                          className={`w-full h-11 px-4 text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors ${
                            canJoinLive
                              ? isLive
                                ? 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer'
                                : 'bg-[#0B1537] hover:bg-[#102A56] text-white cursor-pointer'
                              : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          <Video className="w-4 h-4" />
                          <span>
                            {canJoinLive
                              ? s.isAdmin && !isLive
                                ? 'Superviser la salle'
                                : s.isAssignedTeacher && isScheduled
                                  ? 'Préparer / Ouvrir le cours'
                                  : 'Rejoindre le cours'
                              : s.joinBlockedLabel || 'Accès indisponible'}
                          </span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* Recordings Tab */}
        {!loading && !error && tab === 'recordings' && (
          <>
            {filteredRecordings.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
                <Film className="w-7 h-7 text-slate-400 mx-auto" />
                <h2 className="text-base font-semibold text-[#0B1537]">
                  Aucun enregistrement publié pour vos formations
                </h2>
                <p className="text-sm text-slate-500">
                  Les enregistrements réalisés avec consentement des participants sont stockés de façon privée et accessibles uniquement aux membres autorisés.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredRecordings.map((rec) => (
                  <div
                    key={rec.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <p className="text-xs text-slate-500 truncate">
                        {rec.courseTitle} · {rec.sessionTitle}
                      </p>
                      <h3 className="text-base font-bold text-[#0B1537]">{rec.title}</h3>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {new Date(rec.createdAt).toLocaleDateString('fr-FR')} ·{' '}
                        {rec.durationSeconds > 0
                          ? `${Math.max(1, Math.round(rec.durationSeconds / 60))} min`
                          : 'Vidéo'}{' '}
                        · {formatBytes(rec.sizeBytes)}
                      </p>
                      {rec.expiresAt && (
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          Conservation jusqu’au {new Date(rec.expiresAt).toLocaleDateString('fr-FR')}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleOpenRecording(rec)}
                      className="w-full h-10 px-4 text-xs font-semibold text-white bg-[#0B1537] hover:bg-[#102A56] rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Visionner l’enregistrement</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* Authorized courses summary */}
        {!loading && data && data.authorizedCourses.length > 0 && (
          <section className="pt-4 border-t border-slate-200 space-y-4">
            <h2 className="text-base font-bold text-[#0B1537]">
              Formations autorisées sur votre compte
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.authorizedCourses.map((c) => (
                <div
                  key={c.courseId}
                  className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0B1537] truncate">{c.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {c.accessType === 'admin'
                        ? 'Supervision administrateur'
                        : c.accessType === 'teacher_assignment'
                          ? 'Enseignant attribué'
                          : c.accessType === 'invitation'
                            ? 'Invitation exceptionnelle'
                            : 'Apprenant inscrit (actif)'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/academy/${c.slug}`)}
                    className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Fiche
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Secure Recording Player Modal */}
      {activeRec && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#0B1537] text-white border border-white/15 rounded-2xl max-w-4xl w-full overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-white/10">
              <div className="min-w-0">
                <p className="text-xs text-[#60A5FA]">Lecture sécurisée · Accès vérifié</p>
                <h3 className="text-sm font-semibold truncate">{activeRec.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveRec(null)}
                aria-label="Fermer le lecteur"
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-black aspect-video">
              <video
                src={activeRec.url}
                controls
                controlsList="nodownload"
                playsInline
                className="w-full h-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
