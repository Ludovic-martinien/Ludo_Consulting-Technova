import { getApp, getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
} from 'firebase/auth';
import bundledConfig from '../../firebase-applet-config.json';

function pickEnv(envValue: string | undefined, fallback: string | undefined): string {
  const trimmed = typeof envValue === 'string' ? envValue.trim() : '';
  if (trimmed) return trimmed;
  return typeof fallback === 'string' ? fallback.trim() : '';
}

function normalizeAuthDomain(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
}

function resolveApiBaseUrl(): string {
  const raw =
    typeof import.meta.env.VITE_API_BASE_URL === 'string'
      ? import.meta.env.VITE_API_BASE_URL.trim()
      : '';
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

const resolvedConfig: FirebaseOptions = {
  apiKey: pickEnv(import.meta.env.VITE_FIREBASE_API_KEY, bundledConfig.apiKey),
  authDomain: normalizeAuthDomain(
    pickEnv(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN, bundledConfig.authDomain)
  ),
  projectId: pickEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID, bundledConfig.projectId),
  storageBucket: pickEnv(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET, bundledConfig.storageBucket),
  messagingSenderId: pickEnv(
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    bundledConfig.messagingSenderId
  ),
  appId: pickEnv(import.meta.env.VITE_FIREBASE_APP_ID, bundledConfig.appId),
  measurementId: pickEnv(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID, bundledConfig.measurementId),
};

const REQUIRED_KEYS: Array<keyof FirebaseOptions> = ['apiKey', 'authDomain', 'projectId', 'appId'];
const missingKeys = REQUIRED_KEYS.filter((k) => !resolvedConfig[k]);

export const firebaseConfigStatus = {
  isValid: missingKeys.length === 0,
  missingKeys,
  authDomain: resolvedConfig.authDomain || '',
  projectId: resolvedConfig.projectId || '',
  defaultFirebaseAuthDomain: bundledConfig.authDomain || '',
  isUsingSameOriginAuthProxy:
    typeof window !== 'undefined' &&
    Boolean(resolvedConfig.authDomain) &&
    resolvedConfig.authDomain === window.location.hostname,
};

export const API_BASE_URL = resolveApiBaseUrl();

export function resolveApiUrl(url: string): string {
  if (!API_BASE_URL) return url;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/api/')) return `${API_BASE_URL}${url}`;
  return url;
}

const app = getApps().length > 0 ? getApp() : initializeApp(resolvedConfig);

export const auth = getAuth(app);
auth.useDeviceLanguage();

// Initialize session persistence once at startup (NEVER inside the click handler,
// so signInWithPopup executes synchronously within the user's click gesture).
if (typeof window !== 'undefined') {
  void setPersistence(auth, browserLocalPersistence).catch(() => {
    void setPersistence(auth, browserSessionPersistence).catch(() => {
      // Fall back to in-memory persistence if browser blocks all web storage
    });
  });
}

export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.addScope('profile');
googleAuthProvider.addScope('email');
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });
