import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Cpu,
  Download,
  Eye,
  Film,
  Lock,
  MailPlus,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import { downloadCsv } from '../../lib/adminCsv';
import { resolveApiUrl } from '../../lib/apiUrl';
import { formatDateTime } from '../../lib/format';
import { LiveCourseLauncher } from '../live/LiveCourseLauncher';
import type {
  LiveAccessLogItem,
  LiveIncidentItem,
  LiveInvitationItem,
  LiveRecordingItem,
  LiveRoomSummary,
  LiveSessionSummary,
  TeacherAssignmentItem,
} from '../../lib/liveClass/types';

interface ProviderComparisonRow {
  solution: string;
  status: string;
  cost: string;
  quality: string;
  capacity: string;
  stability: string;
  security: string;
  mobile: string;
  recording: string;
}

interface AdminLiveOverviewPayload {
  stats: {
    totalRooms: number;
    liveSessionsNow: number;
    scheduledSessions: number;
    connectedParticipantsNow: number;
    assignedTeachersCount: number;
    deniedAccessAttempts: number;
    openIncidents: number;
    readyRecordings: number;
  };
  providerConfig: {
    activeDefaultProvider: 'webrtc_mesh' | 'livekit';
    livekitConfigured: boolean;
    livekitUrlHost: string | null;
    customTurnConfigured: boolean;
    liveTokenSecretConfigured: boolean;
    comparison: ProviderComparisonRow[];
  };
  rooms: LiveRoomSummary[];
  sessions: LiveSessionSummary[];
  assignments: TeacherAssignmentItem[];
  invitations: LiveInvitationItem[];
  incidents: LiveIncidentItem[];
  accessLogs: LiveAccessLogItem[];
  recordings: LiveRecordingItem[];
  courses: Array<{ id: number; title: string; slug: string; status: string }>;
  users: Array<{
    id: number;
    fullName: string;
    email: string;
    role: string;
    accountStatus: string;
  }>;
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

interface AdminLiveClassPanelProps {
  apiFetch: <T = unknown>(url: string, init?: RequestInit & { requireAuth?: boolean }) => Promise<T>;
  showToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
  onNavigate: (to: string) => void;
}

type SubTab =
  | 'launcher'
  | 'sessions'
  | 'assignments'
  | 'invitations'
  | 'incidents'
  | 'logs'
  | 'recordings'
  | 'architecture';

function defaultStartValue(): string {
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

export function AdminLiveClassPanel({ apiFetch, showToast, onNavigate }: AdminLiveClassPanelProps) {
  const [data, setData] = useState<AdminLiveOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [subTab, setSubTab] = useState<SubTab>('launcher');

  // Create session modal
  const [showCreateSession, setShowCreateSession] = useState(false);
  const [creatingSession, setCreatingSession] = useState(false);
  const [sCourseId, setSCourseId] = useState(0);
  const [sTeacherId, setSTeacherId] = useState<number | ''>('');
  const [sTitle, setSTitle] = useState('');
  const [sDesc, setSDesc] = useState('');
  const [sStart, setSStart] = useState(defaultStartValue);
  const [sDuration, setSDuration] = useState(90);
  const [sEarlyJoin, setSEarlyJoin] = useState(15);
  const [sMaxPart, setSMaxPart] = useState(50);

  // Assignment form
  const [aUserId, setAUserId] = useState(0);
  const [aCourseId, setACourseId] = useState(0);
  const [aRoleLabel, setARoleLabel] = useState('Formateur principal');
  const [aNotes, setANotes] = useState('');
  const [aPromote, setAPromote] = useState(true);
  const [assignBusy, setAssignBusy] = useState(false);

  // Invitation form
  const [iCourseId, setICourseId] = useState(0);
  const [iSessionId, setISessionId] = useState<number | ''>('');
  const [iEmail, setIEmail] = useState('');
  const [iRole, setIRole] = useState<'guest' | 'student' | 'instructor'>('guest');
  const [iHours, setIHours] = useState(24);
  const [iReason, setIReason] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);

  // Log & incident filters
  const [logSearch, setLogSearch] = useState('');
  const [logDecisionFilter, setLogDecisionFilter] = useState<'all' | 'granted' | 'denied' | 'admin'>(
    'all'
  );
  const [incidentFilter, setIncidentFilter] = useState<'all' | 'open' | 'reviewed' | 'resolved'>(
    'all'
  );

  // Attendance modal
  const [attSession, setAttSession] = useState<LiveSessionSummary | null>(null);
  const [attRows, setAttRows] = useState<AttendanceRecord[]>([]);
  const [attLoading, setAttLoading] = useState(false);

  // Recording player & delete
  const [playingRec, setPlayingRec] = useState<{ title: string; url: string } | null>(null);
  const [confirmDeleteRecId, setConfirmDeleteRecId] = useState<number | null>(null);

  const loadOverview = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await apiFetch<AdminLiveOverviewPayload>('/api/live/admin/overview', {
          requireAuth: true,
        });
        setData(res);
        setSCourseId((prev) => prev || res.courses[0]?.id || 0);
        setACourseId((prev) => prev || res.courses[0]?.id || 0);
        setICourseId((prev) => prev || res.courses[0]?.id || 0);
        setAUserId((prev) => prev || res.users[0]?.id || 0);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Impossible de charger LUDO Live Class.',
          'error'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiFetch, showToast]
  );

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return (data?.accessLogs || []).filter((l) => {
      if (logDecisionFilter === 'granted' && l.decision !== 'granted') return false;
      if (logDecisionFilter === 'denied' && l.decision !== 'denied') return false;
      if (logDecisionFilter === 'admin' && !l.isAdminSupervision) return false;
      if (!q) return true;
      return (
        l.userEmail.toLowerCase().includes(q) ||
        l.reasonCode.toLowerCase().includes(q) ||
        l.requestedCode.toLowerCase().includes(q) ||
        (l.courseTitle || '').toLowerCase().includes(q) ||
        l.ipAddress.toLowerCase().includes(q)
      );
    });
  }, [data?.accessLogs, logSearch, logDecisionFilter]);

  const filteredIncidents = useMemo(() => {
    return (data?.incidents || []).filter((i) =>
      incidentFilter === 'all' ? true : i.status === incidentFilter
    );
  }, [data?.incidents, incidentFilter]);

  const sessionsForInviteCourse = useMemo(() => {
    return (data?.sessions || []).filter(
      (s) => s.courseId === iCourseId && (s.status === 'scheduled' || s.status === 'live')
    );
  }, [data?.sessions, iCourseId]);

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sCourseId || sTitle.trim().length < 3) return;
    setCreatingSession(true);
    try {
      const created = await apiFetch<{ sessionCode: string; title: string }>('/api/live/sessions', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          courseId: sCourseId,
          ...(sTeacherId ? { teacherId: Number(sTeacherId) } : {}),
          title: sTitle.trim(),
          description: sDesc.trim(),
          scheduledStartAt: new Date(sStart).toISOString(),
          durationMinutes: sDuration,
          earlyJoinMinutes: sEarlyJoin,
          maxParticipants: sMaxPart,
        }),
      });
      showToast(`Session « ${created.title} » programmée (${created.sessionCode}).`, 'success');
      setShowCreateSession(false);
      setSTitle('');
      setSDesc('');
      setSStart(defaultStartValue());
      await loadOverview(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur lors de la création.', 'error');
    } finally {
      setCreatingSession(false);
    }
  };

  const handleSessionAction = async (sessionId: number, action: 'start' | 'end' | 'cancel') => {
    try {
      await apiFetch(`/api/live/sessions/${sessionId}/${action}`, {
        method: 'POST',
        requireAuth: true,
      });
      showToast(
        action === 'start'
          ? 'Session démarrée.'
          : action === 'end'
            ? 'Session terminée et présences clôturées.'
            : 'Session annulée.',
        'success'
      );
      await loadOverview(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action refusée.', 'error');
    }
  };

  const handleRoomPatch = async (roomId: number, patch: Record<string, unknown>) => {
    try {
      await apiFetch(`/api/live/admin/rooms/${roomId}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify(patch),
      });
      showToast('Paramètre de salle mis à jour.', 'success');
      await loadOverview(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Modification impossible.', 'error');
    }
  };

  const handleAssignTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aUserId || !aCourseId) return;
    setAssignBusy(true);
    try {
      await apiFetch('/api/live/admin/assignments', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          teacherId: aUserId,
          courseId: aCourseId,
          roleLabel: aRoleLabel.trim() || 'Formateur principal',
          notes: aNotes.trim(),
          promoteToInstructor: aPromote,
        }),
      });
      showToast('Attribution enseignant enregistrée.', 'success');
      setANotes('');
      await loadOverview(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Impossible d’attribuer.', 'error');
    } finally {
      setAssignBusy(false);
    }
  };

  const handleRemoveAssignment = async (id: number) => {
    try {
      await apiFetch(`/api/live/admin/assignments/${id}`, {
        method: 'DELETE',
        requireAuth: true,
      });
      showToast('Attribution retirée.', 'info');
      await loadOverview(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Retrait impossible.', 'error');
    }
  };

  const handleCreateInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!iCourseId || !iEmail.trim() || iReason.trim().length < 3) return;
    setInviteBusy(true);
    try {
      await apiFetch('/api/live/admin/invitations', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          courseId: iCourseId,
          sessionId: iSessionId ? Number(iSessionId) : null,
          invitedEmail: iEmail.trim(),
          roleGranted: iRole,
          reason: iReason.trim(),
          expiresInHours: iHours,
        }),
      });
      showToast('Invitation exceptionnelle émise et journalisée.', 'success');
      setIEmail('');
      setIReason('');
      setISessionId('');
      await loadOverview(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Création impossible.', 'error');
    } finally {
      setInviteBusy(false);
    }
  };

  const handleRevokeInvitation = async (id: number) => {
    try {
      await apiFetch(`/api/live/admin/invitations/${id}/revoke`, {
        method: 'PATCH',
        requireAuth: true,
      });
      showToast('Invitation révoquée.', 'info');
      await loadOverview(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Révocation impossible.', 'error');
    }
  };

  const handleIncidentStatus = async (id: number, status: 'open' | 'reviewed' | 'resolved') => {
    try {
      await apiFetch(`/api/live/admin/incidents/${id}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ status }),
      });
      showToast('Statut d’incident mis à jour.', 'success');
      await loadOverview(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur de mise à jour.', 'error');
    }
  };

  const handleOpenAttendance = async (session: LiveSessionSummary) => {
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
      showToast(err instanceof Error ? err.message : 'Erreur présences.', 'error');
    } finally {
      setAttLoading(false);
    }
  };

  const handlePlayRecording = async (rec: LiveRecordingItem) => {
    try {
      const res = await apiFetch<{ url: string; title: string }>(
        `/api/live/recordings/${rec.id}/token`,
        { method: 'POST', requireAuth: true }
      );
      setPlayingRec({ title: res.title, url: resolveApiUrl(res.url) });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lecture impossible.', 'error');
    }
  };

  const handleDeleteRecording = async (recId: number) => {
    try {
      await apiFetch(`/api/live/recordings/${recId}`, { method: 'DELETE', requireAuth: true });
      showToast('Enregistrement supprimé.', 'success');
      setConfirmDeleteRecId(null);
      await loadOverview(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Suppression impossible.', 'error');
    }
  };

  const exportLogsCsv = () => {
    downloadCsv(
      'ludo-live-access-logs.csv',
      ['Date', 'Utilisateur', 'Rôle', 'Formation', 'Code', 'Décision', 'Motif', 'Supervision Admin', 'IP'],
      filteredLogs.map((l) => [
        l.createdAt,
        l.userEmail,
        l.roleAtAttempt,
        l.courseTitle || '',
        l.requestedCode,
        l.decision,
        l.reasonCode,
        l.isAdminSupervision ? 'Oui' : 'Non',
        l.ipAddress,
      ])
    );
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 v7-glass-card rounded-2xl animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-20 v7-glass-card rounded-2xl animate-pulse" />
          ))}
        </div>
        <div className="h-72 v7-glass-card rounded-2xl animate-pulse" />
      </div>
    );
  }

  const s = data?.stats;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#2563EB]">
            <Video className="w-4 h-4" />
            <span>LUDO LIVE CLASS · Supervision globale</span>
          </div>
          <h1 className="text-xl font-bold text-[#0B1537] mt-0.5">
            Visioconférences, salles privées &amp; contrôle d’accès
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Isolation stricte par formation, journalisation automatique et assistance LUDO AI CLASS
            GUARD. Toute entrée administrateur en salle est tracée dans le journal d’audit.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('/live/enseignant')}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-[#0B1537] bg-white border border-slate-200 hover:border-[#60A5FA] rounded-xl cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5" />
            Espace enseignant
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/live')}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-[#0B1537] bg-white border border-slate-200 hover:border-[#60A5FA] rounded-xl cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            Vue apprenant
          </button>
          <button
            type="button"
            onClick={() => loadOverview(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-[#0B1537] bg-white border border-slate-200 hover:border-[#60A5FA] rounded-xl cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
          <button
            type="button"
            onClick={() => {
              setSStart(defaultStartValue());
              setShowCreateSession(true);
            }}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] rounded-xl shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Nouvelle session
          </button>
        </div>
      </div>

      {/* Real KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
        {[
          { label: 'Salles privées', value: s?.totalRooms ?? 0, tone: 'text-[#0B1537]' },
          { label: 'En direct', value: s?.liveSessionsNow ?? 0, tone: 'text-emerald-600' },
          { label: 'Connectés', value: s?.connectedParticipantsNow ?? 0, tone: 'text-[#2563EB]' },
          { label: 'Programmées', value: s?.scheduledSessions ?? 0, tone: 'text-[#0B1537]' },
          { label: 'Attributions profs', value: s?.assignedTeachersCount ?? 0, tone: 'text-[#0B1537]' },
          { label: 'Accès refusés', value: s?.deniedAccessAttempts ?? 0, tone: 'text-amber-600' },
          {
            label: 'Incidents ouverts',
            value: s?.openIncidents ?? 0,
            tone: (s?.openIncidents ?? 0) > 0 ? 'text-red-600' : 'text-emerald-600',
          },
          { label: 'Enregistrements', value: s?.readyRecordings ?? 0, tone: 'text-[#0B1537]' },
        ].map((k) => (
          <div key={k.label} className="v7-glass-card rounded-xl px-3.5 py-3">
            <p className="text-[10px] font-medium text-[#64748B] truncate">{k.label}</p>
            <p className={`text-xl font-bold tabular-nums mt-0.5 ${k.tone}`}>{k.value}</p>
          </div>
        ))}
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-3">
        {(
          [
            { key: 'launcher', label: 'Lancer un direct', icon: <Radio className="w-3.5 h-3.5" /> },
            { key: 'sessions', label: 'Sessions & Salles', icon: <Video className="w-3.5 h-3.5" /> },
            {
              key: 'assignments',
              label: `Enseignants (${data?.assignments.length ?? 0})`,
              icon: <UserPlus className="w-3.5 h-3.5" />,
            },
            {
              key: 'invitations',
              label: `Invitations (${data?.invitations.length ?? 0})`,
              icon: <MailPlus className="w-3.5 h-3.5" />,
            },
            {
              key: 'incidents',
              label: `Incidents (${s?.openIncidents ?? 0})`,
              icon: <ShieldAlert className="w-3.5 h-3.5" />,
            },
            {
              key: 'logs',
              label: `Logs d’accès (${data?.accessLogs.length ?? 0})`,
              icon: <ShieldCheck className="w-3.5 h-3.5" />,
            },
            {
              key: 'recordings',
              label: `Enregistrements (${s?.readyRecordings ?? 0})`,
              icon: <Film className="w-3.5 h-3.5" />,
            },
            {
              key: 'architecture',
              label: 'Architecture & Coûts',
              icon: <Cpu className="w-3.5 h-3.5" />,
            },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setSubTab(t.key)}
            className={`inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold rounded-xl cursor-pointer transition-colors ${
              subTab === t.key
                ? 'bg-[#0B1537] text-white shadow-xs'
                : 'bg-white text-slate-700 border border-slate-200 hover:border-[#60A5FA]'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* 0. INTERACTIVE COURSE SEARCH, ROSTER & LAUNCH */}
      {subTab === 'launcher' && (
        <LiveCourseLauncher
          apiFetch={apiFetch}
          showToast={showToast}
          onNavigate={onNavigate}
          onSessionCreated={() => void loadOverview(true)}
          isAdmin={true}
          currentUserName="Administrateur"
          variant="admin"
        />
      )}

      {/* 1. SESSIONS & ROOMS */}
      {subTab === 'sessions' && (
        <div className="space-y-6">
          <div className="v7-glass-card rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0B1537]">Toutes les sessions programmées &amp; en direct</h2>
              <span className="text-[11px] text-[#64748B]">
                {data?.sessions.length ?? 0} session(s)
              </span>
            </div>
            {(data?.sessions.length ?? 0) === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Aucune session de visioconférence créée pour le moment.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Statut</th>
                      <th className="px-4 py-3">Session / Code</th>
                      <th className="px-4 py-3">Formation</th>
                      <th className="px-4 py-3">Enseignant</th>
                      <th className="px-4 py-3">Horaire</th>
                      <th className="px-4 py-3">Connectés</th>
                      <th className="px-4 py-3 text-right">Supervision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data!.sessions.map((sess) => (
                      <tr key={sess.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                              sess.status === 'live'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : sess.status === 'scheduled'
                                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                                  : sess.status === 'cancelled'
                                    ? 'bg-red-50 text-red-700 border-red-200'
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {sess.status === 'live' && (
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            )}
                            {sess.status === 'live'
                              ? 'En direct'
                              : sess.status === 'scheduled'
                                ? 'Programmée'
                                : sess.status === 'cancelled'
                                  ? 'Annulée'
                                  : 'Terminée'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#0B1537]">{sess.title}</div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {sess.sessionCode}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-700 max-w-[200px] truncate">
                          {sess.courseTitle}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{sess.teacherName}</td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          {formatDateTime(sess.scheduledStartAt)} ({sess.durationMinutes}m)
                        </td>
                        <td className="px-4 py-3 tabular-nums font-semibold text-[#0B1537]">
                          {sess.connectedCount} / {sess.maxParticipants}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {sess.status !== 'cancelled' && sess.status !== 'ended' && (
                              <button
                                type="button"
                                onClick={() =>
                                  onNavigate(`/live/salle/${encodeURIComponent(sess.sessionCode)}`)
                                }
                                title="L’entrée administrateur est automatiquement journalisée"
                                className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                              >
                                <Eye className="w-3 h-3" />
                                Superviser
                              </button>
                            )}
                            {sess.status === 'scheduled' && (
                              <button
                                type="button"
                                onClick={() => handleSessionAction(sess.id, 'start')}
                                className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg cursor-pointer"
                                title="Démarrer"
                              >
                                <Radio className="w-3 h-3" />
                              </button>
                            )}
                            {sess.status === 'live' && (
                              <button
                                type="button"
                                onClick={() => handleSessionAction(sess.id, 'end')}
                                className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg cursor-pointer"
                                title="Terminer la session"
                              >
                                <Square className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenAttendance(sess)}
                              className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                              title="Feuille de présence"
                            >
                              <Users className="w-3 h-3" />
                            </button>
                            {sess.status === 'scheduled' && (
                              <button
                                type="button"
                                onClick={() => handleSessionAction(sess.id, 'cancel')}
                                className="inline-flex items-center gap-1 h-7 px-2 text-[11px] text-slate-500 hover:text-red-600 bg-white border border-slate-200 rounded-lg cursor-pointer"
                                title="Annuler"
                              >
                                <XCircle className="w-3 h-3" />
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

          {/* Dedicated Private Rooms per Course */}
          <div className="v7-glass-card rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0B1537]">
                Salles virtuelles privées (1 salle isolée par formation)
              </h2>
              <span className="text-[11px] text-[#64748B]">
                {data?.rooms.length ?? 0} salle(s) provisionnée(s)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Formation / Code salle</th>
                    <th className="px-4 py-3">Moteur</th>
                    <th className="px-4 py-3">Capacité</th>
                    <th className="px-4 py-3">Enregistrement</th>
                    <th className="px-4 py-3">Sessions</th>
                    <th className="px-4 py-3 text-right">Verrouillage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.rooms || []).map((room) => (
                    <tr key={room.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#0B1537]">{room.courseTitle}</div>
                        <div className="text-[10px] font-mono text-slate-400">{room.roomCode}</div>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={room.provider}
                          onChange={(e) => handleRoomPatch(room.id, { provider: e.target.value })}
                          className="h-7 px-2 text-[11px] bg-white border border-slate-200 rounded-lg"
                        >
                          <option value="webrtc_mesh">WebRTC Natif</option>
                          <option value="livekit">
                            LiveKit SFU{data?.providerConfig.livekitConfigured ? '' : ' (secours P2P)'}
                          </option>
                        </select>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-600">
                        {room.maxParticipants} max
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() =>
                            handleRoomPatch(room.id, {
                              isRecordingAllowed: !room.isRecordingAllowed,
                            })
                          }
                          className={`h-7 px-2.5 text-[11px] font-semibold rounded-lg border cursor-pointer ${
                            room.isRecordingAllowed
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}
                        >
                          {room.isRecordingAllowed ? 'Autorisé (consent.)' : 'Désactivé'}
                        </button>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-600">
                        {room.activeSessionsCount} live / {room.totalSessionsCount} total
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            handleRoomPatch(room.id, {
                              status: room.status === 'locked' ? 'active' : 'locked',
                            })
                          }
                          className={`inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold rounded-lg border cursor-pointer ${
                            room.status === 'locked'
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {room.status === 'locked' ? (
                            <>
                              <Lock className="w-3 h-3" />
                              Verrouillée
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3 h-3" />
                              Active
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 2. TEACHER ASSIGNMENTS */}
      {subTab === 'assignments' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form
            onSubmit={handleAssignTeacher}
            className="v7-glass-card rounded-2xl p-5 space-y-3.5 h-fit"
          >
            <h2 className="text-sm font-bold text-[#0B1537]">Attribuer un enseignant à une formation</h2>
            <p className="text-[11px] text-[#64748B]">
              Un enseignant ne peut accéder ni programmer de visioconférence que pour les formations
              listées ici.
            </p>
            <div>
              <label className="block text-[11px] font-semibold text-[#0B1537] mb-1">
                Utilisateur
              </label>
              <select
                value={aUserId}
                onChange={(e) => setAUserId(Number(e.target.value))}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-xl"
              >
                {(data?.users || []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName || u.email} ({u.role})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#0B1537] mb-1">
                Formation
              </label>
              <select
                value={aCourseId}
                onChange={(e) => setACourseId(Number(e.target.value))}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-xl"
              >
                {(data?.courses || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#0B1537] mb-1">
                Intitulé du rôle
              </label>
              <input
                type="text"
                value={aRoleLabel}
                onChange={(e) => setARoleLabel(e.target.value)}
                className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#0B1537] mb-1">
                Notes internes (optionnel)
              </label>
              <input
                type="text"
                value={aNotes}
                onChange={(e) => setANotes(e.target.value)}
                placeholder="Ex. Cohorte Q4 2026"
                className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-xl"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={aPromote}
                onChange={(e) => setAPromote(e.target.checked)}
              />
              Promouvoir automatiquement au rôle <span className="font-mono">instructor</span>
            </label>
            <button
              type="submit"
              disabled={assignBusy}
              className="w-full h-9 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer disabled:opacity-50"
            >
              {assignBusy ? 'Attribution...' : 'Attribuer la formation'}
            </button>
          </form>

          <div className="lg:col-span-2 v7-glass-card rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-sm font-bold text-[#0B1537]">Attributions actives</h2>
            </div>
            {(data?.assignments.length ?? 0) === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Aucune attribution enseignant active.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Enseignant</th>
                      <th className="px-4 py-3">Formation</th>
                      <th className="px-4 py-3">Rôle</th>
                      <th className="px-4 py-3">Depuis</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data!.assignments.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#0B1537]">{a.teacherName}</div>
                          <div className="text-[11px] text-slate-400">
                            {a.teacherEmail} · <span className="font-mono">{a.teacherRole}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{a.courseTitle}</td>
                        <td className="px-4 py-3 text-slate-600">{a.roleLabel}</td>
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                          {formatDateTime(a.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveAssignment(a.id)}
                            className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Retirer
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. EXCEPTIONAL INVITATIONS */}
      {subTab === 'invitations' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form
            onSubmit={handleCreateInvitation}
            className="v7-glass-card rounded-2xl p-5 space-y-3.5 h-fit"
          >
            <h2 className="text-sm font-bold text-[#0B1537]">Accès exceptionnel temporaire</h2>
            <p className="text-[11px] text-[#64748B]">
              Permet d’inviter ponctuellement un intervenant ou un auditeur sur une formation ou une
              session précise, avec expiration automatique et journalisation.
            </p>
            <div>
              <label className="block text-[11px] font-semibold text-[#0B1537] mb-1">
                Adresse e-mail du compte *
              </label>
              <input
                type="email"
                required
                value={iEmail}
                onChange={(e) => setIEmail(e.target.value)}
                placeholder="invite@exemple.com"
                className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#0B1537] mb-1">
                Formation *
              </label>
              <select
                value={iCourseId}
                onChange={(e) => {
                  setICourseId(Number(e.target.value));
                  setISessionId('');
                }}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-xl"
              >
                {(data?.courses || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#0B1537] mb-1">
                Session ciblée (optionnel)
              </label>
              <select
                value={iSessionId}
                onChange={(e) => setISessionId(e.target.value ? Number(e.target.value) : '')}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-xl"
              >
                <option value="">Toutes les sessions de la formation</option>
                {sessionsForInviteCourse.map((sess) => (
                  <option key={sess.id} value={sess.id}>
                    {sess.title} ({sess.sessionCode})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#0B1537] mb-1">Rôle</label>
                <select
                  value={iRole}
                  onChange={(e) => setIRole(e.target.value as typeof iRole)}
                  className="w-full h-9 px-2 text-xs bg-white border border-slate-200 rounded-xl"
                >
                  <option value="guest">Invité</option>
                  <option value="student">Apprenant</option>
                  <option value="instructor">Co-formateur</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#0B1537] mb-1">
                  Validité (heures)
                </label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={iHours}
                  onChange={(e) => setIHours(Number(e.target.value))}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-xl"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#0B1537] mb-1">
                Motif obligatoire *
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={400}
                value={iReason}
                onChange={(e) => setIReason(e.target.value)}
                placeholder="Ex. Expert invité pour l’atelier pratique"
                className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-xl"
              />
            </div>
            <button
              type="submit"
              disabled={inviteBusy}
              className="w-full h-9 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer disabled:opacity-50"
            >
              {inviteBusy ? 'Création...' : 'Créer l’invitation'}
            </button>
          </form>

          <div className="lg:col-span-2 v7-glass-card rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-sm font-bold text-[#0B1537]">Invitations émises</h2>
            </div>
            {(data?.invitations.length ?? 0) === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Aucune invitation exceptionnelle émise.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Invité</th>
                      <th className="px-4 py-3">Formation</th>
                      <th className="px-4 py-3">Motif</th>
                      <th className="px-4 py-3">Expire le</th>
                      <th className="px-4 py-3 text-right">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data!.invitations.map((inv) => {
                      const expired = new Date(inv.expiresAt).getTime() < Date.now();
                      return (
                        <tr key={inv.id}>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#0B1537]">{inv.invitedEmail}</div>
                            <div className="text-[10px] font-mono text-slate-400">
                              {inv.inviteCode} · {inv.roleGranted}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            <div>{inv.courseTitle}</div>
                            {inv.sessionTitle && (
                              <div className="text-[10px] text-slate-400">{inv.sessionTitle}</div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600 max-w-[180px] truncate">
                            {inv.reason}
                          </td>
                          <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                            {formatDateTime(inv.expiresAt)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {inv.isRevoked ? (
                              <span className="text-[11px] font-medium text-red-600">Révoquée</span>
                            ) : expired ? (
                              <span className="text-[11px] text-slate-400">Expirée</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleRevokeInvitation(inv.id)}
                                className="h-7 px-2.5 text-[11px] font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                              >
                                Révoquer
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. INCIDENTS */}
      {subTab === 'incidents' && (
        <div className="v7-glass-card rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#0B1537]">
              Incidents de modération &amp; anomalies LUDO AI CLASS GUARD
            </h2>
            <select
              value={incidentFilter}
              onChange={(e) => setIncidentFilter(e.target.value as typeof incidentFilter)}
              className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">Tous</option>
              <option value="open">Ouverts</option>
              <option value="reviewed">Examinés</option>
              <option value="resolved">Résolus</option>
            </select>
          </div>
          {filteredIncidents.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
              <CheckCircle2 className="w-7 h-7 text-emerald-500" />
              Aucun incident pour ce filtre.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Gravité</th>
                    <th className="px-4 py-3">Cible / Acteur</th>
                    <th className="px-4 py-3">Motif</th>
                    <th className="px-4 py-3 text-right">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredIncidents.map((inc) => (
                    <tr key={inc.id} className="hover:bg-slate-50/60">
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
                      <td className="px-4 py-3 text-slate-600">
                        <div className="font-medium text-[#0B1537]">
                          {inc.targetUserEmail || '—'}
                        </div>
                        <div className="text-[10px] text-slate-400">Par : {inc.actorUserEmail}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 max-w-xs">
                        <div>{inc.reason}</div>
                        {inc.details && (
                          <div className="text-[10px] text-slate-400 truncate">{inc.details}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <select
                          value={inc.status}
                          onChange={(e) =>
                            handleIncidentStatus(
                              inc.id,
                              e.target.value as 'open' | 'reviewed' | 'resolved'
                            )
                          }
                          className="h-7 px-2 text-[11px] bg-white border border-slate-200 rounded-lg"
                        >
                          <option value="open">Ouvert</option>
                          <option value="reviewed">Examiné</option>
                          <option value="resolved">Résolu</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 5. ACCESS LOGS */}
      {subTab === 'logs' && (
        <div className="v7-glass-card rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#0B1537]">
              Journal d’audit des accès aux salles (autorisés &amp; refusés)
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Email, motif, IP..."
                  className="h-8 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <select
                value={logDecisionFilter}
                onChange={(e) => setLogDecisionFilter(e.target.value as typeof logDecisionFilter)}
                className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">Toutes décisions</option>
                <option value="granted">Autorisés</option>
                <option value="denied">Refusés</option>
                <option value="admin">Supervision Admin</option>
              </select>
              <button
                type="button"
                onClick={exportLogsCsv}
                className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-[#0B1537] bg-white border border-slate-200 hover:border-[#60A5FA] rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
            </div>
          </div>
          {filteredLogs.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">Aucune entrée trouvée.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Utilisateur</th>
                    <th className="px-4 py-2.5">Formation / Code</th>
                    <th className="px-4 py-2.5">Décision</th>
                    <th className="px-4 py-2.5">Code motif</th>
                    <th className="px-4 py-2.5">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                        {formatDateTime(l.createdAt)}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-[#0B1537]">{l.userEmail}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {l.roleAtAttempt}
                          {l.isAdminSupervision ? ' · supervision' : ''}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">
                        <div>{l.courseTitle || '—'}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {l.requestedCode}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                            l.decision === 'granted'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {l.decision === 'granted' ? 'Autorisé' : 'Refusé'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[10px] text-slate-600">
                        {l.reasonCode}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[10px] text-slate-400">
                        {l.ipAddress || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 6. RECORDINGS */}
      {subTab === 'recordings' && (
        <div className="v7-glass-card rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h2 className="text-sm font-bold text-[#0B1537]">
              Enregistrements privés (accès vérifié par jeton temporaire signé)
            </h2>
          </div>
          {(data?.recordings.length ?? 0) === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">Aucun enregistrement.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Titre</th>
                    <th className="px-4 py-3">Formation</th>
                    <th className="px-4 py-3">Statut</th>
                    <th className="px-4 py-3">Durée / Taille</th>
                    <th className="px-4 py-3">Conservation</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data!.recordings.map((rec) => (
                    <tr key={rec.id}>
                      <td className="px-4 py-3 font-semibold text-[#0B1537]">{rec.title}</td>
                      <td className="px-4 py-3 text-slate-600">{rec.courseTitle}</td>
                      <td className="px-4 py-3 capitalize text-slate-600">{rec.status}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-600">
                        {formatDurationSec(rec.durationSeconds)} · {formatBytes(rec.sizeBytes)}
                      </td>
                      <td className="px-4 py-3 text-slate-500">{rec.retentionDays} j</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {rec.status === 'ready' && (
                            <button
                              type="button"
                              onClick={() => handlePlayRecording(rec)}
                              className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold text-white bg-[#2563EB] rounded-lg cursor-pointer"
                            >
                              <Play className="w-3 h-3" />
                              Lire
                            </button>
                          )}
                          {rec.status !== 'deleted' &&
                            (confirmDeleteRecId === rec.id ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRecording(rec.id)}
                                  className="h-7 px-2 text-[11px] font-semibold text-white bg-red-600 rounded-lg cursor-pointer"
                                >
                                  Confirmer
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteRecId(null)}
                                  className="h-7 px-2 text-[11px] bg-slate-100 rounded-lg cursor-pointer"
                                >
                                  Non
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteRecId(rec.id)}
                                className="h-7 px-2 text-red-600 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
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

      {/* 7. ARCHITECTURE & COSTS */}
      {subTab === 'architecture' && data?.providerConfig && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="v7-glass-card rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#64748B]">Moteur actif par défaut</p>
              <p className="text-base font-bold text-[#0B1537] mt-1">
                {data.providerConfig.activeDefaultProvider === 'livekit'
                  ? 'LiveKit SFU (Production)'
                  : 'WebRTC Natif (P2P chiffré)'}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Signalisation WebSocket avec bascule SSE automatique sur le port serveur.
              </p>
            </div>
            <div className="v7-glass-card rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#64748B]">Variables d’environnement LiveKit</p>
              <p className="text-base font-bold mt-1 flex items-center gap-1.5">
                {data.providerConfig.livekitConfigured ? (
                  <span className="text-emerald-600">
                    Connecté ({data.providerConfig.livekitUrlHost})
                  </span>
                ) : (
                  <span className="text-slate-600">Mode prêt (non renseignées)</span>
                )}
              </p>
              <p className="text-[11px] text-slate-500 mt-1 font-mono">
                LIVEKIT_URL · LIVEKIT_API_KEY · LIVEKIT_API_SECRET
              </p>
            </div>
            <div className="v7-glass-card rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#64748B]">Sécurité jetons &amp; TURN</p>
              <p className="text-xs text-[#0B1537] mt-1.5 space-y-1">
                <span className="block">
                  Secret dédié (<span className="font-mono">LIVE_TOKEN_SECRET</span>) :{' '}
                  <strong>
                    {data.providerConfig.liveTokenSecretConfigured ? 'Défini' : 'Dérivé serveur'}
                  </strong>
                </span>
                <span className="block">
                  Relais ICE/TURN (<span className="font-mono">WEBRTC_ICE_SERVERS_JSON</span>) :{' '}
                  <strong>
                    {data.providerConfig.customTurnConfigured ? 'Personnalisé' : 'STUN standard'}
                  </strong>
                </span>
              </p>
            </div>
          </div>

          <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 text-xs text-[#0B1537] flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
            <p>
              Pour des raisons de sécurité, les clés et secrets de visioconférence ne sont jamais
              saisis dans le navigateur : configurez-les uniquement côté serveur via les variables
              d’environnement listées dans <span className="font-mono">.env.example</span>.
            </p>
          </div>

          <div className="v7-glass-card rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-sm font-bold text-[#0B1537]">
                Comparatif technique &amp; économique des moteurs temps réel
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Solution</th>
                    <th className="px-4 py-3">Statut</th>
                    <th className="px-4 py-3">Coût</th>
                    <th className="px-4 py-3">Capacité</th>
                    <th className="px-4 py-3">Qualité &amp; Mobile</th>
                    <th className="px-4 py-3">Sécurité</th>
                    <th className="px-4 py-3">Enregistrement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.providerConfig.comparison.map((row) => (
                    <tr key={row.solution} className="align-top">
                      <td className="px-4 py-3 font-semibold text-[#0B1537]">{row.solution}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                            row.status === 'Actif'
                              ? 'bg-emerald-50 text-emerald-700'
                              : row.status.startsWith('Prêt')
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{row.cost}</td>
                      <td className="px-4 py-3 text-slate-600">{row.capacity}</td>
                      <td className="px-4 py-3 text-slate-600">
                        <div>{row.quality}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">{row.mobile}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{row.security}</td>
                      <td className="px-4 py-3 text-slate-600">{row.recording}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* CREATE SESSION MODAL */}
      {showCreateSession && (
        <div className="fixed inset-0 z-50 bg-[#070D1F]/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h2 className="text-sm font-bold text-[#0B1537]">Programmer une session (Admin)</h2>
              <button
                type="button"
                onClick={() => setShowCreateSession(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateSession} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-[#0B1537] mb-1">Formation *</label>
                <select
                  required
                  value={sCourseId}
                  onChange={(e) => setSCourseId(Number(e.target.value))}
                  className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-xl"
                >
                  {(data?.courses || []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#0B1537] mb-1">
                  Enseignant animateur (optionnel, par défaut vous)
                </label>
                <select
                  value={sTeacherId}
                  onChange={(e) => setSTeacherId(e.target.value ? Number(e.target.value) : '')}
                  className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-xl"
                >
                  <option value="">Moi-même (Administrateur)</option>
                  {(data?.users || [])
                    .filter((u) => u.role === 'instructor' || u.role === 'admin')
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName || u.email} ({u.role})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#0B1537] mb-1">Titre *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={sTitle}
                  onChange={(e) => setSTitle(e.target.value)}
                  placeholder="Ex. Session inaugurale en direct"
                  className="w-full h-9 px-3 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#0B1537] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={sDesc}
                  onChange={(e) => setSDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#0B1537] mb-1">Date &amp; heure *</label>
                  <input
                    type="datetime-local"
                    required
                    value={sStart}
                    onChange={(e) => setSStart(e.target.value)}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0B1537] mb-1">Durée (min)</label>
                  <input
                    type="number"
                    min={15}
                    max={480}
                    value={sDuration}
                    onChange={(e) => setSDuration(Number(e.target.value))}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0B1537] mb-1">Entrée anticipée</label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={sEarlyJoin}
                    onChange={(e) => setSEarlyJoin(Number(e.target.value))}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0B1537] mb-1">Max participants</label>
                  <input
                    type="number"
                    min={2}
                    max={500}
                    value={sMaxPart}
                    onChange={(e) => setSMaxPart(Number(e.target.value))}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateSession(false)}
                  className="h-9 px-4 font-semibold text-slate-600 bg-slate-100 rounded-xl cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={creatingSession}
                  className="h-9 px-4 font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {creatingSession ? 'Création...' : 'Créer la session'}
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
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#0B1537]">Présences — {attSession.title}</h2>
                <p className="text-[11px] text-slate-500">{attSession.sessionCode}</p>
              </div>
              <button
                type="button"
                onClick={() => setAttSession(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-5">
              {attLoading ? (
                <div className="h-28 bg-slate-100 rounded-xl animate-pulse" />
              ) : attRows.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  Aucune présence enregistrée.
                </p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-3 py-2">Participant</th>
                      <th className="px-3 py-2">Rôle</th>
                      <th className="px-3 py-2">Entrée</th>
                      <th className="px-3 py-2">Sortie</th>
                      <th className="px-3 py-2">Durée</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attRows.map((r) => (
                      <tr key={r.id}>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-[#0B1537]">{r.fullName}</div>
                          <div className="text-[10px] text-slate-400">{r.email}</div>
                        </td>
                        <td className="px-3 py-2 capitalize">{r.roomRole}</td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {formatDateTime(r.joinedAt)}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {r.leftAt ? formatDateTime(r.leftAt) : 'En cours'}
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {formatDurationSec(r.durationSeconds)}
                        </td>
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
            <div className="flex items-center justify-between px-5 py-3 border-b border-white/10 text-white">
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
