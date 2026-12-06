import crypto from 'node:crypto';
import express, { type Express, type Request, type Response } from 'express';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { customers, payments, profiles, refundRequests, storedFiles } from '../db/schema.ts';
import { createUserNotification } from '../db/repository.ts';
import { requireAuth, requirePermission, type AuthRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { getRbacMatrixSummary } from '../lib/rbac.ts';
import { writeAuditLog } from '../lib/fintech.ts';
import {
  applyPaymentStatusTransition,
  PaymentEngineError,
} from '../lib/payments/paymentEngine.ts';
import {
  canTransitionRefundStatus,
  type RefundWorkflowStatus,
} from '../lib/payments/paymentStateMachine.ts';
import {
  canUserAccessStoredFile,
  MAX_PRIVATE_FILE_BYTES,
  readPrivateFile,
  sanitizeOriginalFilename,
  savePrivateFile,
  signStoredFileToken,
  verifyStoredFileToken,
  type StoredFileCategory,
} from '../lib/storage/privateFileStore.ts';
import {
  confirmRefundSchema,
  createRefundRequestSchema,
  refundNoteSchema,
} from '../lib/validators.ts';

function parsePositiveInt(raw: string | string[] | undefined): number | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function formatZodError(err: { issues?: Array<{ message: string }> }): string {
  return err.issues?.[0]?.message || 'Données invalides.';
}

const uploadPrivateFileSchema = z.object({
  fileName: z.string().trim().min(1, 'Nom de fichier requis.').max(180),
  mimeType: z.enum([
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'text/plain',
    'text/csv',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ]),
  contentBase64: z.string().min(4, 'Contenu fichier manquant.').max(11_500_000),
  category: z
    .enum([
      'payment_proof',
      'refund_proof',
      'form_attachment',
      'invoice_pdf',
      'receipt_pdf',
      'review_photo',
      'catalog_asset',
    ])
    .default('form_attachment'),
  entityType: z.string().trim().max(60).optional().default(''),
  entityId: z.union([z.string().trim().max(64), z.number().int().positive()]).optional(),
});

const signedTokenRequestSchema = z.object({
  disposition: z.enum(['attachment', 'inline']).optional().default('attachment'),
  ttlSeconds: z.number().int().min(30).max(900).optional().default(180),
});

const ACTIVE_REFUND_STATUSES: RefundWorkflowStatus[] = [
  'requested',
  'approved',
  'executing',
  'confirmed',
];

function stripBase64Prefix(raw: string): string {
  const trimmed = raw.trim();
  const idx = trimmed.indexOf(';base64,');
  if (trimmed.startsWith('data:') && idx !== -1) {
    return trimmed.slice(idx + ';base64,'.length).replace(/\s+/g, '');
  }
  return trimmed.replace(/\s+/g, '');
}

export function registerRefundAndSecurityRoutes(app: Express): void {
  const privateUploadParser = express.json({ limit: '12mb' });
  const privateUploadLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 30,
    keyPrefix: 'priv-up',
  });
  const signedDownloadLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    max: 60,
    keyPrefix: 'priv-dl',
  });

  // =========================================================================
  // RBAC MATRIX INSPECTION (read-only for authorized staff)
  // =========================================================================
  app.get(
    '/api/admin/rbac/matrix',
    requireAuth,
    requirePermission('users.read'),
    (_req: AuthRequest, res: Response) => {
      return res.json(getRbacMatrixSummary());
    }
  );

  // =========================================================================
  // PERSISTENT PRIVATE FILE STORAGE (PostgreSQL backed, HMAC signed URLs)
  // =========================================================================
  app.post(
    '/api/files/private',
    privateUploadParser,
    requireAuth,
    requirePermission('files.upload'),
    privateUploadLimiter,
    async (req: AuthRequest, res: Response) => {
      const parsed = uploadPrivateFileSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: formatZodError(parsed.error) });
      }

      const cleanB64 = stripBase64Prefix(parsed.data.contentBase64);
      if (!cleanB64 || !/^[A-Za-z0-9+/=]+$/.test(cleanB64)) {
        return res.status(400).json({ error: 'Encodage base64 invalide.' });
      }

      const buffer = Buffer.from(cleanB64, 'base64');
      if (buffer.length === 0 || buffer.length > MAX_PRIVATE_FILE_BYTES) {
        return res.status(400).json({
          error: `Taille de fichier invalide (1 octet à ${Math.round(MAX_PRIVATE_FILE_BYTES / (1024 * 1024))} Mo).`,
        });
      }

      // Only finance/admin may tag documents directly as refund_proof or official invoice/receipt PDFs
      const category = parsed.data.category as StoredFileCategory;
      if (
        (category === 'refund_proof' ||
          category === 'invoice_pdf' ||
          category === 'receipt_pdf') &&
        req.profile!.role !== 'admin' &&
        req.profile!.role !== 'finance_manager' &&
        req.profile!.role !== 'cashier' &&
        req.profile!.role !== 'sales_manager'
      ) {
        return res.status(403).json({
          error: 'Accès refusé : catégorie de fichier réservée au personnel autorisé.',
        });
      }

      try {
        const meta = await savePrivateFile({
          buffer,
          originalName: parsed.data.fileName,
          mimeType: parsed.data.mimeType,
          category,
          entityType: parsed.data.entityType || '',
          entityId: parsed.data.entityId ?? null,
          ownerProfileId: req.profile!.id,
          uploadedBy: req.profile!.id,
          isPrivate: true,
        });

        await writeAuditLog({
          req,
          action: 'file.private_uploaded',
          entityType: 'stored_file',
          entityId: meta.id,
          summary: `Fichier privé enregistré (${meta.category}) : ${meta.originalName} (${meta.sizeBytes} o)`,
          metadata: {
            category: meta.category,
            mimeType: meta.mimeType,
            sizeBytes: meta.sizeBytes,
            sha256: meta.sha256,
            entityType: meta.entityType,
            entityId: meta.entityId,
          },
          severity: 'info',
        });

        return res.status(201).json({
          file: {
            id: meta.id,
            originalName: meta.originalName,
            mimeType: meta.mimeType,
            sizeBytes: meta.sizeBytes,
            sha256: meta.sha256,
            category: meta.category,
            storageBackend: meta.storageBackend,
            isPrivate: meta.isPrivate,
            createdAt: meta.createdAt,
          },
        });
      } catch (err) {
        return res.status(400).json({
          error: err instanceof Error ? err.message : 'Impossible d’enregistrer le fichier privé.',
        });
      }
    }
  );

  app.post(
    '/api/files/private/:id/token',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const fileId = parsePositiveInt(req.params.id);
      if (!fileId) return res.status(400).json({ error: 'Identifiant de fichier invalide.' });

      const parsed = signedTokenRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: formatZodError(parsed.error) });
      }

      try {
        const [meta] = await db
          .select()
          .from(storedFiles)
          .where(eq(storedFiles.id, fileId))
          .limit(1);

        if (!meta) return res.status(404).json({ error: 'Fichier introuvable.' });

        const allowed = canUserAccessStoredFile({
          meta,
          requesterProfileId: req.profile!.id,
          requesterRole: req.profile!.role,
        });
        if (!allowed) {
          return res.status(403).json({ error: 'Accès refusé à ce fichier privé.' });
        }

        const safeDisposition =
          parsed.data.disposition === 'inline' &&
          (meta.mimeType.startsWith('image/') || meta.mimeType === 'application/pdf')
            ? 'inline'
            : 'attachment';

        const token = signStoredFileToken(
          {
            fileId: meta.id,
            requesterId: req.profile!.id,
            disposition: safeDisposition,
          },
          parsed.data.ttlSeconds
        );

        return res.json({
          token,
          url: `/api/files/signed/${encodeURIComponent(token)}`,
          expiresInSeconds: parsed.data.ttlSeconds,
          fileName: meta.originalName,
          mimeType: meta.mimeType,
        });
      } catch (err) {
        console.error('POST /api/files/private/:id/token error:', err);
        return res.status(500).json({ error: 'Impossible de générer le lien temporaire.' });
      }
    }
  );

  app.get(
    '/api/files/signed/:token',
    signedDownloadLimiter,
    async (req: Request, res: Response) => {
      const rawToken = Array.isArray(req.params.token) ? req.params.token[0] : req.params.token;
      const payload = verifyStoredFileToken(rawToken || '');
      if (!payload) {
        return res.status(401).json({ error: 'Lien temporaire invalide ou expiré.' });
      }

      try {
        const [requester] = await db
          .select({
            id: profiles.id,
            role: profiles.role,
            accountStatus: profiles.accountStatus,
          })
          .from(profiles)
          .where(eq(profiles.id, payload.requesterId))
          .limit(1);

        if (!requester) {
          return res.status(401).json({ error: 'Compte demandeur introuvable.' });
        }
        const status = (requester.accountStatus || 'active').toLowerCase();
        if (status === 'suspended' || status === 'restricted') {
          return res.status(403).json({
            code: status === 'suspended' ? 'ACCOUNT_SUSPENDED' : 'ACCOUNT_RESTRICTED',
            error: 'Téléchargement bloqué en raison du statut de votre compte.',
          });
        }

        const record = await readPrivateFile(payload.fileId);
        if (!record) {
          return res.status(404).json({ error: 'Contenu du fichier introuvable.' });
        }

        const stillAllowed = canUserAccessStoredFile({
          meta: record.meta,
          requesterProfileId: requester.id,
          requesterRole: requester.role,
        });
        if (!stillAllowed) {
          return res.status(403).json({ error: 'Autorisation d’accès révoquée.' });
        }

        const safeName = sanitizeOriginalFilename(record.meta.originalName).replace(/"/g, '');
        res.setHeader('Content-Type', record.meta.mimeType);
        res.setHeader('Content-Length', String(record.buffer.length));
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        res.setHeader('Content-Disposition', `${payload.disposition}; filename="${safeName}"`);
        return res.send(record.buffer);
      } catch (err) {
        console.error('GET /api/files/signed/:token error:', err);
        return res.status(500).json({ error: 'Impossible de servir le fichier sécurisé.' });
      }
    }
  );

  // =========================================================================
  // 4-STEP REFUND WORKFLOW (requested -> approved -> executing -> confirmed)
  // =========================================================================
  app.get(
    '/api/admin/refunds',
    requireAuth,
    requirePermission('refunds.read'),
    async (req: AuthRequest, res: Response) => {
      try {
        const statusFilter =
          typeof req.query.status === 'string' && req.query.status.trim() !== ''
            ? req.query.status.trim()
            : null;

        const baseQuery = db
          .select({
            id: refundRequests.id,
            refundReference: refundRequests.refundReference,
            paymentId: refundRequests.paymentId,
            orderId: refundRequests.orderId,
            enrollmentId: refundRequests.enrollmentId,
            customerId: refundRequests.customerId,
            amount: refundRequests.amount,
            currency: refundRequests.currency,
            refundMethod: refundRequests.refundMethod,
            reason: refundRequests.reason,
            status: refundRequests.status,
            requestedBy: refundRequests.requestedBy,
            requestedAt: refundRequests.requestedAt,
            approvedBy: refundRequests.approvedBy,
            approvedAt: refundRequests.approvedAt,
            approvalNote: refundRequests.approvalNote,
            rejectedBy: refundRequests.rejectedBy,
            rejectedAt: refundRequests.rejectedAt,
            rejectionReason: refundRequests.rejectionReason,
            executedBy: refundRequests.executedBy,
            executedAt: refundRequests.executedAt,
            executionNote: refundRequests.executionNote,
            confirmedBy: refundRequests.confirmedBy,
            confirmedAt: refundRequests.confirmedAt,
            providerRefundReference: refundRequests.providerRefundReference,
            proofFileId: refundRequests.proofFileId,
            confirmationNote: refundRequests.confirmationNote,
            createdAt: refundRequests.createdAt,
            updatedAt: refundRequests.updatedAt,
            transactionReference: payments.transactionReference,
            paymentAmount: payments.amount,
            paymentStatus: payments.paymentStatus,
            paymentMethod: payments.paymentMethod,
            customerName: customers.fullName,
            customerEmail: customers.email,
            userName: profiles.fullName,
            userEmail: profiles.email,
          })
          .from(refundRequests)
          .leftJoin(payments, eq(refundRequests.paymentId, payments.id))
          .leftJoin(customers, eq(refundRequests.customerId, customers.id))
          .leftJoin(profiles, eq(payments.userId, profiles.id));

        const rows = statusFilter
          ? await baseQuery
              .where(eq(refundRequests.status, statusFilter))
              .orderBy(desc(refundRequests.createdAt))
          : await baseQuery.orderBy(desc(refundRequests.createdAt));

        return res.json(rows);
      } catch (err) {
        console.error('GET /api/admin/refunds error:', err);
        return res.status(500).json({ error: 'Impossible de charger les demandes de remboursement.' });
      }
    }
  );

  // Step 1: Request refund (ONLY for genuinely confirmed `paid` payments)
  app.post(
    '/api/admin/refunds',
    requireAuth,
    requirePermission('refunds.request'),
    async (req: AuthRequest, res: Response) => {
      const parsed = createRefundRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: formatZodError(parsed.error) });
      }

      try {
        const result = await db.transaction(async (tx) => {
          await tx.execute(
            sql`SELECT id FROM "payments" WHERE id = ${parsed.data.paymentId} FOR UPDATE`
          );

          const [payment] = await tx
            .select()
            .from(payments)
            .where(eq(payments.id, parsed.data.paymentId))
            .limit(1);

          if (!payment) {
            throw new PaymentEngineError('Paiement introuvable.', 404, 'PAYMENT_NOT_FOUND');
          }
          if (payment.paymentStatus !== 'paid') {
            throw new PaymentEngineError(
              `Seul un paiement confirmé (paid) peut faire l’objet d’une demande de remboursement (statut actuel : ${payment.paymentStatus}).`,
              409,
              'PAYMENT_NOT_REFUNDABLE'
            );
          }

          const requestedAmount = parsed.data.amount ?? payment.amount;
          if (requestedAmount <= 0 || requestedAmount > payment.amount) {
            throw new PaymentEngineError(
              `Montant de remboursement invalide : maximum autorisé ${payment.amount} ${payment.currency}.`,
              400,
              'INVALID_REFUND_AMOUNT'
            );
          }

          const existingActive = await tx
            .select({ amount: refundRequests.amount })
            .from(refundRequests)
            .where(
              and(
                eq(refundRequests.paymentId, payment.id),
                inArray(refundRequests.status, ACTIVE_REFUND_STATUSES)
              )
            );

          const alreadyAllocated = existingActive.reduce((s, r) => s + r.amount, 0);
          if (alreadyAllocated + requestedAmount > payment.amount) {
            throw new PaymentEngineError(
              `Cumul des demandes de remboursement (${alreadyAllocated + requestedAmount} ${payment.currency}) supérieur au montant payé (${payment.amount} ${payment.currency}).`,
              409,
              'REFUND_LIMIT_EXCEEDED'
            );
          }

          const refundReference = `LUDO-REM-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
          const [created] = await tx
            .insert(refundRequests)
            .values({
              refundReference,
              paymentId: payment.id,
              orderId: payment.orderId,
              enrollmentId: payment.enrollmentId,
              customerId: payment.customerId,
              amount: requestedAmount,
              currency: payment.currency || 'XAF',
              refundMethod: parsed.data.refundMethod,
              reason: parsed.data.reason,
              status: 'requested',
              requestedBy: req.profile!.id,
              requestedAt: new Date(),
            })
            .returning();

          await tx
            .update(payments)
            .set({
              refundRequested: true,
              updatedAt: new Date(),
            })
            .where(eq(payments.id, payment.id));

          return { created, payment };
        });

        await writeAuditLog({
          req,
          action: 'refund.requested',
          entityType: 'refund_request',
          entityId: result.created.id,
          summary: `Demande de remboursement ${result.created.refundReference} sur ${result.payment.transactionReference} (${result.created.amount} ${result.created.currency})`,
          metadata: {
            paymentId: result.payment.id,
            transactionReference: result.payment.transactionReference,
            amount: result.created.amount,
            refundMethod: result.created.refundMethod,
            reason: result.created.reason,
          },
          severity: 'warning',
        });

        return res.status(201).json({
          refund: result.created,
          message: 'Demande de remboursement enregistrée (en attente d’approbation financière).',
        });
      } catch (err) {
        if (err instanceof PaymentEngineError) {
          return res.status(err.statusCode).json({ code: err.code, error: err.message });
        }
        console.error('POST /api/admin/refunds error:', err);
        return res.status(500).json({ error: 'Impossible de créer la demande de remboursement.' });
      }
    }
  );

  // Step 2: Approve refund (requested -> approved)
  app.post(
    '/api/admin/refunds/:id/approve',
    requireAuth,
    requirePermission('refunds.approve'),
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
      const parsed = refundNoteSchema.safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

      try {
        const updated = await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT id FROM "refund_requests" WHERE id = ${id} FOR UPDATE`);
          const [current] = await tx
            .select()
            .from(refundRequests)
            .where(eq(refundRequests.id, id))
            .limit(1);
          if (!current) {
            throw new PaymentEngineError('Demande de remboursement introuvable.', 404, 'REFUND_NOT_FOUND');
          }
          const check = canTransitionRefundStatus(current.status, 'approved');
          if (!check.allowed) {
            throw new PaymentEngineError(check.reason || 'Transition interdite.', 409, 'REFUND_TRANSITION_ERROR');
          }
          const [row] = await tx
            .update(refundRequests)
            .set({
              status: 'approved',
              approvedBy: req.profile!.id,
              approvedAt: new Date(),
              approvalNote: parsed.data.note || '',
              updatedAt: new Date(),
            })
            .where(eq(refundRequests.id, id))
            .returning();
          return row;
        });

        await writeAuditLog({
          req,
          action: 'refund.approved',
          entityType: 'refund_request',
          entityId: updated.id,
          summary: `Remboursement approuvé : ${updated.refundReference} (${updated.amount} ${updated.currency})`,
          metadata: { paymentId: updated.paymentId, note: parsed.data.note || '' },
          severity: 'warning',
        });

        return res.json({
          refund: updated,
          message: 'Demande de remboursement approuvée. Prête pour exécution.',
        });
      } catch (err) {
        if (err instanceof PaymentEngineError) {
          return res.status(err.statusCode).json({ code: err.code, error: err.message });
        }
        console.error('POST /api/admin/refunds/:id/approve error:', err);
        return res.status(500).json({ error: 'Impossible d’approuver le remboursement.' });
      }
    }
  );

  // Reject refund (requested | approved | failed -> rejected)
  app.post(
    '/api/admin/refunds/:id/reject',
    requireAuth,
    requirePermission('refunds.approve'),
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
      const parsed = refundNoteSchema.safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

      try {
        const updated = await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT id FROM "refund_requests" WHERE id = ${id} FOR UPDATE`);
          const [current] = await tx
            .select()
            .from(refundRequests)
            .where(eq(refundRequests.id, id))
            .limit(1);
          if (!current) {
            throw new PaymentEngineError('Demande de remboursement introuvable.', 404, 'REFUND_NOT_FOUND');
          }
          const check = canTransitionRefundStatus(current.status, 'rejected');
          if (!check.allowed) {
            throw new PaymentEngineError(check.reason || 'Transition interdite.', 409, 'REFUND_TRANSITION_ERROR');
          }
          const [row] = await tx
            .update(refundRequests)
            .set({
              status: 'rejected',
              rejectedBy: req.profile!.id,
              rejectedAt: new Date(),
              rejectionReason: parsed.data.note || '',
              updatedAt: new Date(),
            })
            .where(eq(refundRequests.id, id))
            .returning();

          const remainingActive = await tx
            .select({ id: refundRequests.id })
            .from(refundRequests)
            .where(
              and(
                eq(refundRequests.paymentId, current.paymentId),
                inArray(refundRequests.status, ACTIVE_REFUND_STATUSES)
              )
            )
            .limit(1);

          if (remainingActive.length === 0) {
            await tx
              .update(payments)
              .set({ refundRequested: false, updatedAt: new Date() })
              .where(eq(payments.id, current.paymentId));
          }
          return row;
        });

        await writeAuditLog({
          req,
          action: 'refund.rejected',
          entityType: 'refund_request',
          entityId: updated.id,
          summary: `Demande de remboursement rejetée : ${updated.refundReference}`,
          metadata: { paymentId: updated.paymentId, reason: parsed.data.note || '' },
          severity: 'info',
        });

        return res.json({ refund: updated, message: 'Demande de remboursement rejetée.' });
      } catch (err) {
        if (err instanceof PaymentEngineError) {
          return res.status(err.statusCode).json({ code: err.code, error: err.message });
        }
        console.error('POST /api/admin/refunds/:id/reject error:', err);
        return res.status(500).json({ error: 'Impossible de rejeter le remboursement.' });
      }
    }
  );

  // Step 3: Execute refund transfer (approved | failed -> executing)
  app.post(
    '/api/admin/refunds/:id/execute',
    requireAuth,
    requirePermission('refunds.execute'),
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
      const parsed = refundNoteSchema.safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

      try {
        const updated = await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT id FROM "refund_requests" WHERE id = ${id} FOR UPDATE`);
          const [current] = await tx
            .select()
            .from(refundRequests)
            .where(eq(refundRequests.id, id))
            .limit(1);
          if (!current) {
            throw new PaymentEngineError('Demande de remboursement introuvable.', 404, 'REFUND_NOT_FOUND');
          }
          const check = canTransitionRefundStatus(current.status, 'executing');
          if (!check.allowed) {
            throw new PaymentEngineError(check.reason || 'Transition interdite.', 409, 'REFUND_TRANSITION_ERROR');
          }
          const [row] = await tx
            .update(refundRequests)
            .set({
              status: 'executing',
              executedBy: req.profile!.id,
              executedAt: new Date(),
              executionNote: parsed.data.note || '',
              updatedAt: new Date(),
            })
            .where(eq(refundRequests.id, id))
            .returning();
          return row;
        });

        await writeAuditLog({
          req,
          action: 'refund.executing',
          entityType: 'refund_request',
          entityId: updated.id,
          summary: `Exécution du remboursement lancée : ${updated.refundReference} (${updated.refundMethod})`,
          metadata: { paymentId: updated.paymentId, note: parsed.data.note || '' },
          severity: 'warning',
        });

        return res.json({
          refund: updated,
          message:
            'Remboursement en cours d’exécution. Confirmez-le avec la référence ou pièce justificative une fois les fonds envoyés.',
        });
      } catch (err) {
        if (err instanceof PaymentEngineError) {
          return res.status(err.statusCode).json({ code: err.code, error: err.message });
        }
        console.error('POST /api/admin/refunds/:id/execute error:', err);
        return res.status(500).json({ error: 'Impossible de lancer l’exécution du remboursement.' });
      }
    }
  );

  // Optional failure mark during execution (executing -> failed, allows retry or reject)
  app.post(
    '/api/admin/refunds/:id/fail',
    requireAuth,
    requirePermission('refunds.execute'),
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
      const parsed = refundNoteSchema.safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

      try {
        const updated = await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT id FROM "refund_requests" WHERE id = ${id} FOR UPDATE`);
          const [current] = await tx
            .select()
            .from(refundRequests)
            .where(eq(refundRequests.id, id))
            .limit(1);
          if (!current) {
            throw new PaymentEngineError('Demande de remboursement introuvable.', 404, 'REFUND_NOT_FOUND');
          }
          const check = canTransitionRefundStatus(current.status, 'failed');
          if (!check.allowed) {
            throw new PaymentEngineError(check.reason || 'Transition interdite.', 409, 'REFUND_TRANSITION_ERROR');
          }
          const [row] = await tx
            .update(refundRequests)
            .set({
              status: 'failed',
              executionNote: parsed.data.note || current.executionNote || '',
              updatedAt: new Date(),
            })
            .where(eq(refundRequests.id, id))
            .returning();
          return row;
        });

        await writeAuditLog({
          req,
          action: 'refund.failed',
          entityType: 'refund_request',
          entityId: updated.id,
          summary: `Échec d’exécution du remboursement : ${updated.refundReference}`,
          metadata: { paymentId: updated.paymentId, note: parsed.data.note || '' },
          severity: 'warning',
        });

        return res.json({ refund: updated, message: 'Remboursement marqué en échec (nouvel essai possible).' });
      } catch (err) {
        if (err instanceof PaymentEngineError) {
          return res.status(err.statusCode).json({ code: err.code, error: err.message });
        }
        console.error('POST /api/admin/refunds/:id/fail error:', err);
        return res.status(500).json({ error: 'Impossible de mettre à jour le remboursement.' });
      }
    }
  );

  // Step 4: Confirm refund (executing -> confirmed) — MANDATORY verified reference or stored proof file
  app.post(
    '/api/admin/refunds/:id/confirm',
    requireAuth,
    requirePermission('refunds.confirm'),
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });

      const parsed = confirmRefundSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: formatZodError(parsed.error) });
      }

      try {
        // Verify proofFileId exists if provided
        if (parsed.data.proofFileId) {
          const [fileRow] = await db
            .select({ id: storedFiles.id })
            .from(storedFiles)
            .where(eq(storedFiles.id, parsed.data.proofFileId))
            .limit(1);
          if (!fileRow) {
            return res.status(400).json({
              error: 'La pièce justificative (proofFileId) spécifiée est introuvable dans le stockage privé.',
            });
          }
        }

        // First validate current refund status cleanly
        const [existingRefund] = await db
          .select()
          .from(refundRequests)
          .where(eq(refundRequests.id, id))
          .limit(1);
        if (!existingRefund) {
          return res.status(404).json({ error: 'Demande de remboursement introuvable.' });
        }
        if (existingRefund.status === 'confirmed') {
          return res.json({
            refund: existingRefund,
            deduplicated: true,
            message: 'Ce remboursement était déjà confirmé.',
          });
        }
        const check = canTransitionRefundStatus(existingRefund.status, 'confirmed');
        if (!check.allowed) {
          return res.status(409).json({
            code: 'REFUND_TRANSITION_ERROR',
            error:
              check.reason ||
              'Le remboursement doit être à l’étape « executing » avant confirmation finale.',
          });
        }

        // Mark payment refunded via the locked, proof-enforced payment engine
        const transition = await applyPaymentStatusTransition({
          paymentId: existingRefund.paymentId,
          nextStatus: 'refunded',
          source: 'refund_confirm',
          actorProfileId: req.profile!.id,
          adminNote: parsed.data.note
            ? `Remboursement ${existingRefund.refundReference} confirmé : ${parsed.data.note}`
            : `Remboursement ${existingRefund.refundReference} confirmé.`,
          refundProofReference: parsed.data.providerRefundReference || '',
          refundProofFileId: parsed.data.proofFileId ?? null,
        });

        const [confirmedRefund] = await db
          .update(refundRequests)
          .set({
            status: 'confirmed',
            confirmedBy: req.profile!.id,
            confirmedAt: new Date(),
            providerRefundReference: parsed.data.providerRefundReference || '',
            proofFileId: parsed.data.proofFileId ?? null,
            confirmationNote: parsed.data.note || '',
            updatedAt: new Date(),
          })
          .where(eq(refundRequests.id, existingRefund.id))
          .returning();

        // Idempotent notification: send ONLY if the payment actually transitioned now
        if (transition.changed && transition.payment.userId) {
          await createUserNotification({
            userId: transition.payment.userId,
            title: `Remboursement confirmé (${confirmedRefund.refundReference})`,
            message: `Votre remboursement de ${confirmedRefund.amount.toLocaleString('fr-FR')} ${confirmedRefund.currency} sur la transaction ${transition.payment.transactionReference} a été confirmé.${confirmedRefund.providerRefundReference ? ` Réf. : ${confirmedRefund.providerRefundReference}.` : ''}`,
            kind: 'payment',
          });
        }

        await writeAuditLog({
          req,
          action: 'refund.confirmed',
          entityType: 'refund_request',
          entityId: confirmedRefund.id,
          summary: `Remboursement confirmé : ${confirmedRefund.refundReference} (${confirmedRefund.amount} ${confirmedRefund.currency}) sur ${transition.payment.transactionReference}`,
          metadata: {
            paymentId: transition.payment.id,
            transactionReference: transition.payment.transactionReference,
            providerRefundReference: confirmedRefund.providerRefundReference,
            proofFileId: confirmedRefund.proofFileId,
            paymentChanged: transition.changed,
          },
          severity: 'warning',
        });

        return res.json({
          refund: confirmedRefund,
          payment: transition.payment,
          changed: transition.changed,
          message: 'Remboursement confirmé avec justificatif vérifié. Transaction passée à « refunded ».',
        });
      } catch (err) {
        if (err instanceof PaymentEngineError) {
          return res.status(err.statusCode).json({ code: err.code, error: err.message });
        }
        console.error('POST /api/admin/refunds/:id/confirm error:', err);
        return res.status(500).json({ error: 'Impossible de confirmer le remboursement.' });
      }
    }
  );
}
