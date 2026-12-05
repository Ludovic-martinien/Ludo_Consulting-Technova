import { getApp, getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
} from 'firebase/auth';
import bundledConfig from '../../firebase-applet-config.json';

function cleanEnv(envValue: string | undefined): string {
  return typeof envValue === 'string' ? envValue.trim() : '';
}

function normalizeAuthDomain(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
}

function extractProjectNumberFromAppId(appId: string): string {
  const match = /^1:(\d+):web:/i.exec(appId.trim());
  return match?.[1] || '';
}

function resolveApiBaseUrl(): string {
  const raw = cleanEnv(import.meta.env.VITE_API_BASE_URL);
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

const envApiKey = cleanEnv(import.meta.env.VITE_FIREBASE_API_KEY);
const envAuthDomain = normalizeAuthDomain(cleanEnv(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN));
const envProjectId = cleanEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID);
const envStorageBucket = cleanEnv(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET);
const envMessagingSenderId = cleanEnv(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID);
const envAppId = cleanEnv(import.meta.env.VITE_FIREBASE_APP_ID);
const envMeasurementId = cleanEnv(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID);

const bundledProjectId = cleanEnv(bundledConfig.projectId);
const bundledSenderId = cleanEnv(bundledConfig.messagingSenderId);
const envAppIdSender = extractProjectNumberFromAppId(envAppId);

// Detect whether environment variables target a DIFFERENT Firebase project than
// firebase-applet-config.json (e.g. gen-lang-client-0943139677 vs formidable-parser-t5xj8).
// Never silently mix keys across two distinct Firebase projects.
const targetsDifferentProject =
  (Boolean(envProjectId) && envProjectId !== bundledProjectId) ||
  (Boolean(envMessagingSenderId) && envMessagingSenderId !== bundledSenderId) ||
  (Boolean(envAppIdSender) && envAppIdSender !== bundledSenderId) ||
  (Boolean(envApiKey) && envApiKey !== cleanEnv(bundledConfig.apiKey));

let resolvedConfig: FirebaseOptions;
let configSource: 'env' | 'bundled' | 'bundled+authDomain-override' = 'bundled';
const missingEnvVars: string[] = [];
let mismatchReason = '';

if (targetsDifferentProject) {
  configSource = 'env';
  const effectiveProjectId = envProjectId;
  const effectiveAuthDomain =
    envAuthDomain || (effectiveProjectId ? `${effectiveProjectId}.firebaseapp.com` : '');
  const effectiveStorageBucket =
    envStorageBucket || (effectiveProjectId ? `${effectiveProjectId}.firebasestorage.app` : '');

  if (!envProjectId) missingEnvVars.push('VITE_FIREBASE_PROJECT_ID');
  if (!envApiKey) missingEnvVars.push('VITE_FIREBASE_API_KEY');
  if (!envAppId) missingEnvVars.push('VITE_FIREBASE_APP_ID');
  if (!effectiveAuthDomain) missingEnvVars.push('VITE_FIREBASE_AUTH_DOMAIN');
  if (!envMessagingSenderId) missingEnvVars.push('VITE_FIREBASE_MESSAGING_SENDER_ID');

  resolvedConfig = {
    apiKey: envApiKey,
    authDomain: effectiveAuthDomain,
    projectId: effectiveProjectId,
    storageBucket: effectiveStorageBucket,
    messagingSenderId: envMessagingSenderId,
    appId: envAppId,
    measurementId: envMeasurementId || undefined,
  };
} else {
  const effectiveAuthDomain = envAuthDomain || normalizeAuthDomain(cleanEnv(bundledConfig.authDomain));
  configSource =
    envAuthDomain && envAuthDomain !== normalizeAuthDomain(cleanEnv(bundledConfig.authDomain))
      ? 'bundled+authDomain-override'
      : 'bundled';

  resolvedConfig = {
    apiKey: envApiKey || cleanEnv(bundledConfig.apiKey),
    authDomain: effectiveAuthDomain,
    projectId: envProjectId || bundledProjectId,
    storageBucket: envStorageBucket || cleanEnv(bundledConfig.storageBucket),
    messagingSenderId: envMessagingSenderId || bundledSenderId,
    appId: envAppId || cleanEnv(bundledConfig.appId),
    measurementId: envMeasurementId || cleanEnv(bundledConfig.measurementId) || undefined,
  };

  if (!resolvedConfig.projectId) missingEnvVars.push('VITE_FIREBASE_PROJECT_ID');
  if (!resolvedConfig.apiKey) missingEnvVars.push('VITE_FIREBASE_API_KEY');
  if (!resolvedConfig.appId) missingEnvVars.push('VITE_FIREBASE_APP_ID');
  if (!resolvedConfig.authDomain) missingEnvVars.push('VITE_FIREBASE_AUTH_DOMAIN');
}

// Verify internal consistency between appId project number and messagingSenderId
const resolvedAppIdProjectNumber = extractProjectNumberFromAppId(resolvedConfig.appId || '');
const resolvedSenderId = resolvedConfig.messagingSenderId || '';
if (
  resolvedAppIdProjectNumber &&
  resolvedSenderId &&
  resolvedAppIdProjectNumber !== resolvedSenderId
) {
  mismatchReason = `VITE_FIREBASE_APP_ID (${resolvedAppIdProjectNumber}) ne correspond pas à VITE_FIREBASE_MESSAGING_SENDER_ID (${resolvedSenderId}).`;
}

// Verify authDomain doesn't point to the OTHER project's *.firebaseapp.com host
if (
  !mismatchReason &&
  resolvedConfig.projectId &&
  resolvedConfig.authDomain &&
  resolvedConfig.authDomain.endsWith('.firebaseapp.com') &&
  resolvedConfig.authDomain !== `${resolvedConfig.projectId}.firebaseapp.com`
) {
  mismatchReason = `VITE_FIREBASE_AUTH_DOMAIN (${resolvedConfig.authDomain}) ne correspond pas à VITE_FIREBASE_PROJECT_ID (${resolvedConfig.projectId}).`;
}

const isMixedProject = Boolean(mismatchReason) || (targetsDifferentProject && missingEnvVars.length > 0);

export const firebaseConfigStatus = {
  isValid: missingEnvVars.length === 0 && !mismatchReason,
  isMixedProject,
  mismatchReason,
  missingKeys: missingEnvVars,
  source: configSource,
  projectId: resolvedConfig.projectId || '',
  projectNumber: resolvedSenderId || resolvedAppIdProjectNumber || '',
  authDomain: resolvedConfig.authDomain || '',
  bundledProjectId,
  bundledProjectNumber: bundledSenderId,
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

// Safe initialization: avoid white-screen crash if a partial env override leaves keys missing.
// signInWithGoogle checks firebaseConfigStatus.isValid BEFORE attempting any OAuth call.
const initOptions: FirebaseOptions = firebaseConfigStatus.isValid
  ? resolvedConfig
  : {
      apiKey: resolvedConfig.apiKey || bundledConfig.apiKey,
      authDomain: resolvedConfig.authDomain || bundledConfig.authDomain,
      projectId: resolvedConfig.projectId || bundledConfig.projectId,
      appId: resolvedConfig.appId || bundledConfig.appId,
      messagingSenderId: resolvedConfig.messagingSenderId || bundledConfig.messagingSenderId,
      storageBucket: resolvedConfig.storageBucket || bundledConfig.storageBucket,
    };

const app = getApps().length > 0 ? getApp() : initializeApp(initOptions);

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
