import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../db/index.ts';
import {
  auditLogs,
  enrollments,
  feeRules,
  fraudAlerts,
  notifications,
  orders,
  paymentBeneficiaries,
  payments,
  profiles,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';

export const MIN_FEE_BPS = 500; // 5.0%
export const MAX_FEE_BPS = 1000; // 10.0%

export interface ServerFeeCalculation {
  baseAmount: number;
  feeRateBps: number;
  feeRatePercent: number;
  serviceFeeAmount: number;
  totalAmount: number;
  appliedRuleId: number | null;
  appliedRuleLabel: string;
  appliedScope: 'course' | 'product' | 'payment_method' | 'global' | 'none';
}

/**
 * Authoritative server-side service fee calculation (strictly 5%..10% when enabled).
 * Precedence: specific course/product rule -> payment_method rule -> global rule -> none (0%).
 */
export async function calculateServerFee(params: {
  baseAmount: number;
  courseId?: number | null;
  productId?: number | null;
  paymentMethod?: string | null;
}): Promise<ServerFeeCalculation> {
  const safeBase = Math.max(0, Math.round(Number(params.baseAmount) || 0));
  if (safeBase === 0) {
    return {
      baseAmount: 0,
      feeRateBps: 0,
      feeRatePercent: 0,
      serviceFeeAmount: 0,
      totalAmount: 0,
      appliedRuleId: null,
      appliedRuleLabel: 'Montant initial nul (tarif configurable)',
      appliedScope: 'none',
    };
  }

  const rules = await db.select().from(feeRules).where(eq(feeRules.isActive, true));

  const pick =
    (params.courseId
      ? rules.find((r) => r.scopeType === 'course' && r.scopeTargetId === params.courseId)
      : undefined) ||
    (params.productId
      ? rules.find((r) => r.scopeType === 'product' && r.scopeTargetId === params.productId)
      : undefined) ||
    (params.paymentMethod
      ? rules.find(
          (r) =>
            r.scopeType === 'payment_method' &&
            (r.scopeTargetKey || '').toLowerCase() === params.paymentMethod!.toLowerCase()
        )
      : undefined) ||
    rules.find((r) => r.scopeType === 'global');

  if (!pick) {
    return {
      baseAmount: safeBase,
      feeRateBps: 0,
      feeRatePercent: 0,
      serviceFeeAmount: 0,
      totalAmount: safeBase,
      appliedRuleId: null,
      appliedRuleLabel: 'Aucune règle active',
      appliedScope: 'none',
    };
  }

  const clampedBps = Math.min(MAX_FEE_BPS, Math.max(MIN_FEE_BPS, pick.rateBps));
  const serviceFeeAmount = Math.round((safeBase * clampedBps) / 10000);
  return {
    baseAmount: safeBase,
    feeRateBps: clampedBps,
    feeRatePercent: clampedBps / 100,
    serviceFeeAmount,
    totalAmount: safeBase + serviceFeeAmount,
    appliedRuleId: pick.id,
    appliedRuleLabel: pick.label,
    appliedScope: pick.scopeType as ServerFeeCalculation['appliedScope'],
  };
}

/**
 * Append-only immutable audit log writer. Never throws to caller flow on transient error.
 */
export async function writeAuditLog(params: {
  req?: Request | AuthRequest;
  actorId?: number | null;
  actorEmail?: string;
  actorRole?: string;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  summary: string;
  metadata?: Record<string, unknown>;
  severity?: 'info' | 'warning' | 'critical';
}): Promise<void> {
  try {
    const authReq = params.req as AuthRequest | undefined;
    const forwarded = params.req?.headers['x-forwarded-for'];
    const ipRaw = Array.isArray(forwarded)
      ? forwarded[0]
      : typeof forwarded === 'string'
        ? forwarded.split(',')[0]
        : params.req?.ip || '';
    const ua = String(params.req?.headers['user-agent'] || '').slice(0, 220);

    await db.insert(auditLogs).values({
      actorId: params.actorId ?? authReq?.profile?.id ?? null,
      actorEmail: params.actorEmail || authReq?.profile?.email || 'system',
      actorRole: params.actorRole || authReq?.profile?.role || 'system',
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId !== undefined && params.entityId !== null ? String(params.entityId) : '',
      summary: params.summary,
      metadata: params.metadata || {},
      ipAddress: ipRaw.trim().slice(0, 80),
      userAgent: ua,
      severity: params.severity || 'info',
    });
  } catch (err) {
    console.error('Failed to write audit log:', err);
  }
}

/**
 * Broadcast real-time administrative notification to all admin accounts.
 */
export async function notifyAllAdmins(params: {
  title: string;
  message: string;
  kind?: 'enrollment' | 'order' | 'payment' | 'system';
}): Promise<void> {
  try {
    const admins = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.role, 'admin'));
    if (admins.length === 0) return;

    await db.insert(notifications).values(
      admins.map((a) => ({
        userId: a.id,
        title: params.title,
        message: params.message,
        kind: params.kind || 'system',
      }))
    );
  } catch (err) {
    console.error('Failed to notify admins:', err);
  }
}

