import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';

function cleanProjectId(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

const envProjectId = cleanProjectId(process.env.FIREBASE_PROJECT_ID);
const envViteProjectId = cleanProjectId(process.env.VITE_FIREBASE_PROJECT_ID);
const bundledProjectId = cleanProjectId(firebaseConfig.projectId);

const extraAllowedProjectIds = (process.env.FIREBASE_ALLOWED_PROJECT_IDS || '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);

const primaryProjectId = envProjectId || envViteProjectId || bundledProjectId;

const isStrictProductionApiOnly =
  (process.env.API_ONLY_MODE || '').trim().toLowerCase() === 'true' && Boolean(envProjectId);

// Strictly allowlist only projects explicitly owned by this application:
// - On Cloud Run production (API_ONLY_MODE=true + explicit FIREBASE_PROJECT_ID):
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
function peekTokenAudience(idToken: string): string {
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
  return /incorrect\s+"aud"\s+\(audience\)\s+claim/i.test(message);
}
