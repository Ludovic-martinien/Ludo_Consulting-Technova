import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { createUserNotification } from '../../db/repository.ts';
import { payments } from '../../db/schema.ts';
import { writeAuditLog } from '../fintech.ts';
import {
  applyPaymentStatusTransition,
  recordAmountOrCurrencyMismatchAlert,
} from './paymentEngine.ts';
import {
  formatXafDecimalString,
  mapProviderStatusToDb,
  parseExactXafAmount,
  type DbPaymentStatus,
} from './paymentStateMachine.ts';

const DEFAULT_SASPAY_SANDBOX_BASE_URL = 'https://sandbox-api.saspay.me/api/v1';
const DEFAULT_SASPAY_LIVE_BASE_URL = 'https://api.saspay.me/api/v1';
const REQUEST_TIMEOUT_MS = 15_000;

export type SasPayEnvironment = 'sandbox' | 'live';

export interface SasPayConfigSnapshot {
  configured: boolean;
  webhookConfigured: boolean;
  environment: SasPayEnvironment;
  baseUrl: string;
}

export interface SasPayCheckoutSessionData {
  id: string;
  merchant?: string;
  slug?: string;
  checkout_url: string;
  amount: string;
  currency: string;
  description?: string;
  country?: string;
  customer_email?: string;
  customer_name?: string;
  customer_phone?: string;
  return_url?: string;
  metadata?: Record<string, unknown>;
  status: string;
  expires_at?: string | null;
  transaction?: string | { id?: string; reference?: string; status?: string } | null;
  payment_link?: string | null;
  paid_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface SasPayPaymentVerifyData {
  id: string;
  reference?: string;
  status: string;
  amount?: string | number;
  net_amount?: string | number;
  currency?: string;
  country?: string;
  network?: string;
  checkout_session?: string | { id?: string; slug?: string; status?: string } | null;
  metadata?: Record<string, unknown>;
  paid_at?: string | null;
}

export class SasPayApiError extends Error {
  readonly statusCode: number;
  readonly providerCode: string;
  readonly details?: unknown;

  constructor(
    message: string,
    statusCode = 502,
    providerCode = 'SASPAY_API_ERROR',
    details?: unknown
  ) {
    super(message);
    this.name = 'SasPayApiError';
    this.statusCode = statusCode;
    this.providerCode = providerCode;
    this.details = details;
  }
}

export function getSasPayConfig(): SasPayConfigSnapshot {
  const rawEnv = (process.env.SASPAY_ENV || '').trim().toLowerCase();
  const environment: SasPayEnvironment = rawEnv === 'live' ? 'live' : 'sandbox';
  const configuredBase = (process.env.SASPAY_API_BASE_URL || '').trim().replace(/\/+$/, '');
  const baseUrl =
    configuredBase ||
    (environment === 'live' ? DEFAULT_SASPAY_LIVE_BASE_URL : DEFAULT_SASPAY_SANDBOX_BASE_URL);
  const secretKey = (process.env.SASPAY_SECRET_KEY || '').trim();
  const webhookSecret = (
    process.env.SASPAY_WEBHOOK_SECRET ||
    process.env.PAYMENT_WEBHOOK_SECRET ||
    ''
  ).trim();

  return {
    configured: secretKey.length > 0,
    webhookConfigured: webhookSecret.length > 0,
    environment,
    baseUrl,
  };
}

function requireSecretKey(): { secretKey: string; config: SasPayConfigSnapshot } {
  const config = getSasPayConfig();
  const secretKey = (process.env.SASPAY_SECRET_KEY || '').trim();
  if (!secretKey) {
    throw new SasPayApiError(
      'Passerelle SasPay non configurée sur le serveur (variable SASPAY_SECRET_KEY manquante).',
      503,
      'SASPAY_NOT_CONFIGURED'
    );
  }
  if (config.environment === 'sandbox' && secretKey.startsWith('sk_live_')) {
    console.warn(
      '[saspay] Attention : clé sk_live_* détectée alors que SASPAY_ENV est en mode sandbox.'
    );
  } else if (config.environment === 'live' && secretKey.startsWith('sk_test_')) {
    console.warn(
      '[saspay] Attention : clé sk_test_* détectée alors que SASPAY_ENV est en mode live.'
    );
  }
  return { secretKey, config };
}

function extractSasPayErrorMessage(payload: unknown, fallbackStatus: number): {
  message: string;
  code: string;
} {
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const errObj =
      obj.error && typeof obj.error === 'object' ? (obj.error as Record<string, unknown>) : null;
    if (errObj) {
      const code = typeof errObj.code === 'string' ? errObj.code : `HTTP_${fallbackStatus}`;
      if (typeof errObj.message === 'string' && errObj.message.trim()) {
        return { message: errObj.message.trim(), code };
      }
      // Validation error dict: { field: ["msg"] }
      const fieldMessages: string[] = [];
      for (const [k, v] of Object.entries(errObj)) {
        if (k === 'code') continue;
        if (Array.isArray(v) && v.length > 0) {
          fieldMessages.push(`${k}: ${String(v[0])}`);
        } else if (typeof v === 'string' && v.trim()) {
          fieldMessages.push(`${k}: ${v.trim()}`);
        }
      }
      if (fieldMessages.length > 0) {
        return { message: fieldMessages.join(' | '), code };
      }
    }
    if (typeof obj.message === 'string' && obj.message.trim()) {
      return { message: obj.message.trim(), code: `HTTP_${fallbackStatus}` };
    }
    if (typeof obj.detail === 'string' && obj.detail.trim()) {
      return { message: obj.detail.trim(), code: `HTTP_${fallbackStatus}` };
    }
  }
  return {
    message: `Erreur de communication avec SasPay (HTTP ${fallbackStatus}).`,
    code: `HTTP_${fallbackStatus}`,
  };
}

