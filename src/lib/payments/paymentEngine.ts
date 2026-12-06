import crypto from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  enrollments,
  fraudAlerts,
  orders,
  payments,
  profiles,
} from '../../db/schema.ts';
import {
  canTransitionPaymentStatus,
  toNormalizedPaymentStatus,
  type DbPaymentStatus,
} from './paymentStateMachine.ts';

/**
 * Server-authoritative transactional payment engine.
 * Guarantees:
 *  1. ONLY genuinely confirmed (`payment_status = 'paid'`) transactions contribute to `paidAmount`.
 *  2. Row-level locking (`SELECT ... FOR UPDATE`) serializes concurrent webhook/review writes.
 *  3. Anti-downgrade enforcement prevents already-`paid` or `refunded` records from moving backwards.
 *  4. Idempotency: duplicate confirmations return `changed: false` and never double-activate
 *     courses, double-issue invoices, double-award loyalty points, or double-send notifications.
 *  5. Refund safety: a payment can NEVER be marked `refunded` without an explicit verified refund
 *     reference or proof file reference.
 */

export class PaymentEngineError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode = 409, code = 'PAYMENT_TRANSITION_ERROR') {
    super(message);
    this.name = 'PaymentEngineError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface TransitionPaymentParams {
  paymentId: number;
  nextStatus: DbPaymentStatus;
  source: 'admin_review' | 'webhook' | 'provider_verify' | 'pos_cashier' | 'refund_confirm';
  actorProfileId?: number | null;
  provider?: string;
  providerEnvironment?: 'manual' | 'sandbox' | 'live';
  providerReference?: string;
  providerStatusRaw?: string;
  adminNote?: string;
  verifiedByBankCheck?: boolean;
  beneficiaryId?: number | null;
  /** Mandatory when nextStatus === 'refunded' so no transaction is marked refunded without proof */
  refundProofReference?: string;
  refundProofFileId?: number | null;
  verifiedAt?: Date;
}

export interface TransitionPaymentResult {
  payment: typeof payments.$inferSelect;
  previousStatus: string;
  nextStatus: DbPaymentStatus;
  changed: boolean;
  newlyConfirmed: boolean;
  newlyActivatedEnrollment: boolean;
  newlySettledOrder: boolean;
  orderPaidAmount?: number;
  orderBalanceDue?: number;
  orderStatus?: string;
}

type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Recomputes order.paidAmount & order.balanceDue strictly from CONFIRMED (`paid`) payments only.
 */
export async function recomputeOrderFinancialsTx(
  tx: DbTransaction,
  orderId: number,
  latestPaymentStatus?: DbPaymentStatus
): Promise<{
  orderStatus: string;
  paidAmount: number;
  balanceDue: number;
  newlySettled: boolean;
}> {
  // Lock parent order row to serialize concurrent partial payments
  await tx.execute(sql`SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE`);

  const [ord] = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!ord) {
    throw new PaymentEngineError('Commande associée introuvable.', 404, 'ORDER_NOT_FOUND');
  }

  const orderPayments = await tx
    .select({
      amount: payments.amount,
      paymentStatus: payments.paymentStatus,
    })
    .from(payments)
    .where(eq(payments.orderId, orderId));

  // STRICT RULE: ONLY `payment_status === 'paid'` contributes to paidAmount.
  const confirmedTotal = orderPayments
    .filter((p) => p.paymentStatus === 'paid')
    .reduce((sum, p) => sum + Math.max(0, p.amount), 0);

  const hasRefunded = orderPayments.some((p) => p.paymentStatus === 'refunded');
  const hasProcessing = orderPayments.some((p) => p.paymentStatus === 'processing');
  const paidAmount = confirmedTotal;
  const balanceDue = Math.max(0, ord.totalAmount - paidAmount);

  let nextOrderStatus = ord.orderStatus;
  if (ord.totalAmount > 0 && paidAmount >= ord.totalAmount) {
    // Preserve post-payment fulfillment statuses if already progressed
    nextOrderStatus =
      ord.orderStatus === 'in_progress' || ord.orderStatus === 'completed'
        ? ord.orderStatus
        : 'paid';
  } else if (paidAmount > 0 && paidAmount < ord.totalAmount) {
    nextOrderStatus = 'partially_paid';
  } else if (hasRefunded && paidAmount === 0) {
    nextOrderStatus = 'refunded';
  } else if (hasProcessing) {
    nextOrderStatus = 'processing';
  } else if (
    latestPaymentStatus &&
    ['failed', 'cancelled', 'expired'].includes(latestPaymentStatus) &&
    ord.orderStatus !== 'paid' &&
    ord.orderStatus !== 'partially_paid' &&
    ord.orderStatus !== 'completed'
  ) {
    nextOrderStatus = latestPaymentStatus === 'expired' ? 'pending' : latestPaymentStatus;
  }

  const wasSettled = ['paid', 'in_progress', 'completed'].includes(ord.orderStatus);
  const isSettledNow = ['paid', 'in_progress', 'completed'].includes(nextOrderStatus);

  await tx
    .update(orders)
    .set({
      paidAmount,
      balanceDue,
      orderStatus: nextOrderStatus,
      updatedAt: new Date(),
    })
    .where(eq(orders.id, orderId));

  return {
    orderStatus: nextOrderStatus,
    paidAmount,
    balanceDue,
    newlySettled: !wasSettled && isSettledNow,
  };
}

