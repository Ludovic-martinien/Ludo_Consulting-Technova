import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  BadgePercent,
  BarChart3,
  Bot,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  GraduationCap,
  Hourglass,
  Layers,
  ShieldAlert,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatDateTime, formatXaf, paymentMethodLabel } from '../../lib/format';
import type {
  AdminAnalyticsResponse,
  AdminTransactionRecord,
  AnalyticsPeriod,
} from '../../types/platform';

export type AdminSectionKey =
  | 'overview'
  | 'analytics'
  | 'ai_manager'
  | 'ai'
  | 'users'
  | 'clients'
  | 'enrollments'
  | 'courses'
  | 'live_class'
  | 'services'
  | 'shop'
  | 'products'
  | 'orders'
  | 'beneficiaries'
  | 'transactions'
  | 'proofs'
  | 'fees'
  | 'reports'
  | 'notifications'
  | 'settings'
  | 'security';

interface AdminOverviewViewProps {
  analytics: AdminAnalyticsResponse | null;
  adminName: string;
  period: AnalyticsPeriod;
  customFrom: string;
  customTo: string;
  onChangePeriod: (p: AnalyticsPeriod) => void;
  onChangeCustomFrom: (v: string) => void;
  onChangeCustomTo: (v: string) => void;
  onApplyCustom: () => void;
  onNavigateSection: (s: AdminSectionKey) => void;
  onInspectTransaction: (tx: AdminTransactionRecord) => void;
}

/** Distinct semantic statuses covering all 9 requested V7 financial states */
export function statusChipClasses(
  status: string,
  hasClientProof?: boolean
): { label: string; cls: string; dotCls: string } {
  switch (status) {
    case 'paid':
    case 'confirmed':
      return {
        label: 'Confirmé',
        cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200/90',
        dotCls: 'bg-[#10B981]',
      };
    case 'processing':
      return hasClientProof
        ? {
            label: 'Justificatif transmis',
            cls: 'bg-sky-50 text-sky-700 border border-sky-200/90',
            dotCls: 'bg-sky-500',
          }
        : {
            label: 'En vérification',
            cls: 'bg-blue-50 text-blue-700 border border-blue-200/90',
            dotCls: 'bg-[#2563EB]',
          };
    case 'proof_submitted':
      return {
        label: 'Justificatif transmis',
        cls: 'bg-sky-50 text-sky-700 border border-sky-200/90',
        dotCls: 'bg-sky-500',
      };
    case 'initiated':
      return {
        label: 'Initié',
        cls: 'bg-indigo-50 text-indigo-700 border border-indigo-200/90',
        dotCls: 'bg-indigo-500',
      };
    case 'pending':
      return {
        label: 'En attente',
        cls: 'bg-amber-50 text-amber-700 border border-amber-200/90',
        dotCls: 'bg-[#F59E0B]',
      };
    case 'incomplete':
      return {
        label: 'Incomplet',
        cls: 'bg-orange-50 text-orange-700 border border-orange-200/90',
        dotCls: 'bg-orange-500',
      };
    case 'expired':
      return {
        label: 'Expiré',
        cls: 'bg-slate-100 text-slate-600 border border-slate-200',
        dotCls: 'bg-slate-400',
      };
    case 'failed':
      return {
        label: 'Refusé',
        cls: 'bg-red-50 text-red-700 border border-red-200/90',
        dotCls: 'bg-[#EF4444]',
      };
    case 'cancelled':
      return {
        label: 'Annulé',
        cls: 'bg-slate-100 text-slate-600 border border-slate-200',
        dotCls: 'bg-slate-400',
      };
    case 'refunded':
      return {
        label: 'Remboursé',
        cls: 'bg-violet-50 text-violet-700 border border-violet-200/90',
        dotCls: 'bg-violet-500',
      };
    default:
      return {
        label: status,
        cls: 'bg-slate-100 text-slate-700 border border-slate-200',
        dotCls: 'bg-slate-400',
      };
  }
}

function MiniSparkline({
  data,
  stroke,
  id,
}: {
  data: number[];
  stroke: string;
  id: string;
}) {
  if (!data || data.length < 2 || data.every((v) => v === 0)) {
    return null;
  }
  const max = Math.max(...data, 1);
  const w = 64;
  const h = 24;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - 3 - (v / max) * (h - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const areaPath = `M 0,${h} L ${pts.join(' L ')} L ${w},${h} Z`;
  const last = pts[pts.length - 1].split(',');

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-16 h-6 shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`v7sp-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#v7sp-${id})`} />
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts.join(' ')}
      />
      <circle cx={last[0]} cy={last[1]} r="2" fill={stroke} />
    </svg>
  );
}

