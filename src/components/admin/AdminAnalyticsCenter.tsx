import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  GraduationCap,
  Layers,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { downloadCsv } from '../../lib/adminCsv';
import { formatDateTime, formatXaf } from '../../lib/format';
import type { AdminAnalyticsResponse, AnalyticsPeriod } from '../../types/platform';

interface AdminAnalyticsCenterProps {
  analytics: AdminAnalyticsResponse | null;
  period: AnalyticsPeriod;
  customFrom: string;
  customTo: string;
  onChangePeriod: (p: AnalyticsPeriod) => void;
  onChangeCustomFrom: (v: string) => void;
  onChangeCustomTo: (v: string) => void;
  onApplyCustom: () => void;
  onRefresh: () => Promise<void>;
  onNavigateBeneficiaries: () => void;
  showToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const PERIOD_OPTIONS: Array<{ key: AnalyticsPeriod; label: string }> = [
  { key: 'today', label: 'Aujourd’hui' },
  { key: 'week', label: '7 derniers jours' },
  { key: 'month', label: '30 derniers jours' },
  { key: 'quarter', label: '90 derniers jours' },
  { key: 'year', label: '12 derniers mois' },
  { key: 'custom', label: 'Personnalisée' },
];

function formatCompactXaf(val: number): string {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `${Math.round(val / 1_000)}k`;
  return String(val);
}

export function AdminAnalyticsCenter({
  analytics,
  period,
  customFrom,
  customTo,
  onChangePeriod,
  onChangeCustomFrom,
  onChangeCustomTo,
  onApplyCustom,
  onRefresh,
  onNavigateBeneficiaries,
  showToast,
}: AdminAnalyticsCenterProps) {
  const [showFeesLine, setShowFeesLine] = useState(true);
  const [orderSeries, setOrderSeries] = useState({
    received: true,
    confirmed: true,
    pending: true,
    cancelled: true,
  });
  const [refreshing, setRefreshing] = useState(false);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const hasRevenueData = useMemo(
    () => (analytics?.timeSeries || []).some((b) => b.revenueXaf > 0 || b.feesXaf > 0),
    [analytics]
  );
  const hasOrderData = useMemo(
    () => (analytics?.timeSeries || []).some((b) => b.orders > 0),
    [analytics]
  );
  const hasEnrollmentData = useMemo(
    () => (analytics?.timeSeries || []).some((b) => b.enrollments > 0 || b.newUsers > 0),
    [analytics]
  );

  const configuredMethods = analytics?.configuredPaymentMethods || [];
  const activePaymentSlice = useMemo(
    () => configuredMethods.filter((m) => m.amountXaf > 0 || m.count > 0),
    [configuredMethods]
  );

  const handleExportFullAnalytics = () => {
    if (!analytics) return;
    downloadCsv(
      `ludo-analytics-${analytics.period}-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Période',
        'Chiffre affaires (FCFA)',
        'Frais service (FCFA)',
        'Commandes reçues',
        'Commandes confirmées',
        'Commandes en attente',
        'Commandes annulées',
        'Nouvelles inscriptions',
        'Nouveaux utilisateurs',
      ],
      analytics.timeSeries.map((b) => [
        b.label,
        b.revenueXaf,
        b.feesXaf,
        b.orders,
        b.ordersConfirmed,
        b.ordersPending,
        b.ordersCancelled,
        b.enrollments,
        b.newUsers,
      ])
    );
    showToast('Rapport analytique exporté en CSV.', 'success');
  };

  const handleExportPoles = () => {
    if (!analytics) return;
    downloadCsv(
      `ludo-performance-poles-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Pôle', 'Activité', 'CA encaissé (FCFA)', 'Frais (FCFA)', 'Volume total', 'Actifs / validés'],
      (analytics.polePerformance || []).map((p) => [
        p.label,
        p.subtitle,
        p.revenueXaf,
        p.feesXaf,
        `${p.volumeCount} ${p.volumeLabel}`,
        p.activeCount,
      ])
    );
    showToast('Comparatif des pôles exporté en CSV.', 'success');
  };

  if (!analytics) {
    return (
      <div className="space-y-5">
        <div className="h-24 v7-glass-card rounded-2xl animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-80 v7-glass-card rounded-2xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Temporal Filter Toolbar */}
      <div className="v7-glass-card rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#0B1537] tracking-tight">
              Centre d’analyses avancées
            </h1>
            <p className="text-sm text-[#64748B] mt-0.5">
              Agrégations SQL temps réel sur vos revenus, commandes, moyens de paiement configurés,
              pôles et inscriptions.
              {analytics.syncedAt
                ? ` · Synchronisé le ${formatDateTime(analytics.syncedAt, 'fr')}`
                : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-[#0B1537] bg-white border border-slate-200 hover:border-[#2563EB]/40 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
            <button
              type="button"
              onClick={handleExportFullAnalytics}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Exporter CSV
            </button>
          </div>
        </div>

        {/* Period Segmented Selector */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-slate-200/70">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EFF6FF] rounded-xl border border-blue-100">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => onChangePeriod(opt.key)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  period === opt.key
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-[#102A56] hover:bg-white/80'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {period === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => onChangeCustomFrom(e.target.value)}
                aria-label="Date de début"
                className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-[#0B1537]"
              />
              <span className="text-[#64748B]">au</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => onChangeCustomTo(e.target.value)}
                aria-label="Date de fin"
                className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-[#0B1537]"
              />
              <button
                type="button"
                onClick={onApplyCustom}
                className="h-9 px-4 rounded-xl bg-[#0B1537] hover:bg-[#102A56] text-white font-semibold cursor-pointer"
              >
                Appliquer
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Graphique 1 : Évolution du chiffre d'affaires */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="v7-glass-card rounded-2xl p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[#0B1537]">
              <TrendingUp className="w-4 h-4 text-[#2563EB]" />
              <h2 className="font-display text-base font-bold">
                1. Évolution du chiffre d’affaires
              </h2>
            </div>
            <p className="text-xs text-[#64748B] mt-1">
              Encaissements confirmés sur la période :{' '}
              <span className="font-mono font-bold text-[#0B1537] tabular-nums">
                {formatXaf(analytics.kpis.periodRevenueXaf, 'fr')}
              </span>{' '}
              · Frais collectés :{' '}
              <span className="font-mono font-semibold text-[#2563EB] tabular-nums">
                {formatXaf(analytics.kpis.periodServiceFeesXaf, 'fr')}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowFeesLine((v) => !v)}
            className={`h-8 px-3 rounded-lg text-xs font-medium border transition-colors cursor-pointer self-start ${
              showFeesLine
                ? 'bg-[#EFF6FF] border-blue-200 text-[#2563EB]'
                : 'bg-white border-slate-200 text-[#64748B]'
            }`}
          >
            {showFeesLine ? 'Masquer frais de service' : 'Afficher frais de service'}
          </button>
        </div>

        <div className="h-72 w-full">
          {!hasRevenueData ? (
            <div className="h-full rounded-xl bg-[#F5F7FB] border border-dashed border-slate-300 flex flex-col items-center justify-center text-center p-6">
              <BarChart3 className="w-7 h-7 text-slate-400 mb-2" />
              <p className="text-sm font-semibold text-[#0B1537]">
                Aucun encaissement confirmé sur cette période
              </p>
              <p className="text-xs text-[#64748B] mt-1 max-w-md">
                Dès qu’un paiement est validé côté serveur après contrôle bancaire ou opérateur,
                l’évolution du chiffre d’affaires s’affiche ici automatiquement.
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={analytics.timeSeries}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="v7RevGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="v7FeeGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  tickFormatter={formatCompactXaf}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    formatXaf(Number(value) || 0, 'fr'),
                    String(name),
                  ]}
                  contentStyle={{
                    borderRadius: 12,
                    border: '1px solid #E2E8F0',
                    backgroundColor: 'rgba(255,255,255,0.96)',
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area
                  type="monotone"
                  dataKey="revenueXaf"
                  name="CA encaissé (FCFA)"
                  stroke="#2563EB"
                  strokeWidth={2.5}
                  fill="url(#v7RevGrad)"
                  activeDot={{ r: 5 }}
                />
                {showFeesLine && (
                  <Area
                    type="monotone"
                    dataKey="feesXaf"
                    name="Frais de service (FCFA)"
                    stroke="#10B981"
                    strokeWidth={2}
                    fill="url(#v7FeeGrad)"
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </motion.section>

      {/* Row 2 : Graphique 2 (Commandes) + Graphique 3 (Moyens de paiement réels) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Graphique 2 : Activité des commandes */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05 }}
          className="v7-glass-card rounded-2xl p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-[#0B1537]">
                <ShoppingCart className="w-4 h-4 text-[#2563EB]" />
                <h2 className="font-display text-base font-bold">2. Activité des commandes</h2>
              </div>
              <p className="text-xs text-[#64748B] mt-1 tabular-nums">
                Total : {analytics.kpis.totalOrders} · Confirmées : {analytics.kpis.confirmedOrders}{' '}
                · En attente : {analytics.kpis.pendingOrders} · Annulées :{' '}
                {analytics.kpis.cancelledOrders}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 text-xs">
            {[
              { key: 'received' as const, label: 'Reçues', color: '#2563EB' },
              { key: 'confirmed' as const, label: 'Confirmées', color: '#10B981' },
              { key: 'pending' as const, label: 'En attente', color: '#F59E0B' },
              { key: 'cancelled' as const, label: 'Annulées', color: '#EF4444' },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() =>
                  setOrderSeries((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                }
                className={`h-7 px-2.5 rounded-lg border font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  orderSeries[item.key]
                    ? 'bg-white border-slate-300 text-[#0B1537]'
                    : 'bg-slate-50 border-slate-200 text-slate-400 line-through'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-xs shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                {item.label}
              </button>
            ))}
          </div>

          <div className="h-64 w-full">
            {!hasOrderData ? (
              <div className="h-full rounded-xl bg-[#F5F7FB] border border-dashed border-slate-300 flex flex-col items-center justify-center text-center p-6">
                <ShoppingCart className="w-6 h-6 text-slate-400 mb-2" />
                <p className="text-sm font-semibold text-[#0B1537]">
                  Aucune commande sur cette période
                </p>
                <p className="text-xs text-[#64748B] mt-1">
                  Les commandes reçues, confirmées, en attente et annulées seront ventilées ici.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.timeSeries} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 12,
                      border: '1px solid #E2E8F0',
                      fontSize: 12,
                    }}
                  />
                  {orderSeries.received && (
                    <Bar dataKey="orders" name="Reçues" fill="#2563EB" radius={[4, 4, 0, 0]} />
                  )}
                  {orderSeries.confirmed && (
                    <Bar dataKey="ordersConfirmed" name="Confirmées" fill="#10B981" radius={[4, 4, 0, 0]} />
                  )}
                  {orderSeries.pending && (
                    <Bar dataKey="ordersPending" name="En attente" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                  )}
                  {orderSeries.cancelled && (
                    <Bar dataKey="ordersCancelled" name="Annulées" fill="#EF4444" radius={[4, 4, 0, 0]} />
                  )}
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </motion.section>

        {/* Graphique 3 : Répartition & statut réel des moyens de paiement */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.1 }}
          className="v7-glass-card rounded-2xl p-6 space-y-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-[#0B1537]">
                <CreditCard className="w-4 h-4 text-[#2563EB]" />
                <h2 className="font-display text-base font-bold">
                  3. Répartition des paiements
                </h2>
              </div>
              <p className="text-xs text-[#64748B] mt-1">
                Seuls les moyens réellement configurés et vérifiés apparaissent comme opérationnels.
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateBeneficiaries}
              className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap cursor-pointer"
            >
              Configurer →
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-4 items-center">
            <div className="sm:col-span-2 h-48">
              {activePaymentSlice.length === 0 ? (
                <div className="h-full rounded-xl bg-[#F5F7FB] border border-dashed border-slate-300 flex flex-col items-center justify-center text-center p-4">
                  <p className="text-lg font-mono font-bold text-[#0B1537] tabular-nums">0 %</p>
                  <p className="text-[11px] text-[#64748B] mt-1">
                    Aucune transaction enregistrée sur la période
                  </p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={activePaymentSlice}
                      dataKey="amountXaf"
                      nameKey="label"
                      innerRadius={44}
                      outerRadius={72}
                      paddingAngle={2}
                    >
                      {activePaymentSlice.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: unknown) => formatXaf(Number(val) || 0, 'fr')}
                      contentStyle={{ borderRadius: 12, fontSize: 12 }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>

            <div className="sm:col-span-3 divide-y divide-slate-100 text-xs">
              {configuredMethods.map((m) => (
                <div key={m.key} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0B1537] flex items-center gap-1.5">
                      {m.verified ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                      ) : m.provisional ? (
                        <Clock className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className="truncate">{m.label}</span>
                    </p>
                    <p
                      className={`text-[11px] mt-0.5 ${
                        m.verified
                          ? 'text-emerald-700'
                          : m.provisional
                            ? 'text-amber-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {m.statusLabel}
                    </p>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <p className="font-bold text-[#0B1537]">{m.percent.toFixed(1)} %</p>
                    <p className="text-[10.5px] text-[#64748B]">
                      {m.count} · {formatXaf(m.amountXaf, 'fr')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </motion.section>
      </div>

      {/* Row 3 : Graphique 4 (Performance par pôle) + Graphique 5 (Inscriptions) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Graphique 4 : Performance commerciale (Ludo Academy / Ludo Tech / Ludo Shop) */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.14 }}
          className="v7-glass-card rounded-2xl p-6 space-y-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-[#0B1537]">
                <Layers className="w-4 h-4 text-[#2563EB]" />
                <h2 className="font-display text-base font-bold">
                  4. Performance commerciale par pôle
                </h2>
              </div>
              <p className="text-xs text-[#64748B] mt-1">
                Comparaison Ludo Academy, Ludo Tech et Ludo Shop sur données confirmées.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportPoles}
              className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap cursor-pointer"
            >
              Export CSV
            </button>
          </div>

          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.polePerformance || []}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#0B1537', fontWeight: 600 }} axisLine={false} tickLine={false} />
                <YAxis
                  tickFormatter={formatCompactXaf}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <Tooltip
                  formatter={(val: unknown, name: unknown) => [
                    name === 'Volume dossiers'
                      ? String(val)
                      : formatXaf(Number(val) || 0, 'fr'),
                    String(name),
                  ]}
                  contentStyle={{ borderRadius: 12, fontSize: 12 }}
                />
                <Bar dataKey="revenueXaf" name="CA encaissé (FCFA)" radius={[8, 8, 0, 0]} maxBarSize={56}>
                  {(analytics.polePerformance || []).map((p) => (
                    <Cell key={p.key} fill={p.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
            {(analytics.polePerformance || []).map((p) => (
              <div key={p.key} className="space-y-0.5">
                <p className="font-bold text-[#0B1537]">{p.label}</p>
                <p className="font-mono font-bold text-[#2563EB] tabular-nums">
                  {formatXaf(p.revenueXaf, 'fr')}
                </p>
                <p className="text-[11px] text-[#64748B] tabular-nums">
                  {p.volumeCount} {p.volumeLabel} · {p.activeCount} validé(s)
                </p>
                {p.note && <p className="text-[10px] text-slate-400 leading-snug">{p.note}</p>}
              </div>
            ))}
          </div>
        </motion.section>

        {/* Graphique 5 : Évolution des inscriptions & nouveaux comptes */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.18 }}
          className="v7-glass-card rounded-2xl p-6 space-y-4"
        >
          <div>
            <div className="flex items-center gap-2 text-[#0B1537]">
              <GraduationCap className="w-4 h-4 text-[#2563EB]" />
              <h2 className="font-display text-base font-bold">
                5. Évolution des inscriptions &amp; apprenants
              </h2>
            </div>
            <p className="text-xs text-[#64748B] mt-1 tabular-nums">
              {analytics.kpis.totalLearners} apprenant(s) au total · {analytics.kpis.activeLearners}{' '}
              actif(s) · {analytics.kpis.totalClients} compte(s) inscrit(s)
            </p>
          </div>

          <div className="h-64 w-full">
            {!hasEnrollmentData ? (
              <div className="h-full rounded-xl bg-[#F5F7FB] border border-dashed border-slate-300 flex flex-col items-center justify-center text-center p-6">
                <GraduationCap className="w-6 h-6 text-slate-400 mb-2" />
                <p className="text-sm font-semibold text-[#0B1537]">
                  Aucune nouvelle inscription sur cette période
                </p>
                <p className="text-xs text-[#64748B] mt-1">
                  La courbe des inscriptions Academy et des nouveaux comptes apparaîtra ici.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.timeSeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ borderRadius: 12, fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    type="monotone"
                    dataKey="enrollments"
                    name="Inscriptions formations"
                    stroke="#2563EB"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="newUsers"
                    name="Nouveaux comptes"
                    stroke="#0B1537"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={{ r: 2.5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </motion.section>
      </div>
    </div>
  );
}
