import crypto from 'node:crypto';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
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
 *    Also supports direct browser-to-GCS V4 Signed URLs (for large videos up to 500 MiB)
 *    signed via IAM Credentials API `signBlob` without bundling service account keys.
 *
 * Reads automatically inspect `stored_files.storage_backend`, so older `postgres_blob`
 * records remain readable seamlessly after activating `gcs`.
 */

export type PrivateStorageBackend = 'postgres_blob' | 'gcs';

const STORED_FILE_REF_PREFIX = 'sf:';

export function formatStoredFileRef(fileId: number): string {
  return `${STORED_FILE_REF_PREFIX}${fileId}`;
}

export function parseStoredFileRef(ref: string | null | undefined): number | null {
  if (!ref || typeof ref !== 'string') return null;
  const trimmed = ref.trim();
  if (!trimmed.startsWith(STORED_FILE_REF_PREFIX)) return null;
  const n = Number(trimmed.slice(STORED_FILE_REF_PREFIX.length));
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function getPrivateStorageStatus(): {
  backend: PrivateStorageBackend;
  bucketConfigured: boolean;
  directSignedUploadReady: boolean;
} {
  const configuredBackend = (process.env.PRIVATE_STORAGE_BACKEND || 'postgres_blob')
    .trim()
    .toLowerCase();
  const bucket = (process.env.PRIVATE_STORAGE_BUCKET || '').trim();
  const signerEmail = (process.env.GCS_SIGNER_SERVICE_ACCOUNT_EMAIL || '').trim();
  const backend: PrivateStorageBackend = configuredBackend === 'gcs' ? 'gcs' : 'postgres_blob';
  return {
    backend,
    bucketConfigured: Boolean(bucket),
    directSignedUploadReady: backend === 'gcs' && Boolean(bucket) && Boolean(signerEmail || process.env.K_SERVICE),
  };
}

let cachedGcsToken: { token: string; expiresAtMs: number } | null = null;
let cachedSignerEmail: string | null = null;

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

async function resolveGcsSignerEmail(): Promise<string | null> {
  const configured = (process.env.GCS_SIGNER_SERVICE_ACCOUNT_EMAIL || '').trim();
  if (configured && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(configured)) {
    return configured;
  }
  if (cachedSignerEmail) return cachedSignerEmail;

  // On Google Cloud Run / GCE, discover the attached runtime service account email via metadata server
  if (!process.env.K_SERVICE && !process.env.GOOGLE_CLOUD_PROJECT) {
    return null;
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);
    const res = await fetch(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/email',
      {
        headers: { 'Metadata-Flavor': 'Google' },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);
    if (!res.ok) return null;
    const email = (await res.text()).trim();
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      cachedSignerEmail = email;
      return email;
    }
    return null;
  } catch {
    return null;
  }
}

export function validateGcsBucketName(bucket: string): string {
  const clean = bucket.trim();
  if (!/^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$/.test(clean)) {
    throw new Error('Nom de bucket Google Cloud Storage (PRIVATE_STORAGE_BUCKET) invalide.');
  }
  return clean;
}

function rfc3986Encode(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodeGcsCanonicalPath(objectPath: string): string {
  return objectPath
    .split('/')
    .map((segment) => rfc3986Encode(segment))
    .join('/');
}

async function signStringWithIamBlob(signerEmail: string, stringToSign: string): Promise<string> {
  const token = await getGcsAccessToken();
  const endpoint = `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(signerEmail)}:signBlob`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      payload: Buffer.from(stringToSign, 'utf8').toString('base64'),
    }),
  });
  if (!res.ok) {
    throw new Error(
      `Impossible de signer l’URL Google Cloud Storage via IAM signBlob (HTTP ${res.status}). Vérifiez le rôle roles/iam.serviceAccountTokenCreator.`
    );
  }
  const data = (await res.json()) as { signedBlob?: string };
  if (!data?.signedBlob) {
    throw new Error('Réponse IAM signBlob incomplète.');
  }
  return Buffer.from(data.signedBlob, 'base64').toString('hex');
}

