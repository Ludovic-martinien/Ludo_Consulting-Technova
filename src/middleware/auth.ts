import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import {
  allowedFirebaseAdminProjectIds,
  classifyAdminTokenError,
  verifyFirebaseIdToken,
} from '../lib/firebase-admin.ts';
import { getOrCreateProfile } from '../db/repository.ts';
import { db, isTransientSqlConnectionError } from '../db/index.ts';
import { auditLogs, profiles } from '../db/schema.ts';
import {
  hasAnyPermission,
  hasPermission,
  normalizeRole,
  type Permission,
  type UserRole,
} from '../lib/rbac.ts';

export type { UserRole, Permission };

export type AccountStatus = 'active' | 'suspended' | 'restricted';

export interface ProfileRecord {
  id: number;
  uid: string;
  fullName: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  role: string;
  accountStatus: string;
  lastLoginAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  profile?: ProfileRecord;
}

const LAST_LOGIN_THROTTLE_MS = 15 * 60 * 1000;
const lastLoginTouchCache = new Map<number, number>();

// Safe write endpoints allowed even when an account is in read-only `restricted` mode
const RESTRICTED_SAFE_WRITE_PATHS = new Set(['/api/notifications/read-all']);

function extractBearerToken(headerValue: string | string[] | undefined): string | null {
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (typeof raw !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(raw.trim());
  if (!match) return null;
  const token = match[1].trim();
  return token || null;
}

function touchLastLoginAsync(profileId: number) {
  const now = Date.now();
  const prev = lastLoginTouchCache.get(profileId) || 0;
  if (now - prev < LAST_LOGIN_THROTTLE_MS) return;
  lastLoginTouchCache.set(profileId, now);
  if (lastLoginTouchCache.size > 5000) {
    const oldest = lastLoginTouchCache.keys().next().value;
    if (oldest !== undefined) lastLoginTouchCache.delete(oldest);
  }
  void db
    .update(profiles)
    .set({ lastLoginAt: new Date(now) })
    .where(eq(profiles.id, profileId))
    .catch(() => {
      // Best-effort activity timestamp
    });
}

function logBlockedAccessAsync(params: {
  req: Request;
  profile: ProfileRecord;
  action: 'auth.suspended_blocked' | 'auth.restricted_blocked' | 'auth.permission_denied';
  summary: string;
  metadata?: Record<string, unknown>;
}) {
  void db
    .insert(auditLogs)
    .values({
      actorId: params.profile.id,
      actorEmail: params.profile.email,
      actorRole: params.profile.role,
      action: params.action,
      entityType: 'auth',
      entityId: String(params.profile.id),
      summary: params.summary,
      metadata: {
        method: params.req.method,
        path: params.req.path,
        ...(params.metadata || {}),
      },
      ipAddress: params.req.ip || '',
      userAgent: String(params.req.headers['user-agent'] || '').slice(0, 220),
      severity: params.action === 'auth.suspended_blocked' ? 'warning' : 'info',
    })
    .catch(() => {
      // Never block HTTP response if audit logging transiently fails
    });
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const rawAuthHeader = req.headers.authorization;
  if (typeof rawAuthHeader !== 'string' || !/^Bearer(?:\s|$)/i.test(rawAuthHeader.trim())) {
    return res.status(401).json({
      code: 'AUTH_HEADER_MISSING',
      error: 'Authentification requise. Veuillez vous connecter.',
    });
  }

  const token = extractBearerToken(rawAuthHeader);
  if (!token) {
    return res.status(401).json({
      code: 'TOKEN_MISSING',
      error: 'Jeton d’authentification manquant.',
    });
  }

  // Step 1: Verify Firebase ID Token cryptographically (isolated from DB sync)
  let decoded: DecodedIdToken;
  try {
    decoded = await verifyFirebaseIdToken(token);
  } catch (tokenError) {
    const classified = classifyAdminTokenError(tokenError, token);
    console.warn(`[auth] Token verification rejected [${classified.kind}]: ${classified.safeSummary}`);

    if (classified.kind === 'AUTH_CERT_FETCH_ERROR') {
      return res.status(503).json({
        code: 'AUTH_CERT_FETCH_ERROR',
        error:
          'Le service de vérification des certificats Google est momentanément indisponible. Réessayez dans un instant.',
      });
    }

    if (classified.kind === 'FIREBASE_PROJECT_MISMATCH') {
      return res.status(401).json({
        code: 'FIREBASE_PROJECT_MISMATCH',
        expectedProject: allowedFirebaseAdminProjectIds[0] || '',
        tokenProject: classified.tokenAudience || '',
        error:
          'Votre session provient d’un autre projet Firebase. Veuillez vous reconnecter.',
      });
    }

    if (classified.kind === 'TOKEN_EXPIRED') {
      return res.status(401).json({
        code: 'TOKEN_EXPIRED',
        error: 'Session expirée. Renouvellement ou reconnexion requise.',
      });
    }

    if (classified.kind === 'TOKEN_REVOKED') {
      return res.status(401).json({
        code: 'TOKEN_REVOKED',
        error: 'Votre session a été révoquée. Veuillez vous reconnecter.',
      });
    }

    return res.status(401).json({
      code: 'TOKEN_INVALID',
      error: 'Session expirée ou jeton invalide. Reconnectez-vous.',
    });
  }

  if (!decoded.email) {
    return res.status(401).json({
      code: 'EMAIL_MISSING',
      error: 'Compte sans adresse e-mail vérifiable.',
    });
  }

  // Step 2: Synchronize PostgreSQL profile (DB errors return 503/500, NEVER 401 invalid token)
  let profile: ProfileRecord;
  try {
    profile = await getOrCreateProfile({
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: decoded.email_verified === true,
      fullName: decoded.name || '',
      avatarUrl: decoded.picture || '',
    });
  } catch (dbError) {
    const isTransient = isTransientSqlConnectionError(dbError);
    console.error(
      `[auth] Profile synchronization failed (${isTransient ? 'DATABASE_UNAVAILABLE' : 'PROFILE_SYNC_ERROR'})`
    );
    if (isTransient) {
      return res.status(503).json({
        code: 'DATABASE_UNAVAILABLE',
        error:
          'La base de données démarre ou est momentanément indisponible. Réessayez dans quelques secondes.',
      });
    }
    return res.status(500).json({
      code: 'PROFILE_SYNC_ERROR',
      error: 'Erreur serveur lors de la synchronisation de votre profil utilisateur.',
    });
  }

  const accountStatus = (profile.accountStatus || 'active').toLowerCase();

  // 1. Suspended accounts are strictly blocked on ALL authenticated routes.
  if (accountStatus === 'suspended') {
    logBlockedAccessAsync({
      req,
      profile,
      action: 'auth.suspended_blocked',
      summary: `Accès refusé (compte suspendu) : ${profile.email} sur ${req.method} ${req.path}`,
    });
    return res.status(403).json({
      code: 'ACCOUNT_SUSPENDED',
      error:
        'Votre compte est actuellement suspendu. Veuillez contacter l’administration LUDO_CONSULTING.',
    });
  }

  // 2. Restricted accounts may read their own dashboard/history (GET/HEAD) but cannot perform
  // sensitive mutations (orders, payments, enrollments, uploads, live room writes, downloads).
  const isReadMethod = req.method === 'GET' || req.method === 'HEAD';
  const isRestrictedWrite = !isReadMethod && !RESTRICTED_SAFE_WRITE_PATHS.has(req.path);
  const isRestrictedDownload =
    req.path.startsWith('/api/downloads/') || req.path.startsWith('/api/live/rooms/');

  if (accountStatus === 'restricted' && (isRestrictedWrite || isRestrictedDownload)) {
    logBlockedAccessAsync({
      req,
      profile,
      action: 'auth.restricted_blocked',
      summary: `Action bloquée (compte restreint) : ${profile.email} sur ${req.method} ${req.path}`,
    });
    return res.status(403).json({
      code: 'ACCOUNT_RESTRICTED',
      error:
        'Votre compte est en mode restreint (lecture seule). Cette opération nécessite une levée de restriction par l’administration.',
    });
  }

  req.firebaseUser = decoded;
  req.profile = profile;
  touchLastLoginAsync(profile.id);
  return next();
};

export const optionalAuth = async (req: AuthRequest, _res: Response, next: NextFunction) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) return next();

  try {
    const decoded = await verifyFirebaseIdToken(token);
    if (decoded.email) {
      const profile = await getOrCreateProfile({
        uid: decoded.uid,
        email: decoded.email,
        emailVerified: decoded.email_verified === true,
        fullName: decoded.name || '',
        avatarUrl: decoded.picture || '',
      });
      // Suspended accounts are never treated as authenticated on optional routes.
      if ((profile.accountStatus || 'active').toLowerCase() !== 'suspended') {
        req.firebaseUser = decoded;
        req.profile = profile;
      }
    }
  } catch {
    // Proceed as anonymous visitor on optional routes
  }
  return next();
};

