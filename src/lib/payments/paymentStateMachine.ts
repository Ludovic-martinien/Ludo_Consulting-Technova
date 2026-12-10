/**
 * Strict payment & 4-step refund state machines + exact integer XAF parser.
 * Guarantees:
 *  - No confirmed (`paid` / `SUCCESS`) payment can ever be downgraded.
 *  - `refunded` (`REFUNDED`) is strictly terminal and requires verified proof.
 *  - Decimal string amounts (e.g. SasPay "25000.00") are parsed without float rounding bugs.
 */

export type DbPaymentStatus =
  | 'pending'
  | 'initiated'
  | 'processing'
  | 'paid'
  | 'failed'
  | 'expired'
  | 'cancelled'
  | 'refunded';

export type NormalizedPaymentStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'SUCCESS'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'REFUNDED';

export type RefundWorkflowStatus =
  | 'requested'
  | 'approved'
  | 'rejected'
  | 'executing'
  | 'confirmed'
  | 'failed';

const DB_TO_NORMALIZED: Record<DbPaymentStatus, NormalizedPaymentStatus> = {
  pending: 'PENDING',
  initiated: 'PENDING',
  processing: 'PROCESSING',
  paid: 'SUCCESS',
  failed: 'FAILED',
  cancelled: 'CANCELLED',
  expired: 'EXPIRED',
  refunded: 'REFUNDED',
};

const ALLOWED_PAYMENT_TRANSITIONS: Record<DbPaymentStatus, ReadonlySet<DbPaymentStatus>> = {
  pending: new Set(['pending', 'initiated', 'processing', 'paid', 'failed', 'cancelled', 'expired']),
  initiated: new Set(['initiated', 'processing', 'paid', 'failed', 'cancelled', 'expired']),
  processing: new Set(['processing', 'paid', 'failed', 'cancelled', 'expired']),
  // Confirmed payment can NEVER downgrade to pending/initiated/processing/failed/cancelled/expired.
  paid: new Set(['paid', 'refunded']),
  // Failed / expired / cancelled can only stay as-is or transition if a late verified confirmation arrives.
  failed: new Set(['failed', 'processing', 'paid']),
  expired: new Set(['expired', 'paid']),
  cancelled: new Set(['cancelled']),
  // Strictly terminal.
  refunded: new Set(['refunded']),
};

const ALLOWED_REFUND_TRANSITIONS: Record<RefundWorkflowStatus, ReadonlySet<RefundWorkflowStatus>> = {
  requested: new Set(['approved', 'rejected']),
  approved: new Set(['executing', 'rejected']),
  rejected: new Set([]),
  executing: new Set(['confirmed', 'failed']),
  failed: new Set(['executing', 'rejected']),
  confirmed: new Set([]),
};

export function isDbPaymentStatus(value: unknown): value is DbPaymentStatus {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(DB_TO_NORMALIZED, value)
  );
}

export function toNormalizedPaymentStatus(status: string | null | undefined): NormalizedPaymentStatus {
  if (status && isDbPaymentStatus(status)) {
    return DB_TO_NORMALIZED[status];
  }
  return 'PENDING';
}

/**
 * Maps external provider status strings (including SasPay conventions) to internal DbPaymentStatus.
 */
export function mapProviderStatusToDb(raw: unknown): DbPaymentStatus | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  if (['paid', 'success', 'successful', 'succeeded', 'completed', 'transaction.success'].includes(s)) return 'paid';
  if (['processing', 'in_progress', 'awaiting_otp', 'otp_required'].includes(s)) return 'processing';
  if (['pending', 'created', 'open', 'initiated', 'transaction.pending'].includes(s)) return 'pending';
  if (['failed', 'error', 'declined', 'insufficient_balance', 'transaction.failed'].includes(s))
    return 'failed';
  if (['cancelled', 'canceled', 'aborted', 'transaction.cancelled', 'transaction.canceled'].includes(s))
    return 'cancelled';
  if (['expired', 'timeout', 'timed_out', 'transaction.expired'].includes(s)) return 'expired';
  if (['refunded', 'transaction.refunded'].includes(s)) return 'refunded';
  return null;
}

export function isPaymentConfirmedStatus(status: string | null | undefined): boolean {
  return status === 'paid';
}

export function isPaymentTerminalOrConfirmed(status: string | null | undefined): boolean {
  return status === 'paid' || status === 'refunded';
}

export function canTransitionPaymentStatus(
  current: string,
  next: DbPaymentStatus
): { allowed: boolean; isNoOp: boolean; reason?: string } {
  const safeCurrent: DbPaymentStatus = isDbPaymentStatus(current) ? current : 'pending';
  if (safeCurrent === next) {
    return { allowed: true, isNoOp: true };
  }
  const allowedSet = ALLOWED_PAYMENT_TRANSITIONS[safeCurrent];
  if (!allowedSet.has(next)) {
    if (safeCurrent === 'paid') {
      return {
        allowed: false,
        isNoOp: false,
        reason: `Rétrogradation interdite : une transaction déjà confirmée (paid) ne peut pas passer à « ${next} ».`,
      };
    }
    if (safeCurrent === 'refunded') {
      return {
        allowed: false,
        isNoOp: false,
        reason: `Transaction terminale : une transaction remboursée ne peut plus être modifiée.`,
      };
    }
    return {
      allowed: false,
      isNoOp: false,
      reason: `Transition de statut interdite : ${safeCurrent} → ${next}.`,
    };
  }
  return { allowed: true, isNoOp: false };
}

export function canTransitionRefundStatus(
  current: string,
  next: RefundWorkflowStatus
): { allowed: boolean; reason?: string } {
  const validCurrent = Object.prototype.hasOwnProperty.call(ALLOWED_REFUND_TRANSITIONS, current);
  if (!validCurrent) {
    return { allowed: false, reason: `Statut de remboursement actuel invalide : ${current}.` };
  }
  const set = ALLOWED_REFUND_TRANSITIONS[current as RefundWorkflowStatus];
  if (!set.has(next)) {
    return {
      allowed: false,
      reason: `Transition de remboursement non autorisée : ${current} → ${next}.`,
    };
  }
  return { allowed: true };
}

/**
 * Parses an exact XAF (FCFA) integer amount from either a decimal string ("25000.00", "25000")
 * or a safe integer number (25000). Rejects fractional XAF values (e.g. "25000.50"), negatives,
 * NaN, Infinity, or malformed strings.
 */
export function parseExactXafAmount(raw: unknown): number | null {
  if (typeof raw === 'number') {
    if (!Number.isSafeInteger(raw) || raw < 0) return null;
    return raw;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    const match = /^(\d+)(?:\.(\d+))?$/.exec(trimmed);
    if (!match) return null;
    const wholePart = match[1];
    const fracPart = match[2] || '';
    if (fracPart && !/^0+$/.test(fracPart)) {
      return null;
    }
    const parsed = Number(wholePart);
    if (!Number.isSafeInteger(parsed) || parsed < 0) return null;
    return parsed;
  }
  return null;
}

/**
 * Formats an integer XAF amount as a SasPay-compliant decimal string (e.g. 25000 -> "25000.00").
 */
export function formatXafDecimalString(amount: number): string {
  const safe = Math.max(0, Math.round(amount));
  return `${safe}.00`;
}