/**
 * Generates a GCS XML API V4 signed URL (GOOG4-RSA-SHA256) using IAM Credentials signBlob.
 * Requires zero private keys on disk or in environment variables.
 */
export async function generateGcsV4SignedUrl(params: {
  method: 'GET' | 'PUT';
  bucket: string;
  objectPath: string;
  ttlSeconds?: number;
  contentType?: string;
  responseDisposition?: string;
}): Promise<{ url: string; expiresAt: string; ttlSeconds: number; requiredHeaders: Record<string, string> }> {
  const safeBucket = validateGcsBucketName(params.bucket);
  const signerEmail = await resolveGcsSignerEmail();
  if (!signerEmail) {
    throw new Error(
      'Compte de service signataire GCS non configuré (GCS_SIGNER_SERVICE_ACCOUNT_EMAIL).'
    );
  }

  const ttlSeconds = Math.min(900, Math.max(60, Math.floor(params.ttlSeconds ?? 600)));
  const now = new Date();
  const isoCompact = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const datestamp = isoCompact.slice(0, 8);
  const requestTimestamp = `${datestamp}T${isoCompact.slice(9, 15)}Z`;
  const credentialScope = `${datestamp}/auto/storage/goog4_request`;
  const credential = `${signerEmail}/${credentialScope}`;

  const headersToSign: Array<[string, string]> = [['host', 'storage.googleapis.com']];
  const requiredHeaders: Record<string, string> = {};
  if (params.method === 'PUT' && params.contentType) {
    const cleanCt = normalizeMime(params.contentType);
    headersToSign.push(['content-type', cleanCt]);
    requiredHeaders['Content-Type'] = cleanCt;
  }
  headersToSign.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalHeaders = headersToSign.map(([k, v]) => `${k}:${v}\n`).join('');
  const signedHeaders = headersToSign.map(([k]) => k).join(';');

  const queryParams: Array<[string, string]> = [
    ['X-Goog-Algorithm', 'GOOG4-RSA-SHA256'],
    ['X-Goog-Credential', credential],
    ['X-Goog-Date', requestTimestamp],
    ['X-Goog-Expires', String(ttlSeconds)],
    ['X-Goog-SignedHeaders', signedHeaders],
  ];
  if (params.method === 'GET' && params.responseDisposition) {
    queryParams.push(['response-content-disposition', params.responseDisposition]);
  }
  queryParams.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalQueryString = queryParams
    .map(([k, v]) => `${rfc3986Encode(k)}=${rfc3986Encode(v)}`)
    .join('&');

  const canonicalUri = `/${rfc3986Encode(safeBucket)}/${encodeGcsCanonicalPath(params.objectPath)}`;
  const canonicalRequest = [
    params.method,
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const canonicalHash = crypto.createHash('sha256').update(canonicalRequest, 'utf8').digest('hex');
  const stringToSign = ['GOOG4-RSA-SHA256', requestTimestamp, credentialScope, canonicalHash].join(
    '\n'
  );

  const signatureHex = await signStringWithIamBlob(signerEmail, stringToSign);
  const url = `https://storage.googleapis.com${canonicalUri}?${canonicalQueryString}&X-Goog-Signature=${signatureHex}`;

  return {
    url,
    expiresAt: new Date(now.getTime() + ttlSeconds * 1000).toISOString(),
    ttlSeconds,
    requiredHeaders,
  };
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

async function deleteObjectFromGcs(params: {
  bucket: string;
  objectPath: string;
}): Promise<void> {
  const safeBucket = validateGcsBucketName(params.bucket);
  const token = await getGcsAccessToken();
  const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(safeBucket)}/o/${encodeURIComponent(params.objectPath)}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`Échec de suppression dans Google Cloud Storage (HTTP ${res.status}).`);
  }
}

