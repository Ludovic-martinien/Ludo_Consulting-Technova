import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PRIVATE_STORAGE_DIR } from '../security.ts';
import type { LiveRoomRole } from './types.ts';

export const LIVE_DOCS_DIR = path.resolve(PRIVATE_STORAGE_DIR, 'live_docs');
export const LIVE_RECORDINGS_DIR = path.resolve(PRIVATE_STORAGE_DIR, 'live_recordings');

const ephemeralLiveSecret = crypto.randomBytes(32).toString('hex');

function getLiveTokenSecret(): string {
  const configured = process.env.LIVE_TOKEN_SECRET?.trim() || process.env.DOWNLOAD_TOKEN_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : ephemeralLiveSecret;
}

export function ensureLiveStorageDirs(): void {
  fs.mkdirSync(LIVE_DOCS_DIR, { recursive: true });
  fs.mkdirSync(LIVE_RECORDINGS_DIR, { recursive: true });
}

export function generateLiveCode(prefix: 'ROOM' | 'LIVE' | 'INV'): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  if (prefix === 'ROOM') return `ROOM-${rand}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  return `${prefix}-${y}${m}${d}-${rand}`;
}

export interface LiveRoomTokenPayload {
  userId: number;
  email: string;
  fullName: string;
  sessionId: number;
  roomId: number;
  courseId: number;
  roomRole: LiveRoomRole;
  isAdminSupervision: boolean;
  iat: number;
  exp: number;
  jti: string;
}

export function signLiveRoomToken(
  input: Omit<LiveRoomTokenPayload, 'iat' | 'exp' | 'jti'>,
  ttlSeconds = 1800
): { token: string; expiresAt: Date } {
  const nowSec = Math.floor(Date.now() / 1000);
  const exp = nowSec + ttlSeconds;
  const payload: LiveRoomTokenPayload = {
    ...input,
    iat: nowSec,
    exp,
    jti: crypto.randomBytes(8).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getLiveTokenSecret())
    .update(encoded)
    .digest('base64url');
  return {
    token: `${encoded}.${sig}`,
    expiresAt: new Date(exp * 1000),
  };
}

export function verifyLiveRoomToken(token: string | undefined | null): LiveRoomTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expected = crypto
    .createHmac('sha256', getLiveTokenSecret())
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as LiveRoomTokenPayload;
    if (
      typeof parsed.userId !== 'number' ||
      typeof parsed.sessionId !== 'number' ||
      typeof parsed.roomId !== 'number' ||
      typeof parsed.courseId !== 'number' ||
      typeof parsed.exp !== 'number' ||
      !['admin', 'teacher', 'student', 'guest'].includes(parsed.roomRole)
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

export interface LiveAssetTokenPayload {
  userId: number;
  kind: 'document' | 'recording';
  itemId: number;
  sessionId: number;
  courseId: number;
  exp: number;
}

export function signLiveAssetToken(
  input: Omit<LiveAssetTokenPayload, 'exp'>,
  ttlSeconds = 300
): string {
  const payload: LiveAssetTokenPayload = {
    ...input,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getLiveTokenSecret())
    .update(`asset:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyLiveAssetToken(token: string | undefined | null): LiveAssetTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expected = crypto
    .createHmac('sha256', getLiveTokenSecret())
    .update(`asset:${encoded}`)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as LiveAssetTokenPayload;
    if (
      typeof parsed.userId !== 'number' ||
      typeof parsed.itemId !== 'number' ||
      typeof parsed.sessionId !== 'number' ||
      typeof parsed.courseId !== 'number' ||
      (parsed.kind !== 'document' && parsed.kind !== 'recording') ||
      parsed.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// =========================================================================
// Optional LiveKit SFU server-side token generator (HS256 JWT, zero secrets exposed)
// =========================================================================

export function isLiveKitConfigured(): boolean {
  return Boolean(
    process.env.LIVEKIT_URL?.trim() &&
      process.env.LIVEKIT_API_KEY?.trim() &&
      process.env.LIVEKIT_API_SECRET?.trim()
  );
}

export function getLiveProviderConfigSummary() {
  const livekitReady = isLiveKitConfigured();
  const customIceConfigured = Boolean(process.env.WEBRTC_ICE_SERVERS_JSON?.trim());
  return {
    activeDefaultProvider: livekitReady ? ('livekit' as const) : ('webrtc_mesh' as const),
    livekitConfigured: livekitReady,
    livekitUrlHost: livekitReady
      ? (() => {
          try {
            return new URL(process.env.LIVEKIT_URL!.trim()).host;
          } catch {
            return 'URL invalide';
          }
        })()
      : null,
    customTurnConfigured: customIceConfigured,
    liveTokenSecretConfigured: Boolean(process.env.LIVE_TOKEN_SECRET?.trim()),
    comparison: [
      {
        solution: 'WebRTC Natif (Intégré)',
        status: livekitReady ? 'Secours' : 'Actif',
        cost: 'Gratuit (serveur TURN optionnel)',
        quality: 'HD 720p/1080p adaptatif',
        capacity: '2 à 12 participants fluides (Mesh P2P)',
        stability: 'Très bonne en petit groupe',
        security: 'Chiffrement DTLS-SRTP natif + jeton serveur',
        mobile: 'iOS Safari / Android Chrome natif',
        recording: 'MediaRecorder navigateur → stockage privé sécurisé',
      },
      {
        solution: 'LiveKit SFU (Recommandé à grande échelle)',
        status: livekitReady ? 'Actif' : 'Prêt (variables env)',
        cost: 'Open-source auto-hébergeable ou Cloud (à partir de 0$/mois tier gratuit)',
        quality: 'Full HD Simulcast + SVC adaptatif',
        capacity: '50 à 500+ participants par salle',
        stability: 'Excellente (architecture SFU résiliente)',
        security: 'JWT HS256 court terme + RBAC serveur + webhooks signés',
        mobile: 'Excellent (faible bande passante Afrique/mobile)',
        recording: 'Egress serveur MP4/WebM + stockage privé',
      },
      {
        solution: 'Jitsi Meet',
        status: 'Non retenu',
        cost: 'Auto-hébergement complexe / JaaS payant',
        quality: 'Bonne',
        capacity: '30 à 100 participants',
        stability: 'Moyenne sur connexions mobiles faibles',
        security: 'Contrôle UX/marque plus rigide via iframe',
        mobile: 'Invite souvent à installer une app tierce',
        recording: 'Requiert Jibri dédié',
      },
      {
        solution: 'Daily.co',
        status: 'Alternative SaaS',
        cost: 'Facturation à la minute participant',
        quality: 'Très bonne',
        capacity: '100+ participants',
        stability: 'Très bonne',
        security: 'Propriétaire cloud US/EU',
        mobile: 'Bonne',
        recording: 'Cloud payant à la minute',
      },
    ],
  };
}

export function generateLiveKitAccessToken(params: {
  roomName: string;
  identity: string;
  name: string;
  roomRole: LiveRoomRole;
  ttlSeconds?: number;
}): { url: string; token: string; roomName: string } | null {
  const url = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!url || !apiKey || !apiSecret) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const ttl = params.ttlSeconds ?? 1800;
  const isMod = params.roomRole === 'admin' || params.roomRole === 'teacher';

  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' }), 'utf8').toString('base64url');
  const claims = Buffer.from(
    JSON.stringify({
      iss: apiKey,
      sub: params.identity,
      name: params.name,
      nbf: nowSec - 5,
      exp: nowSec + ttl,
      metadata: JSON.stringify({ roomRole: params.roomRole }),
      video: {
        roomJoin: true,
        room: params.roomName,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
        roomAdmin: isMod,
        roomRecord: isMod,
      },
    }),
    'utf8'
  ).toString('base64url');

  const signature = crypto
    .createHmac('sha256', apiSecret)
    .update(`${header}.${claims}`)
    .digest('base64url');

  return {
    url,
    token: `${header}.${claims}.${signature}`,
    roomName: params.roomName,
  };
}

