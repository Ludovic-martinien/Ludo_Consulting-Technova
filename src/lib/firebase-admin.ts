import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';

function cleanProjectId(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
    .trim();
}

const envProjectId = cleanProjectId(process.env.FIREBASE_PROJECT_ID);
const envViteProjectId = cleanProjectId(process.env.VITE_FIREBASE_PROJECT_ID);
const bundledProjectId = cleanProjectId(firebaseConfig.projectId);

const extraAllowedProjectIds = (process.env.FIREBASE_ALLOWED_PROJECT_IDS || '')
  .split(',')
  .map((item) => cleanProjectId(item))
  .filter(Boolean);

const primaryProjectId = envProjectId || envViteProjectId || bundledProjectId;

const isApiOnlyRuntime = (process.env.API_ONLY_MODE || '').trim().toLowerCase() === 'true';
const isStrictProductionApiOnly = isApiOnlyRuntime && Boolean(envProjectId);

if (isApiOnlyRuntime && !envProjectId) {
  console.warn(
    '[auth] API_ONLY_MODE=true but FIREBASE_PROJECT_ID is unset; falling back to bundled project configuration.'
  );
}

// Strictly allowlist only projects explicitly owned by this application:
// - On Render / Cloud Run production (API_ONLY_MODE=true + explicit FIREBASE_PROJECT_ID):
//   ONLY trust primaryProjectId (plus any explicit server-only FIREBASE_ALLOWED_PROJECT_IDS),
//   so legacy preview project tokens (firebase-applet-config.json) are rejected.
// - In local / AI Studio preview mode: also allow the bundled applet project so preview sign-in works
//   without weakening production verification.
const allowedProjectIds = Array.from(
  new Set(
    (isStrictProductionApiOnly
      ? [primaryProjectId, ...extraAllowedProjectIds]
      : [primaryProjectId, envViteProjectId, bundledProjectId, ...extraAllowedProjectIds]
    ).filter(Boolean)
  )
);

const authByProject = new Map<string, Auth>();

function getOrCreateAuthForProject(projectId: string, isPrimary: boolean): Auth {
  const existing = authByProject.get(projectId);
  if (existing) return existing;

  const appName = isPrimary ? '[DEFAULT]' : `ludo-auth-${projectId}`;
  let app: App | undefined = getApps().find((candidate) => candidate.name === appName);
  if (!app) {
    app = isPrimary
      ? initializeApp({ projectId })
      : initializeApp({ projectId }, appName);
  }
  const instance = getAuth(app);
  authByProject.set(projectId, instance);
  return instance;
}

export const adminAuth = getOrCreateAuthForProject(primaryProjectId, true);
export const activeFirebaseAdminProjectId = primaryProjectId;
export const allowedFirebaseAdminProjectIds: readonly string[] = allowedProjectIds;
export const firebaseAdminProjectSource: 'FIREBASE_PROJECT_ID' | 'VITE_FIREBASE_PROJECT_ID' | 'bundled' =
  envProjectId ? 'FIREBASE_PROJECT_ID' : envViteProjectId ? 'VITE_FIREBASE_PROJECT_ID' : 'bundled';

// Register secondary allowlisted projects lazily on startup
for (const pid of allowedProjectIds) {
  if (pid !== primaryProjectId) {
    getOrCreateAuthForProject(pid, false);
  }
}

/**
 * Extracts the unverified `aud` claim strictly to pick which allowlisted
 * Firebase Admin verifier instance to invoke. Cryptographic signature,
 * issuer, audience, and expiration checks are ALWAYS performed by `verifyIdToken`.
 */
export function peekTokenAudience(idToken: string): string {
  const parts = idToken.split('.');
  if (parts.length !== 3 || !parts[1]) return '';
  try {
    const json = Buffer.from(parts[1], 'base64url').toString('utf8');
    const payload = JSON.parse(json) as { aud?: unknown };
    return typeof payload.aud === 'string' ? payload.aud.trim() : '';
  } catch {
    return '';
  }
}

/**
 * Cryptographically verifies a Firebase ID token against the strict allowlist
 * of Firebase projects belonging to this application.
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken> {
  const aud = peekTokenAudience(idToken);
  if (aud && authByProject.has(aud)) {
    return authByProject.get(aud)!.verifyIdToken(idToken);
  }
  return adminAuth.verifyIdToken(idToken);
}

export function isAudienceMismatchError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error || '');
  return (
    /incorrect\s+"aud"\s+\(audience\)\s+claim/i.test(message) ||
    /incorrect\s+"iss"\s+\(issuer\)\s+claim/i.test(message)
  );
}

export type AdminTokenErrorKind =
  | 'FIREBASE_PROJECT_MISMATCH'
  | 'TOKEN_EXPIRED'
  | 'TOKEN_REVOKED'
  | 'AUTH_CERT_FETCH_ERROR'
  | 'TOKEN_INVALID';

export interface ClassifiedAdminTokenError {
  kind: AdminTokenErrorKind;
  firebaseCode: string;
  tokenAudience: string;
  safeSummary: string;
}

export function classifyAdminTokenError(
  error: unknown,
  idToken?: string
): ClassifiedAdminTokenError {
  const firebaseCode =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code.trim()
      : '';
  const message = error instanceof Error ? error.message : String(error || '');
  const tokenAudience = idToken ? peekTokenAudience(idToken) : '';

  if (isAudienceMismatchError(error)) {
    return {
      kind: 'FIREBASE_PROJECT_MISMATCH',
      firebaseCode,
      tokenAudience,
      safeSummary: `Project mismatch (expected=${allowedProjectIds.join(',')}, got=${tokenAudience || 'unknown'})`,
    };
  }

  if (firebaseCode === 'auth/id-token-revoked' || /has been revoked/i.test(message)) {
    return {
      kind: 'TOKEN_REVOKED',
      firebaseCode,
      tokenAudience,
      safeSummary: 'Firebase ID token revoked',
    };
  }

  if (
    firebaseCode === 'auth/id-token-expired' ||
    /has expired/i.test(message) ||
    /does not correspond to a known public key/i.test(message) ||
    /no-matching-kid/i.test(message)
  ) {
    return {
      kind: 'TOKEN_EXPIRED',
      firebaseCode,
      tokenAudience,
      safeSummary: firebaseCode || 'Firebase ID token expired or unknown kid',
    };
  }

  if (
    /error fetching (?:public keys|json web keys)/i.test(message) ||
    /\b(?:ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|UND_ERR_CONNECT_TIMEOUT)\b/i.test(
      message
    )
  ) {
    return {
      kind: 'AUTH_CERT_FETCH_ERROR',
      firebaseCode,
      tokenAudience,
      safeSummary: 'Failed to fetch Google public certificates for Firebase ID token verification',
    };
  }

  return {
    kind: 'TOKEN_INVALID',
    firebaseCode,
    tokenAudience,
    safeSummary: firebaseCode ? `Invalid Firebase ID token (${firebaseCode})` : 'Invalid Firebase ID token',
  };
}