async function sasPayRequest<T>(
  method: 'GET' | 'POST',
  endpointPath: string,
  options?: {
    body?: Record<string, unknown>;
    idempotencyKey?: string;
  }
): Promise<T> {
  const { secretKey, config } = requireSecretKey();
  const normalizedPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  const url = `${config.baseUrl}${normalizedPath}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${secretKey}`,
      Accept: 'application/json',
    };
    if (options?.body) {
      headers['Content-Type'] = 'application/json';
    }
    if (options?.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }

    const response = await fetch(url, {
      method,
      headers,
      body: options?.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    const rawText = await response.text();
    let parsed: Record<string, unknown> | null = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        parsed = null;
      }
    }

    if (!response.ok || (parsed && parsed.success === false)) {
      const { message, code } = extractSasPayErrorMessage(parsed, response.status);
      const mappedStatus =
        response.status === 401 || response.status === 403
          ? 502
          : response.status >= 400 && response.status < 500
            ? response.status
            : 502;
      throw new SasPayApiError(message, mappedStatus, code, parsed ?? rawText.slice(0, 300));
    }

    const data = parsed && 'data' in parsed && parsed.data && typeof parsed.data === 'object'
      ? (parsed.data as T)
      : (parsed as T);

    if (!data) {
      throw new SasPayApiError(
        'Réponse vide ou invalide reçue depuis la passerelle SasPay.',
        502,
        'SASPAY_INVALID_RESPONSE'
      );
    }

    return data;
  } catch (err) {
    if (err instanceof SasPayApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new SasPayApiError(
        'Délai de réponse dépassé lors de la connexion à SasPay.',
        504,
        'SASPAY_TIMEOUT'
      );
    }
    throw new SasPayApiError(
      err instanceof Error
        ? `Erreur réseau vers SasPay : ${err.message}`
        : 'Impossible de joindre la passerelle SasPay.',
      502,
      'SASPAY_NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function createSasPayCheckoutSession(params: {
  amountXaf: number;
  currency?: string;
  country?: string;
  description: string;
  customerEmail: string;
  customerName?: string | null;
  customerPhone?: string | null;
  returnUrl: string;
  metadata?: Record<string, unknown>;
  idempotencyKey?: string;
}): Promise<SasPayCheckoutSessionData> {
  const safeAmount = Math.max(1, Math.round(params.amountXaf));
  const body: Record<string, unknown> = {
    amount: formatXafDecimalString(safeAmount),
    currency: (params.currency || 'XAF').toUpperCase(),
    country: (params.country || 'GA').toUpperCase(),
    description: (params.description || 'Paiement LUDO CONSULTING').slice(0, 240),
    customer_email: params.customerEmail,
    customer_name: ((params.customerName || '').trim() || 'Client').slice(0, 120),
    return_url: params.returnUrl,
    metadata: params.metadata || {},
  };

  const cleanPhone = (params.customerPhone || '').trim();
  if (cleanPhone.length >= 6) {
    body.customer_phone = cleanPhone.slice(0, 32);
  }

  const session = await sasPayRequest<SasPayCheckoutSessionData>('POST', '/checkout-sessions/', {
    body,
    idempotencyKey: params.idempotencyKey,
  });

  if (!session.id || !session.checkout_url) {
    throw new SasPayApiError(
      'SasPay n’a pas retourné d’URL de paiement valide.',
      502,
      'SASPAY_MISSING_CHECKOUT_URL',
      session
    );
  }

  return session;
}

