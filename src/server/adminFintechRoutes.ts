import type { Express, Request, Response } from 'express';
import { and, asc, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  beneficiaryHistory,
  contactMessages,
  courses,
  enrollments,
  feeHistory,
  feeRules,
  fraudAlerts,
  notifications,
  orderItems,
  orders,
  paymentBeneficiaries,
  payments,
  paymentWebhookEvents,
  products,
  profiles,
  serviceRequests,
} from '../db/schema.ts';
import {
  getSasPayConfig,
  reconcileSasPayPaymentRecord,
  SasPayApiError,
} from '../lib/payments/saspayClient.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import {
  calculateServerFee,
  MAX_FEE_BPS,
  MIN_FEE_BPS,
  runFraudDetectionScan,
  writeAuditLog,
} from '../lib/fintech.ts';
import {
  accountStatusUpdateSchema,
  adminAiChatSchema,
  adminUserProfileUpdateSchema,
  beneficiaryInputSchema,
  beneficiaryUpdateSchema,
  feeRuleInputSchema,
  feeRuleUpdateSchema,
  feeSimulateSchema,
  fraudAlertUpdateSchema,
} from '../lib/validators.ts';
import {
  buildAuthorizedAdminSnapshot,
  runLudoAdminAiChat,
} from '../lib/geminiAdmin.ts';

function parseId(req: Request, name = 'id'): number | null {
  const raw = req.params[name];
  const str = Array.isArray(raw) ? raw[0] : raw;
  const n = Number(str);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function zodMsg(err: { issues?: Array<{ message: string }> }): string {
  return err.issues?.[0]?.message || 'Données invalides.';
}

type PeriodKey = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'custom';

const SEVERITY_RANK: Record<string, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

function computePeriodBounds(
  period: PeriodKey,
  fromParam?: string,
  toParam?: string
): { start: Date; end: Date; granularity: 'hour' | 'day' | 'month' } {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (period === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    return { start, end, granularity: 'hour' };
  }
  if (period === 'week') {
    const start = new Date(end);
    start.setDate(end.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    return { start, end, granularity: 'day' };
  }
  if (period === 'quarter') {
    const start = new Date(now.getFullYear(), now.getMonth() - 2, 1, 0, 0, 0, 0);
    return { start, end, granularity: 'month' };
  }
  if (period === 'year') {
    const start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    return { start, end, granularity: 'month' };
  }
  if (period === 'custom' && fromParam && toParam) {
    const s = new Date(fromParam);
    const e = new Date(toParam);
    if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime()) && s <= e) {
      s.setHours(0, 0, 0, 0);
      e.setHours(23, 59, 59, 999);
      const diffDays = (e.getTime() - s.getTime()) / (24 * 60 * 60 * 1000);
      return {
        start: s,
        end: e,
        granularity: diffDays <= 1 ? 'hour' : diffDays <= 45 ? 'day' : 'month',
      };
    }
  }
  // Default: current month (last 30 days / start of month)
  const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  return { start, end, granularity: 'day' };
}

const MONTH_SHORT = [
  'Jan',
  'Fév',
  'Mar',
  'Avr',
  'Mai',
  'Juin',
  'Juil',
  'Août',
  'Sep',
  'Oct',
  'Nov',
  'Déc',
];

function computeDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0) return null; // Never invent a percentage when prior period has zero baseline!
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export async function loadEnrichedTransactions() {
  const [
    allPayments,
    allProfiles,
    allOrders,
    allOrderItems,
    allProducts,
    allEnrollments,
    allCourses,
    allBeneficiaries,
    openAlerts,
  ] = await Promise.all([
    db.select().from(payments).orderBy(desc(payments.createdAt)),
    db.select().from(profiles),
    db.select().from(orders),
    db.select().from(orderItems),
    db.select().from(products),
    db.select().from(enrollments),
    db.select().from(courses),
    db.select().from(paymentBeneficiaries),
    db
      .select()
      .from(fraudAlerts)
      .where(inArray(fraudAlerts.status, ['open', 'investigating'])),
  ]);

  const profMap = new Map(allProfiles.map((p) => [p.id, p]));
  const ordMap = new Map(allOrders.map((o) => [o.id, o]));
  const prodMap = new Map(allProducts.map((p) => [p.id, p]));
  const enrMap = new Map(allEnrollments.map((e) => [e.id, e]));
  const crsMap = new Map(allCourses.map((c) => [c.id, c]));
  const benMap = new Map(allBeneficiaries.map((b) => [b.id, b]));

  const itemsByOrder = new Map<number, string[]>();
  for (const li of allOrderItems) {
    const prod = li.productId !== null ? prodMap.get(li.productId) : undefined;
    const list = itemsByOrder.get(li.orderId) || [];
    const label = prod?.title || li.itemTitle || (li.productId !== null ? `Produit #${li.productId}` : 'Article');
    list.push(`${label}${li.quantity > 1 ? ` ×${li.quantity}` : ''}`);
    itemsByOrder.set(li.orderId, list);
  }

  const alertInfoByPayment = new Map<number, { count: number; maxSeverity: string | null }>();
  for (const a of openAlerts) {
    if (!a.paymentId) continue;
    const prev = alertInfoByPayment.get(a.paymentId) || { count: 0, maxSeverity: null };
    prev.count += 1;
    if (
      !prev.maxSeverity ||
      (SEVERITY_RANK[a.severity] || 0) > (SEVERITY_RANK[prev.maxSeverity] || 0)
    ) {
      prev.maxSeverity = a.severity;
    }
    alertInfoByPayment.set(a.paymentId, prev);
  }

  return allPayments.map((p) => {
    const user = p.userId !== null ? profMap.get(p.userId) : undefined;
    const ord = p.orderId ? ordMap.get(p.orderId) : undefined;
    const enr = p.enrollmentId ? enrMap.get(p.enrollmentId) : undefined;
    const crs = enr ? crsMap.get(enr.courseId) : undefined;
    const ben = p.beneficiaryId ? benMap.get(p.beneficiaryId) : undefined;
    const alertInfo = alertInfoByPayment.get(p.id) || { count: 0, maxSeverity: null };

    const itemKind: 'course' | 'order' | 'other' = crs
      ? 'course'
      : ord
        ? 'order'
        : 'other';

    const itemLabel = crs
      ? crs.title
      : ord
        ? (itemsByOrder.get(ord.id) || []).join(', ') || `Commande ${ord.orderNumber}`
        : 'Paiement plateforme';

    const baseAmount = p.baseAmount > 0 ? p.baseAmount : Math.max(0, p.amount - p.serviceFeeAmount);
    const beneficiaryLabel =
      p.beneficiaryLabel ||
      (ben
        ? `${ben.operatorName} · ${ben.receptionNumber || ben.beneficiaryName}`
        : 'Non assigné');

    return {
      ...p,
      proofFileUrl: p.proofFileUrl ? `/api/payments/${p.id}/proof-file` : '',
      baseAmount,
      beneficiaryLabel,
      userName: user?.fullName || user?.email || `Utilisateur #${p.userId}`,
      userEmail: user?.email || '',
      userPhone: user?.phone || '',
      userAvatarUrl: user?.avatarUrl || '',
      orderNumber: ord?.orderNumber || null,
      enrollmentNumber: enr?.enrollmentNumber || null,
      itemLabel,
      itemKind,
      fraudAlertCount: alertInfo.count,
      maxFraudSeverity: alertInfo.maxSeverity as 'low' | 'medium' | 'high' | 'critical' | null,
    };
  });
}