export const requireActiveAccount = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.profile) {
    return res.status(401).json({ error: 'Authentification requise.' });
  }
  const status = (req.profile.accountStatus || 'active').toLowerCase();
  if (status === 'suspended') {
    return res.status(403).json({
      code: 'ACCOUNT_SUSPENDED',
      error: 'Votre compte est suspendu.',
    });
  }
  if (status === 'restricted') {
    return res.status(403).json({
      code: 'ACCOUNT_RESTRICTED',
      error: 'Votre compte est restreint et ne peut pas exécuter cette opération sensible.',
    });
  }
  return next();
};

export const requireRole = (allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.profile) {
      return res.status(401).json({ error: 'Authentification requise.' });
    }
    const role = normalizeRole(req.profile.role);
    // Primary admin always retains access to role-protected routes where admin is included.
    if (!allowedRoles.includes(role)) {
      logBlockedAccessAsync({
        req,
        profile: req.profile,
        action: 'auth.permission_denied',
        summary: `Rôle insuffisant (${role}) sur ${req.method} ${req.path}`,
        metadata: { requiredRoles: allowedRoles },
      });
      return res.status(403).json({
        error: 'Accès refusé : vous ne disposez pas des permissions nécessaires pour cette action.',
      });
    }
    return next();
  };
};

export const requirePermission = (permission: Permission) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.profile) {
      return res.status(401).json({ error: 'Authentification requise.' });
    }
    if (!hasPermission(req.profile.role, permission)) {
      logBlockedAccessAsync({
        req,
        profile: req.profile,
        action: 'auth.permission_denied',
        summary: `Permission refusée (${permission}) pour ${req.profile.role} sur ${req.method} ${req.path}`,
        metadata: { requiredPermission: permission },
      });
      return res.status(403).json({
        error: 'Accès refusé : permission serveur insuffisante pour cette opération.',
      });
    }
    return next();
  };
};

export const requireAnyPermission = (permissions: readonly Permission[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.profile) {
      return res.status(401).json({ error: 'Authentification requise.' });
    }
    if (!hasAnyPermission(req.profile.role, permissions)) {
      logBlockedAccessAsync({
        req,
        profile: req.profile,
        action: 'auth.permission_denied',
        summary: `Permissions refusées (${permissions.join('|')}) pour ${req.profile.role} sur ${req.method} ${req.path}`,
        metadata: { requiredAnyPermissions: permissions },
      });
      return res.status(403).json({
        error: 'Accès refusé : permissions serveur insuffisantes pour cette opération.',
      });
    }
    return next();
  };
};