/**
 * Recomputes enrollment.paidAmount & activates course access idempotently ONLY when fully settled.
 */
export async function recomputeEnrollmentFinancialsTx(
  tx: DbTransaction,
  enrollmentId: number,
  latestPaymentStatus?: DbPaymentStatus
): Promise<{
  paymentStatus: string;
  enrollmentStatus: string;
  paidAmount: number;
  balanceDue: number;
  newlyActivated: boolean;
}> {
  await tx.execute(sql`SELECT id FROM "enrollments" WHERE id = ${enrollmentId} FOR UPDATE`);

  const [enr] = await tx
    .select()
    .from(enrollments)
    .where(eq(enrollments.id, enrollmentId))
    .limit(1);
  if (!enr) {
    throw new PaymentEngineError('Inscription associée introuvable.', 404, 'ENROLLMENT_NOT_FOUND');
  }

  const enrPayments = await tx
    .select({
      amount: payments.amount,
      paymentStatus: payments.paymentStatus,
    })
    .from(payments)
    .where(eq(payments.enrollmentId, enrollmentId));

  // STRICT RULE: ONLY `payment_status === 'paid'` contributes to paidAmount.
  const paidAmount = enrPayments
    .filter((p) => p.paymentStatus === 'paid')
    .reduce((sum, p) => sum + Math.max(0, p.amount), 0);

  const hasRefunded = enrPayments.some((p) => p.paymentStatus === 'refunded');
  const hasProcessing = enrPayments.some((p) => p.paymentStatus === 'processing');
  const balanceDue = Math.max(0, enr.amountDue - paidAmount);

  const fullyPaid = enr.amountDue === 0 ? enrPayments.some((p) => p.paymentStatus === 'paid') : paidAmount >= enr.amountDue;

  let nextPayStatus = enr.paymentStatus;
  let nextEnrStatus = enr.enrollmentStatus;

  if (fullyPaid) {
    nextPayStatus = 'paid';
    nextEnrStatus = enr.enrollmentStatus === 'completed' ? 'completed' : 'active';
  } else if (paidAmount > 0) {
    nextPayStatus = 'partially_paid';
    // Keep enrollment pending until full settlement unless already manually activated
    nextEnrStatus = enr.enrollmentStatus === 'active' || enr.enrollmentStatus === 'completed' ? enr.enrollmentStatus : 'pending';
  } else if (hasRefunded) {
    nextPayStatus = 'refunded';
    nextEnrStatus = 'cancelled';
  } else if (hasProcessing) {
    nextPayStatus = 'processing';
    nextEnrStatus = enr.enrollmentStatus === 'active' ? 'active' : 'pending';
  } else if (latestPaymentStatus && ['failed', 'cancelled', 'expired'].includes(latestPaymentStatus)) {
    nextPayStatus = latestPaymentStatus;
    nextEnrStatus = latestPaymentStatus === 'cancelled' ? 'cancelled' : 'pending';
  }

  const wasActive = enr.enrollmentStatus === 'active' || enr.enrollmentStatus === 'completed';
  const isActiveNow = nextEnrStatus === 'active' || nextEnrStatus === 'completed';

  await tx
    .update(enrollments)
    .set({
      paidAmount,
      balanceDue,
      paymentStatus: nextPayStatus,
      enrollmentStatus: nextEnrStatus,
      updatedAt: new Date(),
    })
    .where(eq(enrollments.id, enrollmentId));

  // Idempotent role promotion: customer -> student (never alters admin/staff/instructor roles)
  if (!wasActive && isActiveNow) {
    await tx
      .update(profiles)
      .set({ role: 'student', updatedAt: new Date() })
      .where(and(eq(profiles.id, enr.userId), eq(profiles.role, 'customer')));
  }

  return {
    paymentStatus: nextPayStatus,
    enrollmentStatus: nextEnrStatus,
    paidAmount,
    balanceDue,
    newlyActivated: !wasActive && isActiveNow,
  };
}