export function registerAdminFintechRoutes(app: Express): void {
  const adminOnly = [requireAuth, requireRole(['admin'])];

  // Public active fee preview & active beneficiaries (read-only safe info for checkout transparency)
  app.get('/api/public/payment-methods', async (_req: Request, res: Response) => {
    try {
      const rows = await db
        .select({
          id: paymentBeneficiaries.id,
          code: paymentBeneficiaries.code,
          methodType: paymentBeneficiaries.methodType,
          operatorName: paymentBeneficiaries.operatorName,
          operatorVerified: paymentBeneficiaries.operatorVerified,
          accountKind: paymentBeneficiaries.accountKind,
          beneficiaryName: paymentBeneficiaries.beneficiaryName,
          receptionNumber: paymentBeneficiaries.receptionNumber,
          bankName: paymentBeneficiaries.bankName,
          accountNumber: paymentBeneficiaries.accountNumber,
          iban: paymentBeneficiaries.iban,
          swiftBic: paymentBeneficiaries.swiftBic,
          branchName: paymentBeneficiaries.branchName,
          instructions: paymentBeneficiaries.instructions,
        })
        .from(paymentBeneficiaries)
        .where(eq(paymentBeneficiaries.isActive, true))
        .orderBy(asc(paymentBeneficiaries.id));
      return res.json(rows);
    } catch (error) {
      console.error('GET /api/public/payment-methods error:', error);
      return res.status(500).json({ error: 'Impossible de charger les moyens de paiement.' });
    }
  });

  // =========================================================================
  // 1. RICH ANALYTICS & DASHBOARD OVERVIEW (100% real DB queries)
  // =========================================================================
  app.get('/api/admin/analytics', ...adminOnly, async (req: AuthRequest, res: Response) => {
    try {
      const rawPeriod = String(req.query.period || 'month') as PeriodKey;
      const period: PeriodKey = ['today', 'week', 'month', 'quarter', 'year', 'custom'].includes(
        rawPeriod
      )
        ? rawPeriod
        : 'month';
      const fromParam = typeof req.query.from === 'string' ? req.query.from : undefined;
      const toParam = typeof req.query.to === 'string' ? req.query.to : undefined;
      const { start, end, granularity } = computePeriodBounds(period, fromParam, toParam);

      const [
        allProfiles,
        allCourses,
        allProducts,
        allOrders,
        allEnrollments,
        allRequests,
        allMessages,
        allAlerts,
        allBeneficiaries,
        adminNotifs,
        enrichedTx,
      ] = await Promise.all([
        db.select().from(profiles),
        db.select().from(courses),
        db.select().from(products),
        db.select().from(orders),
        db.select().from(enrollments),
        db.select().from(serviceRequests),
        db.select().from(contactMessages),
        db.select().from(fraudAlerts),
        db.select().from(paymentBeneficiaries),
        db
          .select()
          .from(notifications)
          .where(and(eq(notifications.userId, req.profile!.id), eq(notifications.isRead, false))),
        loadEnrichedTransactions(),
      ]);

      const now = new Date();
      const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
      const prevMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

      const paidTx = enrichedTx.filter((t) => t.paymentStatus === 'paid');
      const pendingTx = enrichedTx.filter(
        (t) =>
          t.paymentStatus === 'pending' ||
          t.paymentStatus === 'initiated' ||
          t.paymentStatus === 'processing'
      );
      const totalRevenueXaf = paidTx.reduce((s, t) => s + t.amount, 0);
      const pendingRevenueXaf = pendingTx.reduce((s, t) => s + t.amount, 0);
      const totalServiceFeesXaf = paidTx.reduce((s, t) => s + (t.serviceFeeAmount || 0), 0);
      const netCollectedXaf = totalRevenueXaf - totalServiceFeesXaf;

      const inRange = (d: Date | string | null | undefined, s: Date, e: Date) => {
        if (!d) return false;
        const ts = new Date(d).getTime();
        return ts >= s.getTime() && ts <= e.getTime();
      };

      const monthPaid = paidTx.filter((t) => inRange(t.paidAt || t.createdAt, thisMonthStart, now));
      const prevMonthPaid = paidTx.filter((t) =>
        inRange(t.paidAt || t.createdAt, prevMonthStart, prevMonthEnd)
      );
      const monthRevenueXaf = monthPaid.reduce((s, t) => s + t.amount, 0);
      const prevMonthRevenueXaf = prevMonthPaid.reduce((s, t) => s + t.amount, 0);
      const monthFeesXaf = monthPaid.reduce((s, t) => s + (t.serviceFeeAmount || 0), 0);
      const prevMonthFeesXaf = prevMonthPaid.reduce((s, t) => s + (t.serviceFeeAmount || 0), 0);

      const periodPaid = paidTx.filter((t) => inRange(t.paidAt || t.createdAt, start, end));
      const periodRevenueXaf = periodPaid.reduce((s, t) => s + t.amount, 0);
      const periodServiceFeesXaf = periodPaid.reduce((s, t) => s + (t.serviceFeeAmount || 0), 0);

      const monthOrders = allOrders.filter((o) => inRange(o.createdAt, thisMonthStart, now)).length;
      const prevMonthOrders = allOrders.filter((o) =>
        inRange(o.createdAt, prevMonthStart, prevMonthEnd)
      ).length;

      const monthClients = allProfiles.filter((u) =>
        inRange(u.createdAt, thisMonthStart, now)
      ).length;
      const prevMonthClients = allProfiles.filter((u) =>
        inRange(u.createdAt, prevMonthStart, prevMonthEnd)
      ).length;

      // Time series buckets
      const buckets: Array<{
        key: string;
        label: string;
        revenueXaf: number;
        feesXaf: number;
        orders: number;
        ordersConfirmed: number;
        ordersPending: number;
        ordersCancelled: number;
        enrollments: number;
        newUsers: number;
        confirmedCount: number;
        refusedCount: number;
      }> = [];

      const emptyBucket = (key: string, label: string) => ({
        key,
        label,
        revenueXaf: 0,
        feesXaf: 0,
        orders: 0,
        ordersConfirmed: 0,
        ordersPending: 0,
        ordersCancelled: 0,
        enrollments: 0,
        newUsers: 0,
        confirmedCount: 0,
        refusedCount: 0,
      });

      if (granularity === 'hour') {
        for (let h = 0; h < 24; h += 2) {
          const key = `${String(h).padStart(2, '0')}`;
          buckets.push(emptyBucket(key, `${key}h`));
        }
      } else if (granularity === 'day') {
        const cursor = new Date(start);
        while (cursor <= end && buckets.length < 95) {
          const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
          buckets.push(emptyBucket(key, `${cursor.getDate()} ${MONTH_SHORT[cursor.getMonth()]}`));
          cursor.setDate(cursor.getDate() + 1);
        }
      } else {
        const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
        while (cursor <= end && buckets.length < 24) {
          const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
          buckets.push(
            emptyBucket(key, `${MONTH_SHORT[cursor.getMonth()]} ${String(cursor.getFullYear()).slice(-2)}`)
          );
          cursor.setMonth(cursor.getMonth() + 1);
        }
      }

      const bucketMap = new Map(buckets.map((b) => [b.key, b]));
      const keyForDate = (d: Date | string) => {
        const dt = new Date(d);
        if (granularity === 'hour') {
          return String(Math.floor(dt.getHours() / 2) * 2).padStart(2, '0');
        }
        if (granularity === 'day') {
          return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
        }
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      };

      for (const tx of enrichedTx) {
        const refDate = tx.paymentStatus === 'paid' ? tx.paidAt || tx.createdAt : tx.createdAt;
        if (!inRange(refDate, start, end)) continue;
        const b = bucketMap.get(keyForDate(refDate));
        if (!b) continue;
        if (tx.paymentStatus === 'paid') {
          b.revenueXaf += tx.amount;
          b.feesXaf += tx.serviceFeeAmount || 0;
          b.confirmedCount += 1;
        } else if (tx.paymentStatus === 'failed' || tx.paymentStatus === 'cancelled') {
          b.refusedCount += 1;
        }
      }
      for (const o of allOrders) {
        if (!inRange(o.createdAt, start, end)) continue;
        const b = bucketMap.get(keyForDate(o.createdAt));
        if (!b) continue;
        b.orders += 1;
        if (o.orderStatus === 'paid') b.ordersConfirmed += 1;
        else if (o.orderStatus === 'pending' || o.orderStatus === 'processing')
          b.ordersPending += 1;
        else if (o.orderStatus === 'cancelled' || o.orderStatus === 'failed')
          b.ordersCancelled += 1;
      }
      for (const e of allEnrollments) {
        if (!inRange(e.createdAt, start, end)) continue;
        const b = bucketMap.get(keyForDate(e.createdAt));
        if (b) b.enrollments += 1;
      }
      for (const u of allProfiles) {
        if (!inRange(u.createdAt, start, end)) continue;
        const b = bucketMap.get(keyForDate(u.createdAt));
        if (b) b.newUsers += 1;
      }

      // Payment method breakdown (Mobile Money, Virement bancaire, Autres) from real transactions
      const scopeTx =
        periodPaid.length > 0
          ? periodPaid
          : enrichedTx.filter((t) => inRange(t.createdAt, start, end));
      const saspayRows = scopeTx.filter(
        (t) => t.paymentMethod === 'saspay' || t.provider === 'saspay'
      );
      const mmRows = scopeTx.filter(
        (t) =>
          (t.paymentMethod === 'airtel_money' || t.paymentMethod === 'moov_money') &&
          t.provider !== 'saspay'
      );
      const bankRows = scopeTx.filter(
        (t) => t.paymentMethod === 'bank_transfer' && t.provider !== 'saspay'
      );
      const otherRows = scopeTx.filter(
        (t) =>
          t.paymentMethod !== 'saspay' &&
          t.provider !== 'saspay' &&
          !['airtel_money', 'moov_money', 'bank_transfer'].includes(t.paymentMethod)
      );
      const sumAmt = (rows: typeof scopeTx) => rows.reduce((s, r) => s + r.amount, 0);
      const denomAmt = sumAmt(scopeTx);
      const denomCount = scopeTx.length;
      const pct = (rows: typeof scopeTx) => {
        if (denomAmt > 0) return Math.round((sumAmt(rows) / denomAmt) * 1000) / 10;
        if (denomCount > 0) return Math.round((rows.length / denomCount) * 1000) / 10;
        return 0;
      };

      const paymentBreakdown = [
        {
          key: 'mobile_money',
          label: 'Mobile Money',
          amountXaf: sumAmt(mmRows),
          count: mmRows.length,
          percent: pct(mmRows),
          color: '#2563EB',
        },
        ...(saspayRows.length > 0
          ? [
              {
                key: 'saspay',
                label: 'SasPay (En ligne)',
                amountXaf: sumAmt(saspayRows),
                count: saspayRows.length,
                percent: pct(saspayRows),
                color: '#10B981',
              },
            ]
          : []),
        {
          key: 'bank_transfer',
          label: 'Virement bancaire',
          amountXaf: sumAmt(bankRows),
          count: bankRows.length,
          percent: pct(bankRows),
          color: '#0B1537',
        },
        {
          key: 'other',
          label: 'Autres canaux',
          amountXaf: sumAmt(otherRows),
          count: otherRows.length,
          percent: pct(otherRows),
          color: '#60A5FA',
        },
      ];

      // Truthful configured payment method matrix (Airtel, Moov, Virement, Visa/Mastercard, PayPal, SasPay)
      const saspayConfig = getSasPayConfig();
      const findBen = (predicate: (b: (typeof allBeneficiaries)[number]) => boolean) =>
        allBeneficiaries.filter((b) => b.isActive && predicate(b));
      const airtelBens = findBen(
        (b) => b.methodType === 'mobile_money' && b.operatorName.toLowerCase().includes('airtel')
      );
      const moovBens = findBen(
        (b) => b.methodType === 'mobile_money' && b.operatorName.toLowerCase().includes('moov')
      );
      const unverifiedMmBens = findBen(
        (b) => b.methodType === 'mobile_money' && !b.operatorVerified
      );
      const bankBens = findBen(
        (b) => b.methodType === 'bank_transfer' && b.receptionNumber.trim().length > 0
      );
      const cardBens = findBen(
        (b) =>
          b.methodType === 'bank_card' &&
          (b.apiIntegrationStatus === 'live' || b.receptionNumber.trim().length > 0)
      );
      const paypalBens = findBen(
        (b) => b.operatorName.toLowerCase().includes('paypal') && b.receptionNumber.trim().length > 0
      );

      const airtelTx = scopeTx.filter((t) => t.paymentMethod === 'airtel_money');
      const moovTx = scopeTx.filter((t) => t.paymentMethod === 'moov_money');
      const cardTx = scopeTx.filter((t) => t.paymentMethod === 'bank_card');

      const configuredPaymentMethods = [
        {
          key: 'saspay' as const,
          label: 'SasPay (Mobile Money & Carte)',
          configured: saspayConfig.configured,
          verified: saspayConfig.configured && saspayConfig.webhookConfigured,
          provisional: saspayConfig.configured && saspayConfig.environment === 'sandbox',
          statusLabel: saspayConfig.configured
            ? saspayConfig.environment === 'live'
              ? saspayConfig.webhookConfigured
                ? 'Live opérationnel'
                : 'Live (webhook à configurer)'
              : saspayConfig.webhookConfigured
                ? 'Sandbox actif'
                : 'Sandbox (webhook à configurer)'
            : 'Non configuré',
          amountXaf: sumAmt(saspayRows),
          count: saspayRows.length,
          percent: pct(saspayRows),
          color: '#10B981',
        },
        {
          key: 'airtel_money' as const,
          label: 'Airtel Money',
          configured: airtelBens.length > 0,
          verified: airtelBens.some((b) => b.operatorVerified),
          provisional:
            airtelBens.some((b) => b.accountKind === 'personal_provisional') ||
            (airtelBens.length === 0 && unverifiedMmBens.length > 0),
          statusLabel:
            airtelBens.some((b) => b.operatorVerified)
              ? 'Opérationnel (vérifié)'
              : airtelBens.length > 0
                ? 'Provisoire — à vérifier'
                : unverifiedMmBens.length > 0
                  ? 'Opérateur à vérifier'
                  : 'Non configuré',
          amountXaf: sumAmt(airtelTx),
          count: airtelTx.length,
          percent: pct(airtelTx),
          color: '#2563EB',
        },
        {
          key: 'moov_money' as const,
          label: 'Moov Money',
          configured: moovBens.length > 0,
          verified: moovBens.some((b) => b.operatorVerified),
          provisional:
            moovBens.some((b) => b.accountKind === 'personal_provisional') ||
            (moovBens.length === 0 && unverifiedMmBens.length > 0),
          statusLabel:
            moovBens.some((b) => b.operatorVerified)
              ? 'Opérationnel (vérifié)'
              : moovBens.length > 0
                ? 'Provisoire — à vérifier'
                : unverifiedMmBens.length > 0
                  ? 'Opérateur à vérifier'
                  : 'Non configuré',
          amountXaf: sumAmt(moovTx),
          count: moovTx.length,
          percent: pct(moovTx),
          color: '#3B82F6',
        },
        {
          key: 'bank_transfer' as const,
          label: 'Virement bancaire',
          configured: bankBens.length > 0,
          verified: bankBens.some((b) => b.operatorVerified),
          provisional: bankBens.some((b) => b.accountKind === 'personal_provisional'),
          statusLabel:
            bankBens.length > 0
              ? bankBens.some((b) => b.operatorVerified)
                ? 'Opérationnel'
                : 'À vérifier'
              : 'Non configuré',
          amountXaf: sumAmt(bankRows),
          count: bankRows.length,
          percent: pct(bankRows),
          color: '#0B1537',
        },
        {
          key: 'bank_card' as const,
          label: 'Visa / Mastercard',
          configured: cardBens.length > 0,
          verified: cardBens.some((b) => b.operatorVerified && b.apiIntegrationStatus === 'live'),
          provisional: false,
          statusLabel: cardBens.length > 0 ? 'Configuré' : 'Non configuré',
          amountXaf: sumAmt(cardTx),
          count: cardTx.length,
          percent: pct(cardTx),
          color: '#60A5FA',
        },
        {
          key: 'paypal' as const,
          label: 'PayPal',
          configured: paypalBens.length > 0,
          verified: paypalBens.some((b) => b.operatorVerified),
          provisional: false,
          statusLabel: paypalBens.length > 0 ? 'Configuré' : 'Non configuré',
          amountXaf: 0,
          count: 0,
          percent: 0,
          color: '#94A3B8',
        },
      ];

      // Revenue by course (real enrollments + paid enrollment payments)
      const paidByEnrollmentId = new Map<number, { amount: number; fees: number }>();
      let academyRev = 0;
      let academyFees = 0;
      let shopRev = 0;
      let shopFees = 0;
      for (const tx of paidTx) {
        if (tx.enrollmentId) {
          const prev = paidByEnrollmentId.get(tx.enrollmentId) || { amount: 0, fees: 0 };
          prev.amount += tx.amount;
          prev.fees += tx.serviceFeeAmount || 0;
          paidByEnrollmentId.set(tx.enrollmentId, prev);
          academyRev += tx.amount;
          academyFees += tx.serviceFeeAmount || 0;
        } else if (tx.orderId) {
          shopRev += tx.amount;
          shopFees += tx.serviceFeeAmount || 0;
        }
      }

      const revenueByCourse = allCourses.map((c) => {
        const cEnrs = allEnrollments.filter((e) => e.courseId === c.id);
        let rev = 0;
        let fees = 0;
        for (const e of cEnrs) {
          const p = paidByEnrollmentId.get(e.id);
          if (p) {
            rev += p.amount;
            fees += p.fees;
          }
        }
        return {
          courseId: c.id,
          title: c.title,
          enrollmentsCount: cEnrs.length,
          activeCount: cEnrs.filter(
            (e) => e.enrollmentStatus === 'active' || e.enrollmentStatus === 'completed'
          ).length,
          revenueXaf: rev,
          feesXaf: fees,
        };
      });

      const acceptedQuotes = allRequests.filter(
        (r) => r.requestStatus === 'accepted' || r.requestStatus === 'completed'
      ).length;

      const polePerformance = [
        {
          key: 'academy' as const,
          label: 'Ludo Academy',
          subtitle: 'Formations & apprenants',
          revenueXaf: academyRev,
          feesXaf: academyFees,
          volumeCount: allEnrollments.length,
          volumeLabel: 'inscription(s)',
          activeCount: allEnrollments.filter(
            (e) => e.enrollmentStatus === 'active' || e.enrollmentStatus === 'completed'
          ).length,
          color: '#2563EB',
        },
        {
          key: 'tech' as const,
          label: 'Ludo Tech',
          subtitle: 'Services IT, IA & devis',
          revenueXaf: 0,
          feesXaf: 0,
          volumeCount: allRequests.length,
          volumeLabel: 'devis reçu(s)',
          activeCount: acceptedQuotes,
          color: '#0B1537',
          note: 'Facturation sur devis hors encaissement automatique',
        },
        {
          key: 'shop' as const,
          label: 'Ludo Shop',
          subtitle: 'Produits numériques',
          revenueXaf: shopRev,
          feesXaf: shopFees,
          volumeCount: allOrders.length,
          volumeLabel: 'commande(s)',
          activeCount: allOrders.filter((o) => o.orderStatus === 'paid').length,
          color: '#60A5FA',
        },
      ];

      // 7-point real sparklines (last 7 days)
      const sparkRev: number[] = [];
      const sparkPendingRev: number[] = [];
      const sparkOrders: number[] = [];
      const sparkClients: number[] = [];
      const sparkEnrollments: number[] = [];
      const sparkFees: number[] = [];
      for (let i = 6; i >= 0; i--) {
        const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 0, 0, 0, 0);
        const d1 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 23, 59, 59, 999);
        const dayPaid = paidTx.filter((t) => inRange(t.paidAt || t.createdAt, d0, d1));
        sparkRev.push(dayPaid.reduce((s, t) => s + t.amount, 0));
        sparkFees.push(dayPaid.reduce((s, t) => s + (t.serviceFeeAmount || 0), 0));
        sparkPendingRev.push(
          pendingTx
            .filter((t) => inRange(t.createdAt, d0, d1))
            .reduce((s, t) => s + t.amount, 0)
        );
        sparkOrders.push(allOrders.filter((o) => inRange(o.createdAt, d0, d1)).length);
        sparkClients.push(allProfiles.filter((u) => inRange(u.createdAt, d0, d1)).length);
        sparkEnrollments.push(allEnrollments.filter((e) => inRange(e.createdAt, d0, d1)).length);
      }

      const activeLearnersSet = new Set(
        allEnrollments
          .filter((e) => e.enrollmentStatus === 'active' || e.enrollmentStatus === 'completed')
          .map((e) => e.userId)
      );
      const totalLearnersSet = new Set([
        ...allEnrollments.map((e) => e.userId),
        ...allProfiles.filter((u) => u.role === 'student').map((u) => u.id),
      ]);

      const openFraud = allAlerts.filter((a) => a.status === 'open' || a.status === 'investigating');

      return res.json({
        period,
        rangeStart: start.toISOString(),
        rangeEnd: end.toISOString(),
        syncedAt: now.toISOString(),
        kpis: {
          totalRevenueXaf,
          periodRevenueXaf,
          monthRevenueXaf,
          monthRevenueDeltaPct: computeDeltaPct(monthRevenueXaf, prevMonthRevenueXaf),
          pendingRevenueXaf,
          totalOrders: allOrders.length,
          ordersDeltaPct: computeDeltaPct(monthOrders, prevMonthOrders),
          pendingOrders: allOrders.filter(
            (o) => o.orderStatus === 'pending' || o.orderStatus === 'processing'
          ).length,
          confirmedOrders: allOrders.filter((o) => o.orderStatus === 'paid').length,
          cancelledOrders: allOrders.filter(
            (o) => o.orderStatus === 'cancelled' || o.orderStatus === 'failed'
          ).length,
          confirmedPayments: paidTx.length,
          processingPayments: enrichedTx.filter((t) => t.paymentStatus === 'processing').length,
          pendingPayments: enrichedTx.filter((t) => t.paymentStatus === 'pending').length,
          refusedPayments: enrichedTx.filter(
            (t) => t.paymentStatus === 'failed' || t.paymentStatus === 'cancelled'
          ).length,
          refundedPayments: enrichedTx.filter((t) => t.paymentStatus === 'refunded').length,
          totalClients: allProfiles.length,
          clientsDeltaPct: computeDeltaPct(monthClients, prevMonthClients),
          totalLearners: totalLearnersSet.size,
          activeLearners: activeLearnersSet.size,
          availableCourses: allCourses.filter((c) => c.status === 'published').length,
          totalCourses: allCourses.length,
          availableProducts: allProducts.filter((p) => p.status === 'published').length,
          totalServiceFeesXaf,
          periodServiceFeesXaf,
          feesDeltaPct: computeDeltaPct(monthFeesXaf, prevMonthFeesXaf),
          netCollectedXaf,
          openFraudAlerts: openFraud.length,
          criticalFraudAlerts: openFraud.filter(
            (a) => a.severity === 'critical' || a.severity === 'high'
          ).length,
          unreadAdminNotifications: adminNotifs.length,
          unreadMessages: allMessages.filter((m) => m.status === 'unread').length,
          newServiceRequests: allRequests.filter((r) => r.requestStatus === 'new').length,
          totalServiceRequests: allRequests.length,
          acceptedServiceRequests: acceptedQuotes,
        },
        sparklines: {
          revenue: sparkRev,
          monthRevenue: buckets.slice(-7).map((b) => b.revenueXaf),
          pendingRevenue: sparkPendingRev,
          orders: sparkOrders,
          clients: sparkClients,
          enrollments: sparkEnrollments,
          fees: sparkFees,
        },
        timeSeries: buckets,
        paymentBreakdown,
        configuredPaymentMethods,
        polePerformance,
        revenueByCourse,
        latestTransactions: enrichedTx.slice(0, 8),
      });
    } catch (error) {
      console.error('GET /api/admin/analytics error:', error);
      return res.status(500).json({ error: 'Impossible de charger les analyses financières.' });
    }
  });

  // =========================================================================
  // 2. GLOBAL ADMIN SEARCH (Top bar search input)
  // =========================================================================
  app.get('/api/admin/search', ...adminOnly, async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (q.length < 2) {
      return res.json({ clients: [], transactions: [], courses: [], products: [] });
    }
    try {
      const [allProfiles, allCourses, allProducts, enrichedTx] = await Promise.all([
        db.select().from(profiles),
        db.select().from(courses),
        db.select().from(products),
        loadEnrichedTransactions(),
      ]);

      return res.json({
        clients: allProfiles
          .filter(
            (u) =>
              u.fullName.toLowerCase().includes(q) ||
              u.email.toLowerCase().includes(q) ||
              (u.phone || '').toLowerCase().includes(q)
          )
          .slice(0, 5)
          .map((u) => ({ id: u.id, fullName: u.fullName, email: u.email, role: u.role })),
        transactions: enrichedTx
          .filter(
            (t) =>
              t.transactionReference.toLowerCase().includes(q) ||
              (t.orderNumber || '').toLowerCase().includes(q) ||
              (t.enrollmentNumber || '').toLowerCase().includes(q) ||
              (t.clientProofReference || '').toLowerCase().includes(q) ||
              (t.userName || '').toLowerCase().includes(q) ||
              t.itemLabel.toLowerCase().includes(q)
          )
          .slice(0, 6)
          .map((t) => ({
            id: t.id,
            transactionReference: t.transactionReference,
            userName: t.userName,
            amount: t.amount,
            paymentStatus: t.paymentStatus,
            itemLabel: t.itemLabel,
          })),
        courses: allCourses
          .filter((c) => c.title.toLowerCase().includes(q) || c.category.toLowerCase().includes(q))
          .slice(0, 4)
          .map((c) => ({ id: c.id, title: c.title, price: c.price, status: c.status })),
        products: allProducts
          .filter((p) => p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q))
          .slice(0, 4)
          .map((p) => ({ id: p.id, title: p.title, price: p.price, status: p.status })),
      });
    } catch (error) {
      console.error('GET /api/admin/search error:', error);
      return res.status(500).json({ error: 'Erreur lors de la recherche globale.' });
    }
  });

  // =========================================================================
  // 3. ENRICHED TRANSACTIONS CONTROL CENTER
  // =========================================================================
  app.get('/api/admin/transactions', ...adminOnly, async (_req: Request, res: Response) => {
    try {
      const rows = await loadEnrichedTransactions();
      return res.json(rows);
    } catch (error) {
      console.error('GET /api/admin/transactions error:', error);
      return res.status(500).json({ error: 'Impossible de charger les transactions.' });
    }
  });

  app.post(
    '/api/admin/payments/:id/saspay/sync',
    ...adminOnly,
    async (req: AuthRequest, res: Response) => {
      const id = parseId(req);
      if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });

      try {
        const [payment] = await db.select().from(payments).where(eq(payments.id, id)).limit(1);
        if (!payment) return res.status(404).json({ error: 'Paiement introuvable.' });

        const saspayCfg = getSasPayConfig();
        if (!saspayCfg.configured) {
          return res.status(503).json({
            code: 'SASPAY_NOT_CONFIGURED',
            error:
              'Passerelle SasPay non configurée sur le serveur (SASPAY_SECRET_KEY manquante).',
          });
        }

        const result = await reconcileSasPayPaymentRecord({
          payment,
          source: 'admin_sync',
          actorProfileId: req.profile!.id,
        });

        const allEnriched = await loadEnrichedTransactions();
        const enriched = allEnriched.find((t) => t.id === result.payment.id) || result.payment;

        return res.json({
          payment: enriched,
          changed: result.changed,
          previousStatus: result.previousStatus,
          status: result.nextStatus,
          providerStatusRaw: result.providerStatusRaw,
          providerReference: result.providerReference,
          message: result.changed
            ? `Statut synchronisé avec SasPay : ${result.previousStatus} → ${result.nextStatus} (${result.providerStatusRaw}).`
            : `Statut SasPay vérifié (${result.providerStatusRaw}) : aucun changement requis.`,
        });
      } catch (error) {
        if (error instanceof SasPayApiError) {
          return res.status(error.statusCode).json({
            code: error.providerCode,
            error: error.message,
          });
        }
        console.error('POST /api/admin/payments/:id/saspay/sync error:', error);
        return res.status(500).json({
          error: 'Impossible de synchroniser cette transaction avec SasPay.',
        });
      }
    }
  );

  app.get(
    '/api/admin/payments/:id/webhooks',
    ...adminOnly,
    async (req: AuthRequest, res: Response) => {
      const id = parseId(req);
      if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });

      try {
        const [payment] = await db.select().from(payments).where(eq(payments.id, id)).limit(1);
        if (!payment) return res.status(404).json({ error: 'Paiement introuvable.' });

        const matchRefs = [
          payment.transactionReference,
          payment.providerReference,
          payment.providerCheckoutId,
        ].filter((v): v is string => Boolean(v && v.trim()));

        const rows = await db
          .select({
            id: paymentWebhookEvents.id,
            provider: paymentWebhookEvents.provider,
            eventType: paymentWebhookEvents.eventType,
            providerReference: paymentWebhookEvents.providerReference,
            signatureValid: paymentWebhookEvents.signatureValid,
            processingStatus: paymentWebhookEvents.processingStatus,
            errorMessage: paymentWebhookEvents.errorMessage,
            webhookTimestamp: paymentWebhookEvents.webhookTimestamp,
            receivedAt: paymentWebhookEvents.receivedAt,
            processedAt: paymentWebhookEvents.processedAt,
          })
          .from(paymentWebhookEvents)
          .where(
            matchRefs.length > 0
              ? or(
                  eq(paymentWebhookEvents.paymentId, payment.id),
                  inArray(paymentWebhookEvents.providerReference, matchRefs)
                )
              : eq(paymentWebhookEvents.paymentId, payment.id)
          )
          .orderBy(desc(paymentWebhookEvents.receivedAt))
          .limit(20);

        return res.json(rows);
      } catch (error) {
        console.error('GET /api/admin/payments/:id/webhooks error:', error);
        return res.status(500).json({ error: 'Impossible de charger les webhooks associés.' });
      }
    }
  );

  // =========================================================================
  // 4. PAYMENT BENEFICIARIES (CONFIGURATION DES MOYENS DE PAIEMENT)
  // =========================================================================
  app.get('/api/admin/beneficiaries', ...adminOnly, async (_req: Request, res: Response) => {
    try {
      const [items, history] = await Promise.all([
        db.select().from(paymentBeneficiaries).orderBy(asc(paymentBeneficiaries.id)),
        db
          .select()
          .from(beneficiaryHistory)
          .orderBy(desc(beneficiaryHistory.createdAt))
          .limit(60),
      ]);
      return res.json({ items, history });
    } catch (error) {
      console.error('GET /api/admin/beneficiaries error:', error);
      return res.status(500).json({ error: 'Impossible de charger les bénéficiaires.' });
    }
  });

  app.post('/api/admin/beneficiaries', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const parsed = beneficiaryInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodMsg(parsed.error) });

    try {
      const code =
        parsed.data.code ||
        `PAYM-${Date.now().toString(36).toUpperCase().slice(-6)}`;
      const [created] = await db
        .insert(paymentBeneficiaries)
        .values({
          code,
          methodType: parsed.data.methodType,
          operatorName: parsed.data.operatorName,
          operatorVerified: parsed.data.operatorVerified,
          accountKind: parsed.data.accountKind,
          beneficiaryName: parsed.data.beneficiaryName,
          receptionNumber: parsed.data.receptionNumber,
          bankName: parsed.data.bankName || '',
          accountNumber: parsed.data.accountNumber || '',
          iban: parsed.data.iban || '',
          swiftBic: parsed.data.swiftBic || '',
          branchName: parsed.data.branchName || '',
          isActive: parsed.data.isActive,
          instructions: parsed.data.instructions,
          apiProviderSlug: parsed.data.apiProviderSlug || '',
          apiIntegrationStatus: parsed.data.apiIntegrationStatus || 'manual',
          lastVerifiedAt: parsed.data.operatorVerified ? new Date() : null,
          lastVerifiedBy: parsed.data.operatorVerified ? req.profile!.id : null,
        })
        .returning();

      await db.insert(beneficiaryHistory).values({
        beneficiaryId: created.id,
        changedBy: req.profile!.id,
        changedByEmail: req.profile!.email,
        action: 'created',
        previousSnapshot: null,
        newSnapshot: created as unknown as Record<string, unknown>,
        note: parsed.data.note || 'Création du moyen de paiement',
      });

      await writeAuditLog({
        req,
        action: 'beneficiary.created',
        entityType: 'payment_beneficiary',
        entityId: created.id,
        summary: `Ajout bénéficiaire ${created.operatorName} (${created.receptionNumber || 'sans numéro'}) [${created.accountKind}]`,
        metadata: { code: created.code, accountKind: created.accountKind },
        severity: 'warning',
      });

      return res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/admin/beneficiaries error:', error);
      return res.status(500).json({ error: 'Impossible de créer le moyen de paiement.' });
    }
  });

  app.patch('/api/admin/beneficiaries/:id', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const id = parseId(req);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const parsed = beneficiaryUpdateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodMsg(parsed.error) });

    try {
      const [existing] = await db
        .select()
        .from(paymentBeneficiaries)
        .where(eq(paymentBeneficiaries.id, id))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'Moyen de paiement introuvable.' });

      const nextAccountKind = parsed.data.migrateToMerchant
        ? 'merchant_official'
        : parsed.data.accountKind ?? existing.accountKind;
      const nextVerified =
        parsed.data.markVerified === true
          ? true
          : parsed.data.operatorVerified ?? existing.operatorVerified;

      const [updated] = await db
        .update(paymentBeneficiaries)
        .set({
          methodType: parsed.data.methodType ?? existing.methodType,
          operatorName: parsed.data.operatorName ?? existing.operatorName,
          operatorVerified: nextVerified,
          accountKind: nextAccountKind,
          beneficiaryName: parsed.data.beneficiaryName ?? existing.beneficiaryName,
          receptionNumber: parsed.data.receptionNumber ?? existing.receptionNumber,
          bankName: parsed.data.bankName ?? existing.bankName,
          accountNumber: parsed.data.accountNumber ?? existing.accountNumber,
          iban: parsed.data.iban ?? existing.iban,
          swiftBic: parsed.data.swiftBic ?? existing.swiftBic,
          branchName: parsed.data.branchName ?? existing.branchName,
          isActive: parsed.data.isActive ?? existing.isActive,
          instructions: parsed.data.instructions ?? existing.instructions,
          apiProviderSlug: parsed.data.apiProviderSlug ?? existing.apiProviderSlug,
          apiIntegrationStatus: parsed.data.apiIntegrationStatus ?? existing.apiIntegrationStatus,
          lastVerifiedAt:
            parsed.data.markVerified || (nextVerified && !existing.operatorVerified)
              ? new Date()
              : existing.lastVerifiedAt,
          lastVerifiedBy:
            parsed.data.markVerified || (nextVerified && !existing.operatorVerified)
              ? req.profile!.id
              : existing.lastVerifiedBy,
          updatedAt: new Date(),
        })
        .where(eq(paymentBeneficiaries.id, id))
        .returning();

      const action = parsed.data.migrateToMerchant
        ? 'migrated_to_merchant'
        : parsed.data.markVerified
          ? 'verified'
          : parsed.data.isActive !== undefined && parsed.data.isActive !== existing.isActive
            ? 'toggled'
            : 'updated';

      await db.insert(beneficiaryHistory).values({
        beneficiaryId: id,
        changedBy: req.profile!.id,
        changedByEmail: req.profile!.email,
        action,
        previousSnapshot: {
          operatorName: existing.operatorName,
          operatorVerified: existing.operatorVerified,
          accountKind: existing.accountKind,
          beneficiaryName: existing.beneficiaryName,
          receptionNumber: existing.receptionNumber,
          isActive: existing.isActive,
        },
        newSnapshot: {
          operatorName: updated.operatorName,
          operatorVerified: updated.operatorVerified,
          accountKind: updated.accountKind,
          beneficiaryName: updated.beneficiaryName,
          receptionNumber: updated.receptionNumber,
          isActive: updated.isActive,
        },
        note: parsed.data.note || `Action : ${action}`,
      });

      await writeAuditLog({
        req,
        action: `beneficiary.${action}`,
        entityType: 'payment_beneficiary',
        entityId: id,
        summary: `Modification bénéficiaire ${updated.code} : ${updated.operatorName} (${updated.receptionNumber || 'non défini'})`,
        metadata: {
          previousNumber: existing.receptionNumber,
          newNumber: updated.receptionNumber,
          previousOperator: existing.operatorName,
          newOperator: updated.operatorName,
          accountKind: updated.accountKind,
          operatorVerified: updated.operatorVerified,
        },
        severity: 'warning',
      });

      return res.json(updated);
    } catch (error) {
      console.error('PATCH /api/admin/beneficiaries/:id error:', error);
      return res.status(500).json({ error: 'Impossible de mettre à jour le bénéficiaire.' });
    }
  });

  // =========================================================================
  // 5. SERVICE FEES (CONFIGURATION DES FRAIS — 5% à 10%, serveur uniquement)
  // =========================================================================
  app.get('/api/admin/fees', ...adminOnly, async (_req: Request, res: Response) => {
    try {
      const [rules, history, allPayments] = await Promise.all([
        db.select().from(feeRules).orderBy(asc(feeRules.scopeType), asc(feeRules.id)),
        db.select().from(feeHistory).orderBy(desc(feeHistory.createdAt)).limit(60),
        db.select().from(payments),
      ]);

      const paid = allPayments.filter((p) => p.paymentStatus === 'paid');
      const totalGrossXaf = paid.reduce((s, p) => s + p.amount, 0);
      const totalFeesCollectedXaf = paid.reduce((s, p) => s + (p.serviceFeeAmount || 0), 0);
      const totalBaseXaf = paid.reduce(
        (s, p) => s + (p.baseAmount > 0 ? p.baseAmount : p.amount - (p.serviceFeeAmount || 0)),
        0
      );
      const pendingFeesXaf = allPayments
        .filter((p) => p.paymentStatus === 'pending' || p.paymentStatus === 'processing')
        .reduce((s, p) => s + (p.serviceFeeAmount || 0), 0);

      return res.json({
        bounds: { minPercent: MIN_FEE_BPS / 100, maxPercent: MAX_FEE_BPS / 100 },
        summary: {
          totalBaseXaf,
          totalFeesCollectedXaf,
          totalGrossXaf,
          netCollectedXaf: totalGrossXaf - totalFeesCollectedXaf,
          pendingFeesXaf,
          paidCount: paid.length,
        },
        rules,
        history,
      });
    } catch (error) {
      console.error('GET /api/admin/fees error:', error);
      return res.status(500).json({ error: 'Impossible de charger la configuration des frais.' });
    }
  });

  app.post('/api/admin/fees', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const parsed = feeRuleInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodMsg(parsed.error) });

    const rateBps = Math.round(parsed.data.ratePercent * 100);
    if (rateBps < MIN_FEE_BPS || rateBps > MAX_FEE_BPS) {
      return res
        .status(400)
        .json({ error: 'Le taux des frais de service doit être compris entre 5 % et 10 %.' });
    }

    try {
      const [created] = await db
        .insert(feeRules)
        .values({
          scopeType: parsed.data.scopeType,
          scopeTargetId: parsed.data.scopeTargetId ?? null,
          scopeTargetKey: parsed.data.scopeTargetKey ?? null,
          label: parsed.data.label,
          rateBps,
          isActive: parsed.data.isActive,
          updatedBy: req.profile!.id,
        })
        .returning();

      await db.insert(feeHistory).values({
        feeRuleId: created.id,
        scopeLabel: created.label,
        previousRateBps: null,
        newRateBps: created.rateBps,
        previousActive: null,
        newActive: created.isActive,
        changedBy: req.profile!.id,
        changedByEmail: req.profile!.email,
        reason: parsed.data.reason || 'Nouvelle règle de frais',
      });

      await writeAuditLog({
        req,
        action: 'fee_rule.created',
        entityType: 'fee_rule',
        entityId: created.id,
        summary: `Création règle de frais « ${created.label} » : ${(created.rateBps / 100).toFixed(1)} %`,
        metadata: { scopeType: created.scopeType, rateBps: created.rateBps },
        severity: 'warning',
      });

      return res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/admin/fees error:', error);
      return res.status(500).json({ error: 'Impossible de créer la règle de frais.' });
    }
  });

  app.patch('/api/admin/fees/:id', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const id = parseId(req);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const parsed = feeRuleUpdateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodMsg(parsed.error) });

    try {
      const [existing] = await db.select().from(feeRules).where(eq(feeRules.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Règle de frais introuvable.' });

      const nextRateBps =
        parsed.data.ratePercent !== undefined
          ? Math.round(parsed.data.ratePercent * 100)
          : existing.rateBps;
      if (nextRateBps < MIN_FEE_BPS || nextRateBps > MAX_FEE_BPS) {
        return res
          .status(400)
          .json({ error: 'Le taux doit obligatoirement être compris entre 5 % et 10 %.' });
      }

      const [updated] = await db
        .update(feeRules)
        .set({
          label: parsed.data.label ?? existing.label,
          rateBps: nextRateBps,
          isActive: parsed.data.isActive ?? existing.isActive,
          updatedBy: req.profile!.id,
          updatedAt: new Date(),
        })
        .where(eq(feeRules.id, id))
        .returning();

      await db.insert(feeHistory).values({
        feeRuleId: id,
        scopeLabel: updated.label,
        previousRateBps: existing.rateBps,
        newRateBps: updated.rateBps,
        previousActive: existing.isActive,
        newActive: updated.isActive,
        changedBy: req.profile!.id,
        changedByEmail: req.profile!.email,
        reason: parsed.data.reason || 'Mise à jour administrative',
      });

      await writeAuditLog({
        req,
        action: 'fee_rule.updated',
        entityType: 'fee_rule',
        entityId: id,
        summary: `Frais « ${updated.label} » : ${(existing.rateBps / 100).toFixed(1)}% → ${(updated.rateBps / 100).toFixed(1)}% (${updated.isActive ? 'Actif' : 'Désactivé'})`,
        metadata: {
          previousRateBps: existing.rateBps,
          newRateBps: updated.rateBps,
          previousActive: existing.isActive,
          newActive: updated.isActive,
        },
        severity: 'warning',
      });

      return res.json(updated);
    } catch (error) {
      console.error('PATCH /api/admin/fees/:id error:', error);
      return res.status(500).json({ error: 'Impossible de modifier cette règle de frais.' });
    }
  });

  app.delete('/api/admin/fees/:id', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const id = parseId(req);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    try {
      const [existing] = await db.select().from(feeRules).where(eq(feeRules.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Règle introuvable.' });
      if (existing.scopeType === 'global') {
        return res
          .status(400)
          .json({ error: 'La règle globale ne peut pas être supprimée (désactivez-la si nécessaire).' });
      }
      await db.delete(feeRules).where(eq(feeRules.id, id));
      await writeAuditLog({
        req,
        action: 'fee_rule.deleted',
        entityType: 'fee_rule',
        entityId: id,
        summary: `Suppression règle de frais « ${existing.label} »`,
        severity: 'warning',
      });
      return res.json({ deleted: true });
    } catch (error) {
      console.error('DELETE /api/admin/fees/:id error:', error);
      return res.status(500).json({ error: 'Suppression impossible.' });
    }
  });

  app.post('/api/admin/fees/simulate', ...adminOnly, async (req: Request, res: Response) => {
    const parsed = feeSimulateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodMsg(parsed.error) });
    try {
      const calc = await calculateServerFee(parsed.data);
      return res.json(calc);
    } catch (error) {
      console.error('POST /api/admin/fees/simulate error:', error);
      return res.status(500).json({ error: 'Calcul serveur impossible.' });
    }
  });

  // =========================================================================
  // 6. CLIENTS & LEARNERS DIRECTORY + DETAILED CLIENT FICHE
  // =========================================================================
  app.get('/api/admin/clients', ...adminOnly, async (_req: Request, res: Response) => {
    try {
      const [allProfiles, allOrders, allEnrollments, allPayments] = await Promise.all([
        db.select().from(profiles).orderBy(desc(profiles.createdAt)),
        db.select().from(orders),
        db.select().from(enrollments),
        db.select().from(payments),
      ]);

      const rows = allProfiles.map((u) => {
        const uOrders = allOrders.filter((o) => o.userId === u.id);
        const uEnrs = allEnrollments.filter((e) => e.userId === u.id);
        const uPays = allPayments.filter((p) => p.userId === u.id);
        const paidSum = uPays
          .filter((p) => p.paymentStatus === 'paid')
          .reduce((s, p) => s + p.amount, 0);
        const avgProgress =
          uEnrs.length > 0
            ? Math.round(uEnrs.reduce((s, e) => s + (e.progress || 0), 0) / uEnrs.length)
            : 0;
        return {
          ...u,
          ordersCount: uOrders.length,
          enrollmentsCount: uEnrs.length,
          activeEnrollmentsCount: uEnrs.filter(
            (e) => e.enrollmentStatus === 'active' || e.enrollmentStatus === 'completed'
          ).length,
          paymentsCount: uPays.length,
          totalSpentXaf: paidSum,
          avgProgress,
        };
      });

      return res.json(rows);
    } catch (error) {
      console.error('GET /api/admin/clients error:', error);
      return res.status(500).json({ error: 'Impossible de charger les clients.' });
    }
  });

  app.get('/api/admin/clients/:id', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const id = parseId(req);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    try {
      const [user] = await db.select().from(profiles).where(eq(profiles.id, id)).limit(1);
      if (!user) return res.status(404).json({ error: 'Client introuvable.' });

      const [
        uOrders,
        uOrderItems,
        allProducts,
        uEnrs,
        allCourses,
        uRequests,
        uNotifs,
        recentLogs,
        allTx,
      ] = await Promise.all([
        db.select().from(orders).where(eq(orders.userId, id)).orderBy(desc(orders.createdAt)),
        db.select().from(orderItems),
        db.select().from(products),
        db
          .select()
          .from(enrollments)
          .where(eq(enrollments.userId, id))
          .orderBy(desc(enrollments.createdAt)),
        db.select().from(courses),
        db
          .select()
          .from(serviceRequests)
          .where(eq(serviceRequests.userId, id))
          .orderBy(desc(serviceRequests.createdAt)),
        db
          .select()
          .from(notifications)
          .where(eq(notifications.userId, id))
          .orderBy(desc(notifications.createdAt))
          .limit(20),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(150),
        loadEnrichedTransactions(),
      ]);

      const prodMap = new Map(allProducts.map((p) => [p.id, p]));
      const crsMap = new Map(allCourses.map((c) => [c.id, c]));
      const userEmailLower = user.email.toLowerCase();
      const userActivities = recentLogs
        .filter(
          (l) =>
            l.actorId === id ||
            (l.entityType === 'profile' && l.entityId === String(id)) ||
            l.actorEmail.toLowerCase() === userEmailLower ||
            l.summary.toLowerCase().includes(userEmailLower)
        )
        .slice(0, 25);

      return res.json({
        profile: user,
        orders: uOrders.map((o) => ({
          ...o,
          items: uOrderItems
            .filter((li) => li.orderId === o.id)
            .map((li) => ({
              ...li,
              productTitle:
                (li.productId !== null ? prodMap.get(li.productId)?.title : undefined) ||
                li.itemTitle ||
                (li.productId !== null ? `Produit #${li.productId}` : 'Article'),
            })),
        })),
        enrollments: uEnrs.map((e) => ({
          ...e,
          courseTitle: crsMap.get(e.courseId)?.title || `Formation #${e.courseId}`,
        })),
        payments: allTx.filter((t) => t.userId === id),
        serviceRequests: uRequests,
        notifications: uNotifs,
        activities: userActivities,
      });
    } catch (error) {
      console.error('GET /api/admin/clients/:id error:', error);
      return res.status(500).json({ error: 'Impossible de charger la fiche client.' });
    }
  });

  app.patch(
    '/api/admin/users/:id/profile',
    ...adminOnly,
    async (req: AuthRequest, res: Response) => {
      const id = parseId(req);
      if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
      const parsed = adminUserProfileUpdateSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: zodMsg(parsed.error) });

      try {
        const [existing] = await db.select().from(profiles).where(eq(profiles.id, id)).limit(1);
        if (!existing) return res.status(404).json({ error: 'Utilisateur introuvable.' });

        if (existing.role === 'admin' && existing.id !== req.profile!.id) {
          return res.status(403).json({
            error:
              'Modification refusée : vous ne pouvez pas modifier le profil d’un autre administrateur.',
          });
        }

        const [updated] = await db
          .update(profiles)
          .set({
            fullName: parsed.data.fullName,
            phone: parsed.data.phone ? parsed.data.phone : null,
            updatedAt: new Date(),
          })
          .where(eq(profiles.id, id))
          .returning();

        await writeAuditLog({
          req,
          action: 'user.profile_updated',
          entityType: 'profile',
          entityId: id,
          summary: `Informations de profil mises à jour pour ${updated.email}`,
          metadata: {
            previousName: existing.fullName,
            newName: updated.fullName,
            previousPhone: existing.phone,
            newPhone: updated.phone,
          },
          severity: 'info',
        });

        return res.json(updated);
      } catch (error) {
        console.error('PATCH /api/admin/users/:id/profile error:', error);
        return res
          .status(500)
          .json({ error: 'Impossible de mettre à jour les informations utilisateur.' });
      }
    }
  );

  app.patch('/api/admin/users/:id/status', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const id = parseId(req);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const parsed = accountStatusUpdateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodMsg(parsed.error) });

    if (id === req.profile!.id && parsed.data.accountStatus !== 'active') {
      return res
        .status(400)
        .json({ error: 'Impossible de suspendre votre propre compte administrateur.' });
    }

    try {
      const [updated] = await db
        .update(profiles)
        .set({ accountStatus: parsed.data.accountStatus, updatedAt: new Date() })
        .where(eq(profiles.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Compte introuvable.' });

      await writeAuditLog({
        req,
        action: 'user.status_updated',
        entityType: 'profile',
        entityId: id,
        summary: `Statut du compte ${updated.email} modifié → ${updated.accountStatus}`,
        metadata: { reason: parsed.data.reason || '' },
        severity: parsed.data.accountStatus === 'suspended' ? 'critical' : 'warning',
      });

      return res.json(updated);
    } catch (error) {
      console.error('PATCH /api/admin/users/:id/status error:', error);
      return res.status(500).json({ error: 'Impossible de modifier le statut du compte.' });
    }
  });

  // =========================================================================
  // 7. SECURITY & FRAUD MONITORING
  // =========================================================================
  app.get('/api/admin/fraud-alerts', ...adminOnly, async (_req: Request, res: Response) => {
    try {
      const [alerts, allPayments, allProfiles] = await Promise.all([
        db.select().from(fraudAlerts).orderBy(desc(fraudAlerts.createdAt)).limit(200),
        db.select({ id: payments.id, ref: payments.transactionReference }).from(payments),
        db
          .select({ id: profiles.id, fullName: profiles.fullName, email: profiles.email })
          .from(profiles),
      ]);
      const pMap = new Map(allPayments.map((p) => [p.id, p.ref]));
      const uMap = new Map(allProfiles.map((u) => [u.id, u]));

      return res.json(
        alerts.map((a) => ({
          ...a,
          transactionReference: a.paymentId ? pMap.get(a.paymentId) || null : null,
          userName: a.userId ? uMap.get(a.userId)?.fullName || null : null,
          userEmail: a.userId ? uMap.get(a.userId)?.email || null : null,
        }))
      );
    } catch (error) {
      console.error('GET /api/admin/fraud-alerts error:', error);
      return res.status(500).json({ error: 'Impossible de charger les alertes fraude.' });
    }
  });

  app.post('/api/admin/fraud-alerts/scan', ...adminOnly, async (req: AuthRequest, res: Response) => {
    try {
      const result = await runFraudDetectionScan({ notifyAdminsOnNew: true });
      await writeAuditLog({
        req,
        action: 'security.fraud_scan',
        entityType: 'fraud_monitor',
        summary: `Analyse anti-fraude exécutée (${result.scannedPayments} transactions, ${result.createdCount} nouvelle(s) alerte(s))`,
        metadata: result,
        severity: result.createdCount > 0 ? 'warning' : 'info',
      });
      return res.json(result);
    } catch (error) {
      console.error('POST /api/admin/fraud-alerts/scan error:', error);
      return res.status(500).json({ error: 'Erreur lors de l’analyse anti-fraude.' });
    }
  });

  app.patch('/api/admin/fraud-alerts/:id', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const id = parseId(req);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const parsed = fraudAlertUpdateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodMsg(parsed.error) });

    try {
      const resolved = parsed.data.status === 'resolved' || parsed.data.status === 'dismissed';
      const [updated] = await db
        .update(fraudAlerts)
        .set({
          status: parsed.data.status,
          resolutionNote: parsed.data.resolutionNote || '',
          resolvedBy: resolved ? req.profile!.id : null,
          resolvedAt: resolved ? new Date() : null,
          updatedAt: new Date(),
        })
        .where(eq(fraudAlerts.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Alerte introuvable.' });

      await writeAuditLog({
        req,
        action: 'fraud_alert.updated',
        entityType: 'fraud_alert',
        entityId: id,
        summary: `Alerte #${id} (${updated.alertType}) passée au statut « ${updated.status} »`,
        metadata: { resolutionNote: parsed.data.resolutionNote || '' },
        severity: 'warning',
      });

      return res.json(updated);
    } catch (error) {
      console.error('PATCH /api/admin/fraud-alerts/:id error:', error);
      return res.status(500).json({ error: 'Impossible de mettre à jour cette alerte.' });
    }
  });

  // =========================================================================
  // 8. IMMUTABLE AUDIT LOGS (Read-only + append on admin access/actions)
  // =========================================================================
  app.get('/api/admin/audit-logs', ...adminOnly, async (req: Request, res: Response) => {
    try {
      const limit = Math.min(250, Math.max(20, Number(req.query.limit) || 120));
      const rows = await db
        .select()
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
        .limit(limit);
      return res.json(rows);
    } catch (error) {
      console.error('GET /api/admin/audit-logs error:', error);
      return res.status(500).json({ error: 'Impossible de charger le journal d’audit.' });
    }
  });

  app.post('/api/admin/session-ping', ...adminOnly, async (req: AuthRequest, res: Response) => {
    try {
      await db
        .update(profiles)
        .set({ lastLoginAt: new Date() })
        .where(eq(profiles.id, req.profile!.id));
      await writeAuditLog({
        req,
        action: 'admin.session_opened',
        entityType: 'admin_session',
        entityId: req.profile!.id,
        summary: `Connexion au back-office par ${req.profile!.email}`,
        severity: 'info',
      });
      return res.json({ ok: true });
    } catch {
      return res.json({ ok: false });
    }
  });

  // =========================================================================
  // 9. ADMIN NOTIFICATIONS CENTER
  // =========================================================================
  app.get('/api/admin/notifications', ...adminOnly, async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, req.profile!.id))
        .orderBy(desc(notifications.createdAt))
        .limit(80);
      return res.json(rows);
    } catch (error) {
      console.error('GET /api/admin/notifications error:', error);
      return res.status(500).json({ error: 'Impossible de charger les notifications.' });
    }
  });

  app.patch(
    '/api/admin/notifications/:id/read',
    ...adminOnly,
    async (req: AuthRequest, res: Response) => {
      const id = parseId(req);
      if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
      try {
        await db
          .update(notifications)
          .set({ isRead: true })
          .where(and(eq(notifications.id, id), eq(notifications.userId, req.profile!.id)));
        return res.json({ ok: true });
      } catch (error) {
        console.error('PATCH /api/admin/notifications/:id/read error:', error);
        return res.status(500).json({ error: 'Mise à jour impossible.' });
      }
    }
  );

  // =========================================================================
  // 10. LUDO AI ADMIN — READ-ONLY SERVER-SIDE GEMINI ANALYTICS ASSISTANT
  // =========================================================================
  app.get('/api/admin/ai/briefing', ...adminOnly, async (_req: AuthRequest, res: Response) => {
    try {
      const snapshot = await buildAuthorizedAdminSnapshot();
      return res.json({
        generatedAt: snapshot.generatedAt,
        kpis: snapshot.kpis,
        topCourse: snapshot.coursesPerformance[0] || null,
        aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      });
    } catch (error) {
      console.error('GET /api/admin/ai/briefing error:', error);
      return res
        .status(500)
        .json({ error: 'Impossible de charger la synthèse des données réelles.' });
    }
  });

  app.post('/api/admin/ai/chat', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const parsed = adminAiChatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: zodMsg(parsed.error) });
    }

    try {
      const snapshot = await buildAuthorizedAdminSnapshot();
      const reply = await runLudoAdminAiChat({
        adminName: req.profile!.fullName || req.profile!.email,
        message: parsed.data.message,
        history: parsed.data.history,
        snapshot,
      });

      await writeAuditLog({
        req,
        action: 'ai.admin_query',
        entityType: 'ai_assistant',
        entityId: String(req.profile!.id),
        summary: `Consultation LUDO AI ADMIN : "${parsed.data.message.slice(0, 110)}"`,
        metadata: {
          promptLength: parsed.data.message.length,
          snapshotAt: snapshot.generatedAt,
        },
        severity: 'info',
      });

      return res.json({
        reply,
        snapshotAt: snapshot.generatedAt,
      });
    } catch (error) {
      console.error('POST /api/admin/ai/chat error:', error);
      const errObj = error as Error & { status?: number; statusCode?: number };
      const status = errObj?.statusCode || errObj?.status;
      if (status === 503) {
        return res.status(503).json({
          error:
            'Assistant IA indisponible : la clé serveur GEMINI_API_KEY n’est pas configurée dans Settings > Secrets.',
        });
      }
      if (status === 429) {
        return res.status(429).json({
          error:
            'Quota IA temporairement atteint. Veuillez patienter quelques instants avant de réessayer.',
        });
      }
      if (status === 401 || status === 403) {
        return res.status(502).json({
          error:
            'Clé API Gemini refusée par le fournisseur. Vérifiez sa validité dans Settings > Secrets.',
        });
      }
      return res.status(502).json({
        error:
          errObj?.message ||
          'Impossible de contacter le service IA pour le moment. Aucune réponse simulée n’a été générée.',
      });
    }
  });
}

