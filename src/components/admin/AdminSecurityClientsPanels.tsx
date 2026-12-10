import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpDown,
  Bell,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Lock,
  Save,
  ScanSearch,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { downloadCsv } from '../../lib/adminCsv';
import { formatDateTime, formatXaf, paymentMethodLabel } from '../../lib/format';
import type {
  AdminClientDetail,
  AdminClientSummary,
  AuditLogRecord,
  FraudAlertRecord,
  FraudSeverity,
  NotificationRecord,
} from '../../types/platform';
import { statusChipClasses } from './AdminOverviewView';

type ApiFetchFn = <T = unknown>(
  url: string,
  init?: RequestInit & { requireAuth?: boolean }
) => Promise<T>;
type ToastFn = (msg: string, tone?: 'info' | 'success' | 'error') => void;

/* ============================================================================
 * 1. GESTION DES CLIENTS + FICHE DÉTAILLÉE CLIENT
 * ============================================================================ */
interface ClientsPanelProps {
  clients: AdminClientSummary[];
  currentAdminId: number;
  mode?: 'users' | 'clients';
  apiFetch: ApiFetchFn;
  onRefresh: () => Promise<void>;
  showToast: ToastFn;
}

type UserSortKey = 'name' | 'role' | 'createdAt' | 'lastLoginAt' | 'spent' | 'status';
type DetailTabKey = 'profile' | 'orders' | 'payments' | 'courses' | 'activity' | 'notifications';