/**
 * Applies a strictly validated, locked, idempotent payment status transition inside a SQL transaction.
 */
export async function applyPaymentStatusTransition(
  params: TransitionPaymentParams
): Promise<TransitionPaymentResult> {
  return db.transaction(async (tx) => {
    // Acquire row-level lock on the payment row first
    await tx.execute(sql`SELECT id FROM "payments" WHERE id = ${params.paymentId} FOR UPDATE`);

    const [current] = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, params.paymentId))
      .limit(1);

    if (!current) {
      throw new PaymentEngineError('Paiement introuvable.', 404, 'PAYMENT_NOT_FOUND');
    }

    const check = canTransitionPaymentStatus(current.paymentStatus, params.nextStatus);
    if (!check.allowed) {
      throw new PaymentEngineError(
        check.reason || 'Transition de paiement interdite.',
        409,
        'PAYMENT_DOWNGRADE_FORBIDDEN'
      );
    }

    // Strict refund proof requirement (unless already refunded no-op)
    if (params.nextStatus === 'refunded' && !check.isNoOp) {
      const hasRef = Boolean(params.refundProofReference && params.refundProofReference.trim().length >= 3);
      const hasFile = Boolean(params.refundProofFileId && params.refundProofFileId > 0);
      if (!hasRef && !hasFile) {
        throw new PaymentEngineError(
          'Preuve de remboursement obligatoire : fournissez une référence de remboursement vérifiée ou passez par le flux officiel en 4 étapes (demande → approbation → exécution → confirmation).',
          400,
          'REFUND_PROOF_REQUIRED'
        );
      }
    }

    // Idempotent no-op: keep original timestamps/state intact
    if (check.isNoOp) {
      return {
        payment: current,
        previousStatus: current.paymentStatus,
        nextStatus: params.nextStatus,
        changed: false,
        newlyConfirmed: false,
        newlyActivatedEnrollment: false,
        newlySettledOrder: false,
      };
    }

    const now = params.verifiedAt || new Date();
    const isNowPaid = params.nextStatus === 'paid';
    const [updated] = await tx
      .update(payments)
      .set({
        paymentStatus: params.nextStatus,
        normalizedStatus: toNormalizedPaymentStatus(params.nextStatus),
        ...(params.provider ? { provider: params.provider } : {}),
        ...(params.providerEnvironment ? { providerEnvironment: params.providerEnvironment } : {}),
        ...(params.providerReference ? { providerReference: params.providerReference } : {}),
        ...(params.providerStatusRaw ? { providerStatusRaw: params.providerStatusRaw } : {}),
        ...(params.actorProfileId !== undefined ? { reviewedBy: params.actorProfileId } : {}),
        ...(params.adminNote !== undefined ? { adminNote: params.adminNote } : {}),
        ...(params.beneficiaryId !== undefined ? { beneficiaryId: params.beneficiaryId } : {}),
        verifiedByBankCheck: isNowPaid
          ? Boolean(params.verifiedByBankCheck ?? (params.source !== 'admin_review'))
          : current.verifiedByBankCheck,
        paidAt: isNowPaid ? current.paidAt || now : current.paidAt,
        verifiedAt:
          isNowPaid || params.source === 'webhook' || params.source === 'provider_verify'
            ? now
            : current.verifiedAt,
        updatedAt: now,
      })
      .where(eq(payments.id, current.id))
      .returning();

    let newlySettledOrder = false;
    let orderPaidAmount: number | undefined;
    let orderBalanceDue: number | undefined;
    let orderStatus: string | undefined;
    if (updated.orderId) {
      const ordRes = await recomputeOrderFinancialsTx(tx, updated.orderId, params.nextStatus);
      newlySettledOrder = ordRes.newlySettled;
      orderPaidAmount = ordRes.paidAmount;
      orderBalanceDue = ordRes.balanceDue;
      orderStatus = ordRes.orderStatus;
    }

    let newlyActivatedEnrollment = false;
    if (updated.enrollmentId) {
      const enrRes = await recomputeEnrollmentFinancialsTx(
        tx,
        updated.enrollmentId,
        params.nextStatus
      );
      newlyActivatedEnrollment = enrRes.newlyActivated;
    }

    return {
      payment: updated,
      previousStatus: current.paymentStatus,
      nextStatus: params.nextStatus,
      changed: true,
      newlyConfirmed: current.paymentStatus !== 'paid' && isNowPaid,
      newlyActivatedEnrollment,
      newlySettledOrder,
      orderPaidAmount,
      orderBalanceDue,
      orderStatus,
    };
  });
}

