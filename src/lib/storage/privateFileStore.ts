import crypto from 'node:crypto';
import path from 'node:path';
import { applicationDefault } from 'firebase-admin/app';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { storedFileBlobs, storedFiles } from '../../db/schema.ts';
import { hasPermission } from '../rbac.ts';

/**
 * Persistent private file storage abstraction.
 * Supports two persistent backends (zero ephemeral container disk reliance):
 *  - `postgres_blob` (default): stores binary content in Cloud SQL `stored_file_blobs`.
 *  - `gcs`: stores binary content in a private Google Cloud Storage bucket authenticated
 *    via Application Default Credentials (Cloud Run IAM service account or GOOGLE_APPLICATION_CREDENTIALS).
 * Reads automatically inspect `stored_files.storage_backend`, so older `postgres_blob`
 * records remain readable seamlessly after activating `gcs`.
 */

export type PrivateStorageBackend = 'postgres_blob' | 'gcs';

export function getPrivateStorageStatus(): {
  backend: PrivateStorageBackend;
  bucketConfigured: boolean;
} {
  const configuredBackend = (process.env.PRIVATE_STORAGE_BACKEND || 'postgres_blob')
    .trim()
    .toLowerCase();
  const bucket = (process.env.PRIVATE_STORAGE_BUCKET || '').trim();
  const backend: PrivateStorageBackend = configuredBackend === 'gcs' ? 'gcs' : 'postgres_blob';
  return {
    backend,
    bucketConfigured: Boolean(bucket),
  };
}

let cachedGcsToken: { token: string; expiresAtMs: number } | null = null;

async function getGcsAccessToken(): Promise<string> {
  const now = Date.now();
  if (cachedGcsToken && cachedGcsToken.expiresAtMs - now > 60_000) {
    return cachedGcsToken.token;
  }
  const cred = applicationDefault();
  const result = await cred.getAccessToken();
  if (!result?.access_token) {
    throw new Error('Impossible d’obtenir un jeton Google Cloud Storage (ADC).');
  }
  const ttlMs = typeof result.expires_in === 'number' ? result.expires_in * 1000 : 30 * 60_000;
  cachedGcsToken = {
    token: result.access_token,
    expiresAtMs: now + ttlMs,
  };
  return result.access_token;
}

function validateGcsBucketName(bucket: string): string {
  const clean = bucket.trim();
  if (!/^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$/.test(clean)) {
    throw new Error('Nom de bucket Google Cloud Storage (PRIVATE_STORAGE_BUCKET) invalide.');
  }
  return clean;
}

async function uploadBufferToGcs(params: {
  bucket: string;
  objectPath: string;
  buffer: Buffer;
  mimeType: string;
}): Promise<void> {
  const safeBucket = validateGcsBucketName(params.bucket);
  const token = await getGcsAccessToken();
  const uploadUrl = `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(safeBucket)}/o?uploadType=media&name=${encodeURIComponent(params.objectPath)}`;
  const res = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': params.mimeType,
      'Content-Length': String(params.buffer.length),
    },
    body: new Uint8Array(params.buffer),
  });
  if (!res.ok) {
    throw new Error(`Échec de l’envoi vers Google Cloud Storage (HTTP ${res.status}).`);
  }
}

async function downloadBufferFromGcs(params: {
  bucket: string;
  objectPath: string;
}): Promise<Buffer | null> {
  const safeBucket = validateGcsBucketName(params.bucket);
  const token = await getGcsAccessToken();
  const downloadUrl = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(safeBucket)}/o/${encodeURIComponent(params.objectPath)}?alt=media`;
  const res = await fetch(downloadUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Échec de lecture depuis Google Cloud Storage (HTTP ${res.status}).`);
  }
  const ab = await res.arrayBuffer();
  return Buffer.from(ab);
}

export const MAX_PRIVATE_FILE_BYTES = 8 * 1024 * 1024; // 8 MB strict cap

export const ALLOWED_PRIVATE_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

export type StoredFileCategory =
  | 'payment_proof'
  | 'refund_proof'
  | 'form_attachment'
  | 'invoice_pdf'
  | 'receipt_pdf'
  | 'review_photo'
  | 'catalog_asset';

const ephemeralFileTokenSecret = crypto.randomBytes(32).toString('hex');

function getFileSigningSecret(): string {
  const configured = process.env.DOWNLOAD_TOKEN_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : ephemeralFileTokenSecret;
}

export function sanitizeOriginalFilename(raw: string): string {
  const base = path.basename(String(raw || 'document').trim());
  const cleaned = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
  return cleaned || 'document.bin';
}

/**
 * Validates file magic bytes against declared MIME type to reject disguised executables/HTML/SVG.
 */
export function verifyMagicBytesForMime(buffer: Buffer, mimeType: string): boolean {
  if (!buffer || buffer.length === 0) return false;
  switch (mimeType) {
    case 'application/pdf':
      return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    case 'image/png':
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
    case 'image/jpeg':
      return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/webp':
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      // ZIP local file header: PK\x03\x04
      return (
        buffer.length >= 4 &&
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        buffer[2] === 0x03 &&
        buffer[3] === 0x04
      );
    case 'text/plain':
    case 'text/csv': {
      // Reject NUL bytes (binary disguised as text)
      for (let i = 0; i < Math.min(buffer.length, 4096); i++) {
        if (buffer[i] === 0x00) return false;
      }
      return true;
    }
    default:
      return false;
  }
}

