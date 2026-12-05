import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  BookMarked,
  Brain,
  CalendarClock,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Download,
  ExternalLink,
  Info,
  Loader2,
  Play,
  Plus,
  Power,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { downloadCsv } from '../../lib/adminCsv';
import { formatDateTime, formatXaf } from '../../lib/format';
import type {
  AiAgentCode,
  AiAgentRecord,
  AiAuditLogRecord,
  AiMemoryCategory,
  AiMemoryRecord,
  AiMemoryTrustLevel,
  AiMissionPriority,
  AiNotificationRecord,
  AiNotificationSeverity,
  AiProvider,
  AiScheduleRecord,
  AiSystemSettingsRecord,
  AiThinkingLevel,
  AiUsageSummaryResponse,
} from '../../types/aiManager';

export type ApiFetchFn = <T = unknown>(
  url: string,
  init?: RequestInit & { requireAuth?: boolean }
) => Promise<T>;

export type ShowToastFn = (message: string, tone?: 'success' | 'error' | 'info') => void;

const EVENT_LABELS: Record<string, string> = {
  new_contact_message: 'Nouveau message de contact',
  new_service_request: 'Nouvelle demande de devis',
  new_enrollment: 'Nouvelle inscription formation',
  new_order: 'Nouvelle commande boutique',
  new_payment_proof: 'Nouveau justificatif de paiement',
  payment_failed: 'Paiement échoué / rejeté',
  technical_error: 'Erreur technique',
};

const FREQ_LABELS: Record<string, string> = {
  hourly: 'Toutes les heures',
  daily: 'Quotidien',
  weekly: 'Hebdomadaire',
  monthly: 'Mensuel',
};

const DAY_OF_WEEK_LABELS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

const MEMORY_CATEGORY_LABELS: Record<AiMemoryCategory, string> = {
  official_info: 'Info officielle',
  validated_instruction: 'Consigne validée',
  internal_procedure: 'Procédure interne',
  admin_decision: 'Décision admin',
  preference: 'Préférence',
  temporary_context: 'Contexte temporaire',
  ai_proposal: 'Proposition IA',
};

const TRUST_META: Record<
  AiMemoryTrustLevel,
  { label: string; badgeClass: string; desc: string }
> = {
  official: {
    label: 'Officiel',
    badgeClass: 'bg-blue-50 text-[#102A56] border-blue-200',
    desc: 'Règle de référence immuable par les agents',
  },
  validated: {
    label: 'Validé',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    desc: 'Approuvé par un administrateur',
  },
  temporary: {
    label: 'Temporaire',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    desc: 'Contexte ponctuel avec expiration optionnelle',
  },
  ai_proposal: {
    label: 'Proposition IA',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    desc: 'Non active tant qu’elle n’est pas validée',
  },
};

export const SEVERITY_META: Record<
  AiNotificationSeverity,
  { label: string; chip: string; icon: React.ReactNode }
> = {
  info: {
    label: 'Information',
    chip: 'bg-blue-50 text-[#1D4ED8] border-blue-200',
    icon: <Info className="w-3.5 h-3.5" />,
  },
  attention: {
    label: 'Attention',
    chip: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: <AlertTriangle className="w-3.5 h-3.5" />,
  },
  important: {
    label: 'Important',
    chip: 'bg-orange-50 text-orange-800 border-orange-200',
    icon: <ShieldAlert className="w-3.5 h-3.5" />,
  },
  critical: {
    label: 'Critique',
    chip: 'bg-red-50 text-red-700 border-red-200',
    icon: <AlertOctagon className="w-3.5 h-3.5" />,
  },
};