const SUSPICIOUS_PROOF_PATTERNS = [
  /^(test|demo|fake|aucun|none|null|xxx+|aaa+|0+|1+|12345*|abcdef)$/i,
  /^(\d)\1{4,}$/,
];

/**
 * Deterministic security & fraud scan across real payments, orders, enrollments, and beneficiaries.
 * Never fabricates alerts; deduplicates open/investigating alerts per (paymentId, alertType).
 */
export async function runFraudDetectionScan(opts?: {
  onlyPaymentId?: number;
  notifyAdminsOnNew?: boolean;
}): Promise<{ createdCount: number; scannedPayments: number }> {
  const [allPayments, allOrders, allEnrollments, allBeneficiaries, existingAlerts] =
    await Promise.all([
      db.select().from(payments).orderBy(desc(payments.createdAt)),
      db.select().from(orders),
      db.select().from(enrollments),
      db.select().from(paymentBeneficiaries),
      db
        .select()
        .from(fraudAlerts)
        .where(inArray(fraudAlerts.status, ['open', 'investigating'])),
    ]);

  const orderMap = new Map(allOrders.map((o) => [o.id, o]));
  const enrMap = new Map(allEnrollments.map((e) => [e.id, e]));
  const benMap = new Map(allBeneficiaries.map((b) => [b.id, b]));
  const existingKeys = new Set(
    existingAlerts.map((a) => `${a.paymentId ?? 'none'}::${a.alertType}`)
  );

  // Proof reference duplicate map (normalized non-empty proof refs)
  const proofGroups = new Map<string, number[]>();
  const hashGroups = new Map<string, number[]>();
  for (const p of allPayments) {
    const ref = (p.clientProofReference || '').trim().toUpperCase();
    if (ref.length >= 3) {
      const list = proofGroups.get(ref) || [];
      list.push(p.id);
      proofGroups.set(ref, list);
    }
    const h = (p.proofHash || '').trim();
    if (h) {
      const list = hashGroups.get(h) || [];
      list.push(p.id);
      hashGroups.set(h, list);
    }
  }

  // User attempts in last 24h
  const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
  const userRecentAttempts = new Map<number, number>();
  for (const p of allPayments) {
    if (p.userId === null) continue;
    const ts = new Date(p.createdAt).getTime();
    if (ts >= cutoff24h && ['pending', 'processing', 'failed'].includes(p.paymentStatus)) {
      userRecentAttempts.set(p.userId, (userRecentAttempts.get(p.userId) || 0) + 1);
    }
  }

  const targetPayments = opts?.onlyPaymentId
    ? allPayments.filter((p) => p.id === opts.onlyPaymentId)
    : allPayments;

  const toInsert: Array<typeof fraudAlerts.$inferInsert> = [];
  const queueAlert = (row: typeof fraudAlerts.$inferInsert) => {
    const key = `${row.paymentId ?? 'none'}::${row.alertType}`;
    if (existingKeys.has(key)) return;
    existingKeys.add(key);
    toInsert.push(row);
  };

  for (const p of targetPayments) {
    const normRef = (p.clientProofReference || '').trim().toUpperCase();

    // 1. Duplicate client proof reference
    if (normRef && (proofGroups.get(normRef)?.length || 0) > 1) {
      queueAlert({
        paymentId: p.id,
        orderId: p.orderId,
        enrollmentId: p.enrollmentId,
        userId: p.userId,
        alertType: 'duplicate_reference',
        severity: 'critical',
        title: `Référence de transaction dupliquée (${normRef})`,
        details: `La référence « ${normRef} » a été soumise sur ${proofGroups.get(normRef)!.length} paiements distincts. Vérification bancaire/opérateur obligatoire avant toute validation.`,
        evidence: { proofReference: normRef, paymentIds: proofGroups.get(normRef) },
        status: 'open',
      });
    }

    // 2. Duplicate receipt hash
    const h = (p.proofHash || '').trim();
    if (h && (hashGroups.get(h)?.length || 0) > 1) {
      queueAlert({
        paymentId: p.id,
        orderId: p.orderId,
        enrollmentId: p.enrollmentId,
        userId: p.userId,
        alertType: 'duplicate_proof',
        severity: 'critical',
        title: `Justificatif déjà utilisé (${p.transactionReference})`,
        details: `L'empreinte numérique du justificatif apparaît sur ${hashGroups.get(h)!.length} transactions.`,
        evidence: { proofHash: h, paymentIds: hashGroups.get(h) },
        status: 'open',
      });
    }

    // 3. Suspicious receipt/proof syntax
    if (
      normRef &&
      (normRef.length < 5 || SUSPICIOUS_PROOF_PATTERNS.some((re) => re.test(normRef)))
    ) {
      queueAlert({
        paymentId: p.id,
        orderId: p.orderId,
        enrollmentId: p.enrollmentId,
        userId: p.userId,
        alertType: 'suspicious_receipt',
        severity: 'medium',
        title: `Format de référence suspect (${p.transactionReference})`,
        details: `La référence client « ${normRef} » est trop courte ou correspond à un motif générique. Vérifiez le relevé officiel de l'opérateur.`,
        evidence: { proofReference: normRef },
        status: 'open',
      });
    }

    // 4. Amount inconsistency
    if (p.baseAmount > 0 && p.baseAmount + p.serviceFeeAmount !== p.amount) {
      queueAlert({
        paymentId: p.id,
        orderId: p.orderId,
        enrollmentId: p.enrollmentId,
        userId: p.userId,
        alertType: 'amount_mismatch',
        severity: 'high',
        title: `Incohérence de calcul de montant (${p.transactionReference})`,
        details: `Montant enregistré (${p.amount} FCFA) différent de base (${p.baseAmount}) + frais (${p.serviceFeeAmount}).`,
        evidence: {
          amount: p.amount,
          baseAmount: p.baseAmount,
          serviceFeeAmount: p.serviceFeeAmount,
        },
        status: 'open',
      });
    }
    if (p.orderId) {
      const ord = orderMap.get(p.orderId);
      if (ord && ord.totalAmount !== p.amount) {
        queueAlert({
          paymentId: p.id,
          orderId: p.orderId,
          userId: p.userId,
          alertType: 'amount_mismatch',
          severity: 'high',
          title: `Écart montant paiement / commande (${ord.orderNumber})`,
          details: `Paiement : ${p.amount} FCFA vs commande : ${ord.totalAmount} FCFA.`,
          evidence: { paymentAmount: p.amount, orderTotal: ord.totalAmount },
          status: 'open',
        });
      }
      if (ord && p.paymentStatus === 'paid' && ord.orderStatus !== 'paid') {
        queueAlert({
          paymentId: p.id,
          orderId: p.orderId,
          userId: p.userId,
          alertType: 'order_anomaly',
          severity: 'high',
          title: `Désynchronisation statut commande (${ord.orderNumber})`,
          details: `Le paiement est « paid » alors que la commande est « ${ord.orderStatus} ».`,
          evidence: { paymentStatus: p.paymentStatus, orderStatus: ord.orderStatus },
          status: 'open',
        });
      }
    }
    if (p.enrollmentId) {
      const enr = enrMap.get(p.enrollmentId);
      if (enr && enr.amountDue > 0 && enr.amountDue !== p.amount) {
        queueAlert({
          paymentId: p.id,
          enrollmentId: p.enrollmentId,
          userId: p.userId,
          alertType: 'amount_mismatch',
          severity: 'high',
          title: `Écart montant paiement / inscription (${enr.enrollmentNumber})`,
          details: `Paiement : ${p.amount} FCFA vs inscription : ${enr.amountDue} FCFA.`,
          evidence: { paymentAmount: p.amount, amountDue: enr.amountDue },
          status: 'open',
        });
      }
    }

    // 5. Invalid/inactive beneficiary reference
    if (p.beneficiaryId) {
      const ben = benMap.get(p.beneficiaryId);
      if (!ben || !ben.isActive) {
        queueAlert({
          paymentId: p.id,
          orderId: p.orderId,
          enrollmentId: p.enrollmentId,
          userId: p.userId,
          alertType: 'invalid_beneficiary',
          severity: 'high',
          title: `Bénéficiaire inactif ou introuvable (${p.transactionReference})`,
          details: `La transaction pointe vers un compte de réception désactivé ou supprimé.`,
          evidence: { beneficiaryId: p.beneficiaryId },
          status: 'open',
        });
      }
    }

    // 6. Repeated failed/pending attempts in 24h
    const attempts = p.userId !== null ? userRecentAttempts.get(p.userId) || 0 : 0;
    if (attempts >= 3 && ['pending', 'processing', 'failed'].includes(p.paymentStatus)) {
      queueAlert({
        paymentId: p.id,
        orderId: p.orderId,
        enrollmentId: p.enrollmentId,
        userId: p.userId,
        alertType: 'repeated_attempts',
        severity: attempts >= 5 ? 'high' : 'medium',
        title: `Tentatives répétées de paiement (${attempts} en 24h)`,
        details: `Le même compte client cumule ${attempts} transactions en attente, en vérification ou refusées sur les dernières 24 heures.`,
        evidence: { userId: p.userId, attempts24h: attempts },
        status: 'open',
      });
    }
  }

  if (toInsert.length > 0) {
    await db.insert(fraudAlerts).values(toInsert);
    if (opts?.notifyAdminsOnNew) {
      const critical = toInsert.filter((a) => a.severity === 'critical' || a.severity === 'high');
      await notifyAllAdmins({
        title: `Alerte sécurité : ${toInsert.length} anomalie(s) détectée(s)`,
        message:
          critical.length > 0
            ? `${critical[0].title}. Consultez Security & Fraud Monitoring avant toute validation.`
            : `${toInsert[0].title}. Vérification recommandée.`,
        kind: 'system',
      });
    }
  }

  return { createdCount: toInsert.length, scannedPayments: targetPayments.length };
}

/**
 * Helper to look up active default beneficiary for a payment method without fabricating one.
 */
export async function resolveDefaultBeneficiary(paymentMethod: string) {
  const rows = await db
    .select()
    .from(paymentBeneficiaries)
    .where(and(eq(paymentBeneficiaries.isActive, true)));

  if (paymentMethod === 'airtel_money' || paymentMethod === 'moov_money') {
    const exact = rows.find((r) =>
      r.operatorName.toLowerCase().includes(paymentMethod === 'airtel_money' ? 'airtel' : 'moov')
    );
    if (exact) return exact;
    return rows.find((r) => r.methodType === 'mobile_money') || null;
  }
  if (paymentMethod === 'bank_transfer') {
    return rows.find((r) => r.methodType === 'bank_transfer') || null;
  }
  return null;
}
