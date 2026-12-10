import type { Lang } from '../types/platform';

export type AuthErrorCategory =
  | 'popup'
  | 'domain'
  | 'config'
  | 'provider'
  | 'network'
  | 'credential'
  | 'callback'
  | 'session'
  | 'webview'
  | 'unknown';

export interface AuthDiagnosticError {
  code: string;
  category: AuthErrorCategory;
  title: string;
  message: string;
  hint?: string;
  /** True when the user intentionally closed the popup or cancelled sign-in */
  isSilentCancel: boolean;
  /** True when automatically falling back to signInWithRedirect makes technical sense */
  shouldFallbackToRedirect: boolean;
  /** True when offering the manual redirect button on /auth is helpful */
  offerRedirectOption: boolean;
  retryable: boolean;
}

const PENDING_REDIRECT_KEY = 'ludo_auth_pending_redirect_v1';
const LAST_AUTO_REDIRECT_KEY = 'ludo_auth_last_auto_redirect_v1';
const PENDING_REDIRECT_TTL_MS = 10 * 60 * 1000; // 10 minutes
const AUTO_REDIRECT_COOLDOWN_MS = 60 * 1000; // Prevent infinite auto-redirect loops

export interface PendingRedirectRecord {
  startedAt: number;
  returnTo: string;
  source: 'auto-fallback' | 'manual-redirect';
}

/**
 * Validates that a post-login redirect target is strictly a safe relative path
 * within this application (blocks open redirects, protocol schemes, and /auth loops).
 */
export function sanitizeReturnPath(raw: string | null | undefined, fallback = '/espace'): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 256) return fallback;
  if (!trimmed.startsWith('/')) return fallback;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return fallback;
  if (/[\r\n\0]/.test(trimmed)) return fallback;
  if (/^\/(https?:|javascript:|data:)/i.test(trimmed)) return fallback;

  const basePath = (trimmed.split('#')[0] || '/').split('?')[0] || '/';
  if (basePath === '/auth' || basePath.startsWith('/__/auth')) {
    return fallback;
  }
  return trimmed;
}

export function getDefaultDashboardPath(role: string | null | undefined): string {
  if (role === 'admin') return '/admin';
  if (role === 'instructor') return '/live/enseignant';
  return '/espace';
}

export function readNextPathFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const next = params.get('next') || params.get('redirect');
    if (!next) return null;
    const safe = sanitizeReturnPath(next, '');
    return safe || null;
  } catch {
    return null;
  }
}

export function canTriggerAutoRedirectFallback(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(LAST_AUTO_REDIRECT_KEY);
    if (!raw) return true;
    const lastTs = Number(raw);
    if (!Number.isFinite(lastTs)) return true;
    return Date.now() - lastTs > AUTO_REDIRECT_COOLDOWN_MS;
  } catch {
    return false;
  }
}

export function markPendingRedirect(
  returnTo: string,
  source: 'auto-fallback' | 'manual-redirect'
): void {
  if (typeof window === 'undefined') return;
  try {
    const now = Date.now();
    const record: PendingRedirectRecord = {
      startedAt: now,
      returnTo: sanitizeReturnPath(returnTo, '/espace'),
      source,
    };
    window.sessionStorage.setItem(PENDING_REDIRECT_KEY, JSON.stringify(record));
    if (source === 'auto-fallback') {
      window.sessionStorage.setItem(LAST_AUTO_REDIRECT_KEY, String(now));
    }
  } catch {
    // sessionStorage may be unavailable in strict private browsing contexts
  }
}

export function readPendingRedirect(): PendingRedirectRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_REDIRECT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingRedirectRecord>;
    if (!parsed || typeof parsed.startedAt !== 'number') {
      window.sessionStorage.removeItem(PENDING_REDIRECT_KEY);
      return null;
    }
    if (Date.now() - parsed.startedAt > PENDING_REDIRECT_TTL_MS) {
      window.sessionStorage.removeItem(PENDING_REDIRECT_KEY);
      return null;
    }
    return {
      startedAt: parsed.startedAt,
      returnTo: sanitizeReturnPath(parsed.returnTo, '/espace'),
      source: parsed.source === 'auto-fallback' ? 'auto-fallback' : 'manual-redirect',
    };
  } catch {
    return null;
  }
}