// =========================================================================
// TAB 5 — AUTOMATISATIONS (CRON & ÉVÉNEMENTS)
// =========================================================================
export function AiSchedulesTab({
  schedules,
  agents,
  apiFetch,
  showToast,
  onReload,
  onOpenMission,
}: {
  schedules: AiScheduleRecord[];
  agents: AiAgentRecord[];
  apiFetch: ApiFetchFn;
  showToast: ShowToastFn;
  onReload: () => Promise<void>;
  onOpenMission: (missionId: number) => void;
}) {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    agentCode: 'admin' as AiAgentCode,
    name: '',
    description: '',
    scheduleType: 'cron' as 'cron' | 'event',
    cronFrequency: 'daily' as 'hourly' | 'daily' | 'weekly' | 'monthly',
    runHourUtc: 7,
    runDayOfWeek: 1,
    runDayOfMonth: 1,
    eventTrigger: 'new_service_request',
    missionPromptTemplate: '',
    priority: 'normal' as AiMissionPriority,
  });

  const cronList = useMemo(
    () => schedules.filter((s) => s.scheduleType === 'cron'),
    [schedules]
  );
  const eventList = useMemo(
    () => schedules.filter((s) => s.scheduleType === 'event'),
    [schedules]
  );

  const toggleSchedule = async (item: AiScheduleRecord) => {
    setBusyId(item.id);
    try {
      await apiFetch(`/api/admin/ai-manager/schedules/${item.id}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ isEnabled: !item.isEnabled }),
      });
      showToast(
        `${item.name} ${!item.isEnabled ? 'activée' : 'mise en pause'}.`,
        'success'
      );
      await onReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur mise à jour.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const runNow = async (item: AiScheduleRecord) => {
    setBusyId(item.id);
    try {
      const res = await apiFetch<{ mission?: { id: number; referenceCode?: string }; id?: number }>(
        `/api/admin/ai-manager/schedules/${item.id}/run`,
        { method: 'POST', requireAuth: true }
      );
      showToast(`Automatisation « ${item.name} » exécutée.`, 'success');
      await onReload();
      const mid = res?.mission?.id ?? res?.id;
      if (typeof mid === 'number' && mid > 0) {
        onOpenMission(mid);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Échec de l’exécution.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const removeSchedule = async (item: AiScheduleRecord) => {
    setBusyId(item.id);
    try {
      await apiFetch(`/api/admin/ai-manager/schedules/${item.id}`, {
        method: 'DELETE',
        requireAuth: true,
      });
      showToast(`Automatisation « ${item.name} » supprimée.`, 'info');
      await onReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Impossible de supprimer.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await apiFetch('/api/admin/ai-manager/schedules', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          ...form,
          eventTrigger: form.scheduleType === 'event' ? form.eventTrigger : '',
        }),
      });
      showToast('Nouvelle automatisation enregistrée.', 'success');
      setShowCreate(false);
      setForm({
        agentCode: 'admin',
        name: '',
        description: '',
        scheduleType: 'cron',
        cronFrequency: 'daily',
        runHourUtc: 7,
        runDayOfWeek: 1,
        runDayOfMonth: 1,
        eventTrigger: 'new_service_request',
        missionPromptTemplate: '',
        priority: 'normal',
      });
      await onReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur de création.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const renderCard = (item: AiScheduleRecord) => {
    const isBusy = busyId === item.id;
    const isSystemDefault = !item.code.startsWith('custom_');
    return (
      <div
        key={item.id}
        className="v7-glass-card rounded-2xl p-4 flex flex-col justify-between gap-3 border border-blue-100/80"
      >
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#EFF6FF] text-[#102A56] border border-blue-200/80">
                  {item.agentName || item.agentCode}
                </span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                  {item.scheduleType === 'cron'
                    ? `${FREQ_LABELS[item.cronFrequency || 'daily'] || item.cronFrequency}${
                        item.cronFrequency === 'weekly' && item.runDayOfWeek !== null
                          ? ` · ${DAY_OF_WEEK_LABELS[item.runDayOfWeek]}`
                          : ''
                      }${
                        item.cronFrequency === 'monthly' && item.runDayOfMonth !== null
                          ? ` · Jour ${item.runDayOfMonth}`
                          : ''
                      }${
                        item.cronFrequency !== 'hourly' && item.runHourUtc !== null
                          ? ` (${String(item.runHourUtc).padStart(2, '0')}h UTC)`
                          : ''
                      }`
                    : EVENT_LABELS[item.eventTrigger || ''] || item.eventTrigger}
                </span>
              </div>
              <h4 className="mt-1.5 text-sm font-bold text-[#0B1537]">{item.name}</h4>
              {item.description && (
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{item.description}</p>
              )}
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void toggleSchedule(item)}
              aria-label={item.isEnabled ? 'Désactiver' : 'Activer'}
              className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                item.isEnabled
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                  : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
              }`}
            >
              {item.isEnabled ? 'Active' : 'En pause'}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-[11px] text-slate-500">
            <div>
              <span className="block text-slate-400">Exécutions</span>
              <span className="font-semibold text-[#0B1537] tabular-nums">{item.runCount}</span>
            </div>
            <div>
              <span className="block text-slate-400">Dernière exécution</span>
              <span className="font-medium text-slate-700">
                {item.lastRunAt ? formatDateTime(item.lastRunAt) : 'Jamais'}
              </span>
            </div>
            {item.scheduleType === 'cron' && (
              <div>
                <span className="block text-slate-400">Prochaine échéance</span>
                <span className="font-medium text-slate-700">
                  {item.nextRunAt ? formatDateTime(item.nextRunAt) : '—'}
                </span>
              </div>
            )}
          </div>
          {item.lastError && (
            <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
              Dernière erreur : {item.lastError}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void runNow(item)}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors disabled:opacity-60 cursor-pointer"
          >
            {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>Exécuter maintenant</span>
          </button>
          {!isSystemDefault && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void removeSchedule(item)}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Supprimer</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#0B1537]">
            Automatisations & Déclencheurs serveur
          </h3>
          <p className="text-xs text-slate-600">
            Exécutées en arrière-plan par le serveur (toutes les 60 s) ou via le webhook Cron externe,
            même lorsqu’aucun navigateur administrateur n’est ouvert.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-2 h-9 px-4 rounded-xl text-xs font-semibold bg-[#0B1537] hover:bg-[#102A56] text-white transition-colors shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Nouvelle automatisation</span>
        </button>
      </div>

      <section className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#102A56]">
          <CalendarClock className="w-4 h-4 text-[#2563EB]" />
          <span>Rapports & veilles planifiés ({cronList.length})</span>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {cronList.map(renderCard)}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#102A56]">
          <Zap className="w-4 h-4 text-[#2563EB]" />
          <span>Déclencheurs événementiels asynchrones ({eventList.length})</span>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {eventList.map(renderCard)}
        </div>
      </section>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-[#0B1537]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-blue-100 shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold text-[#0B1537]">Créer une automatisation IA</h4>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreate(e)} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="font-semibold text-[#0B1537]">Agent responsable</span>
                  <select
                    value={form.agentCode}
                    onChange={(e) => setForm({ ...form, agentCode: e.target.value as AiAgentCode })}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-slate-800"
                  >
                    {agents.map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 block">
                  <span className="font-semibold text-[#0B1537]">Type de déclenchement</span>
                  <select
                    value={form.scheduleType}
                    onChange={(e) =>
                      setForm({ ...form, scheduleType: e.target.value as 'cron' | 'event' })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-slate-800"
                  >
                    <option value="cron">Planifié (Cron)</option>
                    <option value="event">Événement plateforme</option>
                  </select>
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="font-semibold text-[#0B1537]">Nom</span>
                <input
                  required
                  minLength={3}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ex. Synthèse commerciale du vendredi"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200"
                />
              </label>

              <label className="space-y-1 block">
                <span className="font-semibold text-[#0B1537]">Description</span>
                <input
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Objectif opérationnel de la tâche"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200"
                />
              </label>

              {form.scheduleType === 'cron' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="space-y-1 block">
                    <span className="font-semibold text-[#0B1537]">Fréquence</span>
                    <select
                      value={form.cronFrequency}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          cronFrequency: e.target.value as 'hourly' | 'daily' | 'weekly' | 'monthly',
                        })
                      }
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                    >
                      <option value="hourly">Horaire</option>
                      <option value="daily">Quotidien</option>
                      <option value="weekly">Hebdomadaire</option>
                      <option value="monthly">Mensuel</option>
                    </select>
                  </label>
                  {form.cronFrequency !== 'hourly' && (
                    <label className="space-y-1 block">
                      <span className="font-semibold text-[#0B1537]">Heure (UTC)</span>
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={form.runHourUtc}
                        onChange={(e) => setForm({ ...form, runHourUtc: Number(e.target.value) })}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200"
                      />
                    </label>
                  )}
                  {form.cronFrequency === 'weekly' && (
                    <label className="space-y-1 block">
                      <span className="font-semibold text-[#0B1537]">Jour</span>
                      <select
                        value={form.runDayOfWeek}
                        onChange={(e) => setForm({ ...form, runDayOfWeek: Number(e.target.value) })}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                      >
                        {DAY_OF_WEEK_LABELS.map((d, idx) => (
                          <option key={d} value={idx}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {form.cronFrequency === 'monthly' && (
                    <label className="space-y-1 block">
                      <span className="font-semibold text-[#0B1537]">Jour du mois</span>
                      <input
                        type="number"
                        min={1}
                        max={28}
                        value={form.runDayOfMonth}
                        onChange={(e) => setForm({ ...form, runDayOfMonth: Number(e.target.value) })}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200"
                      />
                    </label>
                  )}
                </div>
              ) : (
                <label className="space-y-1 block">
                  <span className="font-semibold text-[#0B1537]">Événement déclencheur</span>
                  <select
                    value={form.eventTrigger}
                    onChange={(e) => setForm({ ...form, eventTrigger: e.target.value })}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white"
                  >
                    {Object.entries(EVENT_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="space-y-1 block">
                <span className="font-semibold text-[#0B1537]">Consigne de mission</span>
                <textarea
                  required
                  minLength={10}
                  rows={4}
                  value={form.missionPromptTemplate}
                  onChange={(e) => setForm({ ...form, missionPromptTemplate: e.target.value })}
                  placeholder="Décrivez précisément la mission que l’agent doit exécuter..."
                  className="w-full p-3 rounded-lg border border-slate-200"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="h-9 px-4 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Enregistrer</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// =========================================================================
// TAB 6 — MÉMOIRE OPÉRATIONNELLE STRUCTURÉE
// =========================================================================
export function AiMemoryTab({
  memories,
  agents,
  apiFetch,
  showToast,
  onReload,
}: {
  memories: AiMemoryRecord[];
  agents: AiAgentRecord[];
  apiFetch: ApiFetchFn;
  showToast: ShowToastFn;
  onReload: () => Promise<void>;
}) {
  const [trustFilter, setTrustFilter] = useState<'all' | AiMemoryTrustLevel>('all');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<AiMemoryRecord | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    agentId: '' as string,
    category: 'validated_instruction' as AiMemoryCategory,
    trustLevel: 'validated' as AiMemoryTrustLevel,
    title: '',
    content: '',
    tagsText: '',
    isActive: true,
  });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return memories.filter((m) => {
      if (trustFilter !== 'all' && m.trustLevel !== trustFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.content.toLowerCase().includes(q) ||
        (m.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [memories, trustFilter, query]);

  const openNew = () => {
    setEditing(null);
    setForm({
      agentId: '',
      category: 'validated_instruction',
      trustLevel: 'validated',
      title: '',
      content: '',
      tagsText: '',
      isActive: true,
    });
    setShowModal(true);
  };

  const openEdit = (m: AiMemoryRecord) => {
    setEditing(m);
    setForm({
      agentId: m.agentId ? String(m.agentId) : '',
      category: m.category,
      trustLevel: m.trustLevel,
      title: m.title,
      content: m.content,
      tagsText: (m.tags || []).join(', '),
      isActive: m.isActive,
    });
    setShowModal(true);
  };

  const saveMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        agentId: form.agentId ? Number(form.agentId) : null,
        category: form.category,
        trustLevel: form.trustLevel,
        title: form.title.trim(),
        content: form.content.trim(),
        tags: form.tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 8),
        isActive: form.isActive,
      };
      if (editing) {
        await apiFetch(`/api/admin/ai-manager/memory/${editing.id}`, {
          method: 'PATCH',
          requireAuth: true,
          body: JSON.stringify(payload),
        });
        showToast('Entrée mémoire mise à jour.', 'success');
      } else {
        await apiFetch('/api/admin/ai-manager/memory', {
          method: 'POST',
          requireAuth: true,
          body: JSON.stringify(payload),
        });
        showToast('Entrée ajoutée à la mémoire opérationnelle.', 'success');
      }
      setShowModal(false);
      await onReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur d’enregistrement.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const promoteProposal = async (m: AiMemoryRecord) => {
    try {
      await apiFetch(`/api/admin/ai-manager/memory/${m.id}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({
          trustLevel: 'validated',
          category: 'validated_instruction',
          isActive: true,
        }),
      });
      showToast(`« ${m.title} » promue en consigne validée.`, 'success');
      await onReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Échec de validation.', 'error');
    }
  };

  const deleteMemory = async (m: AiMemoryRecord) => {
    try {
      await apiFetch(`/api/admin/ai-manager/memory/${m.id}`, {
        method: 'DELETE',
        requireAuth: true,
      });
      showToast(`Entrée « ${m.title} » supprimée.`, 'info');
      await onReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Suppression impossible.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#0B1537]">Mémoire opérationnelle contrôlée</h3>
          <p className="text-xs text-slate-600">
            Les conversations publiques ou brutes ne sont jamais enregistrées automatiquement comme
            règles permanentes. Seules les entrées <strong>officielles</strong> ou{' '}
            <strong>validées</strong> guident les agents.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 h-9 px-4 rounded-xl text-xs font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Ajouter une règle</span>
        </button>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'official', 'validated', 'temporary', 'ai_proposal'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setTrustFilter(lvl)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                trustFilter === lvl
                  ? 'bg-[#0B1537] text-white border-[#0B1537]'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300'
              }`}
            >
              {lvl === 'all' ? 'Toutes' : TRUST_META[lvl].label}
            </button>
          ))}
        </div>
        <div className="relative w-full md:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher une règle..."
            className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="v7-glass-card rounded-2xl p-10 text-center text-xs text-slate-500">
          <Brain className="w-8 h-8 mx-auto mb-2 text-blue-300" />
          Aucune entrée mémoire ne correspond à ce filtre.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((m) => {
            const tm = TRUST_META[m.trustLevel] || TRUST_META.validated;
            return (
              <div
                key={m.id}
                className="v7-glass-card rounded-2xl p-4 space-y-2.5 border border-blue-100/80"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${tm.badgeClass}`}
                    >
                      {tm.label}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                      {MEMORY_CATEGORY_LABELS[m.category] || m.category}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#EFF6FF] text-[#102A56]">
                      {m.agentName || 'Tous les agents'}
                    </span>
                  </div>
                  {!m.isActive && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-200 text-slate-600">
                      Inactive
                    </span>
                  )}
                </div>

                <h4 className="text-sm font-bold text-[#0B1537]">{m.title}</h4>
                <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                  {m.content}
                </p>

                {m.tags && m.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {m.tags.map((tag) => (
                      <span
                        key={tag}
                        className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-400">
                  <span>Mis à jour : {formatDateTime(m.updatedAt)}</span>
                  <div className="flex items-center gap-1.5">
                    {m.trustLevel === 'ai_proposal' && (
                      <button
                        type="button"
                        onClick={() => void promoteProposal(m)}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        <span>Valider</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEdit(m)}
                      className="h-7 px-2.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium cursor-pointer"
                    >
                      Modifier
                    </button>
                    {m.trustLevel !== 'official' && (
                      <button
                        type="button"
                        onClick={() => void deleteMemory(m)}
                        aria-label="Supprimer"
                        className="h-7 px-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-[#0B1537]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-blue-100 shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold text-[#0B1537]">
                {editing ? 'Modifier la règle mémoire' : 'Nouvelle règle mémoire'}
              </h4>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void saveMemory(e)} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="space-y-1 block">
                  <span className="font-semibold text-[#0B1537]">Portée</span>
                  <select
                    value={form.agentId}
                    onChange={(e) => setForm({ ...form, agentId: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="">Tous les agents</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 block">
                  <span className="font-semibold text-[#0B1537]">Confiance</span>
                  <select
                    value={form.trustLevel}
                    onChange={(e) =>
                      setForm({ ...form, trustLevel: e.target.value as AiMemoryTrustLevel })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="official">Officiel</option>
                    <option value="validated">Validé</option>
                    <option value="temporary">Temporaire</option>
                    <option value="ai_proposal">Proposition IA</option>
                  </select>
                </label>
                <label className="space-y-1 block">
                  <span className="font-semibold text-[#0B1537]">Catégorie</span>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value as AiMemoryCategory })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  >
                    {Object.entries(MEMORY_CATEGORY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="space-y-1 block">
                <span className="font-semibold text-[#0B1537]">Titre</span>
                <input
                  required
                  minLength={3}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200"
                />
              </label>
              <label className="space-y-1 block">
                <span className="font-semibold text-[#0B1537]">Contenu / Consigne</span>
                <textarea
                  required
                  minLength={5}
                  rows={5}
                  value={form.content}
                  onChange={(e) => setForm({ ...form, content: e.target.value })}
                  className="w-full p-3 rounded-lg border border-slate-200"
                />
              </label>
              <label className="space-y-1 block">
                <span className="font-semibold text-[#0B1537]">Tags (séparés par virgules)</span>
                <input
                  value={form.tagsText}
                  onChange={(e) => setForm({ ...form, tagsText: e.target.value })}
                  placeholder="tarifs, academy, procédure"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200"
                />
              </label>
              <label className="inline-flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="rounded border-slate-300 text-[#2563EB]"
                />
                <span className="text-slate-700 font-medium">Entrée active dans le contexte IA</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="h-9 px-4 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Enregistrer</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// =========================================================================
// TAB 7 — NOTIFICATIONS IA (4 NIVEAUX + DÉDUPLICATION)
// =========================================================================
export function AiNotificationsTab({
  notifications,
  apiFetch,
  showToast,
  onReload,
  onOpenMission,
  onOpenApprovals,
}: {
  notifications: AiNotificationRecord[];
  apiFetch: ApiFetchFn;
  showToast: ShowToastFn;
  onReload: () => Promise<void>;
  onOpenMission: (missionId: number) => void;
  onOpenApprovals: () => void;
}) {
  const [severity, setSeverity] = useState<'all' | AiNotificationSeverity>('all');
  const [onlyUnread, setOnlyUnread] = useState(false);

  const counts = useMemo(() => {
    const c = { info: 0, attention: 0, important: 0, critical: 0, unread: 0 };
    for (const n of notifications) {
      c[n.severity] = (c[n.severity] || 0) + 1;
      if (!n.isRead) c.unread++;
    }
    return c;
  }, [notifications]);

  const list = useMemo(
    () =>
      notifications.filter((n) => {
        if (severity !== 'all' && n.severity !== severity) return false;
        if (onlyUnread && n.isRead) return false;
        return true;
      }),
    [notifications, severity, onlyUnread]
  );

  const markRead = async (id: number) => {
    try {
      await apiFetch(`/api/admin/ai-manager/notifications/${id}/read`, {
        method: 'PATCH',
        requireAuth: true,
      });
      await onReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur.', 'error');
    }
  };

  const markAllRead = async () => {
    try {
      await apiFetch('/api/admin/ai-manager/notifications/read-all', {
        method: 'POST',
        requireAuth: true,
      });
      showToast('Toutes les notifications IA sont marquées comme lues.', 'success');
      await onReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#0B1537]">
            Centre d’alertes & notifications IA
          </h3>
          <p className="text-xs text-slate-600">
            Déduplication automatique active pour éviter le spam d’alertes répétitives. Les alertes
            critiques sont relayées dans la cloche principale du tableau de bord.
          </p>
        </div>
        <button
          type="button"
          disabled={counts.unread === 0}
          onClick={() => void markAllRead()}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-semibold border border-blue-200 bg-white hover:bg-[#EFF6FF] text-[#102A56] disabled:opacity-50 cursor-pointer shrink-0"
        >
          <CheckCheck className="w-4 h-4 text-[#2563EB]" />
          <span>Tout marquer lu ({counts.unread})</span>
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {(['info', 'attention', 'important', 'critical'] as const).map((sev) => {
          const meta = SEVERITY_META[sev];
          const active = severity === sev;
          return (
            <button
              key={sev}
              type="button"
              onClick={() => setSeverity(active ? 'all' : sev)}
              className={`v7-glass-card rounded-xl p-3.5 text-left border transition-all cursor-pointer ${
                active ? 'ring-2 ring-[#2563EB] border-[#2563EB]' : 'border-blue-100/80'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md border ${meta.chip}`}>
                  {meta.icon}
                  {meta.label}
                </span>
                <span className="text-lg font-bold text-[#0B1537] tabular-nums">{counts[sev]}</span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between text-xs">
        <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
          <input
            type="checkbox"
            checked={onlyUnread}
            onChange={(e) => setOnlyUnread(e.target.checked)}
            className="rounded border-slate-300 text-[#2563EB]"
          />
          <span>Afficher uniquement les non lues</span>
        </label>
        <span className="text-slate-500">{list.length} alerte(s)</span>
      </div>

      {list.length === 0 ? (
        <div className="v7-glass-card rounded-2xl p-10 text-center text-xs text-slate-500">
          <Bell className="w-8 h-8 mx-auto mb-2 text-blue-300" />
          Aucune notification IA à afficher.
        </div>
      ) : (
        <div className="space-y-2.5">
          {list.map((n) => {
            const meta = SEVERITY_META[n.severity] || SEVERITY_META.info;
            return (
              <div
                key={n.id}
                className={`v7-glass-card rounded-xl p-4 border transition-colors ${
                  n.isRead ? 'border-slate-200/80 opacity-80' : 'border-blue-300 bg-white'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md border ${meta.chip}`}>
                        {meta.icon}
                        {meta.label}
                      </span>
                      {n.agentName && (
                        <span className="text-[11px] font-medium text-[#102A56] bg-[#EFF6FF] px-2 py-0.5 rounded">
                          {n.agentName}
                        </span>
                      )}
                      {!n.isRead && (
                        <span className="w-2 h-2 rounded-full bg-[#2563EB]" aria-label="Non lue" />
                      )}
                      <span className="text-[11px] text-slate-400">
                        {formatDateTime(n.createdAt)}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-[#0B1537]">{n.title}</h4>
                    <p className="text-xs text-slate-600 leading-relaxed">{n.message}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {n.missionId && (
                      <button
                        type="button"
                        onClick={() => onOpenMission(n.missionId!)}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-[11px] font-semibold bg-[#EFF6FF] text-[#1D4ED8] hover:bg-blue-100 cursor-pointer"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Mission
                      </button>
                    )}
                    {n.approvalId && (
                      <button
                        type="button"
                        onClick={onOpenApprovals}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 cursor-pointer"
                      >
                        Validation
                      </button>
                    )}
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => void markRead(n.id)}
                        className="h-7 px-2.5 rounded-lg text-[11px] font-medium border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        Marquer lu
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// =========================================================================
// TAB 8 — HISTORIQUE DES ACTIVITÉS (AUDIT LOGS + CSV)
// =========================================================================
export function AiAuditTab({ logs }: { logs: AiAuditLogRecord[] }) {
  const [query, setQuery] = useState('');
  const [sevFilter, setSevFilter] = useState<'all' | 'info' | 'warning' | 'critical'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((l) => {
      if (sevFilter !== 'all' && l.severity !== sevFilter) return false;
      if (!q) return true;
      return (
        l.summary.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.actorLabel.toLowerCase().includes(q) ||
        (l.agentName || '').toLowerCase().includes(q)
      );
    });
  }, [logs, query, sevFilter]);

  const handleExport = () => {
    downloadCsv(
      `ludo-ai-audit-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Gravité', 'Acteur', 'Agent', 'Action', 'Résumé', 'IP'],
      filtered.map((l) => [
        formatDateTime(l.createdAt),
        l.severity,
        `${l.actorType}:${l.actorLabel}`,
        l.agentName || '',
        l.action,
        l.summary,
        l.ipAddress || '',
      ])
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#0B1537]">Journal d’audit immuable IA</h3>
          <p className="text-xs text-slate-600">
            Traçabilité complète des actions, validations humaines, refus, alertes et modifications de
            permissions.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-semibold bg-white border border-blue-200 text-[#102A56] hover:bg-[#EFF6FF] shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#2563EB]" />
          <span>Exporter CSV</span>
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'info', 'warning', 'critical'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSevFilter(s)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold border cursor-pointer ${
                sevFilter === s
                  ? 'bg-[#0B1537] text-white border-[#0B1537]'
                  : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              {s === 'all' ? 'Tout' : s === 'info' ? 'Info' : s === 'warning' ? 'Attention' : 'Critique'}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrer par action, acteur..."
            className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs"
          />
        </div>
      </div>

      <div className="v7-glass-card rounded-2xl border border-blue-100/80 overflow-hidden">
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#EFF6FF]/80 text-[#0B1537]">
              <tr>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Acteur</th>
                <th className="px-4 py-3 font-semibold">Agent</th>
                <th className="px-4 py-3 font-semibold">Action</th>
                <th className="px-4 py-3 font-semibold">Résumé</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Aucune entrée d’audit.
                  </td>
                </tr>
              ) : (
                filtered.map((l) => (
                  <tr key={l.id} className="hover:bg-[#EFF6FF]/40">
                    <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDateTime(l.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-[#0B1537] whitespace-nowrap">
                      {l.actorLabel}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                      {l.agentName || '—'}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span
                        className={`font-mono text-[11px] px-2 py-0.5 rounded border ${
                          l.severity === 'critical'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : l.severity === 'warning'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {l.action}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 max-w-md">{l.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="md:hidden divide-y divide-slate-100 bg-white/80">
          {filtered.map((l) => (
            <div key={l.id} className="p-3.5 space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-semibold text-[#102A56]">{l.action}</span>
                <span className="text-[11px] text-slate-400">{formatDateTime(l.createdAt)}</span>
              </div>
              <p className="text-slate-700">{l.summary}</p>
              <p className="text-[11px] text-slate-500">
                {l.actorLabel} {l.agentName ? `· ${l.agentName}` : ''}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// TAB 9 — PARAMÈTRES IA (READ-ONLY ENV PROVIDERS — ZÉRO CHAMP CLÉ API)
// =========================================================================
export function AiSettingsTab({
  settings,
  apiFetch,
  showToast,
  onReload,
}: {
  settings: AiSystemSettingsRecord | null;
  apiFetch: ApiFetchFn;
  showToast: ShowToastFn;
  onReload: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<AiSystemSettingsRecord | null>(settings);
  const [saving, setSaving] = useState(false);
  const [copiedCron, setCopiedCron] = useState(false);

  // Sync draft when server reloads and user is not mid-edit
  const active = draft && settings && draft.id === settings.id ? draft : settings;

  if (!active) {
    return (
      <div className="v7-glass-card rounded-2xl p-8 text-center text-xs text-slate-500">
        Chargement des paramètres IA...
      </div>
    );
  }

  const patch = <K extends keyof AiSystemSettingsRecord>(
    key: K,
    val: AiSystemSettingsRecord[K]
  ) => {
    setDraft({ ...active, [key]: val });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/admin/ai-manager/settings', {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({
          globalEnabled: active.globalEnabled,
          backgroundWorkerEnabled: active.backgroundWorkerEnabled,
          defaultProvider: active.defaultProvider,
          defaultModel: active.defaultModel,
          defaultThinkingLevel: active.defaultThinkingLevel,
          globalDailyTokenLimit: Number(active.globalDailyTokenLimit),
          globalDailyMissionLimit: Number(active.globalDailyMissionLimit),
          maxRequestsPerMinute: Number(active.maxRequestsPerMinute),
          usdToXafRate: Number(active.usdToXafRate),
          inputTokenPricePerMillionUsd: String(active.inputTokenPricePerMillionUsd),
          outputTokenPricePerMillionUsd: String(active.outputTokenPricePerMillionUsd),
          notifyOnApproval: active.notifyOnApproval,
          notifyOnCriticalAnomaly: active.notifyOnCriticalAnomaly,
          notifyOnAgentError: active.notifyOnAgentError,
          notifyOnReport: active.notifyOnReport,
          dedupeWindowMinutes: Number(active.dedupeWindowMinutes),
        }),
      });
      showToast('Paramètres LUDO AI MANAGER enregistrés.', 'success');
      setDraft(null);
      await onReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur d’enregistrement.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const providers = settings?.providersStatus;
  const cronUrl = `${window.location.origin}/api/cron/ai-tick`;

  const copyCron = async () => {
    try {
      await navigator.clipboard.writeText(
        `curl -X POST "${cronUrl}" -H "Authorization: Bearer $CRON_SECRET"`
      );
      setCopiedCron(true);
      window.setTimeout(() => setCopiedCron(false), 1800);
    } catch {
      setCopiedCron(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
      {/* Kill switch & worker */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="v7-glass-card rounded-2xl p-5 border border-blue-100/80 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0B1537]">
              <Power className="w-4 h-4 text-[#2563EB]" />
              <span>Interrupteur général (Kill-switch)</span>
            </div>
            <p className="text-xs text-slate-600">
              Suspend immédiatement l’ensemble des agents, missions, chats publics et automatisations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => patch('globalEnabled', !active.globalEnabled)}
            className={`shrink-0 h-9 px-4 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              active.globalEnabled
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-red-600 text-white border-red-600'
            }`}
          >
            {active.globalEnabled ? 'ACTIF' : 'COUPÉ'}
          </button>
        </div>

        <div className="v7-glass-card rounded-2xl p-5 border border-blue-100/80 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0B1537]">
              <Clock className="w-4 h-4 text-[#2563EB]" />
              <span>Worker d’arrière-plan serveur</span>
            </div>
            <p className="text-xs text-slate-600">
              Vérifie les rapports planifiés et déclencheurs d’événements toutes les 60 secondes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => patch('backgroundWorkerEnabled', !active.backgroundWorkerEnabled)}
            className={`shrink-0 h-9 px-4 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              active.backgroundWorkerEnabled
                ? 'bg-[#2563EB] text-white border-[#2563EB]'
                : 'bg-slate-200 text-slate-700 border-slate-300'
            }`}
          >
            {active.backgroundWorkerEnabled ? 'ACTIF' : 'PAUSE'}
          </button>
        </div>
      </div>

      {/* Read-only server providers status — NO API key inputs */}
      <div className="v7-glass-card rounded-2xl p-5 border border-blue-100/80 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0B1537]">
            <Server className="w-4 h-4 text-[#2563EB]" />
            <span>Fournisseurs IA détectés côté serveur (lecture seule)</span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
            <ShieldCheck className="w-3.5 h-3.5" />
            Secrets protégés côté serveur uniquement
          </span>
        </div>
        <p className="text-xs text-slate-600">
          Par sécurité, aucune clé API n’est saisie ou stockée dans le navigateur. Configurez les
          variables d’environnement serveur (<code className="font-mono">GEMINI_API_KEY</code>, et en
          option <code className="font-mono">OPENAI_API_KEY</code>,{' '}
          <code className="font-mono">ANTHROPIC_API_KEY</code>,{' '}
          <code className="font-mono">CRON_SECRET</code>).
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {(['gemini', 'openai', 'anthropic'] as const).map((key) => {
            const info = providers?.[key];
            const configured = Boolean(info?.configured);
            return (
              <div
                key={key}
                className="p-3.5 rounded-xl bg-white border border-slate-200/90 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#0B1537] capitalize">
                    {info?.label || key}
                  </span>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                      configured
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-500 border-slate-200'
                    }`}
                  >
                    {configured ? 'Configuré' : 'Non configuré'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 font-mono truncate">
                  {info?.activeModels?.join(', ') || 'Adaptateur prêt'}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Default model & quotas */}
      <div className="v7-glass-card rounded-2xl p-5 border border-blue-100/80 space-y-4 text-xs">
        <div className="flex items-center gap-2 text-sm font-bold text-[#0B1537]">
          <Sliders className="w-4 h-4 text-[#2563EB]" />
          <span>Modèle par défaut, quotas & tarification estimée</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1 block">
            <span className="font-semibold text-[#0B1537]">Fournisseur par défaut</span>
            <select
              value={active.defaultProvider}
              onChange={(e) => patch('defaultProvider', e.target.value as AiProvider)}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white"
            >
              <option value="gemini">Google Gemini (actif)</option>
              <option value="openai">OpenAI (extensible)</option>
              <option value="anthropic">Anthropic (extensible)</option>
            </select>
          </label>
          <label className="space-y-1 block">
            <span className="font-semibold text-[#0B1537]">Modèle par défaut</span>
            <select
              value={active.defaultModel}
              onChange={(e) => patch('defaultModel', e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white"
            >
              <option value="gemini-4-hydrogen">gemini-4-hydrogen (raisonnement)</option>
              <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (rapide & économique)</option>
              <option value="gpt-4o-mini">gpt-4o-mini (OpenAI)</option>
              <option value="claude-3-5-sonnet-latest">claude-3-5-sonnet-latest (Anthropic)</option>
            </select>
          </label>
          <label className="space-y-1 block">
            <span className="font-semibold text-[#0B1537]">Profondeur de réflexion</span>
            <select
              value={active.defaultThinkingLevel}
              onChange={(e) => patch('defaultThinkingLevel', e.target.value as AiThinkingLevel)}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white"
            >
              <option value="LOW">LOW (rapide)</option>
              <option value="MEDIUM">MEDIUM (équilibré)</option>
              <option value="HIGH">HIGH (approfondi)</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1 block">
            <span className="font-semibold text-[#0B1537]">Plafond tokens / jour</span>
            <input
              type="number"
              min={5000}
              max={20000000}
              value={active.globalDailyTokenLimit}
              onChange={(e) => patch('globalDailyTokenLimit', Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 tabular-nums"
            />
          </label>
          <label className="space-y-1 block">
            <span className="font-semibold text-[#0B1537]">Plafond missions / jour</span>
            <input
              type="number"
              min={5}
              max={2000}
              value={active.globalDailyMissionLimit}
              onChange={(e) => patch('globalDailyMissionLimit', Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 tabular-nums"
            />
          </label>
          <label className="space-y-1 block">
            <span className="font-semibold text-[#0B1537]">Requêtes max / minute (RPM)</span>
            <input
              type="number"
              min={1}
              max={120}
              value={active.maxRequestsPerMinute}
              onChange={(e) => patch('maxRequestsPerMinute', Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 tabular-nums"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1 block">
            <span className="font-semibold text-[#0B1537]">Taux conversion 1 USD → FCFA</span>
            <input
              type="number"
              min={100}
              max={2000}
              value={active.usdToXafRate}
              onChange={(e) => patch('usdToXafRate', Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 tabular-nums"
            />
          </label>
          <label className="space-y-1 block">
            <span className="font-semibold text-[#0B1537]">Tarif entrée (USD / 1M tokens)</span>
            <input
              value={active.inputTokenPricePerMillionUsd}
              onChange={(e) => patch('inputTokenPricePerMillionUsd', e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono"
            />
          </label>
          <label className="space-y-1 block">
            <span className="font-semibold text-[#0B1537]">Tarif sortie (USD / 1M tokens)</span>
            <input
              value={active.outputTokenPricePerMillionUsd}
              onChange={(e) => patch('outputTokenPricePerMillionUsd', e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
          {(
            [
              ['notifyOnApproval', 'Notifier validations'],
              ['notifyOnCriticalAnomaly', 'Notifier anomalies critiques'],
              ['notifyOnAgentError', 'Notifier erreurs IA'],
              ['notifyOnReport', 'Notifier rapports'],
            ] as const
          ).map(([field, label]) => (
            <label key={field} className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(active[field])}
                onChange={(e) => patch(field, e.target.checked)}
                className="rounded border-slate-300 text-[#2563EB]"
              />
              <span className="text-slate-700 font-medium">{label}</span>
            </label>
          ))}
          <label className="space-y-1 block">
            <span className="font-semibold text-[#0B1537]">Déduplication (min)</span>
            <input
              type="number"
              min={5}
              max={1440}
              value={active.dedupeWindowMinutes}
              onChange={(e) => patch('dedupeWindowMinutes', Number(e.target.value))}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-200 tabular-nums"
            />
          </label>
        </div>
      </div>

      {/* External cron webhook guide */}
      <div className="v7-glass-card rounded-2xl p-5 border border-blue-100/80 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 font-bold text-[#0B1537] text-sm">
            <BookMarked className="w-4 h-4 text-[#2563EB]" />
            <span>Webhook Cron externe (optionnel — Vercel / Cloud Scheduler)</span>
          </div>
          <span
            className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
              providers?.cronSecretConfigured
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {providers?.cronSecretConfigured
              ? 'CRON_SECRET configuré'
              : 'CRON_SECRET non défini (worker interne actif)'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#0B1537] text-blue-100 font-mono text-[11px] overflow-x-auto">
          <code className="whitespace-nowrap">
            POST {cronUrl} · Authorization: Bearer $CRON_SECRET
          </code>
          <button
            type="button"
            onClick={() => void copyCron()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white shrink-0 cursor-pointer"
          >
            {copiedCron ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            <span>{copiedCron ? 'Copié' : 'Copier'}</span>
          </button>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 h-10 px-6 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold shadow-sm disabled:opacity-60 cursor-pointer"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
          <span>Enregistrer les paramètres IA</span>
        </button>
      </div>
    </form>
  );
}

// =========================================================================
// TAB 10 — CONSOMMATION & COÛTS RÉELS (RECHARTS + CSV)
// =========================================================================
export function AiUsageTab({
  usage,
  periodDays,
  loading,
  onChangePeriod,
}: {
  usage: AiUsageSummaryResponse | null;
  periodDays: 7 | 14 | 30 | 90;
  loading: boolean;
  onChangePeriod: (days: 7 | 14 | 30 | 90) => void;
}) {
  const handleExport = () => {
    if (!usage) return;
    downloadCsv(
      `ludo-ai-usage-${periodDays}j-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Agent', 'Fournisseur', 'Modèle', 'Opération', 'Entrée', 'Sortie', 'Total tokens', 'Coût FCFA', 'Latence ms', 'Statut'],
      usage.recentCalls.map((c) => [
        formatDateTime(c.createdAt),
        c.agentName,
        c.provider,
        c.model,
        c.operationType,
        c.promptTokens,
        c.completionTokens,
        c.totalTokens,
        c.estimatedCostXaf,
        c.latencyMs,
        c.success ? 'OK' : c.errorCode || 'Erreur',
      ])
    );
  };

  if (loading && !usage) {
    return (
      <div className="v7-glass-card rounded-2xl p-10 text-center text-xs text-slate-500">
        <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#2563EB]" />
        Chargement de la consommation réelle...
      </div>
    );
  }

  if (!usage) return null;

  const tokenPct = Math.min(
    100,
    usage.today.dailyTokenLimit > 0
      ? Math.round((usage.today.tokens / usage.today.dailyTokenLimit) * 100)
      : 0
  );
  const missionPct = Math.min(
    100,
    usage.today.dailyMissionLimit > 0
      ? Math.round((usage.today.missions / usage.today.dailyMissionLimit) * 100)
      : 0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#0B1537]">Consommation réelle & coûts estimés</h3>
          <p className="text-xs text-slate-600">{usage.pricingNote}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex rounded-xl border border-blue-200 bg-white p-0.5 text-xs">
            {([7, 14, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onChangePeriod(d)}
                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                  periodDays === d ? 'bg-[#2563EB] text-white' : 'text-slate-600 hover:text-[#0B1537]'
                }`}
              >
                {d}j
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-semibold bg-white border border-blue-200 text-[#102A56] hover:bg-[#EFF6FF] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="v7-glass-card rounded-2xl p-4 border border-blue-100/80">
          <p className="text-[11px] font-medium text-slate-500">Appels API ({periodDays}j)</p>
          <p className="text-2xl font-bold text-[#0B1537] tabular-nums mt-1">
            {usage.totals.calls.toLocaleString('fr-FR')}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {usage.totals.successfulCalls} réussis · {usage.totals.failedCalls} erreurs
          </p>
        </div>
        <div className="v7-glass-card rounded-2xl p-4 border border-blue-100/80">
          <p className="text-[11px] font-medium text-slate-500">Tokens consommés</p>
          <p className="text-2xl font-bold text-[#0B1537] tabular-nums mt-1">
            {usage.totals.totalTokens.toLocaleString('fr-FR')}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {usage.totals.promptTokens.toLocaleString('fr-FR')} in ·{' '}
            {usage.totals.completionTokens.toLocaleString('fr-FR')} out
          </p>
        </div>
        <div className="v7-glass-card rounded-2xl p-4 border border-blue-100/80">
          <p className="text-[11px] font-medium text-slate-500">Coût estimé ({periodDays}j)</p>
          <p className="text-2xl font-bold text-[#2563EB] tabular-nums mt-1">
            {formatXaf(Math.round(usage.totals.estimatedCostXaf))}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            ≈ ${usage.totals.estimatedCostUsd.toFixed(4)} USD
          </p>
        </div>
        <div className="v7-glass-card rounded-2xl p-4 border border-blue-100/80">
          <p className="text-[11px] font-medium text-slate-500">Latence moyenne</p>
          <p className="text-2xl font-bold text-[#0B1537] tabular-nums mt-1">
            {usage.totals.avgLatencyMs.toLocaleString('fr-FR')} ms
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Aujourd’hui : {formatXaf(Math.round(usage.today.estimatedCostXaf))}
          </p>
        </div>
      </div>

      {/* Quotas progress bars (native <progress> without inline styles) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="v7-glass-card rounded-2xl p-4 border border-blue-100/80 space-y-2 text-xs">
          <div className="flex justify-between font-semibold text-[#0B1537]">
            <span>Quota tokens du jour</span>
            <span className="tabular-nums">
              {usage.today.tokens.toLocaleString('fr-FR')} /{' '}
              {usage.today.dailyTokenLimit.toLocaleString('fr-FR')} ({tokenPct} %)
            </span>
          </div>
          <progress
            value={usage.today.tokens}
            max={Math.max(1, usage.today.dailyTokenLimit)}
            className="w-full h-2.5 rounded-full overflow-hidden accent-[#2563EB]"
          />
        </div>
        <div className="v7-glass-card rounded-2xl p-4 border border-blue-100/80 space-y-2 text-xs">
          <div className="flex justify-between font-semibold text-[#0B1537]">
            <span>Quota missions du jour</span>
            <span className="tabular-nums">
              {usage.today.missions} / {usage.today.dailyMissionLimit} ({missionPct} %)
            </span>
          </div>
          <progress
            value={usage.today.missions}
            max={Math.max(1, usage.today.dailyMissionLimit)}
            className="w-full h-2.5 rounded-full overflow-hidden accent-[#102A56]"
          />
        </div>
      </div>

      {/* Recharts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="v7-glass-card rounded-2xl p-5 border border-blue-100/80 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0B1537]">
            <Coins className="w-4 h-4 text-[#2563EB]" />
            <span>Évolution journalière des tokens</span>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={usage.byDay}>
                <defs>
                  <linearGradient id="aiTokensGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="totalTokens"
                  name="Tokens"
                  stroke="#2563EB"
                  strokeWidth={2}
                  fill="url(#aiTokensGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="v7-glass-card rounded-2xl p-5 border border-blue-100/80 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0B1537]">
            <Brain className="w-4 h-4 text-[#2563EB]" />
            <span>Tokens consommés par agent</span>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={usage.byAgent}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="agentCode" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="totalTokens" name="Tokens" radius={[6, 6, 0, 0]}>
                  {usage.byAgent.map((entry, idx) => (
                    <Cell key={`${entry.agentCode}-${idx}`} fill={entry.color || '#2563EB'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent API calls */}
      <div className="v7-glass-card rounded-2xl border border-blue-100/80 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 text-xs font-bold text-[#0B1537]">
          Derniers appels API enregistrés ({usage.recentCalls.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#EFF6FF]/70 text-[#0B1537]">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Date</th>
                <th className="px-4 py-2.5 font-semibold">Agent</th>
                <th className="px-4 py-2.5 font-semibold">Modèle</th>
                <th className="px-4 py-2.5 font-semibold">Opération</th>
                <th className="px-4 py-2.5 font-semibold text-right">Tokens</th>
                <th className="px-4 py-2.5 font-semibold text-right">Coût est.</th>
                <th className="px-4 py-2.5 font-semibold text-right">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white/80">
              {usage.recentCalls.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Aucun appel API sur cette période.
                  </td>
                </tr>
              ) : (
                usage.recentCalls.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2 text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDateTime(c.createdAt)}
                    </td>
                    <td className="px-4 py-2 font-medium text-[#0B1537] whitespace-nowrap">
                      {c.agentName}
                    </td>
                    <td className="px-4 py-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {c.model}
                    </td>
                    <td className="px-4 py-2 text-slate-600 whitespace-nowrap">{c.operationType}</td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums">
                      {c.totalTokens.toLocaleString('fr-FR')}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-700">
                      {formatXaf(Math.round(c.estimatedCostXaf))}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                          c.success
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-red-50 text-red-700 border-red-200'
                        }`}
                      >
                        {c.success ? `${c.latencyMs} ms` : c.errorCode || 'Erreur'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
