import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileCheck2,
  Paperclip,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Webhook,
  X,
  XCircle,
} from 'lucide-react';
import { downloadCsv, downloadTransactionReceipt } from '../../lib/adminCsv';
import { formatDateTime, formatXaf, paymentMethodLabel } from '../../lib/format';
import type { AdminTransactionRecord, PaymentBeneficiary } from '../../types/platform';
import { AuthenticatedProofActions } from '../checkout/ProofUploader';
import { statusChipClasses } from './AdminOverviewView';

interface SasPayWebhookLog {
  id: number;
  provider: string;
  eventType: string;
  providerReference: string | null;
  signatureValid: boolean;
  processingStatus: string;
  errorMessage: string | null;
  webhookTimestamp: string | null;
  receivedAt: string;
  processedAt: string | null;
}

interface AdminTransactionsPanelProps {
  transactions: AdminTransactionRecord[];
  beneficiaries: PaymentBeneficiary[];
  mode: 'all' | 'proofs';
  apiFetch: <T = unknown>(url: string, init?: RequestInit & { requireAuth?: boolean }) => Promise<T>;
  onRefresh: () => Promise<void>;
  showToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  externalSelectedTx?: AdminTransactionRecord | null;
  onClearExternalSelected?: () => void;
}

export function AdminTransactionsPanel({
  transactions,
  beneficiaries,
  mode,
  apiFetch,
  onRefresh,
  showToast,
  externalSelectedTx,
  onClearExternalSelected,
}: AdminTransactionsPanelProps) {
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>(mode === 'proofs' ? 'processing' : 'all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'>(
    'date_desc'
  );
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [selectedTx, setSelectedTx] = useState<AdminTransactionRecord | null>(null);
  const activeTx = externalSelectedTx || selectedTx;

  const [adminNote, setAdminNote] = useState('');
  const [selectedBenId, setSelectedBenId] = useState<string>('');
  const [bankVerified, setBankVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saspaySyncing, setSaspaySyncing] = useState(false);
  const [webhooksLoading, setWebhooksLoading] = useState(false);
  const [saspayWebhooks, setSaspayWebhooks] = useState<SasPayWebhookLog[]>([]);

  const loadWebhooks = useCallback(
    async (paymentId: number) => {
      setWebhooksLoading(true);
      try {
        const rows = await apiFetch<SasPayWebhookLog[]>(`/api/admin/payments/${paymentId}/webhooks`, {
          requireAuth: true,
        });
        setSaspayWebhooks(Array.isArray(rows) ? rows : []);
      } catch {
        setSaspayWebhooks([]);
      } finally {
        setWebhooksLoading(false);
      }
    },
    [apiFetch]
  );

  useEffect(() => {
    if (!activeTx) {
      setSaspayWebhooks([]);
      return;
    }
    setAdminNote(activeTx.adminNote || '');
    setSelectedBenId(activeTx.beneficiaryId ? String(activeTx.beneficiaryId) : '');
    setBankVerified(Boolean(activeTx.verifiedByBankCheck));

    const isSasPay = activeTx.provider === 'saspay' || activeTx.paymentMethod === 'saspay';
    if (isSasPay) {
      void loadWebhooks(activeTx.id);
    } else {
      setSaspayWebhooks([]);
    }
  }, [activeTx?.id, activeTx?.provider, activeTx?.paymentMethod, loadWebhooks]);

  const openModal = (tx: AdminTransactionRecord) => {
    setSelectedTx(tx);
    setAdminNote(tx.adminNote || '');
    setSelectedBenId(tx.beneficiaryId ? String(tx.beneficiaryId) : '');
    setBankVerified(Boolean(tx.verifiedByBankCheck));
  };

  const closeModal = () => {
    setSelectedTx(null);
    setBankVerified(false);
    setSaspayWebhooks([]);
    onClearExternalSelected?.();
  };

  const handleSasPaySync = async (tx: AdminTransactionRecord) => {
    setSaspaySyncing(true);
    try {
      const res = await apiFetch<{
        payment?: AdminTransactionRecord;
        message?: string;
      }>(`/api/admin/payments/${tx.id}/saspay/sync`, {
        method: 'POST',
        requireAuth: true,
      });
      if (res.payment) {
        setSelectedTx(res.payment);
      }
      await Promise.all([onRefresh(), loadWebhooks(tx.id)]);
      showToast(res.message || 'Synchronisation SasPay effectuée.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erreur lors de la synchronisation SasPay.',
        'error'
      );
    } finally {
      setSaspaySyncing(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const min = minAmount.trim() ? Number(minAmount) : null;
    const fromTs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toTs = dateTo ? new Date(`${dateTo}T23:59:59`).getTime() : null;

    let list = transactions.filter((t) => {
      if (mode === 'proofs' && statusFilter === 'with_proof') {
        if (!t.clientProofReference && !t.proofFileUrl) return false;
      } else if (statusFilter !== 'all' && t.paymentStatus !== statusFilter) {
        return false;
      }
      if (methodFilter !== 'all' && t.paymentMethod !== methodFilter) return false;
      if (min !== null && !Number.isNaN(min) && t.amount < min) return false;
      const ts = new Date(t.createdAt).getTime();
      if (fromTs !== null && ts < fromTs) return false;
      if (toTs !== null && ts > toTs) return false;
      if (q) {
        const hay = [
          t.transactionReference,
          t.orderNumber,
          t.enrollmentNumber,
          t.clientProofReference,
          t.provider,
          t.providerCheckoutId,
          t.providerReference,
          t.providerStatusRaw,
          t.userName,
          t.userEmail,
          t.itemLabel,
          t.beneficiaryLabel,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list = [...list].sort((a, b) => {
      if (sortBy === 'date_asc') return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      if (sortBy === 'amount_desc') return b.amount - a.amount;
      if (sortBy === 'amount_asc') return a.amount - b.amount;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return list;
  }, [transactions, mode, search, methodFilter, statusFilter, dateFrom, dateTo, minAmount, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleDecision = async (
    tx: AdminTransactionRecord,
    decision: 'paid' | 'failed' | 'cancelled' | 'refunded' | 'note_only'
  ) => {
    if (decision === 'paid' && !bankVerified) {
      showToast(
        'Cochez d’abord la case confirmant la vérification effective de l’encaissement.',
        'error'
      );
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/api/admin/payments/${tx.id}/review`, {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          decision,
          adminNote: adminNote || tx.adminNote || '',
          verifiedByBankCheck: decision === 'paid' ? bankVerified : false,
          beneficiaryId: selectedBenId ? Number(selectedBenId) : tx.beneficiaryId,
        }),
      });
      showToast(
        decision === 'note_only'
          ? 'Commentaire administratif enregistré.'
          : `Transaction ${tx.transactionReference} mise à jour (${statusChipClasses(decision).label}).`,
        'success'
      );
      await onRefresh();
      closeModal();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      `ludo-transactions-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Référence transaction',
        'Réf. commande / inscription',
        'Client',
        'Email',
        'Formation / Produit',
        'Montant initial (FCFA)',
        'Taux frais (%)',
        'Frais service (FCFA)',
        'Montant total (FCFA)',
        'Moyen de paiement',
        'Bénéficiaire',
        'Justificatif client',
        'Statut',
        'Date création',
        'Date confirmation',
      ],
      filtered.map((t) => [
        t.transactionReference,
        t.orderNumber || t.enrollmentNumber || '—',
        t.userName || '',
        t.userEmail || '',
        t.itemLabel,
        t.baseAmount,
        (t.feeRateBps / 100).toFixed(1),
        t.serviceFeeAmount,
        t.amount,
        paymentMethodLabel(t.paymentMethod, 'fr'),
        t.beneficiaryLabel || 'Non assigné',
        t.clientProofReference || 'Non transmis',
        statusChipClasses(t.paymentStatus).label,
        formatDateTime(t.createdAt, 'fr'),
        t.paidAt ? formatDateTime(t.paidAt, 'fr') : '',
      ])
    );
    showToast(`${filtered.length} transaction(s) exportée(s) en CSV.`, 'success');
  };

  const handleDownloadReceipt = (tx: AdminTransactionRecord) => {
    downloadTransactionReceipt({
      transactionReference: tx.transactionReference,
      orderOrEnrollmentRef: tx.orderNumber || tx.enrollmentNumber || '—',
      userName: tx.userName || 'Client',
      userEmail: tx.userEmail || '',
      itemLabel: tx.itemLabel,
      baseAmount: tx.baseAmount,
      serviceFeeAmount: tx.serviceFeeAmount,
      feeRateBps: tx.feeRateBps,
      amount: tx.amount,
      paymentMethodLabel: paymentMethodLabel(tx.paymentMethod, 'fr'),
      beneficiaryLabel: tx.beneficiaryLabel || 'Non assigné',
      paymentStatusLabel: statusChipClasses(tx.paymentStatus).label,
      clientProofReference: tx.clientProofReference,
      paidAt: tx.paidAt ? formatDateTime(tx.paidAt, 'fr') : null,
      createdAt: formatDateTime(tx.createdAt, 'fr'),
      adminNote: tx.adminNote,
    });
  };

  const resetFilters = () => {
    setSearch('');
    setMethodFilter('all');
    setStatusFilter(mode === 'proofs' ? 'processing' : 'all');
    setDateFrom('');
    setDateTo('');
    setMinAmount('');
    setSortBy('date_desc');
    setPage(1);
  };

  const sumPaidFiltered = filtered
    .filter((t) => t.paymentStatus === 'paid')
    .reduce((s, t) => s + t.amount, 0);
  const sumFeesFiltered = filtered
    .filter((t) => t.paymentStatus === 'paid')
    .reduce((s, t) => s + (t.serviceFeeAmount || 0), 0);

  return (
    <div className="space-y-5">
      {/* Header banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B132B]">
            {mode === 'proofs'
              ? 'Justificatifs & Vérification'
              : 'Centre de Contrôle des Transactions'}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {mode === 'proofs'
              ? 'File de contrôle manuel des références et reçus transmis par les clients avant confirmation.'
              : 'Suivi exhaustif, vérification bancaire/opérateur obligatoire, frais de service et émission de reçus.'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#0B132B] hover:bg-[#131E3E] text-white text-xs font-semibold transition-colors whitespace-nowrap self-start cursor-pointer"
        >
          <Download className="w-4 h-4 text-[#C5A059]" />
          Exporter CSV ({filtered.length})
        </button>
      </div>

      {/* Security reminder */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 flex items-start gap-3 text-xs text-amber-950">
        <ShieldAlert className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
        <p className="leading-relaxed">
          <strong>Contrôle obligatoire :</strong> la confirmation d’un paiement doit être effectuée{' '}
          <strong>uniquement après vérification effective de l’encaissement</strong> sur le compte de réception ou relevé opérateur. Une capture d’écran seule ne constitue jamais une confirmation bancaire.
        </p>
      </div>

      {/* Summary bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Transactions filtrées</p>
          <p className="font-display text-xl font-bold text-[#0B132B] tabular-nums mt-0.5">
            {filtered.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">En attente de vérification</p>
          <p className="font-display text-xl font-bold text-[#2563EB] tabular-nums mt-0.5">
            {transactions.filter((t) => t.paymentStatus === 'processing').length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Encaissé (filtré)</p>
          <p className="font-display text-lg font-bold text-emerald-700 tabular-nums mt-0.5">
            {formatXaf(sumPaidFiltered, 'fr')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Frais collectés (filtré)</p>
          <p className="font-display text-lg font-bold text-[#A9833C] tabular-nums mt-0.5">
            {formatXaf(sumFeesFiltered, 'fr')}
          </p>
        </div>
      </div>

      {/* Filters bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Référence, client, commande, justificatif..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 pl-9 pr-3 text-xs border border-slate-300 rounded-lg bg-slate-50 focus:bg-white"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">Tous statuts</option>
            {mode === 'proofs' && <option value="with_proof">Avec justificatif</option>}
            <option value="processing">En cours de vérification</option>
            <option value="initiated">Paiement initié</option>
            <option value="pending">En attente</option>
            <option value="paid">Confirmé</option>
            <option value="failed">Refusé</option>
            <option value="expired">Expiré</option>
            <option value="cancelled">Annulé</option>
            <option value="refunded">Remboursé</option>
          </select>
          <select
            value={methodFilter}
            onChange={(e) => {
              setMethodFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">Tous moyens</option>
            <option value="saspay">SasPay (en ligne)</option>
            <option value="airtel_money">Airtel Money</option>
            <option value="moov_money">Moov Money</option>
            <option value="bank_transfer">Virement bancaire</option>
            <option value="bank_card">Carte bancaire</option>
            <option value="other">Autre</option>
          </select>
          <input
            type="number"
            min={0}
            placeholder="Montant min (FCFA)"
            value={minAmount}
            onChange={(e) => {
              setMinAmount(e.target.value);
              setPage(1);
            }}
            className="h-9 px-2.5 text-xs border border-slate-300 rounded-lg"
          />
          <div className="flex items-center gap-1.5">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="flex-1 h-9 px-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="date_desc">Plus récentes</option>
              <option value="date_asc">Plus anciennes</option>
              <option value="amount_desc">Montant ↓</option>
              <option value="amount_asc">Montant ↑</option>
            </select>
            <button
              type="button"
              onClick={resetFilters}
              title="Réinitialiser les filtres"
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <ArrowDownUp className="w-3.5 h-3.5" />
          <span>Période :</span>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="h-8 px-2 border border-slate-200 rounded-lg text-slate-700"
          />
          <span>au</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="h-8 px-2 border border-slate-200 rounded-lg text-slate-700"
          />
        </div>
      </div>

      {/* Main 13-column Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        {pageRows.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <FileCheck2 className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-[#0B132B]">Aucune transaction trouvée</p>
            <p className="text-xs text-slate-500">
              {transactions.length === 0
                ? 'La base de données ne contient pas encore de transactions réelles.'
                : 'Ajustez vos filtres pour afficher d’autres opérations.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1160px] text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-3">Réf. transaction</th>
                  <th className="py-3 px-3">Réf. commande</th>
                  <th className="py-3 px-3">Client</th>
                  <th className="py-3 px-3">Formation / Produit</th>
                  <th className="py-3 px-3 text-right">Initial</th>
                  <th className="py-3 px-3 text-right">Frais</th>
                  <th className="py-3 px-3 text-right">Total</th>
                  <th className="py-3 px-3">Moyen</th>
                  <th className="py-3 px-3">Bénéficiaire</th>
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Justificatif</th>
                  <th className="py-3 px-3 text-center">Statut</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map((tx) => {
                  const chip = statusChipClasses(tx.paymentStatus);
                  return (
                    <tr key={tx.id} className="hover:bg-blue-50/35 transition-colors">
                      <td className="py-3 px-3 font-mono font-semibold text-[#0B132B] whitespace-nowrap">
                        {tx.transactionReference}
                        {tx.fraudAlertCount > 0 && (
                          <span
                            title={`${tx.fraudAlertCount} alerte(s) sécurité`}
                            className="ml-1.5 inline-flex items-center text-red-600"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-600 whitespace-nowrap">
                        {tx.orderNumber || tx.enrollmentNumber || '—'}
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-[#0B132B] max-w-[130px] truncate">
                          {tx.userName}
                        </p>
                        <p className="text-[10.5px] text-slate-400 max-w-[130px] truncate">
                          {tx.userEmail}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-slate-700 max-w-[155px] truncate" title={tx.itemLabel}>
                        {tx.itemLabel}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatXaf(tx.baseAmount, 'fr')}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#A9833C] whitespace-nowrap">
                        {tx.serviceFeeAmount > 0
                          ? `${new Intl.NumberFormat('fr-FR').format(tx.serviceFeeAmount)} (${(tx.feeRateBps / 100).toFixed(0)}%)`
                          : '0'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-[#0B132B] whitespace-nowrap">
                        {formatXaf(tx.amount, 'fr')}
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                        {tx.provider === 'saspay' || tx.paymentMethod === 'saspay' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-[#1D4ED8]">
                            SasPay
                            {tx.providerEnvironment && tx.providerEnvironment !== 'manual' && (
                              <span className="text-[10px] uppercase px-1.5 py-0.2 rounded bg-blue-50 border border-blue-200 text-blue-700">
                                {tx.providerEnvironment}
                              </span>
                            )}
                          </span>
                        ) : (
                          paymentMethodLabel(tx.paymentMethod, 'fr').replace(' (manuel)', '')
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-600 max-w-[130px] truncate" title={tx.beneficiaryLabel || ''}>
                        {tx.provider === 'saspay' || tx.paymentMethod === 'saspay'
                          ? 'Passerelle SasPay'
                          : tx.beneficiaryLabel || 'Non assigné'}
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                        {formatDateTime(tx.paidAt || tx.createdAt, 'fr')}
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {tx.clientProofReference ? (
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-[#0B132B] font-semibold">
                              {tx.clientProofReference}
                            </span>
                          ) : tx.provider === 'saspay' || tx.paymentMethod === 'saspay' ? (
                            <span className="text-blue-700 font-sans font-medium">
                              {tx.providerStatusRaw || 'API / Webhook'}
                            </span>
                          ) : (
                            <span className="text-slate-400">Aucun</span>
                          )}
                          {tx.proofFileUrl && (
                            <span
                              title={tx.proofOriginalName || 'Fichier justificatif joint'}
                              className="inline-flex items-center text-[#2563EB]"
                            >
                              <Paperclip className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold border ${chip.cls}`}
                        >
                          {chip.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openModal(tx)}
                            title="Inspecter & vérifier"
                            className="h-7 px-2.5 rounded-lg bg-[#EEF4FF] hover:bg-[#2563EB] text-[#2563EB] hover:text-white font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Vérifier</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadReceipt(tx)}
                            title="Télécharger le reçu"
                            className="h-7 w-7 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 inline-flex items-center justify-center cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {filtered.length > pageSize && (
          <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 bg-slate-50/70">
            <span>
              Page {safePage} / {totalPages} · {filtered.length} résultat(s)
            </span>
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-8 w-8 rounded-lg border border-slate-300 bg-white disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-8 w-8 rounded-lg border border-slate-300 bg-white disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* V7 Slide-Over Side Panel for Transaction Inspection & Bank Verification */}
      <AnimatePresence>
        {activeTx && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) closeModal();
            }}
            className="fixed inset-0 z-50 bg-[#0B1537]/50 backdrop-blur-xs flex justify-end"
            role="dialog"
            aria-modal="true"
            aria-label="Détail et vérification de la transaction"
          >
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="bg-white/95 backdrop-blur-xl w-full max-w-xl h-full overflow-y-auto shadow-2xl border-l border-slate-200 flex flex-col"
            >
              <div className="sticky top-0 z-10 v7-hero-banner text-white px-6 py-4 flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-blue-200">
                    Panneau de contrôle financier
                  </p>
                  <h2 className="font-display text-lg font-bold truncate">
                    {activeTx.transactionReference}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  aria-label="Fermer le panneau"
                  className="w-8 h-8 rounded-lg hover:bg-white/15 inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-5 text-sm flex-1">
                {/* Distinct Status Summary */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 text-xs">
                  <span className="text-[#64748B]">
                    Statut actuel · {formatDateTime(activeTx.createdAt, 'fr')}
                  </span>
                  <span
                    className={`inline-flex items-center px-2.5 py-1 rounded-md font-semibold ${
                      statusChipClasses(
                        activeTx.paymentStatus,
                        Boolean(activeTx.clientProofReference || activeTx.proofFileUrl)
                      ).cls
                    }`}
                  >
                    {
                      statusChipClasses(
                        activeTx.paymentStatus,
                        Boolean(activeTx.clientProofReference || activeTx.proofFileUrl)
                      ).label
                    }
                  </span>
                </div>

                {activeTx.fraudAlertCount > 0 && (
                  <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2.5">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <strong>{activeTx.fraudAlertCount} alerte(s) anti-fraude active(s)</strong>{' '}
                      (risque : {activeTx.maxFraudSeverity?.toUpperCase()}). Consultez le module{' '}
                      <em>Sécurité &amp; Audit</em> avant toute confirmation.
                    </div>
                  </div>
                )}

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-[#F5F7FB] border border-slate-200/80">
                    <dt className="text-[#64748B]">Client</dt>
                    <dd className="font-semibold text-[#0B1537] mt-0.5">{activeTx.userName}</dd>
                    <dd className="text-[#64748B] break-all">{activeTx.userEmail}</dd>
                    {activeTx.userPhone && (
                      <dd className="font-mono text-slate-600 mt-0.5">{activeTx.userPhone}</dd>
                    )}
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F5F7FB] border border-slate-200/80">
                    <dt className="text-[#64748B]">Objet &amp; référence liée</dt>
                    <dd className="font-semibold text-[#0B1537] mt-0.5">{activeTx.itemLabel}</dd>
                    <dd className="font-mono text-[#64748B] mt-0.5">
                      {activeTx.orderNumber || activeTx.enrollmentNumber || '—'}
                    </dd>
                    <dd className="text-[#2563EB] font-medium mt-0.5">
                      {paymentMethodLabel(activeTx.paymentMethod, 'fr')}
                    </dd>
                  </div>
                </dl>

                {/* Financial breakdown */}
                <div className="rounded-xl border border-blue-100 bg-[#EFF6FF]/60 overflow-hidden">
                  <div className="px-4 py-2 text-[11px] font-semibold text-[#102A56] border-b border-blue-100">
                    Décomposition financière (calcul serveur)
                  </div>
                  <div className="p-4 grid grid-cols-3 gap-3 text-center">
                    <div>
                      <p className="text-[11px] text-[#64748B]">Montant initial</p>
                      <p className="font-mono font-bold text-[#0B1537] text-sm mt-0.5 tabular-nums">
                        {formatXaf(activeTx.baseAmount, 'fr')}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#64748B]">
                        Frais ({(activeTx.feeRateBps / 100).toFixed(1)} %)
                      </p>
                      <p className="font-mono font-bold text-[#102A56] text-sm mt-0.5 tabular-nums">
                        {formatXaf(activeTx.serviceFeeAmount, 'fr')}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#64748B]">Montant total</p>
                      <p className="font-mono font-extrabold text-[#2563EB] text-sm mt-0.5 tabular-nums">
                        {formatXaf(activeTx.amount, 'fr')}
                      </p>
                    </div>
                  </div>
                </div>

                {/* SasPay Gateway & Webhook Audit Panel OR Manual Proof Panel */}
                {(() => {
                  const isSasPayTx =
                    activeTx.provider === 'saspay' || activeTx.paymentMethod === 'saspay';
                  return (
                    <>
                      {isSasPayTx && (
                        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
                              <span className="font-semibold text-[#0B1537]">
                                Passerelle SasPay &amp; Webhooks
                              </span>
                              {activeTx.providerEnvironment && (
                                <span className="uppercase px-2 py-0.5 rounded bg-white border border-blue-200 text-[10px] font-bold text-[#1D4ED8]">
                                  {activeTx.providerEnvironment}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={saspaySyncing}
                              onClick={() => void handleSasPaySync(activeTx)}
                              className="h-8 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${saspaySyncing ? 'animate-spin' : ''}`}
                              />
                              {saspaySyncing ? 'Synchronisation...' : 'Synchroniser avec SasPay'}
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white rounded-lg border border-blue-100 p-3">
                            <div>
                              <span className="text-[11px] text-slate-500 block">
                                Checkout Session ID
                              </span>
                              <span className="font-mono font-semibold text-[#0B1537] break-all">
                                {activeTx.providerCheckoutId || 'Non généré'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[11px] text-slate-500 block">
                                Référence transaction SasPay
                              </span>
                              <span className="font-mono font-semibold text-[#0B1537] break-all">
                                {activeTx.providerReference || 'En attente'}
                              </span>
                            </div>
                            <div className="sm:col-span-2">
                              <span className="text-[11px] text-slate-500 block">
                                Dernier statut brut prestataire
                              </span>
                              <span className="font-mono text-[#1D4ED8] font-semibold">
                                {activeTx.providerStatusRaw || 'Aucun retour enregistré'}
                              </span>
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[#0B1537]">
                                <Webhook className="w-3.5 h-3.5 text-slate-500" />
                                Événements Webhook reçus ({saspayWebhooks.length})
                              </span>
                              {webhooksLoading && (
                                <span className="text-[11px] text-slate-500">Chargement...</span>
                              )}
                            </div>

                            {saspayWebhooks.length === 0 ? (
                              <p className="text-[11px] text-slate-500 bg-white border border-slate-200/80 rounded-lg px-3 py-2">
                                Aucun événement webhook associé à cette transaction pour le moment.
                              </p>
                            ) : (
                              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                                {saspayWebhooks.map((wh) => (
                                  <div
                                    key={wh.id}
                                    className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                                  >
                                    <div>
                                      <span className="font-mono font-semibold text-[#0B1537]">
                                        {wh.eventType}
                                      </span>
                                      <span className="text-slate-400 mx-1.5">·</span>
                                      <span className="text-slate-500">
                                        {formatDateTime(wh.receivedAt, 'fr')}
                                      </span>
                                      {wh.errorMessage && (
                                        <p className="text-red-600 mt-0.5">{wh.errorMessage}</p>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className={`px-1.5 py-0.5 rounded font-semibold ${
                                          wh.signatureValid
                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                            : 'bg-red-50 text-red-700 border border-red-200'
                                        }`}
                                      >
                                        {wh.signatureValid ? 'HMAC OK' : 'Signature invalide'}
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono">
                                        {wh.processingStatus}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <p className="text-[11px] text-blue-950 bg-blue-100/70 border border-blue-200 rounded-lg px-3 py-2 leading-relaxed">
                            <strong>Sécurité passerelle :</strong> la confirmation manuelle est
                            verrouillée pour SasPay. Seule la vérification API directe ou un webhook
                            signé HMAC-SHA256 peut confirmer ce paiement.
                          </p>
                        </div>
                      )}

                      {(!isSasPayTx || activeTx.clientProofReference || activeTx.proofFileUrl) && (
                        <div className="rounded-xl border border-slate-200 p-4 space-y-2 text-xs bg-white">
                          <p className="font-semibold text-[#0B1537]">
                            Justificatif transmis par le client
                          </p>
                          <p>
                            Référence opérateur / transfert :{' '}
                            <span className="font-mono font-bold text-[#0B1537]">
                              {activeTx.clientProofReference || 'Aucune référence soumise'}
                            </span>
                          </p>
                          {activeTx.clientProofNote && (
                            <p className="text-slate-600">
                              Note client : « {activeTx.clientProofNote} »
                            </p>
                          )}
                          {activeTx.proofFileUrl && (
                            <div className="pt-2">
                              <AuthenticatedProofActions
                                paymentId={activeTx.id}
                                fileName={activeTx.proofOriginalName}
                                mimeType={activeTx.proofMimeType}
                                sizeBytes={activeTx.proofSizeBytes}
                                lang="fr"
                                onError={(msg) => showToast(msg, 'error')}
                              />
                            </div>
                          )}
                          <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-3 py-2 mt-2">
                            <strong>Règle de conformité :</strong> une simple capture d’écran ne
                            constitue jamais une preuve suffisante de paiement. Confirmez la
                            réception effective sur votre SMS opérateur ou relevé bancaire.
                          </p>
                        </div>
                      )}

                      {/* Beneficiary assignment + admin comment */}
                      <div className="space-y-3 text-xs">
                        {!isSasPayTx && (
                          <div>
                            <label className="block font-semibold text-[#0B1537] mb-1">
                              Compte bénéficiaire de réception
                            </label>
                            <select
                              value={selectedBenId}
                              onChange={(e) => setSelectedBenId(e.target.value)}
                              className="w-full h-9 px-3 border border-slate-200 rounded-xl bg-[#F5F7FB] focus:bg-white focus:border-[#2563EB] outline-none"
                            >
                              <option value="">Non assigné / inchangé</option>
                              {beneficiaries.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.code} — {b.operatorName} ({b.receptionNumber || 'sans n°'})
                                  {b.accountKind === 'personal_provisional'
                                    ? ' [Provisoire]'
                                    : ' [Officiel]'}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <div>
                          <label className="block font-semibold text-[#0B1537] mb-1">
                            Commentaire administratif (journalisé dans l’audit)
                          </label>
                          <textarea
                            rows={2}
                            placeholder={
                              isSasPayTx
                                ? 'Ex. Vérification SasPay effectuée, commentaire interne...'
                                : 'Ex. SMS opérateur vérifié, montant exact reçu...'
                            }
                            value={adminNote}
                            onChange={(e) => setAdminNote(e.target.value)}
                            className="w-full p-2.5 border border-slate-200 rounded-xl bg-[#F5F7FB] focus:bg-white focus:border-[#2563EB] outline-none"
                          />
                        </div>

                        {!isSasPayTx && activeTx.paymentStatus !== 'paid' && (
                          <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50/75 border border-emerald-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={bankVerified}
                              onChange={(e) => setBankVerified(e.target.checked)}
                              className="mt-0.5 rounded border-emerald-400"
                            />
                            <span className="text-emerald-950 leading-snug">
                              Je certifie avoir <strong>vérifié l’encaissement effectif</strong> de{' '}
                              <strong>{formatXaf(activeTx.amount, 'fr')}</strong> sur le compte de
                              réception avant de confirmer ce paiement côté serveur.
                            </span>
                          </label>
                        )}
                      </div>

                      {/* Action buttons */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-200">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleDownloadReceipt(activeTx)}
                            className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Reçu
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDecision(activeTx, 'note_only')}
                            className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-medium text-[#0B1537] hover:bg-slate-50 cursor-pointer"
                          >
                            Enregistrer note
                          </button>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {activeTx.paymentStatus !== 'failed' &&
                            activeTx.paymentStatus !== 'paid' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDecision(activeTx, 'failed')}
                                className="h-9 px-3.5 rounded-xl bg-[#EF4444] hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Refuser
                              </button>
                            )}
                          {activeTx.paymentStatus === 'paid' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDecision(activeTx, 'refunded')}
                              className="h-9 px-3.5 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                            >
                              Rembourser
                            </button>
                          )}
                          {isSasPayTx ? (
                            activeTx.paymentStatus !== 'paid' &&
                            activeTx.paymentStatus !== 'refunded' && (
                              <button
                                type="button"
                                disabled={saspaySyncing}
                                onClick={() => void handleSasPaySync(activeTx)}
                                className="h-9 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${saspaySyncing ? 'animate-spin' : ''}`}
                                />
                                Synchroniser SasPay
                              </button>
                            )
                          ) : (
                            activeTx.paymentStatus !== 'paid' && (
                              <button
                                type="button"
                                disabled={busy || !bankVerified}
                                onClick={() => void handleDecision(activeTx, 'paid')}
                                className="h-9 px-4 rounded-xl bg-[#10B981] hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Confirmer
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