export async function getSasPayCheckoutSession(
  checkoutSessionId: string
): Promise<SasPayCheckoutSessionData> {
  const cleanId = checkoutSessionId.trim();
  if (!cleanId) {
    throw new SasPayApiError('Identifiant de session SasPay manquant.', 400, 'SASPAY_MISSING_ID');
  }
  return sasPayRequest<SasPayCheckoutSessionData>(
    'GET',
    `/checkout-sessions/${encodeURIComponent(cleanId)}/`
  );
}

export async function verifySasPayPayment(paymentId: string): Promise<SasPayPaymentVerifyData> {
  const cleanId = paymentId.trim();
  if (!cleanId) {
    throw new SasPayApiError('Identifiant de transaction SasPay manquant.', 400, 'SASPAY_MISSING_ID');
  }
  return sasPayRequest<SasPayPaymentVerifyData>(
    'GET',
    `/payments/${encodeURIComponent(cleanId)}/verify/`
  );
}

function extractTransactionIdFromSession(
  session: SasPayCheckoutSessionData | null
): string {
  if (!session?.transaction) return '';
  if (typeof session.transaction === 'string') return session.transaction.trim();
  if (typeof session.transaction === 'object') {
    return String(session.transaction.id || session.transaction.reference || '').trim();
  }
  return '';
}

