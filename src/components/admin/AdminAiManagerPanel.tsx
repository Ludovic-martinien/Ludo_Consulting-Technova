import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Bell,
  Bot,
  Brain,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Clock,
  Coins,
  Download,
  FileText,
  GraduationCap,
  HelpCircle,
  History,
  Info,
  LayoutDashboard,
  Loader2,
  Lock,
  MessageSquare,
  Pause,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Send,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  X,
  XCircle,
} from 'lucide-react';
import { formatDateTime, formatXaf } from '../../lib/format';
import { SafeMarkdown } from '../SafeMarkdown';
import {
  AiAuditTab,
  AiMemoryTab,
  AiNotificationsTab,
  AiSchedulesTab,
  AiSettingsTab,
  AiUsageTab,
  SEVERITY_META,
  type ApiFetchFn,
  type ShowToastFn,
} from './AdminAiManagerOpsTabs';
import type {
  AiAgentCode,
  AiAgentPermissionRecord,
  AiAgentRecord,
  AiAgentStatus,
  AiApprovalRecord,
  AiAuditLogRecord,
  AiAutonomyLevel,
  AiDashboardOverviewResponse,
  AiMemoryRecord,
  AiMissionPriority,
  AiMissionRecord,
  AiMissionStatus,
  AiNotificationRecord,
  AiProvider,
  AiScheduleRecord,
  AiSystemSettingsRecord,
  AiThinkingLevel,
  AiUsageSummaryResponse,
} from '../../types/aiManager';

type AiManagerTabKey =
  | 'dashboard'
  | 'agents'
  | 'missions'
  | 'approvals'
  | 'schedules'
  | 'memory'
  | 'notifications'
  | 'audit'
  | 'settings'
  | 'usage';

interface AdminAiManagerPanelProps {
  apiFetch: ApiFetchFn;
  showToast: ShowToastFn;
  onBadgesChange?: (counts: { pendingApprovals: number; unreadAlerts: number }) => void;
}

const AUTONOMY_META: Record<AiAutonomyLevel, { short: string; label: string; desc: string }> = {
  1: {
    short: 'Niv. 1 · Assistance',
    label: 'Niveau 1 — Assistance',
    desc: 'Analyse et prépare uniquement des brouillons.',
  },
  2: {
    short: 'Niv. 2 · Supervisée',
    label: 'Niveau 2 — Exécution supervisée',
    desc: 'Propose des actions soumises à validation humaine.',
  },
  3: {
    short: 'Niv. 3 · Contrôlée',
    label: 'Niveau 3 — Autonomie contrôlée',
    desc: 'Exécute les tâches sûres autorisées ; actions critiques bloquées.',
  },
};

