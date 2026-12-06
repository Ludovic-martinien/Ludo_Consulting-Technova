import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileUp,
  Film,
  Lock,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Shield,
  Square,
  Trash2,
  Users,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { downloadCsv } from '../lib/adminCsv';
import { resolveApiUrl } from '../lib/apiUrl';
import { formatDateTime } from '../lib/format';
import { LiveCourseLauncher } from '../components/live/LiveCourseLauncher';
import type {
  LiveIncidentItem,
  LiveRecordingItem,
  LiveSessionSummary,
} from '../lib/liveClass/types';

interface AssignedCourseItem {
  courseId: number;
  title: string;
  slug: string;
  category: string;
  roleLabel: string;
  enrolledCount: number;
}

interface TeacherDashboardPayload {
  assignedCourses: AssignedCourseItem[];
  sessions: LiveSessionSummary[];
  incidents: LiveIncidentItem[];
  recordings: LiveRecordingItem[];
  providerSummary: {
    activeDefaultProvider: 'webrtc_mesh' | 'livekit';
    livekitConfigured: boolean;
  };
}

interface AttendanceRecord {
  id: number;
  userId: number;
  fullName: string;
  email: string;
  roomRole: string;
  joinedAt: string;
  leftAt: string | null;
  durationSeconds: number;
  disconnectReason: string;
}

type TeacherTab = 'launcher' | 'sessions' | 'recordings' | 'incidents';

function defaultStartInputValue(): string {
  const d = new Date(Date.now() + 30 * 60_000);
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDurationSec(seconds: number): string {
  if (!seconds || seconds <= 0) return '—';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 o';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Impossible de lire le fichier.'));
    reader.readAsDataURL(file);
  });
}