/**
 * Inspects a GCS object's authoritative metadata and peeks at its first 16 bytes
 * to validate magic-byte file signatures after a direct browser signed-URL upload.
 */
export async function inspectGcsObject(params: {
  bucket: string;
  objectPath: string;
}): Promise<{
  exists: boolean;
  sizeBytes: number;
  contentType: string;
  md5Hash: string;
  headerBytes: Buffer;
}> {
  const safeBucket = validateGcsBucketName(params.bucket);
  const token = await getGcsAccessToken();
  const metaUrl = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(safeBucket)}/o/${encodeURIComponent(params.objectPath)}`;
  const metaRes = await fetch(metaUrl, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (metaRes.status === 404) {
    return { exists: false, sizeBytes: 0, contentType: '', md5Hash: '', headerBytes: Buffer.alloc(0) };
  }
  if (!metaRes.ok) {
    throw new Error(`Impossible de vérifier l’objet GCS (HTTP ${metaRes.status}).`);
  }
  const meta = (await metaRes.json()) as {
    size?: string | number;
    contentType?: string;
    md5Hash?: string;
  };
  const sizeBytes = Number(meta.size || 0);
  let headerBytes = Buffer.alloc(0);
  if (sizeBytes > 0) {
    const endByte = Math.min(15, sizeBytes - 1);
    const peekRes = await fetch(`${metaUrl}?alt=media`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Range: `bytes=0-${endByte}`,
      },
    });
    if (peekRes.ok || peekRes.status === 206) {
      headerBytes = Buffer.from(await peekRes.arrayBuffer());
    }
  }
  return {
    exists: true,
    sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : 0,
    contentType: String(meta.contentType || ''),
    md5Hash: String(meta.md5Hash || ''),
    headerBytes,
  };
}

/**
 * Streams a GCS object (with HTTP Range support) without buffering large videos in RAM.
 */
export async function openGcsObjectStream(params: {
  bucket: string;
  objectPath: string;
  rangeHeader?: string;
}): Promise<{
  status: number;
  contentType: string;
  contentLength: string | null;
  contentRange: string | null;
  stream: Readable;
} | null> {
  const safeBucket = validateGcsBucketName(params.bucket);
  const token = await getGcsAccessToken();
  const downloadUrl = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(safeBucket)}/o/${encodeURIComponent(params.objectPath)}?alt=media`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (params.rangeHeader && /^bytes=\d*-\d*$/i.test(params.rangeHeader.trim())) {
    headers.Range = params.rangeHeader.trim();
  }
  const res = await fetch(downloadUrl, { method: 'GET', headers });
  if (res.status === 404) return null;
  if (res.status === 416) {
    return {
      status: 416,
      contentType: 'application/octet-stream',
      contentLength: null,
      contentRange: res.headers.get('content-range'),
      stream: Readable.from([]),
    };
  }
  if ((!res.ok && res.status !== 206) || !res.body) {
    throw new Error(`Échec de streaming Google Cloud Storage (HTTP ${res.status}).`);
  }
  return {
    status: res.status,
    contentType: res.headers.get('content-type') || 'application/octet-stream',
    contentLength: res.headers.get('content-length'),
    contentRange: res.headers.get('content-range'),
    stream: Readable.fromWeb(res.body as unknown as WebReadableStream),
  };
}

export const MAX_PRIVATE_FILE_BYTES = 8 * 1024 * 1024; // 8 MB strict cap for generic uploads
export const MAX_GCS_DIRECT_VIDEO_BYTES = 500 * 1024 * 1024; // 500 MB cap for direct GCS signed video uploads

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

export const ALLOWED_LIVE_DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/markdown',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

export const ALLOWED_LIVE_RECORDING_MIME_TYPES = new Set([
  'video/webm',
  'video/mp4',
  'video/ogg',
  'audio/ogg',
]);