/**
 * Verifies HMAC-SHA256 webhook signatures in constant time.
 * Supports:
 *  - SasPay timestamped protocol: HMAC_SHA256(secret, `${timestamp}.${rawBody}`) with <= 300s replay tolerance.
 *  - Legacy generic protocol (when no timestamp header is used): HMAC_SHA256(secret, rawBody).
 */
export function verifySignedWebhook(params: {
  rawBody: string;
  signatureHeader: string | undefined;
  timestampHeader?: string | undefined;
  secret: string;
  requireTimestamp?: boolean;
  maxAgeSeconds?: number;
  nowSeconds?: number;
}): { valid: boolean; reason?: string; parsedTimestamp: number | null } {
  const { rawBody, signatureHeader, timestampHeader, secret } = params;
  const maxAge = params.maxAgeSeconds ?? 300;
  const nowSec = params.nowSeconds ?? Math.floor(Date.now() / 1000);

  if (!secret || !signatureHeader) {
    return { valid: false, reason: 'missing_secret_or_signature', parsedTimestamp: null };
  }

  const received = signatureHeader.replace(/^sha256=/i, '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(received)) {
    return { valid: false, reason: 'malformed_signature', parsedTimestamp: null };
  }

  let parsedTimestamp: number | null = null;
  let signedPayload = rawBody;

  if (timestampHeader && timestampHeader.trim() !== '') {
    const ts = Number(timestampHeader.trim());
    if (!Number.isInteger(ts) || ts <= 0) {
      return { valid: false, reason: 'invalid_timestamp', parsedTimestamp: null };
    }
    const delta = nowSec - ts;
    // Reject if older than 300s OR more than 60s in the future (clock skew tolerance)
    if (delta > maxAge || delta < -60) {
      return { valid: false, reason: 'timestamp_out_of_window', parsedTimestamp: ts };
    }
    parsedTimestamp = ts;
    signedPayload = `${ts}.${rawBody}`;
  } else if (params.requireTimestamp) {
    return { valid: false, reason: 'missing_timestamp', parsedTimestamp: null };
  }

  const expected = crypto
    .createHmac('sha256', secret)
    .update(signedPayload, 'utf8')
    .digest('hex')
    .toLowerCase();

  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(received, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'signature_mismatch', parsedTimestamp };
  }

  return { valid: true, parsedTimestamp };
}

/**
 * Records a critical fraud alert when a webhook reports an unexpected amount or currency.
 */
export async function recordAmountOrCurrencyMismatchAlert(params: {
  payment: typeof payments.$inferSelect;
  provider: string;
  reportedAmount: unknown;
  reportedCurrency: unknown;
  eventType: string;
}) {
  try {
    await db.insert(fraudAlerts).values({
      paymentId: params.payment.id,
      orderId: params.payment.orderId,
      enrollmentId: params.payment.enrollmentId,
      userId: params.payment.userId,
      alertType: 'amount_mismatch',
      severity: 'critical',
      title: `Incohérence montant/devise webhook (${params.payment.transactionReference})`,
      details: `Le prestataire ${params.provider} a signalé ${String(params.reportedAmount)} ${String(params.reportedCurrency || '')} alors que la transaction attend ${params.payment.amount} ${params.payment.currency}. Paiement bloqué.`,
      evidence: {
        provider: params.provider,
        eventType: params.eventType,
        expectedAmount: params.payment.amount,
        expectedCurrency: params.payment.currency,
        reportedAmount: params.reportedAmount,
        reportedCurrency: params.reportedCurrency,
      },
      status: 'open',
    });
  } catch (err) {
    console.error(
      '[paymentEngine] Failed to record mismatch fraud alert:',
      err instanceof Error ? err.message : String(err)
    );
  }
}