export async function savePrivateFile(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  category: StoredFileCategory;
  entityType?: string;
  entityId?: string | number | null;
  ownerProfileId?: number | null;
  ownerCustomerId?: number | null;
  uploadedBy?: number | null;
  isPrivate?: boolean;
}) {
  const mime = String(params.mimeType || '').trim().toLowerCase();
  if (!ALLOWED_PRIVATE_MIME_TYPES.has(mime)) {
    throw new Error(`Type de fichier non autorisé (${mime || 'inconnu'}).`);
  }
  if (!Buffer.isBuffer(params.buffer) || params.buffer.length === 0) {
    throw new Error('Fichier vide ou illisible.');
  }
  if (params.buffer.length > MAX_PRIVATE_FILE_BYTES) {
    throw new Error(
      `Fichier trop volumineux (maximum ${Math.round(MAX_PRIVATE_FILE_BYTES / (1024 * 1024))} Mo).`
    );
  }
  if (!verifyMagicBytesForMime(params.buffer, mime)) {
    throw new Error('La signature binaire du fichier ne correspond pas au format déclaré.');
  }

  const safeName = sanitizeOriginalFilename(params.originalName);
  const sha256 = crypto.createHash('sha256').update(params.buffer).digest('hex');
  const storageKey = `${params.category}/${new Date().toISOString().slice(0, 10)}/${crypto.randomBytes(12).toString('hex')}_${safeName}`;
  const { backend } = getPrivateStorageStatus();

  if (backend === 'gcs') {
    const bucket = validateGcsBucketName(process.env.PRIVATE_STORAGE_BUCKET || '');
    const objectPath = `private/${storageKey}`;
    await uploadBufferToGcs({
      bucket,
      objectPath,
      buffer: params.buffer,
      mimeType: mime,
    });

    const [meta] = await db
      .insert(storedFiles)
      .values({
        storageKey,
        storageBackend: 'gcs',
        originalName: safeName,
        mimeType: mime,
        sizeBytes: params.buffer.length,
        sha256,
        category: params.category,
        entityType: params.entityType || '',
        entityId:
          params.entityId !== undefined && params.entityId !== null ? String(params.entityId) : '',
        ownerProfileId: params.ownerProfileId ?? null,
        ownerCustomerId: params.ownerCustomerId ?? null,
        uploadedBy: params.uploadedBy ?? null,
        isPrivate: params.isPrivate ?? true,
        externalBucket: bucket,
        externalObjectPath: objectPath,
      })
      .returning();

    return meta;
  }

  const contentBase64 = params.buffer.toString('base64');

  return db.transaction(async (tx) => {
    const [meta] = await tx
      .insert(storedFiles)
      .values({
        storageKey,
        storageBackend: 'postgres_blob',
        originalName: safeName,
        mimeType: mime,
        sizeBytes: params.buffer.length,
        sha256,
        category: params.category,
        entityType: params.entityType || '',
        entityId:
          params.entityId !== undefined && params.entityId !== null ? String(params.entityId) : '',
        ownerProfileId: params.ownerProfileId ?? null,
        ownerCustomerId: params.ownerCustomerId ?? null,
        uploadedBy: params.uploadedBy ?? null,
        isPrivate: params.isPrivate ?? true,
      })
      .returning();

    await tx.insert(storedFileBlobs).values({
      fileId: meta.id,
      contentBase64,
    });

    return meta;
  });
}

export async function readPrivateFile(fileId: number): Promise<{
  meta: typeof storedFiles.$inferSelect;
  buffer: Buffer;
} | null> {
  const [meta] = await db.select().from(storedFiles).where(eq(storedFiles.id, fileId)).limit(1);
  if (!meta) return null;

  if (meta.storageBackend === 'gcs') {
    const bucket = meta.externalBucket || (process.env.PRIVATE_STORAGE_BUCKET || '').trim();
    const objectPath = meta.externalObjectPath || `private/${meta.storageKey}`;
    if (!bucket || !objectPath) return null;
    const buffer = await downloadBufferFromGcs({ bucket, objectPath });
    if (!buffer) return null;
    return { meta, buffer };
  }

  if (meta.storageBackend === 'postgres_blob') {
    const [blob] = await db
      .select()
      .from(storedFileBlobs)
      .where(eq(storedFileBlobs.fileId, meta.id))
      .limit(1);
    if (!blob) return null;
    return { meta, buffer: Buffer.from(blob.contentBase64, 'base64') };
  }

  return null;
}

export function canUserAccessStoredFile(params: {
  meta: Pick<typeof storedFiles.$inferSelect, 'isPrivate' | 'ownerProfileId' | 'uploadedBy'>;
  requesterProfileId?: number | null;
  requesterRole?: string | null;
}): boolean {
  if (!params.meta.isPrivate) return true;
  if (!params.requesterProfileId) return false;
  if (hasPermission(params.requesterRole, 'files.read_any')) return true;
  if (params.meta.ownerProfileId && params.meta.ownerProfileId === params.requesterProfileId) {
    return true;
  }
  if (params.meta.uploadedBy && params.meta.uploadedBy === params.requesterProfileId) {
    return true;
  }
  return false;
}

export interface SignedFileTokenPayload {
  fileId: number;
  requesterId: number;
  disposition: 'inline' | 'attachment';
  exp: number;
}

export function signStoredFileToken(
  payload: Omit<SignedFileTokenPayload, 'exp'>,
  ttlSeconds = 180
): string {
  const full: SignedFileTokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + Math.min(900, Math.max(30, ttlSeconds)),
  };
  const encoded = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getFileSigningSecret())
    .update(`sf:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyStoredFileToken(token: string): SignedFileTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expected = crypto
    .createHmac('sha256', getFileSigningSecret())
    .update(`sf:${encoded}`)
    .digest('base64url');

  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SignedFileTokenPayload;
    if (
      typeof parsed.fileId !== 'number' ||
      !Number.isInteger(parsed.fileId) ||
      typeof parsed.requesterId !== 'number' ||
      (parsed.disposition !== 'inline' && parsed.disposition !== 'attachment') ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}