const MISSION_STATUS_META: Record<AiMissionStatus, { label: string; chip: string }> = {
  pending: { label: 'En attente', chip: 'bg-slate-100 text-slate-700 border-slate-200' },
  running: { label: 'En cours', chip: 'bg-blue-50 text-[#1D4ED8] border-blue-200' },
  completed: { label: 'Terminée', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  awaiting_approval: {
    label: 'À valider',
    chip: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  failed: { label: 'Échouée', chip: 'bg-red-50 text-red-700 border-red-200' },
  cancelled: { label: 'Annulée', chip: 'bg-slate-100 text-slate-500 border-slate-200' },
};

const APPROVAL_STATUS_META: Record<string, { label: string; chip: string }> = {
  pending: { label: 'En attente', chip: 'bg-amber-50 text-amber-800 border-amber-200' },
  approved: { label: 'Approuvée', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  executed: { label: 'Exécutée', chip: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
  rejected: { label: 'Refusée', chip: 'bg-red-50 text-red-700 border-red-200' },
  clarification_requested: {
    label: 'Précisions demandées',
    chip: 'bg-blue-50 text-[#1D4ED8] border-blue-200',
  },
};

const QUICK_MISSION_TEMPLATES: Array<{
  label: string;
  agent: AiAgentCode | 'auto';
  prompt: string;
}> = [
  {
    label: 'Rapport de la journée',
    agent: 'admin',
    prompt:
      'Prépare le rapport quotidien complet structuré dans les 7 sections officielles de LUDO_CONSULTING (inscriptions, paiements, devis, messages, alertes, priorités, actions recommandées).',
  },
  {
    label: 'Analyser les devis',
    agent: 'business',
    prompt:
      'Analyse les nouvelles demandes de devis LUDO TECH, classe les prospects par priorité et prépare une proposition à valider pour les demandes récentes.',
  },
  {
    label: 'Inscriptions incomplètes',
    agent: 'admin',
    prompt:
      'Vérifie toutes les inscriptions en attente ou incomplètes et propose un plan de relance bienveillant.',
  },
  {
    label: 'Réponse dernier client',
    agent: 'client',
    prompt:
      'Consulte les derniers messages de contact non lus et prépare un brouillon de réponse clair et professionnel à valider avant envoi.',
  },
  {
    label: 'Paiements à vérifier',
    agent: 'admin',
    prompt:
      'Identifie les paiements en attente ou avec justificatif soumis à vérifier manuellement, sans jamais valider ni modifier de statut financier.',
  },
  {
    label: 'Bilan LUDO ACADEMY',
    agent: 'admin',
    prompt:
      'Fais le bilan de LUDO ACADEMY : formations publiées, inscriptions actives, taux de progression et axes d’amélioration prioritaires.',
  },
];

function agentIcon(code: AiAgentCode, className = 'w-5 h-5') {
  switch (code) {
    case 'admin':
      return <ShieldCheck className={className} />;
    case 'client':
      return <MessageSquare className={className} />;
    case 'academy':
      return <GraduationCap className={className} />;
    case 'business':
      return <Briefcase className={className} />;
    case 'guardian':
      return <ShieldAlert className={className} />;
    default:
      return <Bot className={className} />;
  }
}

function agentAccentRing(code: AiAgentCode): string {
  switch (code) {
    case 'admin':
      return 'bg-[#0B1537] text-white';
    case 'client':
      return 'bg-[#2563EB] text-white';
    case 'academy':
      return 'bg-[#0284C7] text-white';
    case 'business':
      return 'bg-[#102A56] text-amber-300';
    case 'guardian':
      return 'bg-[#DC2626] text-white';
    default:
      return 'bg-[#2563EB] text-white';
  }
}

function downloadMarkdown(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function AdminAiManagerPanel({
  apiFetch,
  showToast,
  onBadgesChange,
}: AdminAiManagerPanelProps) {
  const [tab, setTab] = useState<AiManagerTabKey>('dashboard');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [overview, setOverview] = useState<AiDashboardOverviewResponse | null>(null);
  const [missions, setMissions] = useState<AiMissionRecord[]>([]);
  const [approvals, setApprovals] = useState<AiApprovalRecord[]>([]);
  const [schedules, setSchedules] = useState<AiScheduleRecord[]>([]);
  const [memories, setMemories] = useState<AiMemoryRecord[]>([]);
  const [notifications, setNotifications] = useState<AiNotificationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AiAuditLogRecord[]>([]);
  const [settings, setSettings] = useState<AiSystemSettingsRecord | null>(null);
  const [usage, setUsage] = useState<AiUsageSummaryResponse | null>(null);
  const [usageDays, setUsageDays] = useState<7 | 14 | 30 | 90>(30);
  const [usageLoading, setUsageLoading] = useState(false);

  // Header quick action states
  const [togglingKill, setTogglingKill] = useState(false);
  const [runningScan, setRunningScan] = useState(false);
  const [runningDaily, setRunningDaily] = useState(false);

  // Tab 2: Agent config drawer
  const [selectedAgentId, setSelectedAgentId] = useState<number | null>(null);
  const [agentBusyId, setAgentBusyId] = useState<number | null>(null);
  const [permBusyId, setPermBusyId] = useState<number | null>(null);
  const [agentForm, setAgentForm] = useState<{
    status: AiAgentStatus;
    autonomyLevel: AiAutonomyLevel;
    provider: AiProvider;
    model: string;
    thinkingLevel: AiThinkingLevel;
    maxDailyMissions: number;
    maxDailyTokens: number;
    maxStepsPerMission: number;
    systemPromptExtra: string;
  } | null>(null);

  // Tab 3: Mission composer & inspector
  const [missionPrompt, setMissionPrompt] = useState('');
  const [missionAgent, setMissionAgent] = useState<AiAgentCode | 'auto'>('auto');
  const [missionPriority, setMissionPriority] = useState<AiMissionPriority>('normal');
  const [routeHint, setRouteHint] = useState<{
    agentCode: AiAgentCode;
    reason?: string;
    confidence?: string;
  } | null>(null);
  const [submittingMission, setSubmittingMission] = useState(false);
  const [missionStatusFilter, setMissionStatusFilter] = useState<'all' | AiMissionStatus>('all');
  const [missionAgentFilter, setMissionAgentFilter] = useState<'all' | AiAgentCode>('all');
  const [inspectedMission, setInspectedMission] = useState<AiMissionRecord | null>(null);
  const [loadingMissionDetail, setLoadingMissionDetail] = useState(false);

  // Tab 4: Approvals
  const [approvalFilter, setApprovalFilter] = useState<'pending' | 'history'>('pending');
  const [approvalNotes, setApprovalNotes] = useState<Record<number, string>>({});
  const [approvalClarif, setApprovalClarif] = useState<Record<number, string>>({});
  const [editingPayloadId, setEditingPayloadId] = useState<number | null>(null);
  const [payloadDraftText, setPayloadDraftText] = useState('');
  const [reviewingId, setReviewingId] = useState<number | null>(null);

  const loadOverview = useCallback(async () => {
    const data = await apiFetch<AiDashboardOverviewResponse>('/api/admin/ai-manager/overview', {
      requireAuth: true,
    });
    setOverview(data);
    onBadgesChange?.({
      pendingApprovals: data.kpis.pendingApprovals,
      unreadAlerts: data.kpis.unreadNotifications,
    });
    return data;
  }, [apiFetch, onBadgesChange]);

  const loadTabData = useCallback(
    async (target: AiManagerTabKey) => {
      if (target === 'missions') {
        const rows = await apiFetch<AiMissionRecord[]>('/api/admin/ai-manager/missions', {
          requireAuth: true,
        });
        setMissions(rows);
      } else if (target === 'approvals') {
        const rows = await apiFetch<AiApprovalRecord[]>('/api/admin/ai-manager/approvals', {
          requireAuth: true,
        });
        setApprovals(rows);
      } else if (target === 'schedules') {
        const rows = await apiFetch<AiScheduleRecord[]>('/api/admin/ai-manager/schedules', {
          requireAuth: true,
        });
        setSchedules(rows);
      } else if (target === 'memory') {
        const rows = await apiFetch<AiMemoryRecord[]>('/api/admin/ai-manager/memory', {
          requireAuth: true,
        });
        setMemories(rows);
      } else if (target === 'notifications') {
        const rows = await apiFetch<AiNotificationRecord[]>(
          '/api/admin/ai-manager/notifications',
          { requireAuth: true }
        );
        setNotifications(rows);
      } else if (target === 'audit') {
        const rows = await apiFetch<AiAuditLogRecord[]>('/api/admin/ai-manager/audit-logs', {
          requireAuth: true,
        });
        setAuditLogs(rows);
      } else if (target === 'settings') {
        const s = await apiFetch<AiSystemSettingsRecord>('/api/admin/ai-manager/settings', {
          requireAuth: true,
        });
        setSettings(s);
      } else if (target === 'usage') {
        setUsageLoading(true);
        try {
          const u = await apiFetch<AiUsageSummaryResponse>(
            `/api/admin/ai-manager/usage?days=${usageDays}`,
            { requireAuth: true }
          );
          setUsage(u);
        } finally {
          setUsageLoading(false);
        }
      }
    },
    [apiFetch, usageDays]
  );

  const refreshAll = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        await loadOverview();
        if (tab !== 'dashboard' && tab !== 'agents') {
          await loadTabData(tab);
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Erreur de chargement LUDO AI MANAGER.',
          'error'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [loadOverview, loadTabData, showToast, tab]
  );

  useEffect(() => {
    void refreshAll(true);
  }, [tab, usageDays]); // eslint-disable-line react-hooks/exhaustive-deps

  // Debounced auto-route preview when typing in mission bar
  useEffect(() => {
    if (tab !== 'missions' || missionAgent !== 'auto' || missionPrompt.trim().length < 6) {
      setRouteHint(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiFetch<{
          agentCode: AiAgentCode;
          reason?: string;
          confidence?: string;
        }>('/api/admin/ai-manager/missions/route-preview', {
          method: 'POST',
          requireAuth: true,
          body: JSON.stringify({ prompt: missionPrompt.trim() }),
        });
        setRouteHint(res);
      } catch {
        setRouteHint(null);
      }
    }, 320);
    return () => window.clearTimeout(timer);
  }, [apiFetch, missionAgent, missionPrompt, tab]);

  const openMissionInspector = useCallback(
    async (missionId: number) => {
      setLoadingMissionDetail(true);
      try {
        const detail = await apiFetch<AiMissionRecord>(
          `/api/admin/ai-manager/missions/${missionId}`,
          { requireAuth: true }
        );
        setInspectedMission(detail);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Mission introuvable.', 'error');
      } finally {
        setLoadingMissionDetail(false);
      }
    },
    [apiFetch, showToast]
  );

  const toggleGlobalKillSwitch = async () => {
    if (!overview) return;
    setTogglingKill(true);
    try {
      const next = !overview.system.globalEnabled;
      await apiFetch('/api/admin/ai-manager/settings', {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ globalEnabled: next }),
      });
      showToast(
        next
          ? 'LUDO AI MANAGER activé.'
          : 'Kill-switch déclenché : tous les agents IA sont suspendus.',
        next ? 'success' : 'info'
      );
      await refreshAll(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur kill-switch.', 'error');
    } finally {
      setTogglingKill(false);
    }
  };

  const runGuardianScan = async () => {
    setRunningScan(true);
    try {
      const res = await apiFetch<{
        findings: unknown[];
        emittedNotifications: number;
      }>('/api/admin/ai-manager/guardian/scan', {
        method: 'POST',
        requireAuth: true,
      });
      showToast(
        `Scan Guardian terminé : ${res.findings.length} signal(aux), ${res.emittedNotifications} nouvelle(s) alerte(s).`,
        res.findings.length > 0 ? 'info' : 'success'
      );
      await refreshAll(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Échec du scan Guardian.', 'error');
    } finally {
      setRunningScan(false);
    }
  };

  const runDailyReportNow = async () => {
    setRunningDaily(true);
    try {
      const created = await apiFetch<AiMissionRecord>('/api/admin/ai-manager/missions', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          title: 'Rapport quotidien LUDO_CONSULTING',
          prompt: QUICK_MISSION_TEMPLATES[0].prompt,
          agentCode: 'admin',
          priority: 'high',
          executeImmediately: true,
        }),
      });
      showToast(`Rapport ${created.referenceCode} généré.`, 'success');
      setInspectedMission(created);
      await refreshAll(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur de génération.', 'error');
    } finally {
      setRunningDaily(false);
    }
  };

  const quickUpdateAgent = async (
    agent: AiAgentRecord,
    patch: Partial<{ status: AiAgentStatus; autonomyLevel: AiAutonomyLevel }>
  ) => {
    setAgentBusyId(agent.id);
    try {
      await apiFetch(`/api/admin/ai-manager/agents/${agent.id}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify(patch),
      });
      showToast(`${agent.name} mis à jour.`, 'success');
      await loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Mise à jour impossible.', 'error');
    } finally {
      setAgentBusyId(null);
    }
  };

  const selectedAgent = useMemo(
    () => overview?.agents.find((a) => a.id === selectedAgentId) || null,
    [overview, selectedAgentId]
  );

  const openAgentDrawer = (agent: AiAgentRecord) => {
    setSelectedAgentId(agent.id);
    setAgentForm({
      status: agent.status,
      autonomyLevel: agent.autonomyLevel,
      provider: agent.provider,
      model: agent.model,
      thinkingLevel: agent.thinkingLevel,
      maxDailyMissions: agent.maxDailyMissions,
      maxDailyTokens: agent.maxDailyTokens,
      maxStepsPerMission: agent.maxStepsPerMission,
      systemPromptExtra: agent.systemPromptExtra || '',
    });
  };

  const saveAgentConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAgent || !agentForm) return;
    setAgentBusyId(selectedAgent.id);
    try {
      await apiFetch(`/api/admin/ai-manager/agents/${selectedAgent.id}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({
          ...agentForm,
          maxDailyMissions: Number(agentForm.maxDailyMissions),
          maxDailyTokens: Number(agentForm.maxDailyTokens),
          maxStepsPerMission: Number(agentForm.maxStepsPerMission),
        }),
      });
      showToast(`Configuration de ${selectedAgent.name} enregistrée.`, 'success');
      await loadOverview();
      setSelectedAgentId(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur d’enregistrement.', 'error');
    } finally {
      setAgentBusyId(null);
    }
  };

  const togglePermission = async (
    perm: AiAgentPermissionRecord,
    field: 'isAllowed' | 'requiresApproval'
  ) => {
    if (perm.isHardLocked) {
      showToast('Permission verrouillée pour des raisons de sécurité financière/système.', 'error');
      return;
    }
    setPermBusyId(perm.id);
    try {
      await apiFetch(`/api/admin/ai-manager/permissions/${perm.id}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ [field]: !perm[field] }),
      });
      await loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action refusée.', 'error');
    } finally {
      setPermBusyId(null);
    }
  };

  const submitMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (missionPrompt.trim().length < 4) return;
    setSubmittingMission(true);
    try {
      const created = await apiFetch<AiMissionRecord>('/api/admin/ai-manager/missions', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          prompt: missionPrompt.trim(),
          agentCode: missionAgent,
          priority: missionPriority,
          executeImmediately: true,
        }),
      });
      showToast(
        created.status === 'failed'
          ? `Mission ${created.referenceCode} échouée : ${created.errorMessage || 'voir détails'}`
          : created.status === 'awaiting_approval'
            ? `Mission ${created.referenceCode} en attente de votre validation.`
            : `Mission ${created.referenceCode} exécutée par ${created.agentName || 'l’agent'}.`,
        created.status === 'failed' ? 'error' : 'success'
      );
      setMissionPrompt('');
      setRouteHint(null);
      setInspectedMission(created);
      await Promise.all([loadOverview(), loadTabData('missions')]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Impossible de lancer la mission.', 'error');
    } finally {
      setSubmittingMission(false);
    }
  };

  const rerunMission = async (id: number) => {
    setLoadingMissionDetail(true);
    try {
      const updated = await apiFetch<AiMissionRecord>(`/api/admin/ai-manager/missions/${id}/run`, {
        method: 'POST',
        requireAuth: true,
      });
      setInspectedMission(updated);
      showToast(`Mission ${updated.referenceCode} relancée.`, 'success');
      await Promise.all([loadOverview(), loadTabData('missions')]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Échec de relance.', 'error');
    } finally {
      setLoadingMissionDetail(false);
    }
  };

  const cancelMission = async (id: number) => {
    try {
      await apiFetch(`/api/admin/ai-manager/missions/${id}/cancel`, {
        method: 'POST',
        requireAuth: true,
      });
      showToast('Mission annulée.', 'info');
      setInspectedMission(null);
      await Promise.all([loadOverview(), loadTabData('missions')]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Annulation impossible.', 'error');
    }
  };

  const handleReviewApproval = async (
    ap: AiApprovalRecord,
    decision: 'approve' | 'reject' | 'modify_and_approve' | 'request_clarification'
  ) => {
    let editedPayload: Record<string, unknown> | undefined;
    if (decision === 'modify_and_approve') {
      try {
        const parsed = JSON.parse(payloadDraftText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          showToast('Le payload modifié doit être un objet JSON valide.', 'error');
          return;
        }
        editedPayload = parsed as Record<string, unknown>;
      } catch {
        showToast('JSON invalide dans le payload modifié.', 'error');
        return;
      }
    }
    if (decision === 'request_clarification' && !(approvalClarif[ap.id] || '').trim()) {
      showToast('Indiquez la précision souhaitée avant d’envoyer.', 'error');
      return;
    }

    setReviewingId(ap.id);
    try {
      await apiFetch(`/api/admin/ai-manager/approvals/${ap.id}/review`, {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          decision,
          adminNote: approvalNotes[ap.id] || '',
          clarificationQuestion: approvalClarif[ap.id] || '',
          ...(editedPayload ? { editedPayload } : {}),
        }),
      });
      showToast(
        decision === 'approve' || decision === 'modify_and_approve'
          ? `Action ${ap.referenceCode} validée.`
          : decision === 'reject'
            ? `Action ${ap.referenceCode} refusée.`
            : `Demande de précision enregistrée pour ${ap.referenceCode}.`,
        decision === 'reject' ? 'info' : 'success'
      );
      setEditingPayloadId(null);
      await Promise.all([loadOverview(), loadTabData('approvals')]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur lors de la décision.', 'error');
    } finally {
      setReviewingId(null);
    }
  };

  const filteredMissions = useMemo(
    () =>
      missions.filter((m) => {
        if (missionStatusFilter !== 'all' && m.status !== missionStatusFilter) return false;
        if (missionAgentFilter !== 'all' && m.agentCode !== missionAgentFilter) return false;
        return true;
      }),
    [missions, missionStatusFilter, missionAgentFilter]
  );

  const visibleApprovals = useMemo(
    () =>
      approvals.filter((a) =>
        approvalFilter === 'pending'
          ? a.status === 'pending' || a.status === 'clarification_requested'
          : a.status !== 'pending' && a.status !== 'clarification_requested'
      ),
    [approvals, approvalFilter]
  );

  const navTabs: Array<{
    key: AiManagerTabKey;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    tone?: 'amber' | 'red';
  }> = [
    { key: 'dashboard', label: 'Tableau de bord', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
    { key: 'agents', label: 'Agents (5)', icon: <Bot className="w-3.5 h-3.5" /> },
    { key: 'missions', label: 'Missions', icon: <Sparkles className="w-3.5 h-3.5" /> },
    {
      key: 'approvals',
      label: 'Validations',
      icon: <CheckSquare className="w-3.5 h-3.5" />,
      badge: overview?.kpis.pendingApprovals || 0,
      tone: 'amber',
    },
    { key: 'schedules', label: 'Automatisations', icon: <CalendarClock className="w-3.5 h-3.5" /> },
    { key: 'memory', label: 'Mémoire', icon: <Brain className="w-3.5 h-3.5" /> },
    {
      key: 'notifications',
      label: 'Notifications IA',
      icon: <Bell className="w-3.5 h-3.5" />,
      badge: overview?.kpis.unreadNotifications || 0,
      tone: overview && overview.kpis.alertsBySeverity.critical > 0 ? 'red' : 'amber',
    },
    { key: 'audit', label: 'Historique', icon: <History className="w-3.5 h-3.5" /> },
    { key: 'settings', label: 'Paramètres IA', icon: <Settings className="w-3.5 h-3.5" /> },
    { key: 'usage', label: 'Coûts & tokens', icon: <Coins className="w-3.5 h-3.5" /> },
  ];

  if (loading && !overview) {
    return (
      <div className="v7-glass-card rounded-3xl p-12 text-center text-sm text-slate-600">
        <Loader2 className="w-7 h-7 animate-spin mx-auto mb-3 text-[#2563EB]" />
        Initialisation de <strong>LUDO AI MANAGER</strong>...
      </div>
    );
  }

  const kpis = overview?.kpis;
  const sys = overview?.system;

  return (
    <div className="space-y-6">
      {/* HERO BANNER */}
      <div className="v7-hero-banner rounded-3xl p-6 sm:p-7 text-white relative overflow-hidden">
        <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg bg-white/15 border border-white/20 text-blue-100">
                <Bot className="w-3.5 h-3.5 text-[#60A5FA]" />
                Centre de contrôle multi-agents
              </span>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg border ${
                  sys?.globalEnabled
                    ? 'bg-emerald-500/20 text-emerald-100 border-emerald-400/40'
                    : 'bg-red-500/25 text-red-100 border-red-400/40'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    sys?.globalEnabled ? 'bg-emerald-300' : 'bg-red-300'
                  }`}
                />
                {sys?.globalEnabled ? 'Système IA actif' : 'Kill-switch activé (IA coupée)'}
              </span>
              <span className="text-[11px] text-blue-200/90 font-mono">
                {sys?.geminiConfigured ? sys.defaultModel : 'Clé GEMINI_API_KEY manquante'}
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              LUDO AI MANAGER
            </h2>
            <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
              Supervisez vos 5 agents spécialisés, déléguez des missions réelles, validez les actions
              sensibles et surveillez les anomalies et coûts tokens en toute sécurité.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={runningDaily || !sys?.globalEnabled}
              onClick={() => void runDailyReportNow()}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-semibold bg-white text-[#0B1537] hover:bg-blue-50 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {runningDaily ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-[#2563EB]" />
              )}
              <span>Rapport du jour</span>
            </button>

            <button
              type="button"
              disabled={runningScan}
              onClick={() => void runGuardianScan()}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-semibold bg-white/15 hover:bg-white/25 border border-white/25 text-white transition-colors cursor-pointer"
            >
              {runningScan ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Shield className="w-3.5 h-3.5 text-amber-300" />
              )}
              <span>Scan Guardian</span>
            </button>

            <button
              type="button"
              disabled={togglingKill}
              onClick={() => void toggleGlobalKillSwitch()}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                sys?.globalEnabled
                  ? 'bg-red-500/20 hover:bg-red-500/35 border-red-300/40 text-red-100'
                  : 'bg-emerald-500 hover:bg-emerald-600 border-emerald-400 text-white'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span>{sys?.globalEnabled ? 'Couper l’IA' : 'Réactiver l’IA'}</span>
            </button>

            <button
              type="button"
              disabled={refreshing}
              onClick={() => void refreshAll(false)}
              aria-label="Actualiser"
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Warning if GEMINI_API_KEY missing */}
      {sys && !sys.geminiConfigured && (
        <div className="rounded-2xl p-4 bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong>Clé Gemini absente côté serveur :</strong> les contrôles déterministes (Scan
            Guardian, gestion des agents, mémoire, permissions, audit) fonctionnent normalement, mais
            les appels génératifs exigent la variable d’environnement serveur{' '}
            <code className="font-mono">GEMINI_API_KEY</code>. Aucune réponse IA n’est jamais simulée.
          </div>
        </div>
      )}

      {/* 10-TAB HORIZONTAL NAVIGATION */}
      <div className="v7-glass-card rounded-2xl p-1.5 border border-blue-100/90 overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max" role="tablist">
          {navTabs.map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.key)}
                className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#2563EB] text-white shadow-sm'
                    : 'text-slate-600 hover:text-[#0B1537] hover:bg-[#EFF6FF]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`ml-0.5 px-1.5 py-0.2 rounded-md text-[10px] font-bold tabular-nums ${
                      active
                        ? 'bg-white text-[#2563EB]'
                        : item.tone === 'red'
                          ? 'bg-red-600 text-white'
                          : 'bg-amber-500 text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: DASHBOARD                                                  */}
      {/* ================================================================= */}
      {tab === 'dashboard' && overview && kpis && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="v7-glass-card rounded-2xl p-4 border border-blue-100/80">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Agents IA actifs</span>
                <Bot className="w-4 h-4 text-[#2563EB]" />
              </div>
              <p className="text-2xl font-extrabold text-[#0B1537] tabular-nums mt-1.5">
                {kpis.activeAgents} / {kpis.totalAgents}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {kpis.pausedAgents} en pause · {kpis.disabledAgents} désactivé(s)
              </p>
            </div>

            <div className="v7-glass-card rounded-2xl p-4 border border-blue-100/80">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Missions exécutées</span>
                <Activity className="w-4 h-4 text-[#2563EB]" />
              </div>
              <p className="text-2xl font-extrabold text-[#0B1537] tabular-nums mt-1.5">
                {kpis.completedMissions} / {kpis.totalMissions}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {kpis.successRatePct !== null
                  ? `Taux de réussite : ${kpis.successRatePct} %`
                  : 'Aucune mission terminée'}
              </p>
            </div>

            <div className="v7-glass-card rounded-2xl p-4 border border-blue-100/80">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Actions à valider</span>
                <CheckSquare className="w-4 h-4 text-amber-600" />
              </div>
              <p className="text-2xl font-extrabold text-[#0B1537] tabular-nums mt-1.5">
                {kpis.pendingApprovals}
              </p>
              <button
                type="button"
                onClick={() => setTab('approvals')}
                className="text-[11px] font-semibold text-[#2563EB] hover:underline mt-0.5 inline-flex items-center gap-1 cursor-pointer"
              >
                Ouvrir le centre de validation <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            <div className="v7-glass-card rounded-2xl p-4 border border-blue-100/80">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Coût estimé (30 j)</span>
                <Coins className="w-4 h-4 text-[#2563EB]" />
              </div>
              <p className="text-2xl font-extrabold text-[#2563EB] tabular-nums mt-1.5">
                {formatXaf(Math.round(kpis.estimatedCostXaf30d))}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {kpis.totalTokens30d.toLocaleString('fr-FR')} tokens · $
                {kpis.estimatedCostUsd30d.toFixed(4)}
              </p>
            </div>
          </div>

          {/* 4-level alert summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {(
              [
                ['info', 'Information', Info, 'text-[#1D4ED8] bg-blue-50 border-blue-200'],
                ['attention', 'Attention', AlertTriangle, 'text-amber-800 bg-amber-50 border-amber-200'],
                ['important', 'Important', ShieldAlert, 'text-orange-800 bg-orange-50 border-orange-200'],
                ['critical', 'Critique', AlertOctagon, 'text-red-700 bg-red-50 border-red-200'],
              ] as const
            ).map(([key, label, Icon, cls]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab('notifications')}
                className={`rounded-xl px-4 py-3 border flex items-center justify-between text-left transition-transform hover:-translate-y-0.5 cursor-pointer ${cls}`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </div>
                <span className="text-lg font-extrabold tabular-nums">
                  {kpis.alertsBySeverity[key]}
                </span>
              </button>
            ))}
          </div>

          {/* 5 agents quick status strip */}
          <div className="v7-glass-card rounded-2xl p-5 border border-blue-100/80 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1537]">Équipe des 5 agents officiels</h3>
              <button
                type="button"
                onClick={() => setTab('agents')}
                className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
              >
                Configurer & permissions →
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
              {overview.agents.map((a) => (
                <div
                  key={a.id}
                  onClick={() => openAgentDrawer(a)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && openAgentDrawer(a)}
                  className="p-3.5 rounded-xl bg-white border border-slate-200/80 hover:border-[#2563EB] transition-colors space-y-2 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center ${agentAccentRing(
                        a.code
                      )}`}
                    >
                      {agentIcon(a.code, 'w-4 h-4')}
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                        a.status === 'active'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : a.status === 'paused'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      {a.status === 'active'
                        ? 'Actif'
                        : a.status === 'paused'
                          ? 'Pause'
                          : 'Désactivé'}
                    </span>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-[#0B1537] truncate">{a.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">{a.roleTitle}</p>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-100">
                    <span>Niv. {a.autonomyLevel}</span>
                    <span className="tabular-nums font-medium">
                      {a.stats?.totalMissions ?? 0} mission(s)
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent missions & alerts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="v7-glass-card rounded-2xl p-5 border border-blue-100/80 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0B1537]">Dernières missions</h3>
                <button
                  type="button"
                  onClick={() => setTab('missions')}
                  className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                >
                  Tout voir →
                </button>
              </div>
              {overview.recentMissions.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  Aucune mission lancée pour le moment. Utilisez « Rapport du jour » ou l’onglet
                  Missions.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {overview.recentMissions.slice(0, 6).map((m) => {
                    const sm = MISSION_STATUS_META[m.status] || MISSION_STATUS_META.pending;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => void openMissionInspector(m.id)}
                        className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#EFF6FF]/40 px-2 rounded-lg transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0B1537] truncate">{m.title}</p>
                          <p className="text-[11px] text-slate-500">
                            {m.agentName} · {m.referenceCode} · {formatDateTime(m.createdAt)}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded border ${sm.chip}`}
                        >
                          {sm.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="v7-glass-card rounded-2xl p-5 border border-blue-100/80 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0B1537]">Dernières alertes IA</h3>
                <button
                  type="button"
                  onClick={() => setTab('notifications')}
                  className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                >
                  Centre d’alertes →
                </button>
              </div>
              {overview.recentAlerts.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  Aucune alerte active. Lancez un Scan Guardian pour auditer la plateforme.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {overview.recentAlerts.slice(0, 6).map((a) => {
                    const meta = SEVERITY_META[a.severity] || SEVERITY_META.info;
                    return (
                      <div key={a.id} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0B1537] truncate">{a.title}</p>
                          <p className="text-[11px] text-slate-500 line-clamp-1">{a.message}</p>
                        </div>
                        <span
                          className={`shrink-0 inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border ${meta.chip}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Worker footer note */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 px-1">
            <span>
              Automatisations actives : <strong>{kpis.activeAutomations}</strong> · Mémoires
              validées : <strong>{kpis.validatedMemories}</strong>
            </span>
            <span>
              Dernier cycle worker :{' '}
              <strong>
                {sys?.lastWorkerTickAt ? formatDateTime(sys.lastWorkerTickAt) : 'Démarrage imminent'}
              </strong>
            </span>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: GESTION DES AGENTS (5 AGENTS + CONFIG DRAWER)              */}
      {/* ================================================================= */}
      {tab === 'agents' && overview && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {overview.agents.map((agent) => {
            const busy = agentBusyId === agent.id;
            const lockedCount = (agent.permissions || []).filter((p) => p.isHardLocked).length;
            return (
              <div
                key={agent.id}
                className="v7-glass-card rounded-2xl p-5 border border-blue-100/80 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-xs ${agentAccentRing(
                          agent.code
                        )}`}
                      >
                        {agentIcon(agent.code, 'w-5 h-5')}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-extrabold text-[#0B1537] truncate">
                          {agent.name}
                        </h3>
                        <p className="text-xs font-medium text-[#2563EB] truncate">
                          {agent.roleTitle}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border shrink-0 ${
                        agent.status === 'active'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : agent.status === 'paused'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {agent.status === 'active'
                        ? 'Actif'
                        : agent.status === 'paused'
                          ? 'En pause'
                          : 'Désactivé'}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">{agent.description}</p>

                  {agent.responsibilities && agent.responsibilities.length > 0 && (
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-600">
                      {agent.responsibilities.slice(0, 4).map((r) => (
                        <li key={r} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#2563EB] shrink-0 mt-0.5" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Quick autonomy selector */}
                  <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <label className="space-y-1 block">
                      <span className="text-[11px] font-semibold text-slate-500">
                        Niveau d’autonomie
                      </span>
                      <select
                        disabled={busy}
                        value={agent.autonomyLevel}
                        onChange={(e) =>
                          void quickUpdateAgent(agent, {
                            autonomyLevel: Number(e.target.value) as AiAutonomyLevel,
                          })
                        }
                        className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-[#0B1537]"
                      >
                        <option value={1}>{AUTONOMY_META[1].short}</option>
                        <option value={2}>{AUTONOMY_META[2].short}</option>
                        <option value={3}>{AUTONOMY_META[3].short}</option>
                      </select>
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 items-end text-center">
                      <div className="bg-[#F5F7FB] rounded-lg py-1 px-1.5">
                        <span className="block text-[10px] text-slate-400">Missions</span>
                        <span className="font-bold text-[#0B1537] tabular-nums">
                          {agent.stats?.totalMissions ?? 0}
                        </span>
                      </div>
                      <div className="bg-[#F5F7FB] rounded-lg py-1 px-1.5">
                        <span className="block text-[10px] text-slate-400">Tokens/j</span>
                        <span className="font-bold text-[#0B1537] tabular-nums">
                          {(agent.stats?.todayTokens ?? 0).toLocaleString('fr-FR')}
                        </span>
                      </div>
                      <div className="bg-[#F5F7FB] rounded-lg py-1 px-1.5">
                        <span className="block text-[10px] text-slate-400">Coût est.</span>
                        <span className="font-bold text-[#2563EB] tabular-nums">
                          {Math.round(agent.stats?.estimatedCostXaf ?? 0)} F
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <div className="inline-flex items-center gap-1">
                    {(
                      [
                        ['active', 'Activer', Play],
                        ['paused', 'Pause', Pause],
                        ['disabled', 'Off', Square],
                      ] as const
                    ).map(([st, label, Icon]) => (
                      <button
                        key={st}
                        type="button"
                        disabled={busy || agent.status === st}
                        onClick={() => void quickUpdateAgent(agent, { status: st })}
                        className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                          agent.status === st
                            ? 'bg-[#0B1537] text-white border-[#0B1537]'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    {lockedCount > 0 && (
                      <span
                        title={`${lockedCount} action(s) critique(s) verrouillée(s)`}
                        className="inline-flex items-center gap-1 text-[10px] text-slate-500"
                      >
                        <Lock className="w-3 h-3 text-amber-600" />
                        {lockedCount}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => openAgentDrawer(agent)}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold bg-[#EFF6FF] hover:bg-blue-100 text-[#1D4ED8] border border-blue-200 cursor-pointer"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Configurer & Permissions</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: CENTRE DES MISSIONS                                        */}
      {/* ================================================================= */}
      {tab === 'missions' && overview && (
        <div className="space-y-5">
          {/* Natural-language command bar */}
          <form
            onSubmit={(e) => void submitMission(e)}
            className="v7-glass-card rounded-2xl p-5 border border-blue-200/80 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0B1537]">
                <Sparkles className="w-4 h-4 text-[#2563EB]" />
                <span>Donner une mission en langage naturel</span>
              </div>
              {routeHint && missionAgent === 'auto' && (
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-[#EFF6FF] text-[#1D4ED8] border border-blue-200">
                  Routage auto → LUDO AI {routeHint.agentCode.toUpperCase()}
                </span>
              )}
            </div>

            <textarea
              rows={3}
              required
              minLength={4}
              maxLength={3000}
              value={missionPrompt}
              onChange={(e) => setMissionPrompt(e.target.value)}
              placeholder="Ex. « Prépare le rapport de la journée », « Analyse les nouvelles demandes de devis », « Vérifie les inscriptions incomplètes »..."
              className="w-full p-3.5 rounded-xl border border-slate-200 bg-white text-sm text-[#0B1537] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB]"
            />

            {/* Quick mission templates */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_MISSION_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => {
                    setMissionPrompt(tpl.prompt);
                    setMissionAgent(tpl.agent);
                  }}
                  className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-[#EFF6FF] hover:bg-blue-100 text-[#102A56] border border-blue-200/70 transition-colors cursor-pointer"
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={missionAgent}
                  onChange={(e) => setMissionAgent(e.target.value as AiAgentCode | 'auto')}
                  className="h-9 px-3 rounded-xl border border-slate-200 bg-white font-medium text-[#0B1537]"
                >
                  <option value="auto">Routage automatique</option>
                  {overview.agents.map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <select
                  value={missionPriority}
                  onChange={(e) => setMissionPriority(e.target.value as AiMissionPriority)}
                  className="h-9 px-3 rounded-xl border border-slate-200 bg-white font-medium text-[#0B1537]"
                >
                  <option value="low">Priorité basse</option>
                  <option value="normal">Priorité normale</option>
                  <option value="high">Priorité haute</option>
                  <option value="urgent">Urgente</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={submittingMission || missionPrompt.trim().length < 4}
                className="inline-flex items-center gap-2 h-9 px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {submittingMission ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>{submittingMission ? 'Exécution...' : 'Lancer la mission'}</span>
              </button>
            </div>
          </form>

          {/* Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  'all',
                  'completed',
                  'awaiting_approval',
                  'running',
                  'pending',
                  'failed',
                  'cancelled',
                ] as const
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setMissionStatusFilter(st)}
                  className={`h-8 px-2.5 rounded-lg font-semibold border cursor-pointer ${
                    missionStatusFilter === st
                      ? 'bg-[#0B1537] text-white border-[#0B1537]'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {st === 'all' ? 'Toutes' : MISSION_STATUS_META[st].label}
                </button>
              ))}
            </div>
            <select
              value={missionAgentFilter}
              onChange={(e) => setMissionAgentFilter(e.target.value as 'all' | AiAgentCode)}
              className="h-8 px-3 rounded-lg border border-slate-200 bg-white font-medium text-slate-700"
            >
              <option value="all">Tous les agents</option>
              {overview.agents.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          {/* Missions list */}
          <div className="v7-glass-card rounded-2xl border border-blue-100/80 overflow-hidden">
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#EFF6FF]/80 text-[#0B1537]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Référence</th>
                    <th className="px-4 py-3 font-semibold">Mission</th>
                    <th className="px-4 py-3 font-semibold">Agent</th>
                    <th className="px-4 py-3 font-semibold">Source</th>
                    <th className="px-4 py-3 font-semibold">Statut</th>
                    <th className="px-4 py-3 font-semibold text-right">Tokens</th>
                    <th className="px-4 py-3 font-semibold text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white/80">
                  {filteredMissions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        Aucune mission correspondante.
                      </td>
                    </tr>
                  ) : (
                    filteredMissions.map((m) => {
                      const sm = MISSION_STATUS_META[m.status] || MISSION_STATUS_META.pending;
                      return (
                        <tr
                          key={m.id}
                          onClick={() => void openMissionInspector(m.id)}
                          className="hover:bg-[#EFF6FF]/50 cursor-pointer"
                        >
                          <td className="px-4 py-3 font-mono text-[11px] font-semibold text-[#102A56] whitespace-nowrap">
                            {m.referenceCode}
                          </td>
                          <td className="px-4 py-3 max-w-sm">
                            <p className="font-semibold text-[#0B1537] truncate">{m.title}</p>
                            {m.resultSummary && (
                              <p className="text-[11px] text-slate-500 truncate">
                                {m.resultSummary}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                            {m.agentName || m.agentCode}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-slate-500 capitalize">
                            {m.triggerType}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${sm.chip}`}
                            >
                              {sm.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                            {m.totalTokens.toLocaleString('fr-FR')}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-500 whitespace-nowrap tabular-nums">
                            {formatDateTime(m.createdAt)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-slate-100 bg-white/80">
              {filteredMissions.map((m) => {
                const sm = MISSION_STATUS_META[m.status] || MISSION_STATUS_META.pending;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => void openMissionInspector(m.id)}
                    className="w-full p-4 text-left space-y-1.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#102A56]">
                        {m.referenceCode}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${sm.chip}`}
                      >
                        {sm.label}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-[#0B1537]">{m.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {m.agentName} · {m.totalTokens.toLocaleString('fr-FR')} tokens ·{' '}
                      {formatDateTime(m.createdAt)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: CENTRE DE VALIDATION HUMAINE                               */}
      {/* ================================================================= */}
      {tab === 'approvals' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#0B1537]">
                Centre de validation humaine
              </h3>
              <p className="text-xs text-slate-600">
                Aucune action sensible ou brouillon proposé par les agents n’est appliqué sans votre
                décision explicite. Toutes les décisions sont journalisées.
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-blue-200 bg-white p-0.5 text-xs shrink-0">
              <button
                type="button"
                onClick={() => setApprovalFilter('pending')}
                className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                  approvalFilter === 'pending'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-600 hover:text-[#0B1537]'
                }`}
              >
                En attente
              </button>
              <button
                type="button"
                onClick={() => setApprovalFilter('history')}
                className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                  approvalFilter === 'history'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-600 hover:text-[#0B1537]'
                }`}
              >
                Historique
              </button>
            </div>
          </div>

          {visibleApprovals.length === 0 ? (
            <div className="v7-glass-card rounded-2xl p-10 text-center text-xs text-slate-500">
              <CheckCircle2 className="w-8 h-8 mx-auto mb-2 text-emerald-400" />
              {approvalFilter === 'pending'
                ? 'Aucune proposition en attente de validation.'
                : 'Aucun historique de validation pour le moment.'}
            </div>
          ) : (
            <div className="space-y-4">
              {visibleApprovals.map((ap) => {
                const stMeta =
                  APPROVAL_STATUS_META[ap.status] || APPROVAL_STATUS_META.pending;
                const isActionable =
                  ap.status === 'pending' || ap.status === 'clarification_requested';
                const isEditing = editingPayloadId === ap.id;
                const isBusy = reviewingId === ap.id;
                return (
                  <div
                    key={ap.id}
                    className="v7-glass-card rounded-2xl p-5 border border-blue-200/80 space-y-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-[#102A56]">
                            {ap.referenceCode}
                          </span>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${stMeta.chip}`}
                          >
                            {stMeta.label}
                          </span>
                          <span className="text-[11px] px-2 py-0.5 rounded bg-[#EFF6FF] text-[#102A56] font-medium">
                            {ap.agentName || ap.agentCode}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">
                            {ap.actionType}
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-[#0B1537]">{ap.title}</h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => void openMissionInspector(ap.missionId)}
                        className="text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                      >
                        Voir mission {ap.missionReference || `#${ap.missionId}`} →
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-[#F5F7FB] rounded-xl p-3.5 border border-slate-200/70">
                      <div>
                        <span className="font-semibold text-[#0B1537] block mb-0.5">Contexte</span>
                        <p className="text-slate-600 leading-relaxed">{ap.contextSummary}</p>
                      </div>
                      <div>
                        <span className="font-semibold text-[#0B1537] block mb-0.5">
                          Action proposée
                        </span>
                        <p className="text-slate-600 leading-relaxed">{ap.proposedActionSummary}</p>
                      </div>
                      <div>
                        <span className="font-semibold text-[#0B1537] block mb-0.5">
                          Conséquences possibles
                        </span>
                        <p className="text-slate-600 leading-relaxed">
                          {ap.possibleConsequences || 'Aucune conséquence destructrice.'}
                        </p>
                      </div>
                      <div>
                        <span className="font-semibold text-[#0B1537] block mb-0.5">
                          Résultat attendu
                        </span>
                        <p className="text-slate-600 leading-relaxed">
                          {ap.expectedOutcome || 'Enregistrement et journalisation.'}
                        </p>
                      </div>
                    </div>

                    {/* Payload view / editor */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#0B1537]">
                          Données de l’action ({ap.affectedEntityType || 'entité'}{' '}
                          {ap.affectedEntityId ? `#${ap.affectedEntityId}` : ''})
                        </span>
                        {isActionable && (
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditing) {
                                setEditingPayloadId(null);
                              } else {
                                setEditingPayloadId(ap.id);
                                setPayloadDraftText(
                                  JSON.stringify(ap.editedPayload || ap.payload, null, 2)
                                );
                              }
                            }}
                            className="text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                          >
                            {isEditing ? 'Annuler modification JSON' : 'Modifier avant validation'}
                          </button>
                        )}
                      </div>
                      {isEditing ? (
                        <textarea
                          rows={7}
                          value={payloadDraftText}
                          onChange={(e) => setPayloadDraftText(e.target.value)}
                          className="w-full p-3 rounded-xl font-mono text-[11px] bg-[#0B1537] text-blue-100 border border-blue-400"
                        />
                      ) : (
                        <pre className="p-3 rounded-xl bg-white border border-slate-200 overflow-x-auto font-mono text-[11px] text-slate-700 max-h-48">
                          {JSON.stringify(ap.editedPayload || ap.payload, null, 2)}
                        </pre>
                      )}
                    </div>

                    {isActionable ? (
                      <div className="space-y-3 pt-2 border-t border-slate-100">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          <input
                            value={approvalNotes[ap.id] || ''}
                            onChange={(e) =>
                              setApprovalNotes({ ...approvalNotes, [ap.id]: e.target.value })
                            }
                            placeholder="Note administrative (optionnelle)..."
                            className="h-9 px-3 rounded-lg border border-slate-200 bg-white"
                          />
                          <input
                            value={approvalClarif[ap.id] || ''}
                            onChange={(e) =>
                              setApprovalClarif({ ...approvalClarif, [ap.id]: e.target.value })
                            }
                            placeholder="Question si vous demandez des précisions..."
                            className="h-9 px-3 rounded-lg border border-slate-200 bg-white"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleReviewApproval(
                                ap,
                                isEditing ? 'modify_and_approve' : 'approve'
                              )
                            }
                            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-60 cursor-pointer"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {isEditing ? 'Modifier & Approuver' : 'Approuver & Exécuter'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleReviewApproval(ap, 'request_clarification')}
                            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#EFF6FF] hover:bg-blue-100 text-[#1D4ED8] border border-blue-200 font-semibold cursor-pointer"
                          >
                            <HelpCircle className="w-3.5 h-3.5" />
                            <span>Demander des précisions</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleReviewApproval(ap, 'reject')}
                            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-semibold cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Refuser</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100 flex flex-wrap justify-between gap-2">
                        <span>
                          Décision : {ap.reviewedAt ? formatDateTime(ap.reviewedAt) : '—'}{' '}
                          {ap.reviewerName ? `par ${ap.reviewerName}` : ''}
                        </span>
                        {ap.adminNote && <span>Note : {ap.adminNote}</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TABS 5–10 (MODULARIZED IN AdminAiManagerOpsTabs.tsx)              */}
      {/* ================================================================= */}
      {tab === 'schedules' && overview && (
        <AiSchedulesTab
          schedules={schedules}
          agents={overview.agents}
          apiFetch={apiFetch}
          showToast={showToast}
          onReload={async () => {
            await Promise.all([loadOverview(), loadTabData('schedules')]);
          }}
          onOpenMission={(id) => void openMissionInspector(id)}
        />
      )}

      {tab === 'memory' && overview && (
        <AiMemoryTab
          memories={memories}
          agents={overview.agents}
          apiFetch={apiFetch}
          showToast={showToast}
          onReload={async () => {
            await Promise.all([loadOverview(), loadTabData('memory')]);
          }}
        />
      )}

      {tab === 'notifications' && (
        <AiNotificationsTab
          notifications={notifications}
          apiFetch={apiFetch}
          showToast={showToast}
          onReload={async () => {
            await Promise.all([loadOverview(), loadTabData('notifications')]);
          }}
          onOpenMission={(id) => void openMissionInspector(id)}
          onOpenApprovals={() => setTab('approvals')}
        />
      )}

      {tab === 'audit' && <AiAuditTab logs={auditLogs} />}

      {tab === 'settings' && (
        <AiSettingsTab
          settings={settings}
          apiFetch={apiFetch}
          showToast={showToast}
          onReload={async () => {
            await Promise.all([loadOverview(), loadTabData('settings')]);
          }}
        />
      )}

      {tab === 'usage' && (
        <AiUsageTab
          usage={usage}
          periodDays={usageDays}
          loading={usageLoading}
          onChangePeriod={(d) => setUsageDays(d)}
        />
      )}

      {/* ================================================================= */}
      {/* SLIDE-OVER DRAWER: AGENT CONFIG & GRANULAR PERMISSIONS            */}
      {/* ================================================================= */}
      {selectedAgent && agentForm && (
        <div className="fixed inset-0 z-50 bg-[#0B1537]/45 backdrop-blur-xs flex justify-end">
          <div className="bg-white w-full max-w-xl h-full overflow-y-auto shadow-2xl border-l border-blue-100 p-6 space-y-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center ${agentAccentRing(
                    selectedAgent.code
                  )}`}
                >
                  {agentIcon(selectedAgent.code, 'w-5 h-5')}
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[#0B1537]">{selectedAgent.name}</h3>
                  <p className="text-xs text-[#2563EB]">{selectedAgent.roleTitle}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAgentId(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void saveAgentConfig(e)} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="font-semibold text-[#0B1537]">Statut</span>
                  <select
                    value={agentForm.status}
                    onChange={(e) =>
                      setAgentForm({ ...agentForm, status: e.target.value as AiAgentStatus })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="active">Actif</option>
                    <option value="paused">En pause</option>
                    <option value="disabled">Désactivé</option>
                  </select>
                </label>
                <label className="space-y-1 block">
                  <span className="font-semibold text-[#0B1537]">Niveau d’autonomie</span>
                  <select
                    value={agentForm.autonomyLevel}
                    onChange={(e) =>
                      setAgentForm({
                        ...agentForm,
                        autonomyLevel: Number(e.target.value) as AiAutonomyLevel,
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value={1}>{AUTONOMY_META[1].label}</option>
                    <option value={2}>{AUTONOMY_META[2].label}</option>
                    <option value={3}>{AUTONOMY_META[3].label}</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1 block">
                  <span className="font-semibold text-[#0B1537]">Fournisseur</span>
                  <select
                    value={agentForm.provider}
                    onChange={(e) =>
                      setAgentForm({ ...agentForm, provider: e.target.value as AiProvider })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="gemini">Gemini</option>
                    <option value="openai">OpenAI</option>
                    <option value="anthropic">Anthropic</option>
                  </select>
                </label>
                <label className="space-y-1 block">
                  <span className="font-semibold text-[#0B1537]">Modèle</span>
                  <select
                    value={agentForm.model}
                    onChange={(e) => setAgentForm({ ...agentForm, model: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="gemini-4-hydrogen">gemini-4-hydrogen</option>
                    <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite</option>
                    <option value="gpt-4o-mini">gpt-4o-mini</option>
                    <option value="claude-3-5-sonnet-latest">claude-3-5-sonnet-latest</option>
                  </select>
                </label>
                <label className="space-y-1 block">
                  <span className="font-semibold text-[#0B1537]">Réflexion</span>
                  <select
                    value={agentForm.thinkingLevel}
                    onChange={(e) =>
                      setAgentForm({
                        ...agentForm,
                        thinkingLevel: e.target.value as AiThinkingLevel,
                      })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1 block">
                  <span className="font-semibold text-[#0B1537]">Missions / jour</span>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={agentForm.maxDailyMissions}
                    onChange={(e) =>
                      setAgentForm({ ...agentForm, maxDailyMissions: Number(e.target.value) })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 tabular-nums"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="font-semibold text-[#0B1537]">Tokens / jour</span>
                  <input
                    type="number"
                    min={1000}
                    max={5000000}
                    value={agentForm.maxDailyTokens}
                    onChange={(e) =>
                      setAgentForm({ ...agentForm, maxDailyTokens: Number(e.target.value) })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 tabular-nums"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="font-semibold text-[#0B1537]">Étapes max</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={agentForm.maxStepsPerMission}
                    onChange={(e) =>
                      setAgentForm({ ...agentForm, maxStepsPerMission: Number(e.target.value) })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 tabular-nums"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="font-semibold text-[#0B1537]">
                  Consignes additionnelles (sans contredire la sécurité)
                </span>
                <textarea
                  rows={3}
                  maxLength={2500}
                  value={agentForm.systemPromptExtra}
                  onChange={(e) =>
                    setAgentForm({ ...agentForm, systemPromptExtra: e.target.value })
                  }
                  placeholder="Ton éditorial, précisions métier..."
                  className="w-full p-3 rounded-lg border border-slate-200"
                />
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={agentBusyId === selectedAgent.id}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold cursor-pointer"
                >
                  {agentBusyId === selectedAgent.id && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>Enregistrer la configuration</span>
                </button>
              </div>
            </form>

            {/* Granular permissions */}
            <div className="space-y-3 pt-4 border-t border-slate-200">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-[#0B1537]">Permissions granulaires</h4>
                <span className="text-[11px] text-slate-500">
                  Verrous rouges = bloqués côté serveur
                </span>
              </div>
              <div className="space-y-2">
                {(selectedAgent.permissions || []).map((p) => (
                  <div
                    key={p.id}
                    className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-3 ${
                      p.isHardLocked
                        ? 'bg-red-50/40 border-red-200/80'
                        : 'bg-[#F5F7FB] border-slate-200/80'
                    }`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-1.5">
                        {p.isHardLocked && <Lock className="w-3.5 h-3.5 text-red-600 shrink-0" />}
                        <span className="font-semibold text-[#0B1537]">{p.label}</span>
                      </div>
                      <p className="text-[11px] text-slate-600">{p.description}</p>
                      <p className="text-[10px] font-mono text-slate-400">
                        {p.permissionKey} · niv. min {p.minAutonomyLevel}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      {p.isHardLocked ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-100 text-red-700 border border-red-200">
                          Interdit
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={permBusyId === p.id}
                            onClick={() => void togglePermission(p, 'isAllowed')}
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                              p.isAllowed
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-500 border-slate-200'
                            }`}
                          >
                            {p.isAllowed ? 'Autorisé' : 'Refusé'}
                          </button>
                          <button
                            type="button"
                            disabled={permBusyId === p.id}
                            onClick={() => void togglePermission(p, 'requiresApproval')}
                            className={`px-2 py-0.5 rounded text-[10px] font-medium border cursor-pointer ${
                              p.requiresApproval
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-white text-slate-500 border-slate-200'
                            }`}
                          >
                            {p.requiresApproval ? 'Validation req.' : 'Direct'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SLIDE-OVER DRAWER: MISSION INSPECTOR & LOGS                       */}
      {/* ================================================================= */}
      {(inspectedMission || loadingMissionDetail) && (
        <div className="fixed inset-0 z-50 bg-[#0B1537]/45 backdrop-blur-xs flex justify-end">
          <div className="bg-white w-full max-w-2xl h-full overflow-y-auto shadow-2xl border-l border-blue-100 p-6 space-y-5">
            {loadingMissionDetail && !inspectedMission ? (
              <div className="py-20 text-center text-xs text-slate-500">
                <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#2563EB]" />
                Chargement de la mission...
              </div>
            ) : (
              inspectedMission && (
                <>
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#102A56]">
                          {inspectedMission.referenceCode}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                            (
                              MISSION_STATUS_META[inspectedMission.status] ||
                              MISSION_STATUS_META.pending
                            ).chip
                          }`}
                        >
                          {
                            (
                              MISSION_STATUS_META[inspectedMission.status] ||
                              MISSION_STATUS_META.pending
                            ).label
                          }
                        </span>
                        {inspectedMission.agentName && (
                          <span className="text-[11px] bg-[#EFF6FF] text-[#102A56] px-2 py-0.5 rounded font-medium">
                            {inspectedMission.agentName}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-extrabold text-[#0B1537]">
                        {inspectedMission.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInspectedMission(null)}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Stats bar */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="bg-[#F5F7FB] rounded-xl p-2.5">
                      <span className="block text-[10px] text-slate-400">Tokens</span>
                      <span className="font-bold font-mono tabular-nums text-[#0B1537]">
                        {inspectedMission.totalTokens.toLocaleString('fr-FR')}
                      </span>
                    </div>
                    <div className="bg-[#F5F7FB] rounded-xl p-2.5">
                      <span className="block text-[10px] text-slate-400">Durée</span>
                      <span className="font-bold tabular-nums text-[#0B1537]">
                        {inspectedMission.durationMs
                          ? `${(inspectedMission.durationMs / 1000).toFixed(1)} s`
                          : '—'}
                      </span>
                    </div>
                    <div className="bg-[#F5F7FB] rounded-xl p-2.5">
                      <span className="block text-[10px] text-slate-400">Source</span>
                      <span className="font-bold capitalize text-[#0B1537]">
                        {inspectedMission.triggerType}
                      </span>
                    </div>
                    <div className="bg-[#F5F7FB] rounded-xl p-2.5">
                      <span className="block text-[10px] text-slate-400">Autonomie</span>
                      <span className="font-bold text-[#0B1537]">
                        Niv. {inspectedMission.autonomySnapshot}
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {inspectedMission.resultMarkdown && (
                      <button
                        type="button"
                        onClick={() =>
                          downloadMarkdown(
                            `${inspectedMission.referenceCode}.md`,
                            `# ${inspectedMission.title}\n\nRéférence : ${inspectedMission.referenceCode}\nAgent : ${inspectedMission.agentName || ''}\nDate : ${formatDateTime(inspectedMission.createdAt)}\n\n---\n\n${inspectedMission.resultMarkdown || ''}`
                          )
                        }
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#EFF6FF] hover:bg-blue-100 text-[#1D4ED8] font-semibold cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Exporter .md</span>
                      </button>
                    )}
                    {['pending', 'failed'].includes(inspectedMission.status) && (
                      <button
                        type="button"
                        disabled={loadingMissionDetail}
                        onClick={() => void rerunMission(inspectedMission.id)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Relancer</span>
                      </button>
                    )}
                    {inspectedMission.status === 'awaiting_approval' && (
                      <button
                        type="button"
                        onClick={() => {
                          setInspectedMission(null);
                          setTab('approvals');
                        }}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold cursor-pointer"
                      >
                        <CheckSquare className="w-3.5 h-3.5" />
                        <span>Aller valider</span>
                      </button>
                    )}
                    {['pending', 'running'].includes(inspectedMission.status) && (
                      <button
                        type="button"
                        onClick={() => void cancelMission(inspectedMission.id)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-semibold cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Annuler</span>
                      </button>
                    )}
                  </div>

                  {/* Error */}
                  {inspectedMission.errorMessage && (
                    <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                      <strong>Erreur :</strong> {inspectedMission.errorMessage}
                    </div>
                  )}

                  {/* Original prompt */}
                  <div className="space-y-1">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Consigne demandée
                    </h4>
                    <p className="text-xs text-slate-700 bg-[#F5F7FB] border border-slate-200/80 rounded-xl p-3 whitespace-pre-line">
                      {inspectedMission.description}
                    </p>
                  </div>

                  {/* Output Markdown */}
                  {inspectedMission.resultMarkdown && (
                    <div className="space-y-1.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Résultat produit
                      </h4>
                      <div className="rounded-2xl border border-blue-100 bg-white p-4 shadow-2xs">
                        <SafeMarkdown content={inspectedMission.resultMarkdown} />
                      </div>
                    </div>
                  )}

                  {/* Execution step logs */}
                  {inspectedMission.logs && inspectedMission.logs.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Journal d’exécution ({inspectedMission.logs.length} étape(s))
                      </h4>
                      <div className="space-y-1.5">
                        {inspectedMission.logs.map((log) => (
                          <div
                            key={log.id}
                            className="flex items-start gap-2.5 text-[11px] bg-[#F5F7FB] rounded-lg px-3 py-2 border border-slate-200/60"
                          >
                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[#0B1537]">
                                  Étape {log.stepNumber}
                                  {log.toolName ? ` · ${log.toolName}` : ''}
                                </span>
                                <span className="text-[10px] text-slate-400 tabular-nums">
                                  {formatDateTime(log.createdAt)}
                                </span>
                              </div>
                              <p
                                className={
                                  log.level === 'error'
                                    ? 'text-red-700'
                                    : log.level === 'warn'
                                      ? 'text-amber-700'
                                      : 'text-slate-600'
                                }
                              >
                                {log.message}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