export function clearPendingRedirect(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(PENDING_REDIRECT_KEY);
  } catch {
    // ignore
  }
}

function extractRawCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string' && code.trim()) {
      return code.trim().toLowerCase();
    }
  }
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const firebaseMatch = msg.match(/\((auth\/[a-z0-9-]+)\)/i);
  if (firebaseMatch?.[1]) return firebaseMatch[1].toLowerCase();
  if (/redirect_uri_mismatch/i.test(msg)) return 'auth/redirect-uri-mismatch';
  if (/invalid_client/i.test(msg)) return 'auth/invalid-oauth-client-id';
  if (/disallowed_useragent/i.test(msg)) return 'webview/blocked';
  if (/unauthorized[_-]domain/i.test(msg)) return 'auth/unauthorized-domain';
  return 'auth/unknown';
}

function getCurrentHostname(): string {
  if (typeof window === 'undefined') return 'ce domaine';
  return window.location.hostname || 'ce domaine';
}

export interface FirebaseRuntimeMeta {
  projectId?: string;
  authDomain?: string;
}

export function classifyFirebaseAuthError(
  err: unknown,
  lang: Lang = 'fr',
  context: 'popup' | 'redirect-start' | 'redirect-callback' = 'popup',
  meta?: FirebaseRuntimeMeta
): AuthDiagnosticError {
  const code = extractRawCode(err);
  const host = getCurrentHostname();
  const isFr = lang === 'fr';
  const activeProjectSuffix = meta?.projectId
    ? isFr
      ? ` (projet Firebase actif : ${meta.projectId})`
      : ` (active Firebase project: ${meta.projectId})`
    : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/redirect-cancelled-by-user':
      return {
        code,
        category: 'popup',
        title: isFr ? 'Connexion annulée' : 'Sign-in cancelled',
        message: isFr
          ? 'La fenêtre de connexion Google a été fermée avant la fin de l’authentification.'
          : 'The Google sign-in window was closed before completing authentication.',
        isSilentCancel: true,
        shouldFallbackToRedirect: false,
        offerRedirectOption: false,
        retryable: true,
      };

    case 'auth/cancelled-popup-request':
      return {
        code,
        category: 'popup',
        title: isFr ? 'Demande déjà en cours' : 'Request already in progress',
        message: isFr
          ? 'Une fenêtre de connexion Google précédente a été annulée car une nouvelle demande a été lancée.'
          : 'A previous Google sign-in popup was cancelled by a newer request.',
        isSilentCancel: true,
        shouldFallbackToRedirect: false,
        offerRedirectOption: false,
        retryable: true,
      };

    case 'auth/popup-blocked':
      return {
        code,
        category: 'popup',
        title: isFr ? 'Fenêtre contextuelle bloquée' : 'Popup blocked by browser',
        message: isFr
          ? 'Votre navigateur a bloqué l’ouverture de la fenêtre Google.'
          : 'Your browser blocked the Google sign-in popup window.',
        hint: isFr
          ? 'Autorisez les popups pour ce site ou utilisez la connexion par redirection ci-dessous.'
          : 'Allow popups for this site or use redirect sign-in below.',
        isSilentCancel: false,
        shouldFallbackToRedirect: context === 'popup',
        offerRedirectOption: true,
        retryable: true,
      };

    case 'auth/operation-not-supported-in-this-environment':
      return {
        code,
        category: 'popup',
        title: isFr ? 'Mode fenêtre non pris en charge' : 'Popup not supported here',
        message: isFr
          ? 'Ce navigateur ou contexte (application installée / mode privé) ne permet pas l’ouverture d’un popup Google.'
          : 'This browser or environment does not support Google sign-in popups.',
        hint: isFr
          ? 'Utilisez la connexion par redirection ci-dessous ou ouvrez le site dans Chrome, Edge ou Safari.'
          : 'Use redirect sign-in below or open the site in Chrome, Edge, or Safari.',
        isSilentCancel: false,
        shouldFallbackToRedirect: context === 'popup',
        offerRedirectOption: true,
        retryable: true,
      };

    case 'auth/unauthorized-domain':
      return {
        code,
        category: 'domain',
        title: isFr ? 'Domaine non autorisé pour Google' : 'Unauthorized OAuth domain',
        message: isFr
          ? `Le domaine « ${host} » n’est pas autorisé dans Firebase Authentication${activeProjectSuffix}.`
          : `The domain “${host}” is not authorized in Firebase Authentication${activeProjectSuffix}.`,
        hint: isFr
          ? `Ajoutez « ${host} » dans Firebase Console → Authentication → Settings → Authorized domains du projet ${meta?.projectId || 'actif'}, ou configurez toutes les variables VITE_FIREBASE_* de votre projet de production sur Vercel.`
          : `Add “${host}” in Firebase Console → Authentication → Settings → Authorized domains for project ${meta?.projectId || 'active'}, or set all VITE_FIREBASE_* variables for your production project on Vercel.`,
        isSilentCancel: false,
        shouldFallbackToRedirect: false,
        offerRedirectOption: false,
        retryable: false,
      };

    case 'auth/operation-not-allowed':
      return {
        code,
        category: 'provider',
        title: isFr ? 'Fournisseur Google désactivé' : 'Google provider disabled',
        message: isFr
          ? `La connexion via Google n’est pas activée sur ce projet Firebase${activeProjectSuffix}.`
          : `Google sign-in is not enabled on this Firebase project${activeProjectSuffix}.`,
        hint: isFr
          ? `Activez Google dans Firebase Console → Authentication → Sign-in method${activeProjectSuffix}.`
          : `Enable Google in Firebase Console → Authentication → Sign-in method${activeProjectSuffix}.`,
        isSilentCancel: false,
        shouldFallbackToRedirect: false,
        offerRedirectOption: false,
        retryable: false,
      };

    case 'auth/network-request-failed':
      return {
        code,
        category: 'network',
        title: isFr ? 'Erreur réseau' : 'Network error',
        message: isFr
          ? 'Impossible de joindre les serveurs d’authentification Google. Vérifiez votre connexion Internet.'
          : 'Unable to reach Google authentication servers. Check your internet connection.',
        hint: isFr
          ? 'Désactivez temporairement un bloqueur de scripts ou un VPN strict, puis réessayez.'
          : 'Temporarily disable strict script blockers or VPNs and try again.',
        isSilentCancel: false,
        shouldFallbackToRedirect: false,
        offerRedirectOption: false,
        retryable: true,
      };

    case 'auth/invalid-oauth-client-id':
    case 'auth/invalid-oauth-provider':
    case 'auth/oauth-credential-already-in-use':
      return {
        code,
        category: 'config',
        title: isFr ? 'Client OAuth invalide' : 'Invalid OAuth client',
        message: isFr
          ? 'L’identifiant client OAuth Google configuré pour ce projet est invalide ou introuvable.'
          : 'The Google OAuth client configuration for this project is invalid or missing.',
        hint: isFr
          ? 'Vérifiez le client OAuth Web dans Google Cloud Console et sa liaison avec Firebase Authentication.'
          : 'Verify the Web OAuth client in Google Cloud Console and its link to Firebase Authentication.',
        isSilentCancel: false,
        shouldFallbackToRedirect: false,
        offerRedirectOption: false,
        retryable: false,
      };

    case 'auth/redirect-uri-mismatch':
      return {
        code,
        category: 'config',
        title: isFr ? 'URI de redirection OAuth non conforme' : 'OAuth redirect URI mismatch',
        message: isFr
          ? 'L’adresse de retour OAuth ne correspond pas aux URI autorisées dans Google Cloud Console.'
          : 'The OAuth callback URL does not match the authorized redirect URIs in Google Cloud Console.',
        hint: isFr
          ? `Ajoutez https://${host}/__/auth/handler (et le domaine firebaseapp.com) dans les URI de redirection autorisées du client OAuth Web.`
          : `Add https://${host}/__/auth/handler (and the firebaseapp.com domain) to the Web OAuth client authorized redirect URIs.`,
        isSilentCancel: false,
        shouldFallbackToRedirect: false,
        offerRedirectOption: false,
        retryable: false,
      };

    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid':
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
    case 'auth/app-not-authorized':
    case 'auth/configuration-not-found':
    case 'auth/project-not-found':
    case 'config/missing':
      return {
        code,
        category: 'config',
        title: isFr ? 'Configuration Firebase incomplète' : 'Firebase configuration error',
        message: isFr
          ? 'Les paramètres publics d’authentification Firebase sont manquants, invalides ou restreints pour ce domaine.'
          : 'Public Firebase authentication settings are missing, invalid, or restricted for this domain.',
        hint: isFr
          ? 'Vérifiez les restrictions HTTP de la clé API dans Google Cloud Console et les variables VITE_FIREBASE_* sur Vercel.'
          : 'Check API key HTTP referrer restrictions in Google Cloud Console and VITE_FIREBASE_* environment variables on Vercel.',
        isSilentCancel: false,
        shouldFallbackToRedirect: false,
        offerRedirectOption: false,
        retryable: false,
      };

    case 'auth/web-storage-unsupported':
    case 'auth/missing-or-invalid-nonce':
    case 'auth/missing-initial-state':
      return {
        code,
        category: 'callback',
        title: isFr ? 'Stockage navigateur bloqué' : 'Browser storage restricted',
        message: isFr
          ? 'Votre navigateur bloque les cookies ou le stockage nécessaires au retour de la connexion Google.'
          : 'Your browser blocked the cookies or storage required to complete the Google redirect.',
        hint: isFr
          ? 'Activez les cookies pour ce site ou réessayez avec la fenêtre contextuelle Google.'
          : 'Enable cookies for this site or try signing in with the Google popup instead.',
        isSilentCancel: false,
        shouldFallbackToRedirect: false,
        offerRedirectOption: false,
        retryable: true,
      };

    case 'auth/account-exists-with-different-credential':
      return {
        code,
        category: 'credential',
        title: isFr ? 'Compte existant' : 'Account already exists',
        message: isFr
          ? 'Un compte existe déjà avec cette adresse e-mail via une autre méthode de connexion.'
          : 'An account already exists with this email using a different sign-in method.',
        isSilentCancel: false,
        shouldFallbackToRedirect: false,
        offerRedirectOption: false,
        retryable: false,
      };

    case 'auth/user-disabled':
      return {
        code,
        category: 'credential',
        title: isFr ? 'Compte désactivé' : 'Account disabled',
        message: isFr
          ? 'Ce compte a été désactivé. Contactez le support LUDO_CONSULTING.'
          : 'This account has been disabled. Please contact LUDO_CONSULTING support.',
        isSilentCancel: false,
        shouldFallbackToRedirect: false,
        offerRedirectOption: false,
        retryable: false,
      };

    case 'auth/too-many-requests':
      return {
        code,
        category: 'network',
        title: isFr ? 'Trop de tentatives' : 'Too many attempts',
        message: isFr
          ? 'Trop de tentatives de connexion rapprochées ont été détectées. Patientez quelques instants avant de réessayer.'
          : 'Too many sign-in attempts detected. Please wait a moment before trying again.',
        isSilentCancel: false,
        shouldFallbackToRedirect: false,
        offerRedirectOption: false,
        retryable: true,
      };

    case 'auth/redirect-operation-pending':
      return {
        code,
        category: 'callback',
        title: isFr ? 'Redirection déjà en cours' : 'Redirect already pending',
        message: isFr
          ? 'Une authentification Google par redirection est déjà en cours de traitement.'
          : 'A Google redirect sign-in is already being processed.',
        isSilentCancel: false,
        shouldFallbackToRedirect: false,
        offerRedirectOption: false,
        retryable: true,
      };

    case 'webview/blocked':
      return {
        code: 'webview/blocked',
        category: 'webview',
        title: isFr ? 'Navigateur intégré non autorisé par Google' : 'Embedded browser blocked by Google',
        message: isFr
          ? 'Google bloque la connexion depuis les navigateurs intégrés (WhatsApp, Facebook, Instagram, TikTok, LinkedIn).'
          : 'Google blocks sign-in inside in-app browsers (WhatsApp, Facebook, Instagram, TikTok, LinkedIn).',
        hint: isFr
          ? 'Ouvrez ce lien directement dans Google Chrome, Safari ou Microsoft Edge.'
          : 'Open this link directly in Google Chrome, Safari, or Microsoft Edge.',
        isSilentCancel: false,
        shouldFallbackToRedirect: false,
        offerRedirectOption: false,
        retryable: false,
      };

    case 'auth/internal-error':
      return {
        code,
        category: context === 'redirect-callback' ? 'callback' : 'unknown',
        title: isFr ? 'Erreur interne d’authentification' : 'Authentication internal error',
        message: isFr
          ? 'Le service d’authentification Google a renvoyé une erreur interne.'
          : 'The Google authentication service returned an internal error.',
        hint: isFr
          ? 'Vérifiez que le domaine est autorisé dans Firebase et que la connexion Internet est stable, puis réessayez.'
          : 'Ensure the domain is authorized in Firebase and your connection is stable, then try again.',
        isSilentCancel: false,
        shouldFallbackToRedirect: false,
        offerRedirectOption: context === 'popup',
        retryable: true,
      };

    default:
      return {
        code,
        category: context === 'redirect-callback' ? 'callback' : 'unknown',
        title:
          context === 'redirect-callback'
            ? isFr
              ? 'Erreur au retour de Google'
              : 'Google callback error'
            : isFr
              ? 'Échec de la connexion Google'
              : 'Google sign-in failed',
        message:
          context === 'redirect-callback'
            ? isFr
              ? 'La réponse de retour Google n’a pas pu être validée. Réessayez de vous connecter.'
              : 'The Google sign-in callback could not be validated. Please try signing in again.'
            : isFr
              ? 'Impossible de finaliser la connexion Google pour le moment.'
              : 'Unable to complete Google sign-in right now.',
        hint: isFr
          ? 'Vous pouvez réessayer ou utiliser la connexion par redirection si la fenêtre ne s’ouvre pas.'
          : 'You can try again or use redirect sign-in if the popup fails to open.',
        isSilentCancel: false,
        shouldFallbackToRedirect: false,
        offerRedirectOption: context === 'popup',
        retryable: true,
      };
  }
}

