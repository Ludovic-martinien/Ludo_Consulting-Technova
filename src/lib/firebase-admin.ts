import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const resolvedProjectId =
  (typeof process.env.FIREBASE_PROJECT_ID === 'string' && process.env.FIREBASE_PROJECT_ID.trim()) ||
  firebaseConfig.projectId;

if (!getApps().length) {
  initializeApp({
    projectId: resolvedProjectId,
  });
}

export const adminAuth = getAuth();
export const activeFirebaseAdminProjectId = resolvedProjectId;
