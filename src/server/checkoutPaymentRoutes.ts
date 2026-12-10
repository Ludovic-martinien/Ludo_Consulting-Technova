import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type Request, type Response } from 'express';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  courses,
  courseSessions,
  enrollments,
  orderItems,
  orders,
  paymentBeneficiaries,
  payments,
  products,
  profiles,
} from '../db/schema.ts';
import { createUserNotification, getMainSiteSettings } from '../db/repository.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { PRIVATE_STORAGE_DIR } from '../lib/security.ts';
import {
  calculateServerFee,
  notifyAllAdmins,
  resolveDefaultBeneficiary,
  runFraudDetectionScan,
  writeAuditLog,
} from '../lib/fintech.ts';
import {
  checkoutPreviewSchema,
  initiatePaymentSchema,
  submitPaymentProofSchema,
} from '../lib/validators.ts';
import { dispatchAiEvent } from '../lib/aiManager/engine.ts';
import { hasPermission } from '../lib/rbac.ts';
import {
  deletePrivateFile,
  readPrivateFile,
  savePrivateFile,
} from '../lib/storage/privateFileStore.ts';
import {
  createSasPayCheckoutSession,
  getSasPayConfig,
  reconcileSasPayPaymentRecord,
  SasPayApiError,
} from '../lib/payments/saspayClient.ts';

export const EXPIRY_HOURS_BY_METHOD = {
  bank_transfer: 72,
  mobile_money: 48,
  bank_card: 48,
  saspay: 24,
  cash: 24,
  other: 48,
} as const;

const MAX_PROOF_BYTES = 5 * 1024 * 1024; // 5 Mo max
const PROOFS_DIR = path.resolve(PRIVATE_STORAGE_DIR, 'payment_proofs');
const SAFE_PROOF_FILENAME_RE = /^proof-\d+-[0-9a-f-]{36}\.(png|jpg|webp|pdf)$/i;

const EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

export function computePaymentExpiry(paymentMethod: string): Date {
  const hours =
    paymentMethod === 'bank_transfer'
      ? EXPIRY_HOURS_BY_METHOD.bank_transfer
      : paymentMethod === 'airtel_money' || paymentMethod === 'moov_money'
        ? EXPIRY_HOURS_BY_METHOD.mobile_money
        : paymentMethod === 'bank_card'
          ? EXPIRY_HOURS_BY_METHOD.bank_card
          : paymentMethod === 'saspay'
            ? EXPIRY_HOURS_BY_METHOD.saspay
            : EXPIRY_HOURS_BY_METHOD.other;
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}

export function formatBeneficiaryLabel(
  ben: typeof paymentBeneficiaries.$inferSelect | null | undefined
): string {
  if (!ben) return '';
  if (ben.methodType === 'bank_transfer') {
    const bankLabel = (ben.bankName || ben.operatorName || 'Virement bancaire').trim();
    const acct = (ben.iban || ben.accountNumber || ben.receptionNumber || ben.beneficiaryName).trim();
    return `${bankLabel} · ${acct}`;
  }
  return `${ben.operatorName} · ${ben.receptionNumber || ben.beneficiaryName}`;
}

export async function resolveBeneficiaryForCheckout(
  paymentMethod: string,
  requestedBeneficiaryId?: number | null
): Promise<typeof paymentBeneficiaries.$inferSelect | null> {
  if (requestedBeneficiaryId && Number.isInteger(requestedBeneficiaryId) && requestedBeneficiaryId > 0) {
    const [row] = await db
      .select()
      .from(paymentBeneficiaries)
      .where(eq(paymentBeneficiaries.id, requestedBeneficiaryId))
      .limit(1);
    if (row && row.isActive) {
      const compatible =
        ((paymentMethod === 'airtel_money' || paymentMethod === 'moov_money') &&
          row.methodType === 'mobile_money') ||
        (paymentMethod === 'bank_transfer' && row.methodType === 'bank_transfer') ||
        (paymentMethod === 'bank_card' && row.methodType === 'bank_card') ||
        paymentMethod === 'other';
      if (compatible) return row;
    }
  }
  return resolveDefaultBeneficiary(paymentMethod);
}