export function buildEmptyRedirectResultError(lang: Lang = 'fr'): AuthDiagnosticError {
  const isFr = lang === 'fr';
  return {
    code: 'callback/empty-redirect-result',
    category: 'callback',
    title: isFr ? 'Session non récupérée après redirection' : 'Session not restored after redirect',
    message: isFr
      ? 'Le retour depuis Google n’a pas permis de récupérer la session (souvent dû au blocage des cookies tiers par le navigateur).'
      : 'Returning from Google did not restore the session (commonly caused by third-party cookie/storage partitioning).',
    hint: isFr
      ? 'Réessayez la connexion Google standard (fenêtre contextuelle). Sur Vercel, configurez VITE_FIREBASE_AUTH_DOMAIN avec votre domaine et autorisez /__/auth/handler dans Google Cloud.'
      : 'Retry standard popup Google sign-in. On Vercel, set VITE_FIREBASE_AUTH_DOMAIN to your domain and add /__/auth/handler in Google Cloud.',
    isSilentCancel: false,
    shouldFallbackToRedirect: false,
    offerRedirectOption: false,
    retryable: true,
  };
}

export function buildMissingConfigError(
  missingKeys: string[],
  lang: Lang = 'fr',
  opts?: { isMixedProject?: boolean; mismatchReason?: string }
): AuthDiagnosticError {
  const isFr = lang === 'fr';
  if (opts?.mismatchReason) {
    return {
      code: 'config/project-mismatch',
      category: 'config',
      title: isFr ? 'Identifiants Firebase incohérents' : 'Mismatched Firebase credentials',
      message: opts.mismatchReason,
      hint: isFr
        ? 'Ne mélangez pas les variables de deux projets Firebase différents. Renseignez toutes les variables VITE_FIREBASE_* issues du même projet sur Vercel puis redéployez.'
        : 'Do not mix variables from two different Firebase projects. Set all VITE_FIREBASE_* variables from the same project on Vercel and redeploy.',
      isSilentCancel: false,
      shouldFallbackToRedirect: false,
      offerRedirectOption: false,
      retryable: false,
    };
  }
  if (opts?.isMixedProject) {
    return {
      code: 'config/project-mismatch',
      category: 'config',
      title: isFr ? 'Configuration du projet Firebase incomplète' : 'Incomplete Firebase project override',
      message: isFr
        ? `Vous ciblez un autre projet Firebase sans fournir toutes ses variables : ${missingKeys.join(', ')}.`
        : `You are overriding the Firebase project without providing all its variables: ${missingKeys.join(', ')}.`,
      hint: isFr
        ? 'Pour éviter tout mélange entre deux projets Firebase, définissez toutes ces variables VITE_FIREBASE_* dans Vercel puis relancez un déploiement.'
        : 'To prevent mixing two Firebase projects, define all of these VITE_FIREBASE_* variables in Vercel and redeploy.',
      isSilentCancel: false,
      shouldFallbackToRedirect: false,
      offerRedirectOption: false,
      retryable: false,
    };
  }
  return {
    code: 'config/missing',
    category: 'config',
    title: isFr ? 'Configuration Firebase manquante' : 'Missing Firebase configuration',
    message: isFr
      ? `Paramètres d’authentification manquants : ${missingKeys.join(', ')}.`
      : `Missing authentication settings: ${missingKeys.join(', ')}.`,
    hint: isFr
      ? 'Renseignez firebase-applet-config.json ou les variables VITE_FIREBASE_* dans Vercel.'
      : 'Provide firebase-applet-config.json or VITE_FIREBASE_* environment variables in Vercel.',
    isSilentCancel: false,
    shouldFallbackToRedirect: false,
    offerRedirectOption: false,
    retryable: false,
  };
}

