import crypto from 'node:crypto';
import path from 'node:path';

export const PRIVATE_STORAGE_DIR = path.resolve(process.cwd(), 'private_storage');

const ephemeralDownloadSecret = crypto.randomBytes(32).toString('hex');

function getDownloadSecret(): string {
  const envSecret = process.env.DOWNLOAD_TOKEN_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : ephemeralDownloadSecret;
}

export interface DownloadTokenPayload {
  userId: number;
  kind: 'product' | 'resource';
  itemId: number;
  file: string;
  exp: number;
}

export function signDownloadToken(payload: Omit<DownloadTokenPayload, 'exp'>, ttlSeconds = 120): string {
  const fullPayload: DownloadTokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getDownloadSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyDownloadToken(token: string): DownloadTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getDownloadSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as DownloadTokenPayload;
    if (
      typeof parsed.userId !== 'number' ||
      (parsed.kind !== 'product' && parsed.kind !== 'resource') ||
      typeof parsed.itemId !== 'number' ||
      typeof parsed.file !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function resolvePrivateFilePath(fileName: string): string | null {
  if (!fileName || typeof fileName !== 'string') return null;
  const cleanName = path.basename(fileName.trim());
  if (!cleanName || cleanName !== fileName.trim()) {
    return null;
  }
  const resolved = path.resolve(PRIVATE_STORAGE_DIR, cleanName);
  if (!resolved.startsWith(PRIVATE_STORAGE_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

export function generateReference(prefix: 'ORD' | 'ENR' | 'DEV' | 'PAY'): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `LUDO-${prefix}-${y}${m}${d}-${rand}`;
}

export function isSafeUrl(url: string | null | undefined): boolean {
  if (!url || url.trim() === '') return true;
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function verifyWebhookSignature(rawBody: string, signatureHeader: string | undefined): boolean {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET?.trim();
  if (!secret || !signatureHeader) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const received = signatureHeader.replace(/^sha256=/i, '').trim();
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(received, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}