function sanitizeOriginalFileName(raw: string): string {
  const base = path.basename(raw || 'justificatif');
  return base
    .replace(/[\r\n\0/\\:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140) || 'justificatif';
}

function resolveStoredProofPath(storageRef: string | null | undefined): {
  filePath: string;
  mimeType: string;
  ext: string;
} | null {
  if (!storageRef || typeof storageRef !== 'string') return null;
  const baseName = path.basename(storageRef.trim());
  if (!SAFE_PROOF_FILENAME_RE.test(baseName)) return null;
  const resolved = path.resolve(PROOFS_DIR, baseName);
  if (!resolved.startsWith(PROOFS_DIR + path.sep)) return null;
  const ext = path.extname(baseName).slice(1).toLowerCase();
  const mimeType = EXT_TO_MIME[ext];
  if (!mimeType) return null;
  return { filePath: resolved, mimeType, ext };
}

export function serializePaymentProofUrl(paymentId: number, rawProofFileUrl: string | null | undefined): string {
  if (!rawProofFileUrl || !rawProofFileUrl.trim()) return '';
  return `/api/payments/${paymentId}/proof-file`;
}

function parsePositiveInt(raw: string | string[] | undefined): number | null {
  const s = Array.isArray(raw) ? raw[0] : raw;
  const n = Number(s);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function zodErr(err: { issues?: Array<{ message: string }> }): string {
  return err.issues?.[0]?.message || 'Données invalides.';
}

function buildTimeline(p: typeof payments.$inferSelect, kind: 'order' | 'enrollment' | 'other') {
  const status = p.paymentStatus;
  const isPaid = status === 'paid';
  const isProcessing = status === 'processing';
  const isInitiated = status === 'initiated';
  const isFailed = status === 'failed';
  const isExpired = status === 'expired';
  const isCancelled = status === 'cancelled' || status === 'refunded';
  const docLabelFr = kind === 'enrollment' ? 'Inscription enregistrée' : 'Commande enregistrée';
  const docLabelEn = kind === 'enrollment' ? 'Enrollment created' : 'Order created';
  const validatedLabelFr = kind === 'enrollment' ? 'Inscription validée' : 'Commande validée';
  const validatedLabelEn = kind === 'enrollment' ? 'Enrollment activated' : 'Order validated';

  const isSasPayFlow = p.provider === 'saspay' || p.paymentMethod === 'saspay';

  const step1 = {
    key: 'created',
    labelFr: docLabelFr,
    labelEn: docLabelEn,
    descriptionFr: `Référence ${p.transactionReference} générée. En attente de paiement.`,
    descriptionEn: `Reference ${p.transactionReference} generated. Awaiting payment.`,
    state: 'done' as const,
    timestamp: p.createdAt.toISOString(),
  };

  const step2 = {
    key: 'initiated',
    labelFr: isSasPayFlow ? 'Session SasPay ouverte' : 'Paiement initié',
    labelEn: isSasPayFlow ? 'SasPay session started' : 'Payment initiated',
    descriptionFr:
      p.initiatedAt || isInitiated || isProcessing || isPaid
        ? isSasPayFlow
          ? 'Session de paiement sécurisée SasPay générée pour ce règlement.'
          : 'Transfert déclenché par le client selon les coordonnées communiquées.'
        : isExpired
          ? 'Le délai de règlement a expiré avant l’envoi du paiement.'
          : isSasPayFlow
            ? 'Cliquez sur « Payer maintenant avec SasPay » pour régler en ligne.'
            : 'Effectuez le transfert exact puis cliquez sur « J’ai initié le paiement » ou joignez votre reçu.',
    descriptionEn:
      p.initiatedAt || isInitiated || isProcessing || isPaid
        ? isSasPayFlow
          ? 'Secure SasPay checkout session generated for this payment.'
          : 'Transfer initiated by customer using the provided instructions.'
        : isExpired
          ? 'The payment window expired before submission.'
          : isSasPayFlow
            ? 'Click "Pay now with SasPay" to complete payment online.'
            : 'Send the exact amount, then confirm initiation or upload your receipt.',
    state: (isPaid || isProcessing
      ? 'done'
      : isInitiated
        ? 'current'
        : isExpired
          ? 'expired'
          : status === 'pending'
            ? 'current'
            : isFailed && p.initiatedAt
              ? 'done'
              : 'upcoming') as 'done' | 'current' | 'upcoming' | 'error' | 'expired',
    timestamp: p.initiatedAt ? p.initiatedAt.toISOString() : null,
  };

  const step3 = {
    key: 'verification',
    labelFr: isSasPayFlow
      ? 'Vérification SasPay'
      : 'Paiement en cours de vérification',
    labelEn: isSasPayFlow
      ? 'SasPay verification'
      : 'Payment under verification',
    descriptionFr: isPaid
      ? isSasPayFlow
        ? 'Encaissement confirmé automatiquement par SasPay.'
        : 'Encaissement vérifié et rapproché par notre équipe financière.'
      : isProcessing
        ? isSasPayFlow
          ? 'Confirmation en attente de réponse définitive de SasPay.'
          : 'Justificatif reçu. Contrôle manuel de l’encaissement en cours par un administrateur.'
        : isFailed
          ? p.adminNote || 'La vérification a échoué ou le paiement a été refusé.'
          : isSasPayFlow
            ? 'Vérification automatique via webhook signé ou bouton de synchronisation.'
            : 'Déposez votre référence et/ou reçu de paiement pour déclencher le contrôle.',
    descriptionEn: isPaid
      ? isSasPayFlow
        ? 'Funds automatically confirmed by SasPay.'
        : 'Receipt verified and reconciled by our finance team.'
      : isProcessing
        ? isSasPayFlow
          ? 'Awaiting final confirmation from SasPay.'
          : 'Proof received. Manual reconciliation in progress by an administrator.'
        : isFailed
          ? p.adminNote || 'Verification failed or payment was declined.'
          : isSasPayFlow
            ? 'Automatic verification via signed webhook or status check.'
            : 'Submit your transfer reference and/or receipt to start verification.',
    state: (isPaid
      ? 'done'
      : isProcessing
        ? 'current'
        : isFailed
          ? 'error'
          : isExpired
            ? 'expired'
            : 'upcoming') as 'done' | 'current' | 'upcoming' | 'error' | 'expired',
    timestamp: p.proofSubmittedAt ? p.proofSubmittedAt.toISOString() : null,
  };

  const step4 = {
    key: 'confirmed',
    labelFr: isPaid
      ? `Paiement confirmé · ${validatedLabelFr}`
      : isFailed
        ? 'Paiement refusé'
        : isExpired
          ? 'Paiement expiré'
          : status === 'refunded'
            ? 'Paiement remboursé'
            : status === 'cancelled'
              ? 'Commande annulée'
              : `Paiement confirmé & ${validatedLabelFr.toLowerCase()}`,
    labelEn: isPaid
      ? `Payment confirmed · ${validatedLabelEn}`
      : isFailed
        ? 'Payment declined'
        : isExpired
          ? 'Payment expired'
          : status === 'refunded'
            ? 'Payment refunded'
            : status === 'cancelled'
              ? 'Order cancelled'
              : `Payment confirmed & ${validatedLabelEn.toLowerCase()}`,
    descriptionFr: isPaid
      ? kind === 'enrollment'
        ? 'Votre accès à la formation et aux ressources est débloqué.'
        : 'Votre commande est validée et vos téléchargements sécurisés sont débloqués.'
      : isFailed
        ? 'Vous pouvez soumettre un nouveau justificatif corrigé ou contacter le support.'
        : isExpired
          ? 'Créez une nouvelle commande si vous souhaitez finaliser cet achat.'
          : isCancelled
            ? p.adminNote || 'Opération clôturée par l’administration.'
            : 'Déblocage immédiat des produits / cours dès confirmation effective des fonds.',
    descriptionEn: isPaid
      ? kind === 'enrollment'
        ? 'Your course lessons and resources are now unlocked.'
        : 'Your order is validated and your secure downloads are now unlocked.'
      : isFailed
        ? 'You may submit an updated proof or contact our support team.'
        : isExpired
          ? 'Please create a new order to complete this purchase.'
          : isCancelled
            ? p.adminNote || 'Transaction closed by administration.'
            : 'Products / courses unlock right after funds are confirmed.',
    state: (isPaid
      ? 'done'
      : isFailed
        ? 'error'
        : isExpired
          ? 'expired'
          : 'upcoming') as 'done' | 'current' | 'upcoming' | 'error' | 'expired',
    timestamp: isPaid && p.paidAt ? p.paidAt.toISOString() : isExpired && p.expiresAt ? p.expiresAt.toISOString() : null,
  };

  return [step1, step2, step3, step4];
}

export async function buildPaymentTrackingPayload(paymentRow: typeof payments.$inferSelect) {
  let current = paymentRow;

  // Auto-expire strictly unpaid pending/initiated payments past expiresAt (never processing/paid)
  if (
    (current.paymentStatus === 'pending' || current.paymentStatus === 'initiated') &&
    current.expiresAt &&
    current.expiresAt.getTime() < Date.now()
  ) {
    current = await db.transaction(async (tx) => {
      const [expPay] = await tx
        .update(payments)
        .set({ paymentStatus: 'expired', updatedAt: new Date() })
        .where(eq(payments.id, current.id))
        .returning();
      if (current.orderId) {
        await tx
          .update(orders)
          .set({ orderStatus: 'expired', updatedAt: new Date() })
          .where(eq(orders.id, current.orderId));
      }
      if (current.enrollmentId) {
        await tx
          .update(enrollments)
          .set({ paymentStatus: 'expired', updatedAt: new Date() })
          .where(eq(enrollments.id, current.enrollmentId));
      }
      return expPay;
    });
  }

  const [[customer], allBens] = await Promise.all([
    current.userId !== null
      ? db.select().from(profiles).where(eq(profiles.id, current.userId)).limit(1)
      : Promise.resolve([]),
    db.select().from(paymentBeneficiaries).orderBy(asc(paymentBeneficiaries.id)),
  ]);

  const activeBens = allBens.filter((b) => b.isActive);
  let beneficiary =
    (current.beneficiaryId ? allBens.find((b) => b.id === current.beneficiaryId) : null) || null;
  if (!beneficiary && current.paymentMethod === 'bank_transfer') {
    beneficiary = allBens.find((b) => b.methodType === 'bank_transfer') || null;
  }

  let orderPayload = null;
  let enrollmentPayload = null;
  let kind: 'order' | 'enrollment' | 'other' = 'other';
  let documentNumber = current.transactionReference;

  if (current.orderId) {
    const [ord] = await db.select().from(orders).where(eq(orders.id, current.orderId)).limit(1);
    if (ord) {
      kind = 'order';
      documentNumber = ord.orderNumber;
      const rawItemsRows = await db
        .select({
          id: orderItems.id,
          itemType: orderItems.itemType,
          itemTitle: orderItems.itemTitle,
          productId: orderItems.productId,
          quantity: orderItems.quantity,
          unitPrice: orderItems.unitPrice,
          subtotal: orderItems.subtotal,
          productTitle: products.title,
          productTitleEn: products.titleEn,
          productSlug: products.slug,
          productCategory: products.category,
          fileFormat: products.fileFormat,
          imageUrl: products.imageUrl,
        })
        .from(orderItems)
        .leftJoin(products, eq(orderItems.productId, products.id))
        .where(eq(orderItems.orderId, ord.id));

      const itemsRows = rawItemsRows.map((it) => ({
        ...it,
        productTitle: it.productTitle || it.itemTitle || 'Article',
        productTitleEn: it.productTitleEn || it.itemTitle || 'Item',
        productSlug: it.productSlug || '',
        productCategory: it.productCategory || it.itemType || 'product',
        fileFormat: it.fileFormat || '',
        imageUrl: it.imageUrl || '',
      }));

      orderPayload = {
        id: ord.id,
        orderNumber: ord.orderNumber,
        orderStatus: ord.orderStatus,
        notes: ord.notes || '',
        baseAmount: ord.baseAmount > 0 ? ord.baseAmount : Math.max(0, ord.totalAmount - ord.serviceFeeAmount),
        serviceFeeAmount: ord.serviceFeeAmount,
        feeRateBps: ord.feeRateBps,
        totalAmount: ord.totalAmount,
        createdAt: ord.createdAt.toISOString(),
        items: itemsRows,
      };
    }
  } else if (current.enrollmentId) {
    const [enr] = await db
      .select()
      .from(enrollments)
      .where(eq(enrollments.id, current.enrollmentId))
      .limit(1);
    if (enr) {
      kind = 'enrollment';
      documentNumber = enr.enrollmentNumber;
      const [crs] = await db.select().from(courses).where(eq(courses.id, enr.courseId)).limit(1);
      const [sess] = enr.sessionId
        ? await db
            .select()
            .from(courseSessions)
            .where(eq(courseSessions.id, enr.sessionId))
            .limit(1)
        : [undefined];

      enrollmentPayload = {
        id: enr.id,
        enrollmentNumber: enr.enrollmentNumber,
        enrollmentStatus: enr.enrollmentStatus,
        paymentStatus: enr.paymentStatus,
        baseAmount: enr.baseAmount > 0 ? enr.baseAmount : Math.max(0, enr.amountDue - enr.serviceFeeAmount),
        serviceFeeAmount: enr.serviceFeeAmount,
        feeRateBps: enr.feeRateBps,
        amountDue: enr.amountDue,
        createdAt: enr.createdAt.toISOString(),
        course: crs
          ? {
              id: crs.id,
              title: crs.title,
              titleEn: crs.titleEn,
              slug: crs.slug,
              category: crs.category,
              level: crs.level,
              duration: crs.duration,
              coverImage: crs.coverImage,
            }
          : null,
        session: sess
          ? {
              id: sess.id,
              title: sess.title,
              startDate: sess.startDate || null,
              scheduleNote: sess.scheduleNote || null,
            }
          : null,
      };
    }
  }

  const baseAmount =
    current.baseAmount > 0
      ? current.baseAmount
      : Math.max(0, current.amount - current.serviceFeeAmount);

  // Include bank_transfer placeholder in availableBeneficiaries if no active bank exists so UI displays honest configuration state
  const hasActiveBank = activeBens.some((b) => b.methodType === 'bank_transfer');
  const bankPlaceholder = !hasActiveBank
    ? allBens.find((b) => b.methodType === 'bank_transfer')
    : undefined;
  const availableBeneficiaries = bankPlaceholder ? [...activeBens, bankPlaceholder] : activeBens;

  return {
    payment: {
      id: current.id,
      userId: current.userId,
      orderId: current.orderId,
      enrollmentId: current.enrollmentId,
      beneficiaryId: current.beneficiaryId,
      beneficiaryLabel: current.beneficiaryLabel || formatBeneficiaryLabel(beneficiary),
      provider: current.provider,
      providerEnvironment: current.providerEnvironment,
      providerReference: current.providerReference || '',
      providerCheckoutId: current.providerCheckoutId || '',
      providerCheckoutUrl: current.providerCheckoutUrl || '',
      providerStatusRaw: current.providerStatusRaw || '',
      transactionReference: current.transactionReference,
      clientProofReference: current.clientProofReference || '',
      clientProofNote: current.clientProofNote || '',
      proofFileUrl: serializePaymentProofUrl(current.id, current.proofFileUrl),
      proofOriginalName: current.proofOriginalName || '',
      proofMimeType: current.proofMimeType || '',
      proofSizeBytes: current.proofSizeBytes ?? null,
      proofSubmittedAt: current.proofSubmittedAt ? current.proofSubmittedAt.toISOString() : null,
      baseAmount,
      feeRateBps: current.feeRateBps,
      serviceFeeAmount: current.serviceFeeAmount,
      amount: current.amount,
      currency: current.currency,
      paymentMethod: current.paymentMethod,
      paymentStatus: current.paymentStatus,
      verifiedByBankCheck: current.verifiedByBankCheck,
      adminNote: current.adminNote || '',
      initiatedAt: current.initiatedAt ? current.initiatedAt.toISOString() : null,
      expiresAt: current.expiresAt ? current.expiresAt.toISOString() : null,
      paidAt: current.paidAt ? current.paidAt.toISOString() : null,
      createdAt: current.createdAt.toISOString(),
      updatedAt: current.updatedAt.toISOString(),
    },
    kind,
    documentNumber,
    orderValidated: current.paymentStatus === 'paid',
    customer: {
      fullName: customer?.fullName || 'Client',
      email: customer?.email || '',
      phone: customer?.phone || '',
    },
    beneficiary,
    availableBeneficiaries,
    order: orderPayload,
    enrollment: enrollmentPayload,
    timeline: buildTimeline(current, kind),
    serverTime: new Date().toISOString(),
  };
}

export function registerCheckoutPaymentRoutes(app: Express): void {
  const previewLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 60, keyPrefix: 'chkprev' });
  const txLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 40, keyPrefix: 'chktx' });
  const proofFileLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, max: 80, keyPrefix: 'proofdl' });
  const proofJsonParser = express.json({ limit: '8mb' });

  // 1. Public read-only checkout configuration (active beneficiaries + honest bank status + notices)
  app.get('/api/checkout/config', async (_req: Request, res: Response) => {
    try {
      const [allBens, settings] = await Promise.all([
        db.select().from(paymentBeneficiaries).orderBy(asc(paymentBeneficiaries.id)),
        getMainSiteSettings(),
      ]);

      const activeBens = allBens.filter((b) => b.isActive);
      const hasActiveBank = activeBens.some((b) => b.methodType === 'bank_transfer');
      const bankPlaceholder = !hasActiveBank
        ? allBens.find((b) => b.methodType === 'bank_transfer')
        : undefined;
      const beneficiaries = bankPlaceholder ? [...activeBens, bankPlaceholder] : activeBens;

      return res.json({
        beneficiaries: beneficiaries.map((b) => ({
          id: b.id,
          code: b.code,
          methodType: b.methodType,
          operatorName: b.operatorName,
          operatorVerified: b.operatorVerified,
          accountKind: b.accountKind,
          beneficiaryName: b.beneficiaryName,
          receptionNumber: b.receptionNumber,
          bankName: b.bankName || '',
          accountNumber: b.accountNumber || '',
          iban: b.iban || '',
          swiftBic: b.swiftBic || '',
          branchName: b.branchName || '',
          isActive: b.isActive,
          instructions: b.instructions,
          apiIntegrationStatus: b.apiIntegrationStatus,
          lastVerifiedAt: b.lastVerifiedAt,
          lastVerifiedBy: b.lastVerifiedBy,
          createdAt: b.createdAt,
          updatedAt: b.updatedAt,
        })),
        notices: {
          manualPaymentNoticeFr: settings.manualPaymentNoticeFr || '',
          manualPaymentNoticeEn: settings.manualPaymentNoticeEn || '',
          airtelMoneyInstructions: settings.airtelMoneyInstructions || '',
          moovMoneyInstructions: settings.moovMoneyInstructions || '',
          bankTransferInstructions: settings.bankTransferInstructions || '',
          contactPhone: settings.contactPhone || '+241 06 65 42 35',
          contactEmail: settings.contactEmail || 'ludo.consulting3@gmail.com',
          whatsappNumber: settings.whatsappNumber || '24106654235',
          brandName: settings.brandName || 'LUDO_CONSULTING - TECHOVA',
          address: settings.address || 'Libreville, Gabon',
        },
        expiryHours: EXPIRY_HOURS_BY_METHOD,
        saspay: {
          configured: getSasPayConfig().configured,
          webhookConfigured: getSasPayConfig().webhookConfigured,
          environment: getSasPayConfig().environment,
        },
      });
    } catch (error) {
      console.error('GET /api/checkout/config error:', error);
      return res.status(500).json({ error: 'Impossible de charger la configuration de paiement.' });
    }
  });

  // 2. Authoritative server-side checkout fee & total preview
  app.post('/api/checkout/preview', previewLimiter, async (req: Request, res: Response) => {
    const parsed = checkoutPreviewSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: zodErr(parsed.error) });
    }

    try {
      let baseAmount = 0;
      let singleProductId: number | null = null;
      let courseId: number | null = null;
      const lineItems: Array<{
        productId: number;
        title: string;
        titleEn: string;
        category: string;
        fileFormat: string;
        imageUrl: string | null;
        unitPrice: number;
        quantity: number;
        subtotal: number;
      }> = [];

      if (parsed.data.courseId) {
        const [crs] = await db
          .select()
          .from(courses)
          .where(eq(courses.id, parsed.data.courseId))
          .limit(1);
        if (!crs) return res.status(404).json({ error: 'Formation introuvable.' });
        courseId = crs.id;
        baseAmount = crs.price ?? 0;
      } else if (parsed.data.items && parsed.data.items.length > 0) {
        const qtyMap = new Map<number, number>();
        for (const it of parsed.data.items) {
          qtyMap.set(it.productId, Math.min(20, (qtyMap.get(it.productId) || 0) + it.quantity));
        }
        const ids = [...qtyMap.keys()];
        const dbProducts = await db
          .select()
          .from(products)
          .where(and(inArray(products.id, ids), eq(products.status, 'published')));

        for (const p of dbProducts) {
          const qty = qtyMap.get(p.id) || 1;
          const sub = p.price * qty;
          baseAmount += sub;
          lineItems.push({
            productId: p.id,
            title: p.title,
            titleEn: p.titleEn,
            category: p.category,
            fileFormat: p.fileFormat,
            imageUrl: p.imageUrl,
            unitPrice: p.price,
            quantity: qty,
            subtotal: sub,
          });
        }
        if (dbProducts.length === 1) singleProductId = dbProducts[0].id;
      }

      const [feeBreakdown, matchedBeneficiary] = await Promise.all([
        calculateServerFee({
          baseAmount,
          courseId,
          productId: singleProductId,
          paymentMethod: parsed.data.paymentMethod,
        }),
        resolveBeneficiaryForCheckout(parsed.data.paymentMethod, parsed.data.beneficiaryId),
      ]);

      return res.json({
        items: lineItems,
        feeBreakdown,
        matchedBeneficiary,
        currency: 'XAF',
        paymentMethod: parsed.data.paymentMethod,
      });
    } catch (error) {
      console.error('POST /api/checkout/preview error:', error);
      return res.status(500).json({ error: 'Impossible de calculer le récapitulatif de commande.' });
    }
  });

  // 3. Real-time payment & order tracking by transactionReference, orderNumber, or enrollmentNumber
  app.get('/api/payments/by-reference/:ref', requireAuth, async (req: AuthRequest, res: Response) => {
    const rawRef = Array.isArray(req.params.ref) ? req.params.ref[0] : req.params.ref;
    const cleanRef = (rawRef || '').trim().toUpperCase();
    if (!cleanRef || cleanRef.length < 4 || cleanRef.length > 80) {
      return res.status(400).json({ error: 'Référence de commande ou de paiement invalide.' });
    }

    try {
      let [paymentRow] = await db
        .select()
        .from(payments)
        .where(eq(payments.transactionReference, cleanRef))
        .limit(1);

      if (!paymentRow) {
        const [ord] = await db
          .select({ id: orders.id })
          .from(orders)
          .where(eq(orders.orderNumber, cleanRef))
          .limit(1);
        if (ord) {
          [paymentRow] = await db
            .select()
            .from(payments)
            .where(eq(payments.orderId, ord.id))
            .limit(1);
        }
      }

      if (!paymentRow) {
        const [enr] = await db
          .select({ id: enrollments.id })
          .from(enrollments)
          .where(eq(enrollments.enrollmentNumber, cleanRef))
          .limit(1);
        if (enr) {
          [paymentRow] = await db
            .select()
            .from(payments)
            .where(eq(payments.enrollmentId, enr.id))
            .limit(1);
        }
      }

      if (!paymentRow) {
        return res.status(404).json({ error: 'Commande ou transaction introuvable.' });
      }

      // Strict ownership check (owner or admin only)
      if (paymentRow.userId !== req.profile!.id && req.profile!.role !== 'admin') {
        return res.status(403).json({ error: 'Accès non autorisé à cette transaction.' });
      }

      const payload = await buildPaymentTrackingPayload(paymentRow);
      return res.json(payload);
    } catch (error) {
      console.error('GET /api/payments/by-reference/:ref error:', error);
      return res.status(500).json({ error: 'Impossible de charger le suivi du paiement.' });
    }
  });

  // 4. Real-time payment status by ID (owner or admin)
  app.get('/api/payments/:id/status', requireAuth, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant de paiement invalide.' });

    try {
      const [paymentRow] = await db.select().from(payments).where(eq(payments.id, id)).limit(1);
      if (!paymentRow) return res.status(404).json({ error: 'Paiement introuvable.' });
      if (paymentRow.userId !== req.profile!.id && req.profile!.role !== 'admin') {
        return res.status(403).json({ error: 'Accès non autorisé.' });
      }
      const payload = await buildPaymentTrackingPayload(paymentRow);
      return res.json(payload);
    } catch (error) {
      console.error('GET /api/payments/:id/status error:', error);
      return res.status(500).json({ error: 'Impossible d’actualiser le statut.' });
    }
  });

  // 5. Mark payment initiated / switch payment method & beneficiary while unpaid (NEVER confirms payment)
  app.post(
    '/api/payments/:id/initiate',
    requireAuth,
    txLimiter,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Identifiant de paiement invalide.' });

      const parsed = initiatePaymentSchema.safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ error: zodErr(parsed.error) });

      try {
        const [existing] = await db
          .select()
          .from(payments)
          .where(and(eq(payments.id, id), eq(payments.userId, req.profile!.id)))
          .limit(1);

        if (!existing) return res.status(404).json({ error: 'Paiement introuvable.' });
        if (existing.paymentStatus === 'paid') {
          return res.status(400).json({ error: 'Ce paiement est déjà confirmé.' });
        }
        if (['cancelled', 'refunded', 'expired'].includes(existing.paymentStatus)) {
          return res.status(400).json({ error: 'Ce paiement n’est plus modifiable.' });
        }
        if (
          existing.expiresAt &&
          existing.expiresAt.getTime() < Date.now() &&
          (existing.paymentStatus === 'pending' || existing.paymentStatus === 'initiated')
        ) {
          const payload = await buildPaymentTrackingPayload(existing);
          return res.status(409).json({
            error: 'Le délai de paiement a expiré. Veuillez créer une nouvelle commande.',
            tracking: payload,
          });
        }
        if (existing.paymentStatus === 'processing') {
          return res.status(400).json({
            error: 'Un justificatif est déjà en cours de vérification par l’administration.',
          });
        }

        const nextMethod = parsed.data.paymentMethod || existing.paymentMethod;
        const methodChanged = nextMethod !== existing.paymentMethod;
        const nextBen = await resolveBeneficiaryForCheckout(
          nextMethod,
          parsed.data.beneficiaryId !== undefined ? parsed.data.beneficiaryId : existing.beneficiaryId
        );

        let nextBase =
          existing.baseAmount > 0
            ? existing.baseAmount
            : Math.max(0, existing.amount - existing.serviceFeeAmount);
        let nextFeeBps = existing.feeRateBps;
        let nextFeeAmt = existing.serviceFeeAmount;
        let nextTotal = existing.amount;

        if (methodChanged) {
          let singleProductId: number | null = null;
          let courseId: number | null = null;
          if (existing.orderId) {
            const oItems = await db
              .select({ productId: orderItems.productId })
              .from(orderItems)
              .where(eq(orderItems.orderId, existing.orderId));
            if (oItems.length === 1) singleProductId = oItems[0].productId;
          } else if (existing.enrollmentId) {
            const [enr] = await db
              .select({ courseId: enrollments.courseId })
              .from(enrollments)
              .where(eq(enrollments.id, existing.enrollmentId))
              .limit(1);
            if (enr) courseId = enr.courseId;
          }
          const feeCalc = await calculateServerFee({
            baseAmount: nextBase,
            courseId,
            productId: singleProductId,
            paymentMethod: nextMethod,
          });
          nextBase = feeCalc.baseAmount;
          nextFeeBps = feeCalc.feeRateBps;
          nextFeeAmt = feeCalc.serviceFeeAmount;
          nextTotal = feeCalc.totalAmount;
        }

        const shouldMarkInitiated = parsed.data.markInitiated !== false;
        const nextStatus =
          shouldMarkInitiated && (existing.paymentStatus === 'pending' || existing.paymentStatus === 'failed')
            ? 'initiated'
            : existing.paymentStatus;
        const now = new Date();
        const nextExpires = methodChanged
          ? computePaymentExpiry(nextMethod)
          : existing.expiresAt || computePaymentExpiry(nextMethod);

        const updated = await db.transaction(async (tx) => {
          const [p] = await tx
            .update(payments)
            .set({
              paymentMethod: nextMethod,
              ...(nextMethod !== 'saspay'
                ? { provider: 'manual', providerEnvironment: 'manual' }
                : {}),
              beneficiaryId: nextBen?.id ?? null,
              beneficiaryLabel: formatBeneficiaryLabel(nextBen),
              baseAmount: nextBase,
              feeRateBps: nextFeeBps,
              serviceFeeAmount: nextFeeAmt,
              amount: nextTotal,
              paymentStatus: nextStatus,
              initiatedAt: shouldMarkInitiated ? existing.initiatedAt || now : existing.initiatedAt,
              expiresAt: nextExpires,
              ...(parsed.data.payerNote !== undefined
                ? { clientProofNote: parsed.data.payerNote }
                : {}),
              updatedAt: now,
            })
            .where(eq(payments.id, existing.id))
            .returning();

          if (existing.orderId) {
            await tx
              .update(orders)
              .set({
                baseAmount: nextBase,
                feeRateBps: nextFeeBps,
                serviceFeeAmount: nextFeeAmt,
                totalAmount: nextTotal,
                orderStatus: nextStatus,
                updatedAt: now,
              })
              .where(eq(orders.id, existing.orderId));
          }
          if (existing.enrollmentId) {
            await tx
              .update(enrollments)
              .set({
                baseAmount: nextBase,
                feeRateBps: nextFeeBps,
                serviceFeeAmount: nextFeeAmt,
                amountDue: nextTotal,
                paymentStatus: nextStatus,
                updatedAt: now,
              })
              .where(eq(enrollments.id, existing.enrollmentId));
          }
          return p;
        });

        await writeAuditLog({
          req,
          action: shouldMarkInitiated ? 'payment.initiated' : 'payment.method_updated',
          entityType: 'payment',
          entityId: updated.id,
          summary: `${shouldMarkInitiated ? 'Paiement initié' : 'Moyen de paiement mis à jour'} pour ${updated.transactionReference} (${nextMethod}, ${nextTotal} FCFA)`,
          metadata: {
            previousMethod: existing.paymentMethod,
            nextMethod,
            beneficiaryId: nextBen?.id ?? null,
            nextStatus,
          },
        });

        const tracking = await buildPaymentTrackingPayload(updated);
        return res.json({
          payment: tracking.payment,
          tracking,
          message: shouldMarkInitiated
            ? 'Paiement marqué comme initié. Transmettez maintenant votre référence et votre justificatif pour vérification.'
            : 'Moyen de paiement mis à jour avec recalcul des frais côté serveur.',
        });
      } catch (error) {
        console.error('POST /api/payments/:id/initiate error:', error);
        return res.status(500).json({ error: 'Impossible de mettre à jour le paiement.' });
      }
    }
  );

  // 6. Submit payment proof (reference + optional validated receipt file up to 5 MB)
  // Always transitions strictly to `processing` — NEVER `paid`!
  app.post(
    '/api/payments/:id/submit-proof',
    proofJsonParser,
    requireAuth,
    txLimiter,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Identifiant de paiement invalide.' });

      const parsed = submitPaymentProofSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: zodErr(parsed.error) });
      }

      try {
        const [payment] = await db
          .select()
          .from(payments)
          .where(and(eq(payments.id, id), eq(payments.userId, req.profile!.id)))
          .limit(1);

        if (!payment) {
          return res.status(404).json({ error: 'Paiement introuvable.' });
        }
        if (payment.paymentStatus === 'paid') {
          return res.status(400).json({ error: 'Ce paiement a déjà été confirmé.' });
        }
        if (['cancelled', 'refunded', 'expired'].includes(payment.paymentStatus)) {
          return res.status(400).json({ error: 'Ce paiement n’est plus modifiable.' });
        }
        if (
          payment.expiresAt &&
          payment.expiresAt.getTime() < Date.now() &&
          (payment.paymentStatus === 'pending' || payment.paymentStatus === 'initiated')
        ) {
          const tracking = await buildPaymentTrackingPayload(payment);
          return res.status(409).json({
            error: 'Ce paiement a expiré. Veuillez créer une nouvelle commande.',
            tracking,
          });
        }

        let uploadedProof: {
          proofFileId: number;
          storageRef: string;
          proofHash: string;
          originalName: string;
          mimeType: string;
          sizeBytes: number;
        } | null = null;
        if (parsed.data.proofFile) {
          try {
            const rawB64 = parsed.data.proofFile.dataBase64.trim();
            const commaIdx = rawB64.indexOf(';base64,');
            const cleanB64 =
              rawB64.startsWith('data:') && commaIdx !== -1
                ? rawB64.slice(commaIdx + ';base64,'.length).replace(/\s+/g, '')
                : rawB64.replace(/\s+/g, '');
            const buf = Buffer.from(cleanB64, 'base64');
            const savedMeta = await savePrivateFile({
              buffer: buf,
              originalName: parsed.data.proofFile.fileName,
              mimeType: parsed.data.proofFile.mimeType,
              category: 'payment_proof',
              entityType: 'payment',
              entityId: payment.id,
              ownerProfileId: payment.userId ?? req.profile!.id,
              ownerCustomerId: payment.customerId ?? null,
              uploadedBy: req.profile!.id,
              isPrivate: true,
              maxBytes: MAX_PROOF_BYTES,
            });
            uploadedProof = {
              proofFileId: savedMeta.id,
              storageRef: `db:${savedMeta.id}`,
              proofHash: savedMeta.sha256,
              originalName: savedMeta.originalName,
              mimeType: savedMeta.mimeType,
              sizeBytes: savedMeta.sizeBytes,
            };
          } catch (fileErr) {
            return res.status(400).json({
              error: fileErr instanceof Error ? fileErr.message : 'Justificatif invalide.',
            });
          }
        }

        const nextMethod = parsed.data.paymentMethod || payment.paymentMethod;
        if (nextMethod === 'saspay') {
          return res.status(400).json({
            error:
              'Un paiement SasPay est confirmé automatiquement par la passerelle. Utilisez « Payer maintenant avec SasPay » ou sélectionnez un moyen manuel.',
          });
        }
        const nextBen =
          parsed.data.beneficiaryId !== undefined || nextMethod !== payment.paymentMethod
            ? await resolveBeneficiaryForCheckout(nextMethod, parsed.data.beneficiaryId ?? payment.beneficiaryId)
            : null;

        let nextBase =
          payment.baseAmount > 0
            ? payment.baseAmount
            : Math.max(0, payment.amount - payment.serviceFeeAmount);
        let nextFeeBps = payment.feeRateBps;
        let nextFeeAmt = payment.serviceFeeAmount;
        let nextTotal = payment.amount;

        if (nextMethod !== payment.paymentMethod) {
          let singleProductId: number | null = null;
          let courseId: number | null = null;
          if (payment.orderId) {
            const oItems = await db
              .select({ productId: orderItems.productId })
              .from(orderItems)
              .where(eq(orderItems.orderId, payment.orderId));
            if (oItems.length === 1) singleProductId = oItems[0].productId;
          } else if (payment.enrollmentId) {
            const [enr] = await db
              .select({ courseId: enrollments.courseId })
              .from(enrollments)
              .where(eq(enrollments.id, payment.enrollmentId))
              .limit(1);
            if (enr) courseId = enr.courseId;
          }
          const feeCalc = await calculateServerFee({
            baseAmount: nextBase,
            courseId,
            productId: singleProductId,
            paymentMethod: nextMethod,
          });
          nextBase = feeCalc.baseAmount;
          nextFeeBps = feeCalc.feeRateBps;
          nextFeeAmt = feeCalc.serviceFeeAmount;
          nextTotal = feeCalc.totalAmount;
        }

        const now = new Date();
        const previousProofRef = payment.proofFileUrl;
        const previousProofFileId = payment.proofFileId;

        const updated = await db.transaction(async (tx) => {
          const [p] = await tx
            .update(payments)
            .set({
              clientProofReference: parsed.data.clientProofReference,
              clientProofNote: parsed.data.clientProofNote || '',
              paymentMethod: nextMethod,
              provider: 'manual',
              providerEnvironment: 'manual',
              ...(nextBen
                ? {
                    beneficiaryId: nextBen.id,
                    beneficiaryLabel: formatBeneficiaryLabel(nextBen),
                  }
                : {}),
              baseAmount: nextBase,
              feeRateBps: nextFeeBps,
              serviceFeeAmount: nextFeeAmt,
              amount: nextTotal,
              ...(uploadedProof
                ? {
                    proofFileId: uploadedProof.proofFileId,
                    proofFileUrl: uploadedProof.storageRef,
                    proofHash: uploadedProof.proofHash,
                    proofOriginalName: uploadedProof.originalName,
                    proofMimeType: uploadedProof.mimeType,
                    proofSizeBytes: uploadedProof.sizeBytes,
                  }
                : {}),
              proofSubmittedAt: now,
              initiatedAt: payment.initiatedAt || now,
              paymentStatus: 'processing', // NEVER paid automatically!
              normalizedStatus: 'PROCESSING',
              updatedAt: now,
            })
            .where(eq(payments.id, payment.id))
            .returning();

          if (payment.orderId) {
            await tx
              .update(orders)
              .set({
                baseAmount: nextBase,
                feeRateBps: nextFeeBps,
                serviceFeeAmount: nextFeeAmt,
                totalAmount: nextTotal,
                orderStatus: 'processing',
                updatedAt: now,
              })
              .where(eq(orders.id, payment.orderId));
          }
          if (payment.enrollmentId) {
            await tx
              .update(enrollments)
              .set({
                baseAmount: nextBase,
                feeRateBps: nextFeeBps,
                serviceFeeAmount: nextFeeAmt,
                amountDue: nextTotal,
                paymentStatus: 'processing',
                updatedAt: now,
              })
              .where(eq(enrollments.id, payment.enrollmentId));
          }
          return p;
        });

        // Remove superseded proof file quietly if replaced (both persistent store and legacy disk)
        if (uploadedProof && previousProofFileId && previousProofFileId !== uploadedProof.proofFileId) {
          await deletePrivateFile(previousProofFileId).catch(() => undefined);
        }
        if (uploadedProof && previousProofRef && previousProofRef !== uploadedProof.storageRef) {
          const oldResolved = resolveStoredProofPath(previousProofRef);
          if (oldResolved && fs.existsSync(oldResolved.filePath)) {
            fs.unlink(oldResolved.filePath, () => undefined);
          }
        }

        await createUserNotification({
          userId: req.profile!.id,
          title: 'Justificatif transmis pour vérification',
          message: `Référence transmise : ${parsed.data.clientProofReference}${uploadedProof ? ' (reçu joint)' : ''}. Un administrateur va vérifier l’encaissement effectif (${payment.transactionReference}).`,
          kind: 'payment',
        });

        await notifyAllAdmins({
          title: `Justificatif transmis (${payment.transactionReference})`,
          message: `${req.profile!.fullName || req.profile!.email} a transmis la référence « ${parsed.data.clientProofReference} »${uploadedProof ? ` + fichier ${uploadedProof.originalName}` : ''} (${nextTotal.toLocaleString('fr-FR')} FCFA).`,
          kind: 'payment',
        });

        await runFraudDetectionScan({ onlyPaymentId: payment.id, notifyAdminsOnNew: true });

        await writeAuditLog({
          req,
          action: 'payment.proof_submitted',
          entityType: 'payment',
          entityId: payment.id,
          summary: `Justificatif soumis pour ${payment.transactionReference} (réf. client : ${parsed.data.clientProofReference}${uploadedProof ? ', reçu joint' : ''})`,
          metadata: {
            clientProofReference: parsed.data.clientProofReference,
            hasFile: Boolean(uploadedProof),
            proofMimeType: uploadedProof?.mimeType || null,
            proofSizeBytes: uploadedProof?.sizeBytes || null,
          },
        });

        dispatchAiEvent(
          'new_payment_proof',
          payment.id,
          `Justificatif de paiement transmis pour ${payment.transactionReference} (réf. ${parsed.data.clientProofReference})`,
          {
            paymentId: payment.id,
            transactionReference: payment.transactionReference,
            clientProofReference: parsed.data.clientProofReference,
            hasProofFile: Boolean(uploadedProof),
            amount: nextTotal,
          }
        );

        const tracking = await buildPaymentTrackingPayload(updated);
        return res.json({
          payment: tracking.payment,
          tracking,
          message:
            'Votre justificatif de paiement a été transmis. Le statut est passé à « Paiement en cours de vérification ».',
        });
      } catch (error) {
        console.error('POST /api/payments/:id/submit-proof error:', error);
        return res.status(500).json({ error: 'Impossible d’enregistrer votre justificatif.' });
      }
    }
  );

  // 7. Authenticated secure download / inline preview of uploaded proof file (owner or admin only)
  app.get(
    '/api/payments/:id/proof-file',
    requireAuth,
    proofFileLimiter,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });

      try {
        const [payment] = await db.select().from(payments).where(eq(payments.id, id)).limit(1);
        if (!payment) return res.status(404).json({ error: 'Paiement introuvable.' });

        // Strict authorization: payment owner or authorized finance/admin staff
        const isOwner = payment.userId !== null && payment.userId === req.profile!.id;
        if (!isOwner && !hasPermission(req.profile!.role, 'files.read_any')) {
          return res.status(403).json({ error: 'Accès refusé à ce justificatif.' });
        }

        // 1. Prefer persistent PostgreSQL-backed private file store (`proofFileId`)
        if (payment.proofFileId) {
          const persistent = await readPrivateFile(payment.proofFileId);
          if (persistent) {
            const inlineAllowed =
              req.query.inline === '1' &&
              (persistent.meta.mimeType.startsWith('image/') ||
                persistent.meta.mimeType === 'application/pdf');
            const safeDisplayName = sanitizeOriginalFileName(
              payment.proofOriginalName || persistent.meta.originalName
            );
            res.setHeader('Content-Type', persistent.meta.mimeType);
            res.setHeader('Content-Length', String(persistent.buffer.length));
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('Cache-Control', 'private, no-store, max-age=0');
            res.setHeader(
              'Content-Disposition',
              `${inlineAllowed ? 'inline' : 'attachment'}; filename="${safeDisplayName.replace(/"/g, '')}"`
            );
            return res.send(persistent.buffer);
          }
        }

        // 2. Fallback for legacy rows written before Lot 1 persistent storage
        const resolved = resolveStoredProofPath(payment.proofFileUrl);
        if (!resolved || !fs.existsSync(resolved.filePath)) {
          return res.status(404).json({ error: 'Aucun fichier justificatif disponible.' });
        }

        const inlineAllowed =
          req.query.inline === '1' && resolved.mimeType.startsWith('image/');
        const safeDisplayName = sanitizeOriginalFileName(
          payment.proofOriginalName || `justificatif-${payment.transactionReference}.${resolved.ext}`
        );

        res.setHeader('Content-Type', resolved.mimeType);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        res.setHeader(
          'Content-Disposition',
          `${inlineAllowed ? 'inline' : 'attachment'}; filename="${safeDisplayName.replace(/"/g, '')}"`
        );
        return res.sendFile(resolved.filePath);
      } catch (error) {
        console.error('GET /api/payments/:id/proof-file error:', error);
        return res.status(500).json({ error: 'Impossible de charger le justificatif.' });
      }
    }
  );

  // 8. Create or reuse a SasPay Hosted Checkout Session for an unpaid payment
  app.post(
    '/api/payments/:id/saspay/checkout',
    requireAuth,
    txLimiter,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Identifiant de paiement invalide.' });

      try {
        const [existing] = await db
          .select()
          .from(payments)
          .where(and(eq(payments.id, id), eq(payments.userId, req.profile!.id)))
          .limit(1);

        if (!existing) return res.status(404).json({ error: 'Paiement introuvable.' });
        if (existing.paymentStatus === 'paid') {
          return res.status(400).json({ error: 'Ce paiement est déjà confirmé.' });
        }
        if (['cancelled', 'refunded', 'expired'].includes(existing.paymentStatus)) {
          return res.status(400).json({ error: 'Ce paiement n’est plus modifiable.' });
        }
        if (
          existing.expiresAt &&
          existing.expiresAt.getTime() < Date.now() &&
          (existing.paymentStatus === 'pending' || existing.paymentStatus === 'initiated')
        ) {
          const payload = await buildPaymentTrackingPayload(existing);
          return res.status(409).json({
            error: 'Le délai de paiement a expiré. Veuillez créer une nouvelle commande.',
            tracking: payload,
          });
        }
        if (existing.paymentStatus === 'processing' && existing.provider === 'manual') {
          return res.status(400).json({
            error: 'Un justificatif manuel est déjà en cours de vérification sur cette transaction.',
          });
        }

        const saspayConfig = getSasPayConfig();
        if (!saspayConfig.configured) {
          return res.status(503).json({
            code: 'SASPAY_NOT_CONFIGURED',
            error:
              'La passerelle de paiement SasPay n’est pas encore configurée sur le serveur (SASPAY_SECRET_KEY manquante).',
          });
        }

        const forceNewSession = Boolean(req.body?.forceNewSession);
        if (
          !forceNewSession &&
          existing.provider === 'saspay' &&
          existing.paymentMethod === 'saspay' &&
          existing.providerEnvironment === saspayConfig.environment &&
          existing.providerCheckoutId &&
          existing.providerCheckoutUrl &&
          ['pending', 'initiated'].includes(existing.paymentStatus)
        ) {
          const tracking = await buildPaymentTrackingPayload(existing);
          return res.json({
            checkoutUrl: existing.providerCheckoutUrl,
            checkoutId: existing.providerCheckoutId,
            environment: saspayConfig.environment,
            reused: true,
            payment: tracking.payment,
            tracking,
          });
        }

        // Recalculate authoritative server fee if switching to SasPay from another method
        let nextBase =
          existing.baseAmount > 0
            ? existing.baseAmount
            : Math.max(0, existing.amount - existing.serviceFeeAmount);
        let nextFeeBps = existing.feeRateBps;
        let nextFeeAmt = existing.serviceFeeAmount;
        let nextTotal = existing.amount;
        let description = `Paiement ${existing.transactionReference} — LUDO CONSULTING`;

        if (existing.orderId) {
          const [ord] = await db
            .select()
            .from(orders)
            .where(eq(orders.id, existing.orderId))
            .limit(1);
          const oItems = await db
            .select({ productId: orderItems.productId })
            .from(orderItems)
            .where(eq(orderItems.orderId, existing.orderId));
          const singleProductId = oItems.length === 1 ? oItems[0].productId : null;
          if (existing.paymentMethod !== 'saspay') {
            const feeCalc = await calculateServerFee({
              baseAmount: nextBase,
              productId: singleProductId,
              paymentMethod: 'saspay',
            });
            nextBase = feeCalc.baseAmount;
            nextFeeBps = feeCalc.feeRateBps;
            nextFeeAmt = feeCalc.serviceFeeAmount;
            nextTotal = feeCalc.totalAmount;
          }
          if (ord) {
            description = `Commande ${ord.orderNumber} — LUDO CONSULTING`;
          }
        } else if (existing.enrollmentId) {
          const [enr] = await db
            .select()
            .from(enrollments)
            .where(eq(enrollments.id, existing.enrollmentId))
            .limit(1);
          if (enr) {
            if (existing.paymentMethod !== 'saspay') {
              const feeCalc = await calculateServerFee({
                baseAmount: nextBase,
                courseId: enr.courseId,
                paymentMethod: 'saspay',
              });
              nextBase = feeCalc.baseAmount;
              nextFeeBps = feeCalc.feeRateBps;
              nextFeeAmt = feeCalc.serviceFeeAmount;
              nextTotal = feeCalc.totalAmount;
            }
            const [crs] = await db
              .select({ title: courses.title })
              .from(courses)
              .where(eq(courses.id, enr.courseId))
              .limit(1);
            description = crs
              ? `Formation ${crs.title} (${enr.enrollmentNumber}) — LUDO CONSULTING`
              : `Inscription ${enr.enrollmentNumber} — LUDO CONSULTING`;
          }
        }

        if (nextTotal <= 0) {
          return res.status(400).json({
            error: 'Le montant à régler doit être supérieur à 0 FCFA pour utiliser SasPay.',
          });
        }

        // Resolve validated public return_url origin (supports Vercel, AI Studio, and local dev)
        const rawOrigin = (req.header('origin') || '').trim().replace(/\/+$/, '');
        const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
          .split(',')
          .map((s) => s.trim().replace(/\/+$/, ''))
          .filter(Boolean);
        const appUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
        const isAllowedOrigin =
          rawOrigin.length > 0 &&
          (allowedOrigins.includes(rawOrigin) ||
            rawOrigin === appUrl ||
            /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(rawOrigin) ||
            /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawOrigin));
        const returnOrigin = isAllowedOrigin
          ? rawOrigin
          : appUrl || `${req.protocol}://${req.get('host')}`;
        const returnUrl = `${returnOrigin}/commande/${encodeURIComponent(existing.transactionReference)}?gateway=saspay&status=return`;

        const idempotencyKey = crypto.randomUUID();
        const session = await createSasPayCheckoutSession({
          amountXaf: nextTotal,
          currency: existing.currency || 'XAF',
          country: 'GA',
          description,
          customerEmail: req.profile!.email,
          customerName: req.profile!.fullName || req.profile!.email,
          customerPhone: req.profile!.phone,
          returnUrl,
          idempotencyKey,
          metadata: {
            transaction_reference: existing.transactionReference,
            payment_id: existing.id,
            order_id: existing.orderId,
            enrollment_id: existing.enrollmentId,
            environment: saspayConfig.environment,
          },
        });

        const now = new Date();
        const nextExpires = existing.paymentMethod !== 'saspay'
          ? computePaymentExpiry('saspay')
          : existing.expiresAt || computePaymentExpiry('saspay');

        const updated = await db.transaction(async (tx) => {
          const [p] = await tx
            .update(payments)
            .set({
              provider: 'saspay',
              providerEnvironment: saspayConfig.environment,
              providerCheckoutId: session.id,
              providerCheckoutUrl: session.checkout_url,
              providerStatusRaw: String(session.status || 'PENDING').slice(0, 120),
              idempotencyKey,
              paymentMethod: 'saspay',
              beneficiaryId: null,
              beneficiaryLabel: `SasPay (${saspayConfig.environment === 'live' ? 'Production' : 'Sandbox'})`,
              baseAmount: nextBase,
              feeRateBps: nextFeeBps,
              serviceFeeAmount: nextFeeAmt,
              amount: nextTotal,
              paymentStatus: existing.paymentStatus === 'pending' || existing.paymentStatus === 'failed'
                ? 'initiated'
                : existing.paymentStatus,
              normalizedStatus: 'PENDING',
              initiatedAt: existing.initiatedAt || now,
              expiresAt: nextExpires,
              updatedAt: now,
            })
            .where(eq(payments.id, existing.id))
            .returning();

          if (existing.orderId) {
            await tx
              .update(orders)
              .set({
                baseAmount: nextBase,
                feeRateBps: nextFeeBps,
                serviceFeeAmount: nextFeeAmt,
                totalAmount: nextTotal,
                orderStatus: 'initiated',
                updatedAt: now,
              })
              .where(eq(orders.id, existing.orderId));
          }
          if (existing.enrollmentId) {
            await tx
              .update(enrollments)
              .set({
                baseAmount: nextBase,
                feeRateBps: nextFeeBps,
                serviceFeeAmount: nextFeeAmt,
                amountDue: nextTotal,
                paymentStatus: 'initiated',
                updatedAt: now,
              })
              .where(eq(enrollments.id, existing.enrollmentId));
          }
          return p;
        });

        await writeAuditLog({
          req,
          action: 'saspay.checkout_created',
          entityType: 'payment',
          entityId: updated.id,
          summary: `Session SasPay créée (${session.id}) pour ${updated.transactionReference} (${nextTotal} FCFA)`,
          metadata: {
            environment: saspayConfig.environment,
            checkoutSessionId: session.id,
            idempotencyKey,
            amount: nextTotal,
          },
        });

        const tracking = await buildPaymentTrackingPayload(updated);
        return res.json({
          checkoutUrl: session.checkout_url,
          checkoutId: session.id,
          environment: saspayConfig.environment,
          reused: false,
          payment: tracking.payment,
          tracking,
        });
      } catch (error) {
        if (error instanceof SasPayApiError) {
          return res.status(error.statusCode).json({
            code: error.providerCode,
            error: error.message,
          });
        }
        console.error('POST /api/payments/:id/saspay/checkout error:', error);
        return res.status(500).json({
          error: 'Impossible d’initialiser la session de paiement SasPay.',
        });
      }
    }
  );

  // 9. Authoritative server-side verification with SasPay API (used on return_url or manual refresh)
  app.post(
    '/api/payments/:id/saspay/verify',
    requireAuth,
    txLimiter,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Identifiant de paiement invalide.' });

      try {
        const [payment] = await db.select().from(payments).where(eq(payments.id, id)).limit(1);
        if (!payment) return res.status(404).json({ error: 'Paiement introuvable.' });

        const isOwner = payment.userId !== null && payment.userId === req.profile!.id;
        if (!isOwner && req.profile!.role !== 'admin') {
          return res.status(403).json({ error: 'Accès non autorisé à cette transaction.' });
        }

        const saspayConfig = getSasPayConfig();
        if (!saspayConfig.configured) {
          return res.status(503).json({
            code: 'SASPAY_NOT_CONFIGURED',
            error:
              'La passerelle SasPay n’est pas configurée sur le serveur (SASPAY_SECRET_KEY manquante).',
          });
        }

        const result = await reconcileSasPayPaymentRecord({
          payment,
          source: 'provider_verify',
          actorProfileId: req.profile!.id,
        });

        const tracking = await buildPaymentTrackingPayload(result.payment);
        return res.json({
          changed: result.changed,
          status: result.nextStatus,
          providerStatusRaw: result.providerStatusRaw,
          providerReference: result.providerReference,
          payment: tracking.payment,
          tracking,
        });
      } catch (error) {
        if (error instanceof SasPayApiError) {
          return res.status(error.statusCode).json({
            code: error.providerCode,
            error: error.message,
          });
        }
        console.error('POST /api/payments/:id/saspay/verify error:', error);
        return res.status(500).json({
          error: 'Impossible de vérifier le statut du paiement auprès de SasPay.',
        });
      }
    }
  );
}