export function LiveTeacherDashboardPage() {
  const { profile, authLoading, apiFetch, navigate, showToast } = useApp();
  const [data, setData] = useState<TeacherDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [forbiddenMessage, setForbiddenMessage] = useState<string | null>(null);
  const [tab, setTab] = useState<TeacherTab>('launcher');
  const [launcherCourseId, setLauncherCourseId] = useState<number | null>(null);
  const [courseFilter, setCourseFilter] = useState<number | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'live' | 'scheduled' | 'ended'>('all');

  // Create session modal
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formCourseId, setFormCourseId] = useState<number>(0);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formStart, setFormStart] = useState(defaultStartInputValue);
  const [formDuration, setFormDuration] = useState(90);
  const [formEarlyJoin, setFormEarlyJoin] = useState(15);
  const [formMaxParticipants, setFormMaxParticipants] = useState(50);
  const [formMuteOnEntry, setFormMuteOnEntry] = useState(true);
  const [formChatEnabled, setFormChatEnabled] = useState(true);
  const [formQaEnabled, setFormQaEnabled] = useState(true);
  const [formWhiteboard, setFormWhiteboard] = useState(true);
  const [formLearnerWb, setFormLearnerWb] = useState(false);
  const [formConsentNotice, setFormConsentNotice] = useState(
    'Cette session peut être enregistrée à des fins pédagogiques uniquement avec le consentement explicite des participants.'
  );
  const [formInitialDoc, setFormInitialDoc] = useState<File | null>(null);

  // Action busy id
  const [busySessionId, setBusySessionId] = useState<number | null>(null);

  // Quick document upload modal
  const [docSession, setDocSession] = useState<LiveSessionSummary | null>(null);
  const [docTitle, setDocTitle] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docUploading, setDocUploading] = useState(false);
  const docInputRef = useRef<HTMLInputElement | null>(null);

  // Attendance modal
  const [attSession, setAttSession] = useState<LiveSessionSummary | null>(null);
  const [attRows, setAttRows] = useState<AttendanceRecord[]>([]);
  const [attLoading, setAttLoading] = useState(false);

  // Recording player & delete confirmation
  const [playingRec, setPlayingRec] = useState<{
    id: number;
    title: string;
    url: string;
    mimeType: string;
  } | null>(null);
  const [confirmDeleteRecId, setConfirmDeleteRecId] = useState<number | null>(null);
  const [deletingRecId, setDeletingRecId] = useState<number | null>(null);

  const loadDashboard = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setForbiddenMessage(null);
      try {
        const res = await apiFetch<TeacherDashboardPayload>('/api/live/teacher/dashboard', {
          requireAuth: true,
        });
        setData(res);
        setFormCourseId((prev) =>
          prev && res.assignedCourses.some((c) => c.courseId === prev)
            ? prev
            : res.assignedCourses[0]?.courseId || 0
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erreur de chargement.';
        if (
          msg.toLowerCase().includes('autoris') ||
          msg.toLowerCase().includes('refus') ||
          msg.toLowerCase().includes('réservé') ||
          msg.toLowerCase().includes('permission')
        ) {
          setForbiddenMessage(msg);
        } else {
          showToast(msg, 'error');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiFetch, showToast]
  );

  useEffect(() => {
    if (!authLoading && !profile) {
      navigate('/auth', { replace: true });
      return;
    }
    if (profile) {
      if (profile.role !== 'instructor' && profile.role !== 'admin') {
        setForbiddenMessage(
          'Cet espace est strictement réservé aux enseignants attribués et aux administrateurs de LUDO_CONSULTING-ACADEMY.'
        );
        setLoading(false);
        return;
      }
      void loadDashboard(false);
    }
  }, [authLoading, profile, navigate, loadDashboard]);

  const filteredSessions = useMemo(() => {
    const list = data?.sessions || [];
    return list.filter((s) => {
      if (courseFilter !== 'all' && s.courseId !== courseFilter) return false;
      if (statusFilter === 'live' && s.status !== 'live') return false;
      if (statusFilter === 'scheduled' && s.status !== 'scheduled') return false;
      if (statusFilter === 'ended' && s.status !== 'ended' && s.status !== 'cancelled') return false;
      return true;
    });
  }, [data?.sessions, courseFilter, statusFilter]);

  const stats = useMemo(() => {
    const sessions = data?.sessions || [];
    const coursesList = data?.assignedCourses || [];
    return {
      coursesCount: coursesList.length,
      enrolledTotal: coursesList.reduce((acc, c) => acc + c.enrolledCount, 0),
      liveNow: sessions.filter((s) => s.status === 'live').length,
      scheduled: sessions.filter((s) => s.status === 'scheduled').length,
      connectedNow: sessions.reduce((acc, s) => acc + s.connectedCount, 0),
      recordings: (data?.recordings || []).filter((r) => r.status === 'ready').length,
      openIncidents: (data?.incidents || []).filter((i) => i.status === 'open').length,
    };
  }, [data]);

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formCourseId) {
      showToast('Sélectionnez une formation attribuée.', 'error');
      return;
    }
    if (formTitle.trim().length < 3) {
      showToast('Le titre doit contenir au moins 3 caractères.', 'error');
      return;
    }
    const isoStart = new Date(formStart).toISOString();
    setCreating(true);
    try {
      const created = await apiFetch<{ id: number; sessionCode: string; title: string }>(
        '/api/live/sessions',
        {
          method: 'POST',
          requireAuth: true,
          body: JSON.stringify({
            courseId: formCourseId,
            title: formTitle.trim(),
            description: formDesc.trim(),
            scheduledStartAt: isoStart,
            durationMinutes: formDuration,
            earlyJoinMinutes: formEarlyJoin,
            maxParticipants: formMaxParticipants,
            muteOnEntry: formMuteOnEntry,
            chatEnabled: formChatEnabled,
            qaEnabled: formQaEnabled,
            whiteboardEnabled: formWhiteboard,
            allowLearnerWhiteboard: formLearnerWb,
            recordingConsentNotice: formConsentNotice.trim(),
          }),
        }
      );

      if (formInitialDoc) {
        if (formInitialDoc.size > 10 * 1024 * 1024) {
          showToast('Session créée, mais le document dépasse 10 Mo et n’a pas été joint.', 'info');
        } else {
          try {
            const b64 = await readFileAsBase64(formInitialDoc);
            await apiFetch(`/api/live/sessions/${created.id}/documents`, {
              method: 'POST',
              requireAuth: true,
              body: JSON.stringify({
                title: formInitialDoc.name.replace(/\.[^/.]+$/, '').slice(0, 120) || 'Support de cours',
                fileName: formInitialDoc.name,
                mimeType: formInitialDoc.type || 'application/octet-stream',
                fileBase64: b64,
                presentNow: false,
              }),
            });
          } catch (docErr) {
            showToast(
              `Session créée (${created.sessionCode}), document non joint : ${docErr instanceof Error ? docErr.message : 'erreur'}`,
              'info'
            );
          }
        }
      }

      showToast(
        `Session « ${created.title} » programmée (${created.sessionCode}). Les apprenants inscrits ont été notifiés.`,
        'success'
      );
      setShowCreate(false);
      setFormTitle('');
      setFormDesc('');
      setFormStart(defaultStartInputValue());
      setFormInitialDoc(null);
      await loadDashboard(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Impossible de programmer la session.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleLifecycle = async (
    session: LiveSessionSummary,
    action: 'start' | 'end' | 'cancel',
    openRoomAfter = false
  ) => {
    setBusySessionId(session.id);
    try {
      await apiFetch(`/api/live/sessions/${session.id}/${action}`, {
        method: 'POST',
        requireAuth: true,
      });
      if (action === 'start') {
        showToast('Cours démarré. Alerte envoyée aux apprenants autorisés.', 'success');
        if (openRoomAfter) {
          navigate(`/live/salle/${encodeURIComponent(session.sessionCode)}`);
          return;
        }
      } else if (action === 'end') {
        showToast('Session clôturée et feuilles de présence enregistrées.', 'info');
      } else {
        showToast('Session annulée.', 'info');
      }
      await loadDashboard(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action impossible.', 'error');
    } finally {
      setBusySessionId(null);
    }
  };

  const handleUploadDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docSession || !docFile) return;
    if (docFile.size > 10 * 1024 * 1024) {
      showToast('Taille maximale autorisée : 10 Mo.', 'error');
      return;
    }
    setDocUploading(true);
    try {
      const b64 = await readFileAsBase64(docFile);
      await apiFetch(`/api/live/sessions/${docSession.id}/documents`, {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          title: docTitle.trim() || docFile.name.replace(/\.[^/.]+$/, ''),
          fileName: docFile.name,
          mimeType: docFile.type || 'application/octet-stream',
          fileBase64: b64,
          presentNow: false,
        }),
      });
      showToast('Support pédagogique ajouté à la salle privée.', 'success');
      setDocSession(null);
      setDocTitle('');
      setDocFile(null);
      await loadDashboard(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Échec du téléversement.', 'error');
    } finally {
      setDocUploading(false);
    }
  };

  const openAttendance = async (session: LiveSessionSummary) => {
    setAttSession(session);
    setAttRows([]);
    setAttLoading(true);
    try {
      const res = await apiFetch<{ attendance: AttendanceRecord[] }>(
        `/api/live/sessions/${session.id}/attendance`,
        { requireAuth: true }
      );
      setAttRows(res.attendance || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Impossible de charger les présences.', 'error');
    } finally {
      setAttLoading(false);
    }
  };

  const handleExportAttendanceCsv = () => {
    if (!attSession) return;
    downloadCsv(
      `presences-${attSession.sessionCode.toLowerCase()}.csv`,
      ['Nom complet', 'Email', 'Rôle', 'Entrée', 'Sortie', 'Durée (s)', 'Motif déconnexion'],
      attRows.map((r) => [
        r.fullName,
        r.email,
        r.roomRole,
        r.joinedAt,
        r.leftAt || 'En cours',
        String(r.durationSeconds || 0),
        r.disconnectReason || '',
      ])
    );
  };

  const handlePlayRecording = async (rec: LiveRecordingItem) => {
    try {
      const res = await apiFetch<{ url: string; title: string; mimeType: string }>(
        `/api/live/recordings/${rec.id}/token`,
        { method: 'POST', requireAuth: true }
      );
      setPlayingRec({
        id: rec.id,
        title: res.title,
        url: resolveApiUrl(res.url),
        mimeType: res.mimeType,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Accès à la vidéo refusé.', 'error');
    }
  };

  const handleDeleteRecording = async (recId: number) => {
    setDeletingRecId(recId);
    try {
      await apiFetch(`/api/live/recordings/${recId}`, { method: 'DELETE', requireAuth: true });
      showToast('Enregistrement supprimé du stockage privé.', 'success');
      setConfirmDeleteRecId(null);
      await loadDashboard(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Suppression impossible.', 'error');
    } finally {
      setDeletingRecId(null);
    }
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      showToast(`Code ${code} copié.`, 'info');
    } catch {
      showToast(`Code : ${code}`, 'info');
    }
  };

  if (authLoading || loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
        <div className="h-36 bg-slate-200 rounded-2xl animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-slate-200 rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (forbiddenMessage) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#0B1537]">Espace enseignant protégé</h1>
          <p className="text-sm text-slate-600 leading-relaxed">{forbiddenMessage}</p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/live')}
              className="h-10 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer transition-colors"
            >
              Mes cours en direct
            </button>
            <button
              type="button"
              onClick={() => navigate('/espace')}
              className="h-10 px-4 text-sm font-semibold text-[#0B1537] bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer transition-colors"
            >
              Retour à mon espace
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#F8FAFC] min-h-[78vh] pb-20">
      {/* Header Band */}
      <section className="bg-gradient-to-br from-[#070D1F] via-[#0B1537] to-[#102A56] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-9 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-medium text-[#C5A059]">
                <Video className="w-4 h-4" />
                <span>LUDO LIVE CLASS — Espace Enseignant</span>
                <span className="text-white/30">·</span>
                <span className="text-blue-200">
                  Moteur :{' '}
                  {data?.providerSummary.livekitConfigured ? 'LiveKit SFU' : 'WebRTC Natif'}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                Programmation &amp; animation des cours en direct
              </h1>
              <p className="text-sm text-slate-300 max-w-2xl">
                Seules vos formations officiellement attribuées apparaissent ici. Chaque salle est
                isolée et vérifiée côté serveur.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => navigate('/live')}
                className="inline-flex items-center gap-2 h-10 px-3.5 text-xs font-semibold text-white bg-white/10 hover:bg-white/15 border border-white/15 rounded-xl cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Vue apprenant
              </button>
              {profile?.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => navigate('/admin')}
                  className="inline-flex items-center gap-2 h-10 px-3.5 text-xs font-semibold text-[#0B1537] bg-[#C5A059] hover:bg-[#d3b06b] rounded-xl cursor-pointer transition-colors"
                >
                  <Shield className="w-3.5 h-3.5" />
                  Supervision Admin
                </button>
              )}
              <button
                type="button"
                onClick={() => loadDashboard(true)}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-semibold text-white bg-white/10 hover:bg-white/15 border border-white/15 rounded-xl cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Actualiser
              </button>
              <button
                type="button"
                disabled={(data?.assignedCourses.length || 0) === 0}
                onClick={() => {
                  setFormStart(defaultStartInputValue());
                  setShowCreate(true);
                }}
                className="inline-flex items-center gap-2 h-10 px-4 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl shadow-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
              >
                <Plus className="w-4 h-4" />
                Programmer un cours
              </button>
            </div>
          </div>

          {/* KPI strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-white/6 border border-white/10 rounded-xl px-4 py-3">
              <p className="text-[11px] text-slate-300">Formations attribuées</p>
              <p className="text-2xl font-bold tabular-nums mt-0.5">{stats.coursesCount}</p>
            </div>
            <div className="bg-white/6 border border-white/10 rounded-xl px-4 py-3">
              <p className="text-[11px] text-slate-300">Apprenants autorisés</p>
              <p className="text-2xl font-bold tabular-nums mt-0.5">{stats.enrolledTotal}</p>
            </div>
            <div className="bg-white/6 border border-white/10 rounded-xl px-4 py-3">
              <p className="text-[11px] text-slate-300">Cours en direct</p>
              <p className="text-2xl font-bold tabular-nums mt-0.5 text-emerald-300">
                {stats.liveNow}
              </p>
            </div>
            <div className="bg-white/6 border border-white/10 rounded-xl px-4 py-3">
              <p className="text-[11px] text-slate-300">Connectés</p>
              <p className="text-2xl font-bold tabular-nums mt-0.5 text-blue-300">
                {stats.connectedNow}
              </p>
            </div>
            <div className="bg-white/6 border border-white/10 rounded-xl px-4 py-3">
              <p className="text-[11px] text-slate-300">À venir</p>
              <p className="text-2xl font-bold tabular-nums mt-0.5">{stats.scheduled}</p>
            </div>
            <div className="bg-white/6 border border-white/10 rounded-xl px-4 py-3">
              <p className="text-[11px] text-slate-300">Enregistrements</p>
              <p className="text-2xl font-bold tabular-nums mt-0.5">{stats.recordings}</p>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Assigned Courses Strip */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B1537] uppercase tracking-wider">
              Mes formations attribuées
            </h2>
            <span className="text-xs text-slate-500">
              {data?.assignedCourses.length || 0} attribution(s) active(s)
            </span>
          </div>
          {(data?.assignedCourses.length || 0) === 0 ? (
            <div className="bg-white border border-amber-200 rounded-2xl p-6 text-sm text-amber-900 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Aucune formation ne vous est encore attribuée.</p>
                <p className="text-amber-800/85 mt-1">
                  Par sécurité, un enseignant ne peut programmer ni ouvrir de salle que pour les
                  formations explicitement assignées par un administrateur LUDO_CONSULTING.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {data!.assignedCourses.map((c) => {
                const active =
                  tab === 'launcher' ? launcherCourseId === c.courseId : courseFilter === c.courseId;
                return (
                  <button
                    key={c.courseId}
                    type="button"
                    onClick={() => {
                      if (tab === 'launcher') {
                        setLauncherCourseId(c.courseId);
                      } else {
                        setCourseFilter(active ? 'all' : c.courseId);
                      }
                    }}
                    className={`text-left bg-white rounded-xl p-4 border transition-all cursor-pointer ${
                      active
                        ? 'border-[#2563EB] ring-2 ring-[#2563EB]/15'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-[#2563EB]">{c.roleLabel}</p>
                        <h3 className="text-sm font-bold text-[#0B1537] mt-0.5 line-clamp-2">
                          {c.title}
                        </h3>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg shrink-0 tabular-nums">
                        <Users className="w-3.5 h-3.5 text-slate-500" />
                        {c.enrolledCount}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Sub-tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                {
                  key: 'launcher',
                  label: 'Rechercher & lancer',
                  count: data?.assignedCourses.length || 0,
                },
                { key: 'sessions', label: 'Sessions en direct', count: data?.sessions.length || 0 },
                {
                  key: 'recordings',
                  label: 'Enregistrements',
                  count: (data?.recordings || []).length,
                },
                {
                  key: 'incidents',
                  label: 'Incidents & modération',
                  count: stats.openIncidents,
                },
              ] as const
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`inline-flex items-center gap-2 h-9 px-4 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                  tab === t.key
                    ? 'bg-[#0B1537] text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span>{t.label}</span>
                <span
                  className={`px-1.5 py-0.5 text-[10px] rounded font-bold tabular-nums ${
                    tab === t.key ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {t.count}
                </span>
              </button>
            ))}
          </div>

          {tab === 'sessions' && (
            <div className="flex flex-wrap items-center gap-2">
              {courseFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setCourseFilter('all')}
                  className="h-9 px-3 text-xs font-medium text-[#2563EB] bg-blue-50 border border-blue-200 rounded-lg cursor-pointer"
                >
                  Toutes les formations ×
                </button>
              )}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="h-9 px-3 text-xs font-medium text-[#0B1537] bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">Tous les statuts</option>
                <option value="live">En direct</option>
                <option value="scheduled">Programmées</option>
                <option value="ended">Terminées / annulées</option>
              </select>
            </div>
          )}
        </div>

        {/* LAUNCHER TAB — 4-ZONE INTERACTIVE COURSE SEARCH, ROSTER & LAUNCH */}
        {tab === 'launcher' && (
          <LiveCourseLauncher
            apiFetch={apiFetch}
            showToast={showToast}
            onNavigate={navigate}
            onSessionCreated={() => void loadDashboard(true)}
            isAdmin={profile?.role === 'admin'}
            currentUserName={profile?.fullName || profile?.email || ''}
            variant="page"
            initialCourseId={launcherCourseId}
          />
        )}

        {/* SESSIONS TAB */}
        {tab === 'sessions' && (
          <div className="space-y-4">
            {filteredSessions.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3">
                <Calendar className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-[#0B1537]">
                  Aucune session trouvée pour ce filtre
                </p>
                <p className="text-xs text-slate-500">
                  Programmez votre prochain cours en direct pour notifier automatiquement les
                  apprenants inscrits.
                </p>
              </div>
            ) : (
              filteredSessions.map((s) => {
                const isBusy = busySessionId === s.id;
                const statusBadge =
                  s.status === 'live'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : s.status === 'scheduled'
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : s.status === 'cancelled'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200';
                const statusLabel =
                  s.status === 'live'
                    ? 'En direct'
                    : s.status === 'scheduled'
                      ? 'Programmée'
                      : s.status === 'cancelled'
                        ? 'Annulée'
                        : 'Terminée';
                return (
                  <article
                    key={s.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-xs"
                  >
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-md border ${statusBadge}`}
                        >
                          {s.status === 'live' && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          )}
                          {statusLabel}
                        </span>
                        <span className="text-xs font-medium text-[#2563EB] truncate">
                          {s.courseTitle}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyCode(s.sessionCode)}
                          className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 hover:text-[#0B1537] bg-slate-100 px-2 py-0.5 rounded cursor-pointer"
                          title="Copier le code de session"
                        >
                          {s.sessionCode}
                          <Copy className="w-3 h-3" />
                        </button>
                      </div>
                      <h3 className="text-base font-bold text-[#0B1537]">{s.title}</h3>
                      {s.description && (
                        <p className="text-xs text-slate-600 line-clamp-2">{s.description}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-0.5">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5" />
                          {formatDateTime(s.scheduledStartAt)}
                        </span>
                        <span className="inline-flex items-center gap-1.5 tabular-nums">
                          <Clock className="w-3.5 h-3.5" />
                          {s.durationMinutes} min (entrée -{s.earlyJoinMinutes} min)
                        </span>
                        <span className="inline-flex items-center gap-1.5 tabular-nums">
                          <Users className="w-3.5 h-3.5" />
                          {s.connectedCount} / {s.maxParticipants} connectés
                        </span>
                        <span className="inline-flex items-center gap-1.5 tabular-nums">
                          <FileUp className="w-3.5 h-3.5" />
                          {s.documentsCount} support(s)
                        </span>
                        {s.recordingsCount > 0 && (
                          <span className="inline-flex items-center gap-1.5 tabular-nums text-[#0B1537] font-medium">
                            <Film className="w-3.5 h-3.5" />
                            {s.recordingsCount} vidéo(s)
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {s.status === 'scheduled' && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleLifecycle(s, 'start', true)}
                            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer disabled:opacity-50"
                          >
                            <Radio className="w-3.5 h-3.5" />
                            Démarrer &amp; entrer
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              navigate(`/live/salle/${encodeURIComponent(s.sessionCode)}`)
                            }
                            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-[#0B1537] bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                          >
                            <Video className="w-3.5 h-3.5" />
                            Préparer la salle
                          </button>
                        </>
                      )}
                      {s.status === 'live' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              navigate(`/live/salle/${encodeURIComponent(s.sessionCode)}`)
                            }
                            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                          >
                            <Video className="w-3.5 h-3.5" />
                            Rejoindre la salle
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleLifecycle(s, 'end')}
                            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer disabled:opacity-50"
                          >
                            <Square className="w-3.5 h-3.5" />
                            Terminer
                          </button>
                        </>
                      )}
                      {(s.status === 'scheduled' || s.status === 'live') && (
                        <button
                          type="button"
                          onClick={() => {
                            setDocSession(s);
                            setDocTitle('');
                            setDocFile(null);
                          }}
                          className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                        >
                          <FileUp className="w-3.5 h-3.5" />
                          Support
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openAttendance(s)}
                        className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                      >
                        <Users className="w-3.5 h-3.5" />
                        Présences
                      </button>
                      {s.status === 'scheduled' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleLifecycle(s, 'cancel')}
                          className="inline-flex items-center gap-1 h-9 px-2.5 text-xs font-medium text-slate-500 hover:text-red-600 bg-white border border-slate-200 hover:border-red-200 rounded-lg cursor-pointer disabled:opacity-50"
                          title="Annuler la session"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}

        {/* RECORDINGS TAB */}
        {tab === 'recordings' && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            {(data?.recordings.length || 0) === 0 ? (
              <div className="p-12 text-center space-y-2">
                <Film className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-[#0B1537]">Aucun enregistrement disponible</p>
                <p className="text-xs text-slate-500">
                  Les enregistrements démarrés en salle (avec consentement des participants) sont
                  stockés ici de façon privée.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Titre</th>
                      <th className="px-4 py-3">Formation / Session</th>
                      <th className="px-4 py-3">Durée</th>
                      <th className="px-4 py-3">Taille</th>
                      <th className="px-4 py-3">Consentement</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data!.recordings.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-[#0B1537]">{r.title}</td>
                        <td className="px-4 py-3 text-slate-600">
                          <div>{r.courseTitle}</div>
                          <div className="text-[11px] text-slate-400">{r.sessionTitle}</div>
                        </td>
                        <td className="px-4 py-3 tabular-nums text-slate-600">
                          {formatDurationSec(r.durationSeconds)}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-slate-600">
                          {formatBytes(r.sizeBytes)}
                        </td>
                        <td className="px-4 py-3">
                          {r.consentConfirmed ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Confirmé
                            </span>
                          ) : (
                            <span className="text-amber-700">Non confirmé</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-500">{formatDateTime(r.createdAt)}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            {r.status === 'ready' && (
                              <button
                                type="button"
                                onClick={() => handlePlayRecording(r)}
                                className="inline-flex items-center gap-1 h-8 px-3 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                              >
                                <Play className="w-3 h-3" />
                                Lire
                              </button>
                            )}
                            {confirmDeleteRecId === r.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={deletingRecId === r.id}
                                  onClick={() => handleDeleteRecording(r.id)}
                                  className="h-8 px-2.5 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                                >
                                  Confirmer
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteRecId(null)}
                                  className="h-8 px-2 text-[11px] text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
                                >
                                  Annuler
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteRecId(r.id)}
                                className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-red-600 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                                title="Supprimer l'enregistrement"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* INCIDENTS TAB */}
        {tab === 'incidents' && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            {(data?.incidents.length || 0) === 0 ? (
              <div className="p-12 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                <p className="text-sm font-semibold text-[#0B1537]">
                  Aucun incident signalé sur vos formations
                </p>
                <p className="text-xs text-slate-500">
                  Toutes les actions de modération (micro coupé, expulsion, blocage) et alertes de
                  sécurité apparaissent ici.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Gravité</th>
                      <th className="px-4 py-3">Formation</th>
                      <th className="px-4 py-3">Cible</th>
                      <th className="px-4 py-3">Motif</th>
                      <th className="px-4 py-3">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data!.incidents.map((inc) => (
                      <tr key={inc.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                          {formatDateTime(inc.createdAt)}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#0B1537]">
                          {inc.incidentType}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                              inc.severity === 'critical'
                                ? 'bg-red-100 text-red-700'
                                : inc.severity === 'high'
                                  ? 'bg-orange-100 text-orange-700'
                                  : inc.severity === 'medium'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {inc.severity}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{inc.courseTitle || '—'}</td>
                        <td className="px-4 py-3 text-slate-600">{inc.targetUserEmail || '—'}</td>
                        <td className="px-4 py-3 text-slate-700 max-w-xs">
                          <div className="font-medium">{inc.reason}</div>
                          {inc.details && (
                            <div className="text-[11px] text-slate-400 truncate">{inc.details}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{inc.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* CREATE SESSION MODAL */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-[#070D1F]/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-[#0B1537]">Programmer un cours en direct</h2>
                <p className="text-xs text-slate-500">
                  Les apprenants inscrits et payés seront notifiés automatiquement.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateSession} className="p-6 space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold text-[#0B1537] mb-1">
                  Formation attribuée *
                </label>
                <select
                  required
                  value={formCourseId}
                  onChange={(e) => setFormCourseId(Number(e.target.value))}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-[#2563EB]"
                >
                  {(data?.assignedCourses || []).map((c) => (
                    <option key={c.courseId} value={c.courseId}>
                      {c.title} ({c.enrolledCount} inscrit{c.enrolledCount > 1 ? 's' : ''})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B1537] mb-1">
                  Titre de la session *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={180}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Ex. Module 2 — Fonctions, boucles et atelier pratique"
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B1537] mb-1">
                  Description / objectifs
                </label>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Programme de la séance, prérequis, exercices prévus..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0B1537] mb-1">
                    Date et heure de début *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={formStart}
                    onChange={(e) => setFormStart(e.target.value)}
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1537] mb-1">
                    Durée (minutes)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={480}
                    value={formDuration}
                    onChange={(e) => setFormDuration(Number(e.target.value))}
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1537] mb-1">
                    Ouverture anticipée (min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={formEarlyJoin}
                    onChange={(e) => setFormEarlyJoin(Number(e.target.value))}
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1537] mb-1">
                    Capacité maximale
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={500}
                    value={formMaxParticipants}
                    onChange={(e) => setFormMaxParticipants(Number(e.target.value))}
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formMuteOnEntry}
                    onChange={(e) => setFormMuteOnEntry(e.target.checked)}
                  />
                  Couper le micro des apprenants à l’entrée
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formChatEnabled}
                    onChange={(e) => setFormChatEnabled(e.target.checked)}
                  />
                  Activer le chat de session
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formQaEnabled}
                    onChange={(e) => setFormQaEnabled(e.target.checked)}
                  />
                  Activer Questions &amp; Réponses
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formWhiteboard}
                    onChange={(e) => setFormWhiteboard(e.target.checked)}
                  />
                  Activer le tableau blanc
                </label>
                <label className="flex items-center gap-2 cursor-pointer sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={formLearnerWb}
                    onChange={(e) => setFormLearnerWb(e.target.checked)}
                  />
                  Autoriser les apprenants à dessiner sur le tableau blanc
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B1537] mb-1">
                  Support pédagogique initial (optionnel — PDF, image, DOCX, PPTX, 10 Mo max)
                </label>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.pptx,.xlsx,.txt,.md"
                  onChange={(e) => setFormInitialDoc(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-[#2563EB] hover:file:bg-blue-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B1537] mb-1">
                  Mention de consentement d’enregistrement
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={formConsentNotice}
                  onChange={(e) => setFormConsentNotice(e.target.value)}
                  className="w-full h-10 px-3 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="h-10 px-4 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="h-10 px-5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {creating ? 'Programmation...' : 'Programmer la session'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* UPLOAD DOCUMENT MODAL */}
      {docSession && (
        <div className="fixed inset-0 z-50 bg-[#070D1F]/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#0B1537]">Joindre un support de cours</h2>
                <p className="text-xs text-slate-500 truncate">{docSession.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setDocSession(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUploadDoc} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0B1537] mb-1">
                  Titre affiché
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={160}
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Ex. Diapositives du cours (PDF)"
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B1537] mb-1">
                  Fichier (10 Mo max)
                </label>
                <input
                  ref={docInputRef}
                  type="file"
                  required
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.pptx,.xlsx,.txt,.md"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setDocFile(f);
                    if (f && !docTitle) {
                      setDocTitle(f.name.replace(/\.[^/.]+$/, '').slice(0, 120));
                    }
                  }}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-[#2563EB]"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDocSession(null)}
                  className="h-9 px-4 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  disabled={docUploading || !docFile}
                  className="h-9 px-4 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {docUploading ? 'Envoi...' : 'Téléverser'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ATTENDANCE MODAL */}
      {attSession && (
        <div className="fixed inset-0 z-50 bg-[#070D1F]/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[#0B1537]">Feuille de présence réelle</h2>
                <p className="text-xs text-slate-500 truncate">
                  {attSession.title} · {attSession.sessionCode}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {attRows.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportAttendanceCsv}
                    className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-[#0B1537] bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAttSession(null)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-6">
              {attLoading ? (
                <div className="h-32 bg-slate-100 rounded-xl animate-pulse" />
              ) : attRows.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-10">
                  Aucune présence enregistrée pour cette session.
                </p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-3 py-2.5">Participant</th>
                      <th className="px-3 py-2.5">Rôle</th>
                      <th className="px-3 py-2.5">Entrée</th>
                      <th className="px-3 py-2.5">Sortie</th>
                      <th className="px-3 py-2.5">Durée</th>
                      <th className="px-3 py-2.5">Motif</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attRows.map((r) => (
                      <tr key={r.id}>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-[#0B1537]">{r.fullName}</div>
                          <div className="text-[11px] text-slate-400">{r.email}</div>
                        </td>
                        <td className="px-3 py-2.5 capitalize text-slate-600">{r.roomRole}</td>
                        <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                          {formatDateTime(r.joinedAt)}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                          {r.leftAt ? (
                            formatDateTime(r.leftAt)
                          ) : (
                            <span className="text-emerald-600 font-semibold">En cours</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-slate-700">
                          {formatDurationSec(r.durationSeconds)}
                        </td>
                        <td className="px-3 py-2.5 text-slate-500">{r.disconnectReason || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* RECORDING PLAYER MODAL */}
      {playingRec && (
        <div className="fixed inset-0 z-50 bg-[#070D1F]/85 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#0B1537] border border-white/15 rounded-2xl max-w-4xl w-full overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 text-white">
              <h3 className="text-sm font-semibold truncate">{playingRec.title}</h3>
              <button
                type="button"
                onClick={() => setPlayingRec(null)}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-black aspect-video">
              <video
                src={playingRec.url}
                controls
                controlsList="nodownload"
                className="w-full h-full"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