function AvatarInitials({
  name,
  email,
  avatarUrl,
  size = 'sm',
}: {
  name?: string | null;
  email: string;
  avatarUrl?: string | null;
  size?: 'sm' | 'md';
}) {
  const dim = size === 'md' ? 'w-11 h-11 text-sm' : 'w-8 h-8 text-[11px]';
  const source = (name || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2 ? `${parts[0][0]}${parts[1][0]}`.toUpperCase() : source.slice(0, 2).toUpperCase();
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  if (avatarUrl && !imgFailed) {
    return (
      <img
        src={avatarUrl}
        alt={source}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${dim} rounded-full object-cover border border-slate-200 shrink-0`}
      />
    );
  }
  return (
    <span
      className={`${dim} rounded-full bg-[#EFF6FF] border border-blue-200 text-[#0B1537] font-bold inline-flex items-center justify-center shrink-0`}
    >
      {initials}
    </span>
  );
}

export function AdminClientsPanel({
  clients,
  currentAdminId,
  mode = 'users',
  apiFetch,
  onRefresh,
  showToast,
}: ClientsPanelProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>(mode === 'clients' ? 'non_admin' : 'all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortKey, setSortKey] = useState<UserSortKey>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [detail, setDetail] = useState<AdminClientDetail | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTabKey>('profile');
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Authorized profile editing state inside detail drawer
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const toggleSort = (key: UserSortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' || key === 'role' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = clients.filter((c) => {
      if (roleFilter === 'non_admin' && c.role === 'admin') return false;
      else if (roleFilter !== 'all' && roleFilter !== 'non_admin' && c.role !== roleFilter)
        return false;
      const st = c.accountStatus || 'active';
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (q) {
        const hay = `${c.fullName} ${c.email} ${c.phone || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const mult = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (sortKey) {
        case 'name':
          return (a.fullName || a.email).localeCompare(b.fullName || b.email) * mult;
        case 'role':
          return a.role.localeCompare(b.role) * mult;
        case 'status':
          return (a.accountStatus || 'active').localeCompare(b.accountStatus || 'active') * mult;
        case 'spent':
          return (a.totalSpentXaf - b.totalSpentXaf) * mult;
        case 'lastLoginAt': {
          const ta = a.lastLoginAt ? new Date(a.lastLoginAt).getTime() : 0;
          const tb = b.lastLoginAt ? new Date(b.lastLoginAt).getTime() : 0;
          return (ta - tb) * mult;
        }
        default:
          return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * mult;
      }
    });
  }, [clients, search, roleFilter, statusFilter, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const rows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const openFiche = async (clientId: number) => {
    setLoadingDetail(true);
    setDetailTab('profile');
    try {
      const data = await apiFetch<AdminClientDetail>(`/api/admin/clients/${clientId}`, {
        requireAuth: true,
      });
      setDetail(data);
      setEditName(data.profile.fullName || '');
      setEditPhone(data.profile.phone || '');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Impossible de charger la fiche utilisateur.',
        'error'
      );
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleSaveUserProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSavingProfile(true);
    try {
      const updated = await apiFetch<AdminClientDetail['profile']>(
        `/api/admin/users/${detail.profile.id}/profile`,
        {
          method: 'PATCH',
          requireAuth: true,
          body: JSON.stringify({
            fullName: editName,
            phone: editPhone,
          }),
        }
      );
      setDetail({ ...detail, profile: updated });
      showToast('Informations utilisateur mises à jour.', 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Modification impossible.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRoleChange = async (userId: number, role: string) => {
    try {
      await apiFetch(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ role }),
      });
      showToast('Rôle RBAC mis à jour.', 'success');
      await onRefresh();
      if (detail && detail.profile.id === userId) {
        setDetail({
          ...detail,
          profile: { ...detail.profile, role: role as AdminClientDetail['profile']['role'] },
        });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur rôle.', 'error');
    }
  };

  const handleAccountStatus = async (
    userId: number,
    accountStatus: 'active' | 'restricted' | 'suspended'
  ) => {
    try {
      await apiFetch(`/api/admin/users/${userId}/status`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ accountStatus }),
      });
      showToast(`Statut du compte : ${accountStatus}.`, 'success');
      await onRefresh();
      if (detail && detail.profile.id === userId) {
        setDetail({ ...detail, profile: { ...detail.profile, accountStatus } });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur statut compte.', 'error');
    }
  };

  const exportClientsCsv = () => {
    downloadCsv(
      `ludo-${mode === 'users' ? 'utilisateurs' : 'clients'}-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Nom complet',
        'Email',
        'Téléphone',
        'Rôle',
        'Statut compte',
        'Commandes',
        'Formations',
        'Progression moy. (%)',
        'Total dépensé (FCFA)',
        'Inscrit le',
        'Dernière activité',
      ],
      filtered.map((c) => [
        c.fullName,
        c.email,
        c.phone || '',
        c.role,
        c.accountStatus || 'active',
        c.ordersCount,
        c.enrollmentsCount,
        c.avgProgress,
        c.totalSpentXaf,
        formatDateTime(c.createdAt, 'fr'),
        c.lastLoginAt ? formatDateTime(c.lastLoginAt, 'fr') : '—',
      ])
    );
    showToast(`${filtered.length} compte(s) exporté(s) en CSV.`, 'success');
  };

  const isOtherAdmin = (u: { id: number; role: string }) =>
    u.role === 'admin' && u.id !== currentAdminId;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1537] tracking-tight">
            {mode === 'clients' ? 'Gestion des clients' : 'Gestion des utilisateurs'}
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            {mode === 'clients'
              ? 'Annuaire des clients et apprenants, dépenses confirmées, commandes et progression.'
              : 'Comptes vérifiés, rôles RBAC sécurisés, édition autorisée, historique d’activités et export CSV.'}
          </p>
        </div>
        <button
          type="button"
          onClick={exportClientsCsv}
          className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold shadow-xs cursor-pointer self-start whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          Exporter CSV ({filtered.length})
        </button>
      </div>

      {/* Filters */}
      <div className="v7-glass-card rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
        <div className="sm:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Rechercher par nom, e-mail, téléphone..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full h-9 pl-9 pr-3 border border-slate-200 rounded-xl bg-[#F5F7FB] focus:bg-white focus:border-[#2563EB] outline-none"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 px-3 border border-slate-200 rounded-xl bg-[#F5F7FB] focus:bg-white text-[#0B1537]"
        >
          <option value="all">Tous les rôles ({clients.length})</option>
          <option value="non_admin">Clients &amp; apprenants</option>
          <option value="customer">Clients (customer)</option>
          <option value="student">Apprenants (student)</option>
          <option value="instructor">Formateurs (instructor)</option>
          <option value="admin">Administrateurs (admin)</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 px-3 border border-slate-200 rounded-xl bg-[#F5F7FB] focus:bg-white text-[#0B1537]"
        >
          <option value="all">Tous statuts</option>
          <option value="active">Actif</option>
          <option value="restricted">Restreint</option>
          <option value="suspended">Suspendu</option>
        </select>
      </div>

      {/* Table / Responsive Mobile Cards */}
      <div className="v7-glass-card rounded-2xl overflow-hidden">
        {rows.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Users className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-[#0B1537]">Aucun compte trouvé</p>
            <p className="text-xs text-[#64748B]">
              Modifiez vos filtres ou recherche pour afficher d’autres utilisateurs.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[980px] text-xs">
                <thead>
                  <tr className="bg-[#F5F7FB]/90 border-b border-slate-200 text-[11px] font-semibold text-[#64748B]">
                    <th className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => toggleSort('name')}
                        className="inline-flex items-center gap-1 hover:text-[#0B1537] cursor-pointer"
                      >
                        Utilisateur <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-3">Téléphone</th>
                    <th className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('role')}
                        className="inline-flex items-center gap-1 hover:text-[#0B1537] cursor-pointer"
                      >
                        Rôle <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('status')}
                        className="inline-flex items-center gap-1 hover:text-[#0B1537] cursor-pointer"
                      >
                        Statut <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('spent')}
                        className="inline-flex items-center gap-1 hover:text-[#0B1537] cursor-pointer"
                      >
                        Dépensé <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('createdAt')}
                        className="inline-flex items-center gap-1 hover:text-[#0B1537] cursor-pointer"
                      >
                        Inscription <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('lastLoginAt')}
                        className="inline-flex items-center gap-1 hover:text-[#0B1537] cursor-pointer"
                      >
                        Dernière activité <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((u) => {
                    const st = u.accountStatus || 'active';
                    const lockedAdmin = isOtherAdmin(u);
                    return (
                      <tr key={u.id} className="hover:bg-[#EFF6FF]/55 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <AvatarInitials
                              name={u.fullName}
                              email={u.email}
                              avatarUrl={u.avatarUrl}
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-[#0B1537] truncate max-w-[180px]">
                                {u.fullName || 'Sans nom'}
                              </p>
                              <p className="text-[11px] text-[#64748B] truncate max-w-[200px]">
                                {u.email}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {u.phone || '—'}
                        </td>
                        <td className="py-3 px-3">
                          <select
                            value={u.role}
                            disabled={u.id === currentAdminId || lockedAdmin}
                            title={
                              u.id === currentAdminId
                                ? 'Votre propre rôle est protégé'
                                : lockedAdmin
                                  ? 'Compte administrateur protégé'
                                  : 'Modifier le rôle RBAC'
                            }
                            onChange={(e) => void handleRoleChange(u.id, e.target.value)}
                            className="h-8 px-2 font-mono text-[11px] border border-slate-200 rounded-lg bg-white disabled:bg-slate-50 disabled:text-slate-500"
                          >
                            <option value="customer">customer</option>
                            <option value="student">student</option>
                            <option value="instructor">instructor</option>
                            <option value="admin">admin</option>
                          </select>
                        </td>
                        <td className="py-3 px-3">
                          <select
                            value={st}
                            disabled={u.id === currentAdminId || lockedAdmin}
                            onChange={(e) =>
                              void handleAccountStatus(
                                u.id,
                                e.target.value as 'active' | 'restricted' | 'suspended'
                              )
                            }
                            className={`h-8 px-2 text-[11px] font-semibold rounded-lg border disabled:opacity-70 ${
                              st === 'active'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : st === 'suspended'
                                  ? 'bg-red-50 border-red-200 text-red-700'
                                  : 'bg-amber-50 border-amber-200 text-amber-700'
                            }`}
                          >
                            <option value="active">Actif</option>
                            <option value="restricted">Restreint</option>
                            <option value="suspended">Suspendu</option>
                          </select>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-[#0B1537] whitespace-nowrap">
                          {formatXaf(u.totalSpentXaf, 'fr')}
                          <p className="text-[10px] font-normal text-[#64748B]">
                            {u.ordersCount} cmd · {u.enrollmentsCount} form.
                          </p>
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                          {formatDateTime(u.createdAt, 'fr')}
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                          {u.lastLoginAt ? formatDateTime(u.lastLoginAt, 'fr') : '—'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => void openFiche(u.id)}
                            className="h-8 px-3 rounded-lg bg-[#EFF6FF] hover:bg-[#2563EB] text-[#2563EB] hover:text-white font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Fiche
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {rows.map((u) => {
                const st = u.accountStatus || 'active';
                return (
                  <div key={u.id} className="p-4 space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarInitials
                          name={u.fullName}
                          email={u.email}
                          avatarUrl={u.avatarUrl}
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#0B1537] truncate">
                            {u.fullName || 'Sans nom'}
                          </p>
                          <p className="text-[11px] text-[#64748B] truncate">{u.email}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void openFiche(u.id)}
                        className="h-8 px-3 rounded-lg bg-[#EFF6FF] text-[#2563EB] font-semibold shrink-0 cursor-pointer"
                      >
                        Fiche
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                      <span className="font-mono">
                        {u.role} · {st === 'active' ? 'Actif' : st === 'suspended' ? 'Suspendu' : 'Restreint'}
                      </span>
                      <span className="font-mono font-bold text-[#0B1537] tabular-nums">
                        {formatXaf(u.totalSpentXaf, 'fr')}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {filtered.length > pageSize && (
          <div className="px-4 py-3 border-t border-slate-200/80 flex items-center justify-between text-xs text-[#64748B]">
            <span>
              Page {safePage} / {totalPages} · {filtered.length} compte(s)
            </span>
            <div className="inline-flex gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="h-8 w-8 rounded-lg border border-slate-200 bg-white inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="h-8 w-8 rounded-lg border border-slate-200 bg-white inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* V7 Slide-Over Detailed User Fiche */}
      <AnimatePresence>
        {(detail || loadingDetail) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setDetail(null);
            }}
            className="fixed inset-0 z-50 bg-[#0B1537]/50 backdrop-blur-xs flex justify-end"
            role="dialog"
            aria-modal="true"
            aria-label="Fiche détaillée utilisateur"
          >
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="w-full max-w-2xl bg-white/95 backdrop-blur-xl h-full overflow-y-auto shadow-2xl border-l border-slate-200 flex flex-col"
            >
              <div className="sticky top-0 z-10 v7-hero-banner text-white px-6 py-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {detail && (
                    <AvatarInitials
                      name={detail.profile.fullName}
                      email={detail.profile.email}
                      avatarUrl={detail.profile.avatarUrl}
                      size="md"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-[11px] text-blue-200">
                      Fiche utilisateur · Accès RBAC vérifié
                    </p>
                    <h2 className="font-display text-lg font-bold truncate">
                      {detail?.profile.fullName || detail?.profile.email || 'Chargement…'}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetail(null)}
                  aria-label="Fermer"
                  className="w-8 h-8 rounded-lg hover:bg-white/15 inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {loadingDetail && !detail ? (
                <div className="p-8 text-sm text-[#64748B]">Chargement du dossier complet…</div>
              ) : detail ? (
                <div className="flex-1 flex flex-col">
                  {/* Drawer Tabs */}
                  <div className="px-6 pt-3 pb-2 border-b border-slate-200 bg-[#F5F7FB] flex items-center gap-1 overflow-x-auto text-xs">
                    {[
                      { key: 'profile' as const, label: 'Profil & accès' },
                      { key: 'courses' as const, label: `Formations (${detail.enrollments.length})` },
                      { key: 'orders' as const, label: `Commandes (${detail.orders.length})` },
                      { key: 'payments' as const, label: `Paiements (${detail.payments.length})` },
                      {
                        key: 'activity' as const,
                        label: `Activités (${detail.activities?.length || 0})`,
                      },
                      {
                        key: 'notifications' as const,
                        label: `Notifs (${detail.notifications?.length || 0})`,
                      },
                    ].map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setDetailTab(t.key)}
                        className={`h-8 px-3 rounded-lg font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                          detailTab === t.key
                            ? 'bg-[#2563EB] text-white'
                            : 'text-[#64748B] hover:bg-white hover:text-[#0B1537]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <div className="p-6 space-y-5 text-xs flex-1">
                    {detailTab === 'profile' && (
                      <div className="space-y-5">
                        <div className="grid grid-cols-2 gap-3 bg-[#F5F7FB] border border-slate-200/80 rounded-xl p-4">
                          <div>
                            <p className="text-[#64748B]">Adresse e-mail</p>
                            <p className="font-semibold text-[#0B1537] break-all mt-0.5">
                              {detail.profile.email}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#64748B]">Rôle &amp; statut</p>
                            <p className="font-mono font-semibold text-[#0B1537] mt-0.5">
                              {detail.profile.role} · {detail.profile.accountStatus || 'active'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#64748B]">Date d’inscription</p>
                            <p className="font-mono text-slate-700 mt-0.5">
                              {formatDateTime(detail.profile.createdAt, 'fr')}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#64748B]">Dernière activité</p>
                            <p className="font-mono text-slate-700 mt-0.5">
                              {detail.profile.lastLoginAt
                                ? formatDateTime(detail.profile.lastLoginAt, 'fr')
                                : 'Non enregistrée'}
                            </p>
                          </div>
                        </div>

                        {/* Edit authorized profile info */}
                        <form
                          onSubmit={handleSaveUserProfile}
                          className="rounded-xl border border-slate-200 p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between">
                            <h3 className="font-display text-sm font-bold text-[#0B1537]">
                              Modifier les informations autorisées
                            </h3>
                            {isOtherAdmin(detail.profile) && (
                              <span className="text-[11px] text-amber-700 font-medium">
                                Compte admin protégé
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Nom complet
                              </label>
                              <input
                                type="text"
                                required
                                minLength={2}
                                disabled={isOtherAdmin(detail.profile)}
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-[#F5F7FB] focus:bg-white focus:border-[#2563EB] outline-none disabled:opacity-60"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Téléphone
                              </label>
                              <input
                                type="text"
                                disabled={isOtherAdmin(detail.profile)}
                                placeholder="+241 ..."
                                value={editPhone}
                                onChange={(e) => setEditPhone(e.target.value)}
                                className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-[#F5F7FB] focus:bg-white focus:border-[#2563EB] outline-none disabled:opacity-60"
                              />
                            </div>
                          </div>
                          {!isOtherAdmin(detail.profile) && (
                            <button
                              type="submit"
                              disabled={savingProfile}
                              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold disabled:opacity-50 cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5" />
                              {savingProfile ? 'Enregistrement…' : 'Enregistrer'}
                            </button>
                          )}
                        </form>

                        {/* Status & RBAC quick controls */}
                        {detail.profile.id !== currentAdminId && !isOtherAdmin(detail.profile) && (
                          <div className="rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <p className="font-semibold text-[#0B1537]">Statut du compte</p>
                              <p className="text-[11px] text-[#64748B]">
                                Action journalisée dans l’audit de sécurité.
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              {(['active', 'restricted', 'suspended'] as const).map((stVal) => (
                                <button
                                  key={stVal}
                                  type="button"
                                  onClick={() => void handleAccountStatus(detail.profile.id, stVal)}
                                  className={`h-8 px-3 rounded-lg border font-semibold cursor-pointer ${
                                    (detail.profile.accountStatus || 'active') === stVal
                                      ? 'bg-[#0B1537] text-white border-[#0B1537]'
                                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                  }`}
                                >
                                  {stVal === 'active'
                                    ? 'Activer'
                                    : stVal === 'restricted'
                                      ? 'Restreindre'
                                      : 'Suspendre'}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {detailTab === 'courses' && (
                      <div className="space-y-2.5">
                        {detail.enrollments.length === 0 ? (
                          <p className="text-[#64748B] py-6 text-center">
                            Aucune formation suivie à ce jour.
                          </p>
                        ) : (
                          detail.enrollments.map((e) => (
                            <div
                              key={e.id}
                              className="p-3.5 rounded-xl border border-slate-200 space-y-2"
                            >
                              <div className="flex justify-between gap-2">
                                <span className="font-semibold text-[#0B1537]">{e.courseTitle}</span>
                                <span className="font-mono text-[#64748B]">
                                  {e.enrollmentNumber}
                                </span>
                              </div>
                              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-[#2563EB] rounded-full"
                                  style={{ width: `${e.progress || 0}%` }}
                                />
                              </div>
                              <div className="flex justify-between text-[11px] text-[#64748B]">
                                <span>Statut : {e.enrollmentStatus}</span>
                                <span className="font-mono font-semibold text-[#0B1537] tabular-nums">
                                  {e.progress || 0}%
                                </span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    )}

                    {detailTab === 'orders' && (
                      <div className="space-y-2.5">
                        {detail.orders.length === 0 ? (
                          <p className="text-[#64748B] py-6 text-center">
                            Aucune commande enregistrée.
                          </p>
                        ) : (
                          detail.orders.map((o) => {
                            const chip = statusChipClasses(o.orderStatus);
                            return (
                              <div
                                key={o.id}
                                className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2"
                              >
                                <div>
                                  <p className="font-mono font-bold text-[#0B1537]">
                                    {o.orderNumber}
                                  </p>
                                  <p className="text-[#64748B]">
                                    {o.items
                                      .map((i) => `${i.productTitle} (×${i.quantity})`)
                                      .join(', ')}
                                  </p>
                                </div>
                                <div className="text-right shrink-0">
                                  <p className="font-mono font-bold text-[#0B1537] tabular-nums">
                                    {formatXaf(o.totalAmount, 'fr')}
                                  </p>
                                  <span
                                    className={`inline-block mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-semibold ${chip.cls}`}
                                  >
                                    {chip.label}
                                  </span>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}

                    {detailTab === 'payments' && (
                      <div className="space-y-2.5">
                        {detail.payments.length === 0 ? (
                          <p className="text-[#64748B] py-6 text-center">
                            Aucun paiement enregistré.
                          </p>
                        ) : (
                          detail.payments.map((p) => {
                            const chip = statusChipClasses(
                              p.paymentStatus,
                              Boolean(p.clientProofReference || p.proofFileUrl)
                            );
                            return (
                              <div
                                key={p.id}
                                className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2"
                              >
                                <div>
                                  <p className="font-mono font-semibold text-[#0B1537]">
                                    {p.transactionReference}
                                  </p>
                                  <p className="text-[#64748B]">
                                    {paymentMethodLabel(p.paymentMethod, 'fr')} ·{' '}
                                    {formatDateTime(p.createdAt, 'fr')}
                                  </p>
                                </div>
                                <div className="text-right shrink-0">
                                  <p className="font-mono font-bold tabular-nums">
                                    {formatXaf(p.amount, 'fr')}
                                  </p>
                                  <span
                                    className={`inline-block mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-semibold ${chip.cls}`}
                                  >
                                    {chip.label}
                                  </span>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}

                    {detailTab === 'activity' && (
                      <div className="space-y-2">
                        {!detail.activities || detail.activities.length === 0 ? (
                          <p className="text-[#64748B] py-6 text-center">
                            Aucune entrée d’audit associée à cet utilisateur.
                          </p>
                        ) : (
                          detail.activities.map((log) => (
                            <div
                              key={log.id}
                              className="p-3 rounded-xl border border-slate-200 flex items-start justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-[#0B1537]">{log.summary}</p>
                                <p className="font-mono text-[10.5px] text-[#64748B] mt-0.5">
                                  {log.action} · par {log.actorEmail}
                                </p>
                              </div>
                              <span className="font-mono text-[10.5px] text-slate-400 whitespace-nowrap shrink-0">
                                {formatDateTime(log.createdAt, 'fr')}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    )}

                    {detailTab === 'notifications' && (
                      <div className="space-y-2">
                        {!detail.notifications || detail.notifications.length === 0 ? (
                          <p className="text-[#64748B] py-6 text-center">
                            Aucune notification envoyée à ce compte.
                          </p>
                        ) : (
                          detail.notifications.map((n) => (
                            <div
                              key={n.id}
                              className={`p-3 rounded-xl border ${
                                n.isRead
                                  ? 'border-slate-200 bg-white'
                                  : 'border-blue-200 bg-[#EFF6FF]/60'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-semibold text-[#0B1537]">{n.title}</p>
                                <span className="font-mono text-[10px] text-slate-400 shrink-0">
                                  {formatDateTime(n.createdAt, 'fr')}
                                </span>
                              </div>
                              <p className="text-[#64748B] mt-0.5">{n.message}</p>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ============================================================================
 * 2. SECURITY & FRAUD MONITORING + IMMUTABLE AUDIT LOGS
 * ============================================================================ */
interface SecurityPanelProps {
  alerts: FraudAlertRecord[];
  logs: AuditLogRecord[];
  apiFetch: ApiFetchFn;
  onRefresh: () => Promise<void>;
  showToast: ToastFn;
}

function severityMeta(s: FraudSeverity): { label: string; cls: string } {
  switch (s) {
    case 'critical':
      return { label: 'Critique', cls: 'bg-red-100 text-red-800 border-red-300' };
    case 'high':
      return { label: 'Élevé', cls: 'bg-orange-100 text-orange-800 border-orange-300' };
    case 'medium':
      return { label: 'Moyen', cls: 'bg-amber-100 text-amber-800 border-amber-300' };
    default:
      return { label: 'Faible', cls: 'bg-slate-100 text-slate-700 border-slate-200' };
  }
}

export function AdminSecurityPanel({
  alerts,
  logs,
  apiFetch,
  onRefresh,
  showToast,
}: SecurityPanelProps) {
  const [tab, setTab] = useState<'fraud' | 'audit'>('fraud');
  const [scanning, setScanning] = useState(false);
  const [sevFilter, setSevFilter] = useState<string>('all');
  const [logSearch, setLogSearch] = useState('');
  const [notes, setNotes] = useState<Record<number, string>>({});

  const runScan = async () => {
    setScanning(true);
    try {
      const res = await apiFetch<{ createdCount: number; scannedPayments: number }>(
        '/api/admin/fraud-alerts/scan',
        { method: 'POST', requireAuth: true }
      );
      showToast(
        `Analyse terminée : ${res.scannedPayments} transaction(s) vérifiée(s), ${res.createdCount} nouvelle(s) alerte(s).`,
        res.createdCount > 0 ? 'info' : 'success'
      );
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur scan anti-fraude.', 'error');
    } finally {
      setScanning(false);
    }
  };

  const updateAlertStatus = async (id: number, status: FraudAlertRecord['status']) => {
    try {
      await apiFetch(`/api/admin/fraud-alerts/${id}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ status, resolutionNote: notes[id] || '' }),
      });
      showToast(`Alerte #${id} mise à jour (${status}).`, 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur mise à jour alerte.', 'error');
    }
  };

  const visibleAlerts = alerts.filter((a) => sevFilter === 'all' || a.severity === sevFilter);
  const visibleLogs = logs.filter((l) => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return true;
    return `${l.actorEmail} ${l.action} ${l.entityType} ${l.summary} ${l.ipAddress || ''}`
      .toLowerCase()
      .includes(q);
  });

  const openAlerts = alerts.filter((a) => a.status === 'open' || a.status === 'investigating');

  const exportAuditCsv = () => {
    downloadCsv(
      `ludo-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date/Heure', 'Acteur', 'Rôle', 'Action', 'Entité', 'Gravité', 'IP', 'Résumé'],
      visibleLogs.map((l) => [
        formatDateTime(l.createdAt, 'fr'),
        l.actorEmail,
        l.actorRole,
        l.action,
        `${l.entityType}${l.entityId ? ` #${l.entityId}` : ''}`,
        l.severity,
        l.ipAddress || '',
        l.summary,
      ])
    );
    showToast(`${visibleLogs.length} événement(s) d’audit exporté(s).`, 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B132B]">
            {tab === 'fraud' ? 'SECURITY & FRAUD MONITORING' : 'AUDIT LOGS — Journal d’activité'}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Détection des doublons, anomalies de montant, tentatives répétées et traçabilité administrative inaltérable.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-white border border-slate-200 self-start">
          <button
            type="button"
            onClick={() => setTab('fraud')}
            className={`h-8 px-3.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              tab === 'fraud' ? 'bg-[#0B132B] text-white' : 'text-slate-600 hover:text-[#0B132B]'
            }`}
          >
            Alertes fraude ({openAlerts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`h-8 px-3.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              tab === 'audit' ? 'bg-[#0B132B] text-white' : 'text-slate-600 hover:text-[#0B132B]'
            }`}
          >
            Audit Logs ({logs.length})
          </button>
        </div>
      </div>

      {tab === 'fraud' ? (
        <div className="space-y-5">
          {/* Mandatory OCR / Bank notice */}
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-xs text-amber-950">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong>Rappel sécurité financière :</strong> une capture d’écran analysée par OCR ne constitue <strong>pas</strong> une confirmation bancaire. Les paiements doivent toujours être vérifiés à partir des informations bancaires ou des confirmations officielles de l’opérateur Mobile Money.
            </p>
          </div>

          {/* Risk level KPI strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {(['critical', 'high', 'medium', 'low'] as FraudSeverity[]).map((sev) => {
              const m = severityMeta(sev);
              const count = openAlerts.filter((a) => a.severity === sev).length;
              return (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSevFilter(sevFilter === sev ? 'all' : sev)}
                  className={`text-left bg-white border rounded-xl p-4 cursor-pointer transition-all ${
                    sevFilter === sev ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20' : 'border-slate-200'
                  }`}
                >
                  <span className={`inline-block px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${m.cls}`}>
                    Risque {m.label}
                  </span>
                  <p className="font-display text-2xl font-bold text-[#0B132B] tabular-nums mt-2">
                    {count}
                  </p>
                  <p className="text-[11px] text-slate-500">alerte(s) ouverte(s)</p>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              Contrôles actifs : justificatifs dupliqués, références dupliquées, montants incohérents, bénéficiaires invalides, reçus suspects, anomalies commandes, tentatives répétées (24h).
            </div>
            <button
              type="button"
              disabled={scanning}
              onClick={() => void runScan()}
              className="inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <ScanSearch className="w-4 h-4" />
              {scanning ? 'Analyse en cours...' : 'Lancer une analyse anti-fraude'}
            </button>
          </div>

          {visibleAlerts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-2">
              <ShieldCheck className="w-9 h-9 text-emerald-500 mx-auto" />
              <p className="text-sm font-bold text-[#0B132B]">Aucune anomalie détectée</p>
              <p className="text-xs text-slate-500">
                Toutes les transactions analysées dans la base de données sont actuellement conformes.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleAlerts.map((a) => {
                const m = severityMeta(a.severity);
                return (
                  <div
                    key={a.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold border ${m.cls}`}>
                            {m.label}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">{a.alertType}</span>
                          {a.transactionReference && (
                            <span className="font-mono font-bold text-[#0B132B]">
                              {a.transactionReference}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                            {a.status}
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-[#0B132B]">{a.title}</h3>
                        <p className="text-slate-600 leading-relaxed">{a.details}</p>
                        <p className="text-[11px] text-slate-400">
                          Détectée le {formatDateTime(a.createdAt, 'fr')}
                          {a.userEmail ? ` · Client : ${a.userName || a.userEmail}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      <input
                        type="text"
                        placeholder="Note de résolution / vérification..."
                        value={notes[a.id] ?? a.resolutionNote ?? ''}
                        onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })}
                        className="flex-1 min-w-[200px] h-8 px-3 border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => void updateAlertStatus(a.id, 'investigating')}
                        className="h-8 px-3 rounded-lg border border-amber-300 text-amber-800 hover:bg-amber-50 font-semibold cursor-pointer"
                      >
                        En enquête
                      </button>
                      <button
                        type="button"
                        onClick={() => void updateAlertStatus(a.id, 'resolved')}
                        className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                      >
                        Résolue
                      </button>
                      <button
                        type="button"
                        onClick={() => void updateAlertStatus(a.id, 'dismissed')}
                        className="h-8 px-3 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        Classer sans suite
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <span className="inline-flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#0B132B]" />
              Journal en <strong>lecture seule (append-only)</strong> : aucune route de modification ou suppression n’est autorisée.
            </span>
            <button
              type="button"
              onClick={exportAuditCsv}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#0B132B] text-white font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#C5A059]" />
              Exporter CSV
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Filtrer par administrateur, action, entité, IP, résumé..."
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              className="w-full h-10 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-xl"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-x-auto">
            {visibleLogs.length === 0 ? (
              <p className="p-10 text-center text-xs text-slate-500">Aucun événement journalisé.</p>
            ) : (
              <table className="w-full text-left border-collapse text-xs min-w-[820px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                    <th className="py-3 px-4">Date & heure</th>
                    <th className="py-3 px-3">Utilisateur</th>
                    <th className="py-3 px-3">Action</th>
                    <th className="py-3 px-3">Résumé</th>
                    <th className="py-3 px-3">Gravité</th>
                    <th className="py-3 px-4 text-right">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleLogs.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                        {formatDateTime(l.createdAt, 'fr')}
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-medium text-[#0B132B]">{l.actorEmail}</p>
                        <p className="text-[10.5px] font-mono text-slate-400">{l.actorRole}</p>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-[#2563EB] whitespace-nowrap">
                        {l.action}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{l.summary}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            l.severity === 'critical'
                              ? 'bg-red-100 text-red-700'
                              : l.severity === 'warning'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {l.severity}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-[11px] text-slate-400">
                        {l.ipAddress || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 3. CENTRE DE NOTIFICATIONS ADMINISTRATIVES
 * ============================================================================ */
interface NotificationsPanelProps {
  items: NotificationRecord[];
  apiFetch: ApiFetchFn;
  onRefresh: () => Promise<void>;
  showToast: ToastFn;
}

export function AdminNotificationsPanel({
  items,
  apiFetch,
  onRefresh,
  showToast,
}: NotificationsPanelProps) {
  const [kindFilter, setKindFilter] = useState<string>('all');

  const markAllRead = async () => {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST', requireAuth: true });
      showToast('Toutes les notifications sont marquées comme lues.', 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur.', 'error');
    }
  };

  const markOneRead = async (id: number) => {
    try {
      await apiFetch(`/api/admin/notifications/${id}/read`, {
        method: 'PATCH',
        requireAuth: true,
      });
      await onRefresh();
    } catch {
      // ignore transient
    }
  };

  const filtered = items.filter((n) => kindFilter === 'all' || n.kind === kindFilter);
  const unread = items.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B132B]">
            Notifications Administratives
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Alertes temps réel : nouvelles commandes, paiements, justificatifs, inscriptions et alertes sécurité ({unread} non lue(s)).
          </p>
        </div>
        {unread > 0 && (
          <button
            type="button"
            onClick={() => void markAllRead()}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer self-start"
          >
            <CheckCheck className="w-4 h-4" />
            Tout marquer comme lu
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'all', label: 'Toutes' },
          { id: 'payment', label: 'Paiements & justificatifs' },
          { id: 'order', label: 'Commandes' },
          { id: 'enrollment', label: 'Inscriptions' },
          { id: 'system', label: 'Sécurité & système' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setKindFilter(t.id)}
            className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
              kindFilter === t.id
                ? 'bg-[#0B132B] text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 shadow-xs">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Bell className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-[#0B132B]">Aucune notification</p>
            <p className="text-xs text-slate-500">
              Les événements de la plateforme (commandes, justificatifs, alertes anti-fraude) apparaîtront ici automatiquement.
            </p>
          </div>
        ) : (
          filtered.map((n) => (
            <div
              key={n.id}
              className={`p-4 sm:p-5 flex items-start justify-between gap-4 ${
                n.isRead ? 'bg-white' : 'bg-blue-50/45'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {!n.isRead && <span className="w-2 h-2 rounded-full bg-[#2563EB] shrink-0" />}
                  <span className="text-xs font-mono uppercase text-slate-400">{n.kind}</span>
                  <span className="text-[11px] font-mono text-slate-400">
                    {formatDateTime(n.createdAt, 'fr')}
                  </span>
                </div>
                <p className="text-sm font-bold text-[#0B132B]">{n.title}</p>
                <p className="text-xs text-slate-600 leading-relaxed">{n.message}</p>
              </div>
              {!n.isRead && (
                <button
                  type="button"
                  onClick={() => void markOneRead(n.id)}
                  className="h-7 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-600 shrink-0 cursor-pointer"
                >
                  Lu
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