function DeltaText({ pct, fallback }: { pct: number | null | undefined; fallback: string }) {
  if (pct === null || pct === undefined) {
    return <span className="text-[11px] text-[#64748B] truncate">{fallback}</span>;
  }
  const up = pct >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums ${
        up ? 'text-emerald-700' : 'text-red-600'
      }`}
    >
      {up ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
      {up ? '+' : ''}
      {pct}% vs mois préc.
    </span>
  );
}

function UserAvatarChip({ name, avatarUrl }: { name: string; avatarUrl?: string | null }) {
  const parts = (name || 'C').trim().split(/\s+/);
  const initials = ((parts[0]?.[0] || 'C') + (parts[1]?.[0] || '')).toUpperCase();
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  if (avatarUrl && !imgFailed) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="w-7 h-7 rounded-full object-cover border border-slate-200 shrink-0"
      />
    );
  }
  return (
    <span className="w-7 h-7 rounded-full bg-[#EFF6FF] border border-blue-200 text-[#0B1537] text-[10px] font-bold inline-flex items-center justify-center shrink-0">
      {initials}
    </span>
  );
}

function formatCompact(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${Math.round(v / 1_000)}k`;
  return String(v);
}

export function AdminOverviewView({
  analytics,
  period,
  customFrom,
  customTo,
  onChangePeriod,
  onChangeCustomFrom,
  onChangeCustomTo,
  onApplyCustom,
  onNavigateSection,
  onInspectTransaction,
}: AdminOverviewViewProps) {
  if (!analytics) {
    return (
      <div className="space-y-5">
        <div className="h-36 rounded-2xl v7-hero-banner animate-pulse opacity-85" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} className="h-28 rounded-2xl v7-glass-card animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const { kpis, sparklines, timeSeries, configuredPaymentMethods, polePerformance, latestTransactions } =
    analytics;

  const todayFormatted = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const syncedFormatted = analytics.syncedAt
    ? new Intl.DateTimeFormat('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date(analytics.syncedAt))
    : '—';

  const hasRevSeries = timeSeries.some((b) => b.revenueXaf > 0);
  const activePaymentSlices = (configuredPaymentMethods || []).filter(
    (m) => m.amountXaf > 0 || m.count > 0
  );

  // All 10 requested Premium Interactive KPI cards — 100% real PostgreSQL data
  const kpiCards: Array<{
    key: string;
    label: string;
    value: string;
    icon: React.ReactNode;
    iconWrap: string;
    deltaPct?: number | null;
    fallback: string;
    spark?: number[];
    sparkColor?: string;
    target: AdminSectionKey;
  }> = [
    {
      key: 'rev_total',
      label: 'Chiffre d’affaires total',
      value: formatXaf(kpis.totalRevenueXaf, 'fr'),
      icon: <Wallet className="w-[18px] h-[18px]" />,
      iconWrap: 'bg-[#2563EB] text-white',
      fallback: `Net : ${formatXaf(kpis.netCollectedXaf, 'fr')}`,
      spark: sparklines.revenue,
      sparkColor: '#2563EB',
      target: 'transactions',
    },
    {
      key: 'rev_month',
      label: 'CA du mois',
      value: formatXaf(kpis.monthRevenueXaf, 'fr'),
      icon: <TrendingUp className="w-[18px] h-[18px]" />,
      iconWrap: 'bg-[#0B1537] text-white',
      deltaPct: kpis.monthRevenueDeltaPct,
      fallback: 'Mois civil en cours',
      spark: sparklines.monthRevenue,
      sparkColor: '#10B981',
      target: 'reports',
    },
    {
      key: 'rev_pending',
      label: 'Revenus en attente',
      value: formatXaf(kpis.pendingRevenueXaf, 'fr'),
      icon: <Hourglass className="w-[18px] h-[18px]" />,
      iconWrap: 'bg-amber-50 text-[#F59E0B] border border-amber-200/80',
      fallback: `${kpis.pendingPayments + kpis.processingPayments} dossier(s) ouverts`,
      spark: sparklines.pendingRevenue,
      sparkColor: '#F59E0B',
      target: 'proofs',
    },
    {
      key: 'clients',
      label: 'Total des clients',
      value: String(kpis.totalClients),
      icon: <Users className="w-[18px] h-[18px]" />,
      iconWrap: 'bg-[#EFF6FF] text-[#2563EB] border border-blue-200/80',
      deltaPct: kpis.clientsDeltaPct,
      fallback: 'Comptes enregistrés',
      spark: sparklines.clients,
      sparkColor: '#2563EB',
      target: 'clients',
    },
    {
      key: 'learners',
      label: 'Apprenants',
      value: String(kpis.totalLearners),
      icon: <GraduationCap className="w-[18px] h-[18px]" />,
      iconWrap: 'bg-[#EFF6FF] text-[#102A56] border border-blue-200/80',
      fallback: `${kpis.activeLearners} actif(s) en cours`,
      spark: sparklines.enrollments,
      sparkColor: '#3B82F6',
      target: 'enrollments',
    },
    {
      key: 'courses',
      label: 'Formations actives',
      value: String(kpis.availableCourses),
      icon: <BookOpen className="w-[18px] h-[18px]" />,
      iconWrap: 'bg-sky-50 text-sky-700 border border-sky-200/80',
      fallback: `sur ${kpis.totalCourses} au catalogue`,
      target: 'courses',
    },
    {
      key: 'orders',
      label: 'Total des commandes',
      value: String(kpis.totalOrders),
      icon: <ShoppingCart className="w-[18px] h-[18px]" />,
      iconWrap: 'bg-[#EFF6FF] text-[#2563EB] border border-blue-200/80',
      deltaPct: kpis.ordersDeltaPct,
      fallback: `${kpis.pendingOrders} en attente`,
      spark: sparklines.orders,
      sparkColor: '#2563EB',
      target: 'orders',
    },
    {
      key: 'pay_confirmed',
      label: 'Paiements confirmés',
      value: String(kpis.confirmedPayments),
      icon: <CheckCircle2 className="w-[18px] h-[18px]" />,
      iconWrap: 'bg-emerald-50 text-[#10B981] border border-emerald-200/80',
      fallback: `${kpis.refusedPayments} refusé(s)`,
      target: 'transactions',
    },
    {
      key: 'pay_verifying',
      label: 'En vérification',
      value: String(kpis.processingPayments),
      icon: <Clock className="w-[18px] h-[18px]" />,
      iconWrap: 'bg-amber-50 text-[#F59E0B] border border-amber-200/80',
      fallback: `${kpis.pendingPayments} sans justificatif`,
      target: 'proofs',
    },
    {
      key: 'fees',
      label: 'Frais collectés',
      value: formatXaf(kpis.totalServiceFeesXaf, 'fr'),
      icon: <BadgePercent className="w-[18px] h-[18px]" />,
      iconWrap: 'bg-[#EFF6FF] text-[#0B1537] border border-blue-200/80',
      deltaPct: kpis.feesDeltaPct,
      fallback: 'Barème serveur 5 % – 10 %',
      spark: sparklines.fees,
      sparkColor: '#10B981',
      target: 'fees',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Executive Blue Glass Hero Welcome */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="v7-hero-banner rounded-2xl p-6 sm:p-7 text-white relative overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 w-72 h-72 rounded-full bg-[#60A5FA]/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-24 -bottom-24 w-64 h-64 rounded-full bg-[#2563EB]/25 blur-3xl"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Bonjour, Administrateur 👋
            </h1>
            <p className="text-sm sm:text-[15px] text-blue-100/95">
              Voici un aperçu de l’activité de LUDO_CONSULTING.
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-blue-200/90 pt-1">
              <span className="inline-flex items-center gap-1.5 capitalize">
                <Calendar className="w-3.5 h-3.5 text-[#60A5FA]" />
                {todayFormatted}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Dernière synchronisation : {syncedFormatted}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateSection('analytics')}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-white/12 hover:bg-white/20 border border-white/20 text-xs font-semibold text-white backdrop-blur-md transition-all cursor-pointer whitespace-nowrap"
            >
              <BarChart3 className="w-4 h-4 text-[#60A5FA]" />
              Analyses avancées
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection('ai')}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-white hover:bg-[#EFF6FF] text-[#0B1537] text-xs font-bold shadow-md transition-all cursor-pointer whitespace-nowrap"
            >
              <Bot className="w-4 h-4 text-[#2563EB]" />
              LUDO AI ADMIN
            </button>
          </div>
        </div>
      </motion.section>

      {/* Alert strip strictly when real items need attention */}
      {(kpis.processingPayments > 0 || kpis.openFraudAlerts > 0) && (
        <div className="v7-glass-card rounded-2xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-amber-200/90">
          <div className="flex items-center gap-2.5 text-xs text-[#0B1537]">
            <ShieldAlert className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span>
              {kpis.processingPayments > 0 && (
                <>
                  <strong>{kpis.processingPayments} paiement(s)</strong> en attente de contrôle
                  opérateur/banque.{' '}
                </>
              )}
              {kpis.openFraudAlerts > 0 && (
                <>
                  <strong>{kpis.openFraudAlerts} alerte(s) sécurité</strong> ouverte(s).
                </>
              )}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {kpis.processingPayments > 0 && (
              <button
                type="button"
                onClick={() => onNavigateSection('proofs')}
                className="h-8 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Vérifier justificatifs
              </button>
            )}
            {kpis.openFraudAlerts > 0 && (
              <button
                type="button"
                onClick={() => onNavigateSection('security')}
                className="h-8 px-3 rounded-lg bg-white border border-slate-200 hover:border-amber-400 text-[#0B1537] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Examiner alertes
              </button>
            )}
          </div>
        </div>
      )}

      {/* 10 Premium Interactive KPI Cards */}
      <section aria-label="Indicateurs clés de performance">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3.5">
          {kpiCards.map((card, idx) => (
            <motion.button
              key={card.key}
              type="button"
              onClick={() => onNavigateSection(card.target)}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: Math.min(idx * 0.025, 0.22) }}
              whileHover={{ y: -2 }}
              className="group v7-glass-card rounded-2xl p-4 text-left flex flex-col justify-between gap-3 hover:border-[#2563EB]/45 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${card.iconWrap}`}
                >
                  {card.icon}
                </span>
                {card.spark && card.sparkColor && (
                  <MiniSparkline data={card.spark} stroke={card.sparkColor} id={card.key} />
                )}
              </div>

              <div className="min-w-0">
                <p className="text-xs font-medium text-[#64748B] truncate">{card.label}</p>
                <p className="mt-1 font-mono text-[17px] font-bold text-[#0B1537] tabular-nums tracking-tight truncate">
                  {card.value}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100/90">
                <DeltaText pct={card.deltaPct} fallback={card.fallback} />
                <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#2563EB] group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
            </motion.button>
          ))}
        </div>
      </section>

      {/* Primary Charts Row: Revenue Evolution (2/3) + Payment Methods Status (1/3) */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <section className="xl:col-span-2 v7-glass-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#0B1537]">
                Évolution du chiffre d’affaires
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                Encaissé sur la période :{' '}
                <strong className="font-mono text-[#0B1537]">
                  {formatXaf(kpis.periodRevenueXaf, 'fr')}
                </strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={period}
                onChange={(e) => onChangePeriod(e.target.value as AnalyticsPeriod)}
                aria-label="Filtrer la période du graphique"
                className="h-8 px-2.5 text-xs font-semibold text-[#0B1537] bg-[#EFF6FF] border border-blue-200/80 rounded-lg cursor-pointer outline-none"
              >
                <option value="today">Aujourd’hui</option>
                <option value="week">7 derniers jours</option>
                <option value="month">30 derniers jours</option>
                <option value="quarter">90 derniers jours</option>
                <option value="year">12 derniers mois</option>
                <option value="custom">Personnalisée</option>
              </select>
              <button
                type="button"
                onClick={() => onNavigateSection('analytics')}
                className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap cursor-pointer"
              >
                5 graphiques →
              </button>
            </div>
          </div>

          {period === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 text-xs pb-1">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => onChangeCustomFrom(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white"
              />
              <span className="text-[#64748B]">→</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => onChangeCustomTo(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white"
              />
              <button
                type="button"
                onClick={onApplyCustom}
                className="h-8 px-3 rounded-lg bg-[#0B1537] text-white font-semibold cursor-pointer"
              >
                Appliquer
              </button>
            </div>
          )}

          <div className="h-64 w-full">
            {!hasRevSeries ? (
              <div className="h-full rounded-xl bg-[#F5F7FB] border border-dashed border-slate-300 flex flex-col items-center justify-center text-center p-6">
                <BarChart3 className="w-6 h-6 text-slate-400 mb-2" />
                <p className="text-sm font-semibold text-[#0B1537]">
                  Aucun revenu encaissé sur cette période
                </p>
                <p className="text-xs text-[#64748B] mt-1 max-w-sm">
                  Aucune courbe fictive n’est affichée : les données apparaîtront dès la première
                  confirmation de paiement.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timeSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="overviewBlueGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563EB" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatCompact}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [formatXaf(Number(val) || 0, 'fr'), 'CA encaissé']}
                    contentStyle={{
                      borderRadius: 12,
                      border: '1px solid #E2E8F0',
                      fontSize: 12,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenueXaf"
                    stroke="#2563EB"
                    strokeWidth={2.5}
                    fill="url(#overviewBlueGrad)"
                    activeDot={{ r: 5 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* Configured Payment Channels Card */}
        <section className="v7-glass-card rounded-2xl p-6 space-y-4 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#0B1537]">
                Moyens de paiement
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">État réel des canaux configurés</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSection('beneficiaries')}
              className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
            >
              Gérer →
            </button>
          </div>

          {activePaymentSlices.length > 0 && (
            <div className="h-32 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={activePaymentSlices}
                    dataKey="amountXaf"
                    nameKey="label"
                    innerRadius={34}
                    outerRadius={54}
                    paddingAngle={2}
                  >
                    {activePaymentSlices.map((e) => (
                      <Cell key={e.key} fill={e.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: unknown) => formatXaf(Number(val) || 0, 'fr')}
                    contentStyle={{ borderRadius: 12, fontSize: 12 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="divide-y divide-slate-100 text-xs">
            {(configuredPaymentMethods || []).map((m) => (
              <div key={m.key} className="py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-[#0B1537] flex items-center gap-1.5">
                    {m.verified ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                    ) : m.provisional ? (
                      <Clock className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                    )}
                    <span className="truncate">{m.label}</span>
                  </p>
                  <p className="text-[11px] text-[#64748B] pl-5 truncate">{m.statusLabel}</p>
                </div>
                <span className="font-mono font-semibold text-[#0B1537] tabular-nums shrink-0">
                  {m.percent.toFixed(0)} %
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Secondary Row: Poles Comparison + Payment Status Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="lg:col-span-2 v7-glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#0B1537] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#2563EB]" />
                Performance par pôle LUDO
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Ludo Academy · Ludo Tech · Ludo Shop
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSection('reports')}
              className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
            >
              Rapports →
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-center">
            <div className="md:col-span-2 h-40">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={polePerformance || []} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                  <XAxis
                    dataKey="label"
                    tickFormatter={(v: string) => v.replace('Ludo ', '')}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatCompact}
                    tick={{ fontSize: 10, fill: '#94A3B8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: unknown) => formatXaf(Number(val) || 0, 'fr')}
                    contentStyle={{ borderRadius: 12, fontSize: 12 }}
                  />
                  <Bar dataKey="revenueXaf" name="CA encaissé" radius={[6, 6, 0, 0]} maxBarSize={38}>
                    {(polePerformance || []).map((p) => (
                      <Cell key={p.key} fill={p.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="md:col-span-3 divide-y divide-slate-100 text-xs">
              {(polePerformance || []).map((p) => (
                <div key={p.key} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-[#0B1537]">{p.label}</p>
                    <p className="text-[11px] text-[#64748B] truncate">
                      {p.volumeCount} {p.volumeLabel} · {p.activeCount} validé(s)
                    </p>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <p className="font-bold text-[#0B1537]">{formatXaf(p.revenueXaf, 'fr')}</p>
                    {p.feesXaf > 0 && (
                      <p className="text-[10.5px] text-[#64748B]">
                        frais : {formatXaf(p.feesXaf, 'fr')}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Payment status summary */}
        <section className="v7-glass-card rounded-2xl p-6 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#0B1537]">
              Statut des paiements
            </h2>
            <CreditCard className="w-4 h-4 text-[#2563EB]" />
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {[
              {
                label: 'Confirmés',
                count: kpis.confirmedPayments,
                icon: <CheckCircle2 className="w-4 h-4 text-[#10B981]" />,
              },
              {
                label: 'En vérification',
                count: kpis.processingPayments,
                icon: <Clock className="w-4 h-4 text-[#2563EB]" />,
              },
              {
                label: 'En attente',
                count: kpis.pendingPayments,
                icon: <Hourglass className="w-4 h-4 text-[#F59E0B]" />,
              },
              {
                label: 'Refusés / annulés',
                count: kpis.refusedPayments,
                icon: <XCircle className="w-4 h-4 text-[#EF4444]" />,
              },
            ].map((row) => (
              <div key={row.label} className="py-2.5 flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-medium text-[#0B1537]">
                  {row.icon}
                  {row.label}
                </span>
                <span className="font-mono text-sm font-bold text-[#0B1537] tabular-nums">
                  {row.count}
                </span>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onNavigateSection('transactions')}
            className="w-full h-9 rounded-xl bg-[#EFF6FF] hover:bg-blue-100 text-[#2563EB] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            Voir toutes les transactions
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      </div>

      {/* Latest Transactions Table (with responsive mobile cards) */}
      <section className="v7-glass-card rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200/70 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#0B1537]">
              Dernières transactions
            </h2>
            <p className="text-xs text-[#64748B]">
              Cliquez sur une ligne pour ouvrir le panneau de vérification détaillé.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateSection('transactions')}
            className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap cursor-pointer"
          >
            Tout voir →
          </button>
        </div>

        {latestTransactions.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <CreditCard className="w-7 h-7 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-[#0B1537]">
              Aucune transaction enregistrée pour le moment
            </p>
            <p className="text-xs text-[#64748B]">
              Les paiements liés aux inscriptions Ludo Academy et commandes Ludo Shop apparaîtront
              ici automatiquement.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[760px]">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-[#F5F7FB]/80 text-[11px] font-semibold text-[#64748B]">
                    <th className="py-3 px-5">Référence</th>
                    <th className="py-3 px-4">Client</th>
                    <th className="py-3 px-4">Formation / Produit</th>
                    <th className="py-3 px-4">Canal</th>
                    <th className="py-3 px-4 text-right">Montant total</th>
                    <th className="py-3 px-4">Statut</th>
                    <th className="py-3 px-5 text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {latestTransactions.map((tx) => {
                    const st = statusChipClasses(
                      tx.paymentStatus,
                      Boolean(tx.clientProofReference || tx.proofFileUrl)
                    );
                    return (
                      <tr
                        key={tx.id}
                        onClick={() => onInspectTransaction(tx)}
                        className="hover:bg-[#EFF6FF]/60 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-5 font-mono font-bold text-[#0B1537]">
                          {tx.transactionReference}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <UserAvatarChip
                              name={tx.userName || tx.userEmail || 'Client'}
                              avatarUrl={tx.userAvatarUrl}
                            />
                            <span className="font-medium text-[#0B1537] truncate max-w-[160px]">
                              {tx.userName || tx.userEmail || 'Client'}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 truncate max-w-[200px]">
                          {tx.itemLabel}
                        </td>
                        <td className="py-3.5 px-4 text-[#64748B]">
                          {paymentMethodLabel(tx.paymentMethod, 'fr')}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-[#0B1537] tabular-nums">
                          {formatXaf(tx.amount, 'fr')}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold ${st.cls}`}
                          >
                            {st.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                          {formatDateTime(tx.createdAt, 'fr')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-100">
              {latestTransactions.map((tx) => {
                const st = statusChipClasses(
                  tx.paymentStatus,
                  Boolean(tx.clientProofReference || tx.proofFileUrl)
                );
                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => onInspectTransaction(tx)}
                    className="w-full p-4 text-left hover:bg-[#EFF6FF]/50 transition-colors space-y-2 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#0B1537]">
                        {tx.transactionReference}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold ${st.cls}`}
                      >
                        {st.label}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#0B1537] truncate">{tx.itemLabel}</p>
                    <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                      <span className="truncate">{tx.userName || tx.userEmail}</span>
                      <span className="font-mono font-bold text-[#0B1537] tabular-nums shrink-0">
                        {formatXaf(tx.amount, 'fr')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10.5px] text-slate-400">
                      <span>{formatDateTime(tx.createdAt, 'fr')}</span>
                      <span className="inline-flex items-center gap-1 text-[#2563EB] font-semibold">
                        <Eye className="w-3 h-3" /> Détails
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