export type StoredFileCategory =
  | 'payment_proof'
  | 'refund_proof'
  | 'form_attachment'
  | 'invoice_pdf'
  | 'receipt_pdf'
  | 'review_photo'
  | 'catalog_asset'
  | 'live_document'
  | 'live_recording';

function normalizeMime(raw: string): string {
  return String(raw || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
}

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
  const mime = normalizeMime(mimeType);
  switch (mime) {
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
    case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
      // ZIP local file header: PK\x03\x04
      return (
        buffer.length >= 4 &&
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        buffer[2] === 0x03 &&
        buffer[3] === 0x04
      );
    case 'text/plain':
    case 'text/markdown':
    case 'text/csv': {
      // Reject NUL bytes (binary disguised as text)
      for (let i = 0; i < Math.min(buffer.length, 4096); i++) {
        if (buffer[i] === 0x00) return false;
      }
      return true;
    }
    case 'video/webm':
      return (
        buffer.length >= 4 &&
        buffer[0] === 0x1a &&
        buffer[1] === 0x45 &&
        buffer[2] === 0xdf &&
        buffer[3] === 0xa3
      );
    case 'video/mp4':
      return buffer.length >= 8 && buffer.subarray(4, 8).toString('ascii') === 'ftyp';
    case 'video/ogg':
    case 'audio/ogg':
      return buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'OggS';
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
  /** Optional category-specific byte limit (defaults to MAX_PRIVATE_FILE_BYTES = 8 MiB). */
  maxBytes?: number;
}) {
  const mime = normalizeMime(params.mimeType);
  const allowedSet =
    params.category === 'live_document'
      ? ALLOWED_LIVE_DOCUMENT_MIME_TYPES
      : params.category === 'live_recording'
        ? ALLOWED_LIVE_RECORDING_MIME_TYPES
        : ALLOWED_PRIVATE_MIME_TYPES;

  if (!allowedSet.has(mime)) {
    throw new Error(`Type de fichier non autorisé (${mime || 'inconnu'}).`);
  }
  if (!Buffer.isBuffer(params.buffer) || params.buffer.length === 0) {
    throw new Error('Fichier vide ou illisible.');
  }
  const effectiveMaxBytes =
    typeof params.maxBytes === 'number' && params.maxBytes > 0
      ? params.maxBytes
      : MAX_PRIVATE_FILE_BYTES;
  if (params.buffer.length > effectiveMaxBytes) {
    throw new Error(
      `Fichier trop volumineux (maximum ${Math.round(effectiveMaxBytes / (1024 * 1024))} Mo).`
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

/**
 * Reserves a private GCS object key and returns a short-lived V4 signed PUT URL
 * so large videos upload directly from the browser to Google Cloud Storage
 * (bypassing the Cloud Run 32 MiB HTTP/1.1 request body cap).
 */
export async function createDirectGcsVideoUploadUrl(params: {
  originalName: string;
  mimeType: string;
  declaredSizeBytes: number;
  entityType: string;
  entityId: string | number;
  uploadedBy: number;
  ownerProfileId?: number | null;
  ttlSeconds?: number;
}): Promise<{
  storedFileId: number;
  uploadUrl: string;
  expiresAt: string;
  ttlSeconds: number;
  requiredHeaders: Record<string, string>;
  bucket: string;
  objectPath: string;
}> {
  const { backend } = getPrivateStorageStatus();
  if (backend !== 'gcs') {
    throw new Error('Le backend GCS doit être actif pour les téléversements directs signés.');
  }
  const mime = normalizeMime(params.mimeType);
  if (!ALLOWED_LIVE_RECORDING_MIME_TYPES.has(mime)) {
    throw new Error('Format vidéo non autorisé (WebM, MP4 ou OGG requis).');
  }
  if (
    !Number.isFinite(params.declaredSizeBytes) ||
    params.declaredSizeBytes <= 0 ||
    params.declaredSizeBytes > MAX_GCS_DIRECT_VIDEO_BYTES
  ) {
    throw new Error(
      `Taille vidéo invalide (maximum ${Math.round(MAX_GCS_DIRECT_VIDEO_BYTES / (1024 * 1024))} Mo).`
    );
  }

  const bucket = validateGcsBucketName(process.env.PRIVATE_STORAGE_BUCKET || '');
  const safeName = sanitizeOriginalFilename(params.originalName);
  const storageKey = `live_recording/${new Date().toISOString().slice(0, 10)}/${crypto.randomBytes(14).toString('hex')}_${safeName}`;
  const objectPath = `private/${storageKey}`;

  const signed = await generateGcsV4SignedUrl({
    method: 'PUT',
    bucket,
    objectPath,
    contentType: mime,
    ttlSeconds: params.ttlSeconds ?? 600,
  });

  const [meta] = await db
    .insert(storedFiles)
    .values({
      storageKey,
      storageBackend: 'gcs',
      originalName: safeName,
      mimeType: mime,
      sizeBytes: 0, // Updated from authoritative GCS metadata upon finalization
      sha256: 'pending_direct_upload',
      category: 'live_recording',
      entityType: params.entityType,
      entityId: String(params.entityId),
      ownerProfileId: params.ownerProfileId ?? params.uploadedBy,
      uploadedBy: params.uploadedBy,
      isPrivate: true,
      externalBucket: bucket,
      externalObjectPath: objectPath,
    })
    .returning();

  return {
    storedFileId: meta.id,
    uploadUrl: signed.url,
    expiresAt: signed.expiresAt,
    ttlSeconds: signed.ttlSeconds,
    requiredHeaders: signed.requiredHeaders,
    bucket,
    objectPath,
  };
}

export async function getStoredFileMeta(
  fileId: number
): Promise<typeof storedFiles.$inferSelect | null> {
  const [meta] = await db.select().from(storedFiles).where(eq(storedFiles.id, fileId)).limit(1);
  return meta || null;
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

/**
 * Deletes a stored private file from GCS (when applicable) and PostgreSQL (`stored_files` + cascaded blob).
 */
export async function deletePrivateFile(fileId: number): Promise<void> {
  const [meta] = await db.select().from(storedFiles).where(eq(storedFiles.id, fileId)).limit(1);
  if (!meta) return;

  if (meta.storageBackend === 'gcs') {
    const bucket = meta.externalBucket || (process.env.PRIVATE_STORAGE_BUCKET || '').trim();
    const objectPath = meta.externalObjectPath || `private/${meta.storageKey}`;
    if (bucket && objectPath) {
      await deleteObjectFromGcs({ bucket, objectPath }).catch((err) => {
        console.warn('[storage] Unable to delete GCS object during cleanup:', err instanceof Error ? err.message : err);
      });
    }
  }

  await db.delete(storedFiles).where(eq(storedFiles.id, fileId));
}

export async function tryCreateGcsSignedReadUrl(params: {
  meta: Pick<typeof storedFiles.$inferSelect, 'storageBackend' | 'externalBucket' | 'externalObjectPath' | 'storageKey' | 'originalName'>;
  ttlSeconds?: number;
  disposition?: 'inline' | 'attachment';
}): Promise<string | null> {
  if (params.meta.storageBackend !== 'gcs') return null;
  const bucket = params.meta.externalBucket || (process.env.PRIVATE_STORAGE_BUCKET || '').trim();
  const objectPath = params.meta.externalObjectPath || `private/${params.meta.storageKey}`;
  if (!bucket || !objectPath) return null;
  try {
    const safeName = sanitizeOriginalFilename(params.meta.originalName).replace(/"/g, '');
    const responseDisposition = params.disposition
      ? `${params.disposition}; filename="${safeName}"`
      : undefined;
    const signed = await generateGcsV4SignedUrl({
      method: 'GET',
      bucket,
      objectPath,
      ttlSeconds: params.ttlSeconds ?? 300,
      responseDisposition,
    });
    return signed.url;
  } catch {
    return null;
  }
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