export function verifyLiveKitWebhookAuth(rawBody: string, authHeader: string | undefined): boolean {
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  if (!apiSecret || !apiKey || !authHeader) return false;
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [header, claims, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', apiSecret)
    .update(`${header}.${claims}`)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(claims, 'base64url').toString('utf8')) as {
      iss?: string;
      exp?: number;
      sha256?: string;
    };
    if (parsed.iss !== apiKey) return false;
    if (typeof parsed.exp === 'number' && parsed.exp < Math.floor(Date.now() / 1000)) return false;
    if (parsed.sha256) {
      const bodyHash = crypto.createHash('sha256').update(rawBody, 'utf8').digest('base64');
      const ha = Buffer.from(parsed.sha256, 'utf8');
      const hb = Buffer.from(bodyHash, 'utf8');
      if (ha.length !== hb.length || !crypto.timingSafeEqual(ha, hb)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function getWebRtcIceServers(): Array<{
  urls: string | string[];
  username?: string;
  credential?: string;
}> {
  const raw = process.env.WEBRTC_ICE_SERVERS_JSON?.trim();
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter(
          (entry) => entry && (typeof entry.urls === 'string' || Array.isArray(entry.urls))
        );
      }
    } catch {
      // Fallback to default STUN below
    }
  }
  return [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
}

// =========================================================================
// Confined private storage helpers + Magic-byte validation
// =========================================================================

export function resolveLiveDocPath(storageFileName: string): string | null {
  if (!storageFileName || typeof storageFileName !== 'string') return null;
  const clean = path.basename(storageFileName.trim());
  if (!clean || clean !== storageFileName.trim()) return null;
  const resolved = path.resolve(LIVE_DOCS_DIR, clean);
  if (!resolved.startsWith(LIVE_DOCS_DIR + path.sep)) return null;
  return resolved;
}

export function resolveLiveRecordingPath(storageFileName: string): string | null {
  if (!storageFileName || typeof storageFileName !== 'string') return null;
  const clean = path.basename(storageFileName.trim());
  if (!clean || clean !== storageFileName.trim()) return null;
  const resolved = path.resolve(LIVE_RECORDINGS_DIR, clean);
  if (!resolved.startsWith(LIVE_RECORDINGS_DIR + path.sep)) return null;
  return resolved;
}

export const MAX_LIVE_DOC_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_LIVE_RECORDING_BYTES = 25 * 1024 * 1024; // 25 MB

export function detectSafeDocumentFormat(
  buf: Buffer,
  declaredMime: string,
  originalName: string
): { mime: string; ext: string } | null {
  if (buf.length === 0 || buf.length > MAX_LIVE_DOC_BYTES) return null;

  // PDF: %PDF-
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { mime: 'application/pdf', ext: 'pdf' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // JPEG: FF D8 FF
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // DOCX / PPTX / XLSX (ZIP PK\x03\x04)
  if (
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    buf[2] === 0x03 &&
    buf[3] === 0x04
  ) {
    const lower = originalName.toLowerCase();
    if (lower.endsWith('.pptx')) {
      return {
        mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        ext: 'pptx',
      };
    }
    if (lower.endsWith('.docx')) {
      return {
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ext: 'docx',
      };
    }
    if (lower.endsWith('.xlsx')) {
      return {
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ext: 'xlsx',
      };
    }
  }
  // Plain text / Markdown (reject NUL bytes / HTML/script disguises)
  const lowerName = originalName.toLowerCase();
  if (
    (declaredMime === 'text/plain' ||
      declaredMime === 'text/markdown' ||
      lowerName.endsWith('.txt') ||
      lowerName.endsWith('.md')) &&
    !buf.includes(0x00)
  ) {
    return { mime: 'text/plain; charset=utf-8', ext: lowerName.endsWith('.md') ? 'md' : 'txt' };
  }
  return null;
}

export function detectSafeRecordingFormat(
  buf: Buffer,
  declaredMime: string
): { mime: string; ext: string } | null {
  if (buf.length < 12 || buf.length > MAX_LIVE_RECORDING_BYTES) return null;
  // WebM / Matroska EBML header: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { mime: 'video/webm', ext: 'webm' };
  }
  // MP4 / M4V: 'ftyp' at byte offset 4
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { mime: 'video/mp4', ext: 'mp4' };
  }
  // Ogg: 'OggS'
  if (buf.subarray(0, 4).toString('ascii') === 'OggS') {
    return { mime: declaredMime.includes('audio') ? 'audio/ogg' : 'video/ogg', ext: 'ogv' };
  }
  return null;
}

export function sanitizeDownloadFilename(name: string, fallback: string): string {
  const clean = path
    .basename(name || fallback)
    .replace(/[^\w.\- ()]/g, '_')
    .slice(0, 120);
  return clean || fallback;
}
