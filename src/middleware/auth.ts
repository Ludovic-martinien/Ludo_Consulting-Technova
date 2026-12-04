import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateProfile } from '../db/repository.ts';

export type UserRole = 'admin' | 'instructor' | 'student' | 'customer';

export interface ProfileRecord {
  id: number;
  uid: string;
  fullName: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  role: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  profile?: ProfileRecord;
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentification requise. Veuillez vous connecter.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Jeton d’authentification manquant.' });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email) {
      return res.status(401).json({ error: 'Compte sans adresse e-mail vérifiable.' });
    }
    const profile = await getOrCreateProfile({
      uid: decoded.uid,
      email: decoded.email,
      fullName: decoded.name || '',
      avatarUrl: decoded.picture || '',
    });
    req.firebaseUser = decoded;
    req.profile = profile;
    return next();
  } catch (error) {
    console.error('Auth verification failed:', error);
    return res.status(401).json({ error: 'Session expirée ou jeton invalide. Reconnectez-vous.' });
  }
};

export const optionalAuth = async (req: AuthRequest, _res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return next();

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (decoded.email) {
      req.firebaseUser = decoded;
      req.profile = await getOrCreateProfile({
        uid: decoded.uid,
        email: decoded.email,
        fullName: decoded.name || '',
        avatarUrl: decoded.picture || '',
      });
    }
  } catch {
    // Proceed as anonymous visitor on optional routes
  }
  return next();
};

export const requireRole = (allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.profile) {
      return res.status(401).json({ error: 'Authentification requise.' });
    }
    if (!allowedRoles.includes(req.profile.role as UserRole)) {
      return res.status(403).json({
        error: 'Accès refusé : vous ne disposez pas des permissions nécessaires pour cette action.',
      });
    }
    return next();
  };
};