export async function reconcileSasPayPaymentRecord(params: {
  payment: typeof payments.$inferSelect;
  source: 'provider_verify' | 'admin_sync';
  actorProfileId?: number | null;
}): Promise<{
  payment: typeof payments.$inferSelect;
  changed: boolean;
  previousStatus: string;
  nextStatus: DbPaymentStatus;
  providerStatusRaw: string;
  providerReference: string;
  checkoutSession: SasPayCheckoutSessionData | null;
  verificationData: SasPayPaymentVerifyData | null;
}> {
  const { payment } = params;
  const config = getSasPayConfig();

  if (!payment.providerCheckoutId && !payment.providerReference) {
    throw new SasPayApiError(
      'Aucune session SasPay ou référence prestataire n’est encore liée à cette transaction.',
      400,
      'SASPAY_NOT_INITIATED'
    );
  }

  let checkoutSession: SasPayCheckoutSessionData | null = null;
  let verificationData: SasPayPaymentVerifyData | null = null;

  if (payment.providerCheckoutId) {
    checkoutSession = await getSasPayCheckoutSession(payment.providerCheckoutId);
  }

  const sessionTxId = extractTransactionIdFromSession(checkoutSession);
  const verifyTargetId = payment.providerReference || sessionTxId;
  if (verifyTargetId) {
    try {
      verificationData = await verifySasPayPayment(verifyTargetId);
    } catch (err) {
      // If session checkout already returned authoritative status, don't fail solely if /payments/:id/verify
      // rejects UUID vs reference format unless we had no checkoutSession at all.
      if (!checkoutSession) throw err;
    }
  }

  const rawStatus =
    verificationData?.status ||
    (checkoutSession?.transaction && typeof checkoutSession.transaction === 'object'
      ? checkoutSession.transaction.status
      : undefined) ||
    checkoutSession?.status ||
    'PENDING';

  const reportedAmount = verificationData?.amount ?? checkoutSession?.amount;
  const reportedCurrency = verificationData?.currency ?? checkoutSession?.currency;

  if (reportedAmount !== undefined && reportedAmount !== null && reportedAmount !== '') {
    const parsedAmount = parseExactXafAmount(reportedAmount);
    if (parsedAmount === null || parsedAmount !== payment.amount) {
      await recordAmountOrCurrencyMismatchAlert({
        payment,
        provider: 'saspay',
        reportedAmount,
        reportedCurrency: reportedCurrency ?? payment.currency,
        eventType: `${params.source}.mismatch`,
      });
      throw new SasPayApiError(
        `Incohérence de montant détectée auprès de SasPay (reçu ${String(reportedAmount)}, attendu ${payment.amount} FCFA). Confirmation bloquée par sécurité.`,
        409,
        'SASPAY_AMOUNT_MISMATCH'
      );
    }
  }

  if (
    typeof reportedCurrency === 'string' &&
    reportedCurrency.trim() !== '' &&
    reportedCurrency.trim().toUpperCase() !== (payment.currency || 'XAF').toUpperCase()
  ) {
    await recordAmountOrCurrencyMismatchAlert({
      payment,
      provider: 'saspay',
      reportedAmount: reportedAmount ?? payment.amount,
      reportedCurrency,
      eventType: `${params.source}.currency_mismatch`,
    });
    throw new SasPayApiError(
      `Incohérence de devise détectée auprès de SasPay (reçue ${reportedCurrency}, attendue ${payment.currency}).`,
      409,
      'SASPAY_CURRENCY_MISMATCH'
    );
  }

  const mappedStatus = mapProviderStatusToDb(rawStatus);
  const resolvedProviderRef = String(
    verificationData?.reference || verificationData?.id || sessionTxId || payment.providerReference || ''
  ).trim();
  const rawStatusLabel = String(rawStatus).slice(0, 120);

  if (!mappedStatus || mappedStatus === 'pending') {
    const [updated] = await db
      .update(payments)
      .set({
        provider: 'saspay',
        providerEnvironment: config.environment,
        ...(resolvedProviderRef ? { providerReference: resolvedProviderRef } : {}),
        providerStatusRaw: rawStatusLabel,
        verifiedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(payments.id, payment.id))
      .returning();

    const persistedStatus = (updated?.paymentStatus || payment.paymentStatus) as DbPaymentStatus;

    return {
      payment: updated || payment,
      changed: false,
      previousStatus: payment.paymentStatus,
      nextStatus: persistedStatus,
      providerStatusRaw: rawStatusLabel,
      providerReference: resolvedProviderRef,
      checkoutSession,
      verificationData,
    };
  }

  const paidAtDate =
    verificationData?.paid_at || checkoutSession?.paid_at
      ? new Date(String(verificationData?.paid_at || checkoutSession?.paid_at))
      : undefined;

  const transition = await applyPaymentStatusTransition({
    paymentId: payment.id,
    nextStatus: mappedStatus,
    source: 'provider_verify',
    actorProfileId: params.actorProfileId ?? null,
    provider: 'saspay',
    providerEnvironment: config.environment,
    providerReference: resolvedProviderRef || undefined,
    providerStatusRaw: rawStatusLabel,
    verifiedByBankCheck: mappedStatus === 'paid',
    verifiedAt: paidAtDate && !Number.isNaN(paidAtDate.getTime()) ? paidAtDate : new Date(),
  });

  if (transition.changed && transition.payment.userId) {
    const title =
      mappedStatus === 'paid'
        ? `Paiement SasPay confirmé (${transition.payment.transactionReference})`
        : `Mise à jour SasPay (${transition.payment.transactionReference})`;
    const body =
      mappedStatus === 'paid'
        ? transition.payment.orderId
          ? 'Votre paiement via SasPay a été vérifié auprès du prestataire. Vos produits sont disponibles dans votre espace client.'
          : 'Votre paiement via SasPay a été vérifié auprès du prestataire. Votre formation est maintenant débloquée.'
        : `Statut vérifié auprès de SasPay : ${mappedStatus}.`;
    await createUserNotification({
      userId: transition.payment.userId,
      title,
      message: body,
      kind: 'payment',
    });
  }

  await writeAuditLog({
    actorId: params.actorProfileId ?? null,
    actorRole: params.source === 'admin_sync' ? 'admin' : 'system',
    action: `saspay.${params.source}`,
    entityType: 'payment',
    entityId: payment.id,
    summary: `Synchronisation SasPay (${payment.transactionReference}) : ${transition.previousStatus} → ${transition.nextStatus} (statut prestataire : ${rawStatusLabel})`,
    metadata: {
      source: params.source,
      environment: config.environment,
      checkoutSessionId: payment.providerCheckoutId,
      providerReference: resolvedProviderRef,
      providerStatusRaw: rawStatusLabel,
      changed: transition.changed,
      newlyConfirmed: transition.newlyConfirmed,
    },
    severity: transition.newlyConfirmed ? 'warning' : 'info',
  });

  return {
    payment: transition.payment,
    changed: transition.changed,
    previousStatus: transition.previousStatus,
    nextStatus: transition.nextStatus,
    providerStatusRaw: rawStatusLabel,
    providerReference: resolvedProviderRef,
    checkoutSession,
    verificationData,
  };
}