export function buildSessionSyncError(
  status: number | null,
  lang: Lang = 'fr',
  serverMessage?: string,
  serverCode?: string,
  meta?: { expectedProject?: string; tokenProject?: string }
): AuthDiagnosticError {
  const isFr = lang === 'fr';

  if (serverCode === 'FIREBASE_PROJECT_MISMATCH') {
    const projectHint =
      meta?.expectedProject || meta?.tokenProject
        ? isFr
          ? `Projet attendu côté serveur : « ${meta.expectedProject || '?'} », jeton reçu du projet : « ${meta.tokenProject || '?'} ». Alignez FIREBASE_PROJECT_ID (Render) et les variables VITE_FIREBASE_* (Vercel).`
          : `Server expects Firebase project “${meta.expectedProject || '?'}”, received token from “${meta.tokenProject || '?'}”. Align FIREBASE_PROJECT_ID (Render) and VITE_FIREBASE_* (Vercel).`
        : isFr
          ? 'Alignez FIREBASE_PROJECT_ID (Render) et les 6 variables VITE_FIREBASE_* (Vercel) sur le même projet Firebase.'
          : 'Align FIREBASE_PROJECT_ID (Render) and all 6 VITE_FIREBASE_* variables (Vercel) to the same Firebase project.';
    return {
      code: 'session/project-mismatch',
      category: 'config',
      title: isFr ? 'Projet Firebase désaligné' : 'Firebase project mismatch',
      message:
        serverMessage ||
        (isFr
          ? 'Votre session Google provient d’un autre projet Firebase que celui configuré sur le serveur API.'
          : 'Your Google session belongs to a different Firebase project than the API server.'),
      hint: projectHint,
      isSilentCancel: false,
      shouldFallbackToRedirect: false,
      offerRedirectOption: false,
      retryable: false,
    };
  }

  if (serverCode === 'DATABASE_UNAVAILABLE') {
    return {
      code: 'session/database-unavailable',
      category: 'session',
      title: isFr ? 'Base de données en cours de réveil' : 'Database waking up',
      message:
        serverMessage ||
        (isFr
          ? 'Votre compte Google est bien authentifié, mais la base de données PostgreSQL est momentanément indisponible.'
          : 'Your Google account is signed in, but the PostgreSQL database is temporarily unavailable.'),
      hint: isFr
        ? 'Patientez quelques secondes puis cliquez sur « Réessayer la synchronisation ».'
        : 'Wait a few seconds and click “Retry profile sync”.',
      isSilentCancel: false,
      shouldFallbackToRedirect: false,
      offerRedirectOption: false,
      retryable: true,
    };
  }

  if (serverCode === 'AUTH_CERT_FETCH_ERROR') {
    return {
      code: 'session/auth-service-unavailable',
      category: 'session',
      title: isFr ? 'Vérification temporairement indisponible' : 'Verification temporarily unavailable',
      message:
        serverMessage ||
        (isFr
          ? 'Le serveur n’a pas pu joindre les certificats publics Google pour vérifier votre session.'
          : 'The server could not reach Google public certificates to verify your session.'),
      hint: isFr
        ? 'Cliquez sur « Réessayer la synchronisation » dans un instant.'
        : 'Click “Retry profile sync” in a moment.',
      isSilentCancel: false,
      shouldFallbackToRedirect: false,
      offerRedirectOption: false,
      retryable: true,
    };
  }

  if (status === 404 || status === 502 || status === 503 || status === 504) {
    return {
      code: 'session/backend-unavailable',
      category: 'session',
      title: isFr ? 'Serveur API inaccessible' : 'Backend API unavailable',
      message: isFr
        ? `Votre compte Google est bien authentifié, mais le serveur API (/api/me) a répondu HTTP ${status}. Impossible de charger votre profil.`
        : `Your Google account is signed in, but the backend API (/api/me) returned HTTP ${status}. Profile could not be loaded.`,
      hint: isFr
        ? 'Déployez le serveur Express (Render / Cloud Run) et configurez VITE_API_BASE_URL (et ALLOWED_ORIGINS côté serveur) sur Vercel.'
        : 'Deploy the Express backend and configure VITE_API_BASE_URL (plus server ALLOWED_ORIGINS) on Vercel.',
      isSilentCancel: false,
      shouldFallbackToRedirect: false,
      offerRedirectOption: false,
      retryable: true,
    };
  }

  if (status === 401 || status === 403) {
    return {
      code: 'session/token-rejected',
      category: 'session',
      title: isFr ? 'Validation de session refusée' : 'Session validation rejected',
      message:
        serverMessage ||
        (isFr
          ? 'Le serveur n’a pas pu valider votre jeton Google. Reconnectez-vous ou vérifiez la correspondance du projet Firebase.'
          : 'The server could not verify your Google token. Sign in again or verify Firebase project alignment.'),
      hint:
        serverCode === 'ACCOUNT_SUSPENDED' || serverCode === 'ACCOUNT_RESTRICTED'
          ? undefined
          : isFr
            ? 'Cliquez sur « Réessayer la synchronisation » ou déconnectez-vous puis reconnectez-vous.'
            : 'Click “Retry profile sync” or sign out and sign back in.',
      isSilentCancel: false,
      shouldFallbackToRedirect: false,
      offerRedirectOption: false,
      retryable: serverCode !== 'ACCOUNT_SUSPENDED',
    };
  }

  if (status !== null && status >= 500) {
    return {
      code: 'session/server-error',
      category: 'session',
      title: isFr ? 'Erreur serveur lors du chargement du profil' : 'Server error loading profile',
      message:
        serverMessage ||
        (isFr
          ? `Le serveur a rencontré une erreur (HTTP ${status}) lors de la synchronisation de votre profil.`
          : `The server encountered an error (HTTP ${status}) while syncing your profile.`),
      isSilentCancel: false,
      shouldFallbackToRedirect: false,
      offerRedirectOption: false,
      retryable: true,
    };
  }

  return {
    code: 'session/network-error',
    category: 'session',
    title: isFr ? 'Impossible de récupérer votre session' : 'Unable to fetch user session',
    message: isFr
      ? 'Votre authentification Google a réussi, mais la connexion au serveur de profil a échoué.'
      : 'Google authentication succeeded, but connecting to the profile server failed.',
    hint: isFr
      ? 'Vérifiez votre connexion Internet puis cliquez sur « Réessayer la synchronisation ».'
      : 'Check your internet connection and click “Retry sync”.',
    isSilentCancel: false,
    shouldFallbackToRedirect: false,
    offerRedirectOption: false,
    retryable: true,
  };
}

export function logAuthError(
  stage: string,
  rawError: unknown,
  mapped: AuthDiagnosticError
): void {
  const isDev =
    typeof import.meta !== 'undefined' &&
    Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV);

  if (isDev) {
    console.error(`[Auth:${stage}] ${mapped.code} (${mapped.category})`, {
      title: mapped.title,
      hostname: typeof window !== 'undefined' ? window.location.hostname : 'server',
      rawError,
    });
  } else if (!mapped.isSilentCancel) {
    // Production: log only the safe diagnostic code without tokens, secrets, or PII
    console.warn(`[Auth:${stage}] ${mapped.code}`);
  }
}
