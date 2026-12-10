import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { normalizeBrandDisplay, OFFICIAL_BRAND_NAME } from '../lib/siteConfig';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
  type UserCredential,
} from 'firebase/auth';
import {
  buildEmptyRedirectResultError,
  buildMissingConfigError,
  buildSessionSyncError,
  canTriggerAutoRedirectFallback,
  classifyFirebaseAuthError,
  clearPendingRedirect,
  getDefaultDashboardPath,
  logAuthError,
  markPendingRedirect,
  readNextPathFromLocation,
  readPendingRedirect,
  sanitizeReturnPath,
  type AuthDiagnosticError,
} from '../lib/authErrors';
import { detectPwaEnvironment } from '../lib/pwa/platform';
import { clearUserSensitiveCachesOnLogout } from '../lib/pwa/version';
import {
  auth,
  firebaseConfigStatus,
  googleAuthProvider,
  resolveApiUrl,
} from '../lib/firebase';
import { copy } from '../lib/i18n';
import type { CartItem, Lang, Product, Profile, SiteSettings } from '../types/platform';

export interface GoogleSignInOptions {
  mode?: 'auto' | 'popup' | 'redirect';
  returnTo?: string;
}

interface ProfileSyncResult {
  profile: Profile | null;
  error: AuthDiagnosticError | null;
}

interface ToastState {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface AppContextValue {
  path: string;
  navigate: (to: string, opts?: { replace?: boolean }) => void;
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (typeof copy)['fr'] | (typeof copy)['en'];
  firebaseUser: User | null;
  profile: Profile | null;
  authLoading: boolean;
  authBusy: boolean;
  authRedirecting: boolean;
  authError: AuthDiagnosticError | null;
  clearAuthError: () => void;
  signInWithGoogle: (options?: GoogleSignInOptions) => Promise<Profile | null>;
  retryProfileSync: () => Promise<Profile | null>;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<Profile | null>;
  apiFetch: <T = unknown>(url: string, init?: RequestInit & { requireAuth?: boolean }) => Promise<T>;
  settings: SiteSettings | null;
  refreshSettings: () => Promise<void>;
  cart: CartItem[];
  addToCart: (product: Product) => void;
  removeFromCart: (productId: number) => void;
  updateCartQty: (productId: number, qty: number) => void;
  clearCart: () => void;
  cartCount: number;
  cartTotal: number;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  toast: ToastState | null;
  showToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
  dismissToast: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const DEFAULT_SETTINGS: SiteSettings = {
  id: 1,
  key: 'main',
  brandName: OFFICIAL_BRAND_NAME,
  sloganFr: 'Innover - Développer - Réussir',
  sloganEn: 'Innovate - Develop - Succeed',
  logoUrl: '',
  heroTitleFr: 'Maîtrisez le numérique et bâtissez vos solutions avec l’IA',
  heroTitleEn: 'Master digital skills and build real solutions with AI',
  heroSubtitleFr:
    'Formation pratique en Vibe Coding et intelligence artificielle, ingénierie logicielle sur mesure et ressources numériques professionnelles pour le Gabon, l’Afrique francophone et sa diaspora.',
  heroSubtitleEn:
    'Hands-on Vibe Coding and AI training, custom software engineering, and downloadable digital business kits for Gabon, Francophone Africa, and the diaspora.',
  contactEmail: 'ludo.consulting3@gmail.com',
  contactPhone: '+241 06 65 42 35',
  whatsappNumber: '24106654235',
  address: 'Libreville, Gabon',
  cityCountry: 'Libreville, Gabon',
  linkedinUrl: '',
  facebookUrl: '',
  instagramUrl: '',
  xUrl: '',
  youtubeUrl: '',
  airtelMoneyInstructions:
    'Mode paiement manuel : coordonnées marchand Airtel Money configurables depuis l’administration.',
  moovMoneyInstructions:
    'Mode paiement manuel : coordonnées marchand Moov Money configurables depuis l’administration.',
  bankTransferInstructions:
    'Virement bancaire / carte via agrégateur en attente de contractualisation.',
  manualPaymentNoticeFr:
    'Mode paiement manuel actif : aucune commande ni inscription n’est validée automatiquement. Après votre transfert, transmettez la référence dans votre espace client.',
  manualPaymentNoticeEn:
    'Manual payment mode active: no order or enrollment is confirmed automatically. Submit your transfer reference in your client area for administrator review.',
};

function normalizePath(raw: string): string {
  const withoutHash = raw.split('#')[0] || '/';
  const [pathname] = withoutHash.split('?');
  if (!pathname || pathname === '/') return '/';
  return pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [path, setPath] = useState<string>(() => normalizePath(window.location.pathname));
  const [lang, setLangState] = useState<Lang>('fr');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authRedirecting, setAuthRedirecting] = useState<boolean>(false);
  const [authError, setAuthError] = useState<AuthDiagnosticError | null>(null);
  const [settings, setSettings] = useState<SiteSettings | null>(DEFAULT_SETTINGS);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const signInInFlightRef = useRef<boolean>(false);
  const redirectPromiseRef = useRef<Promise<UserCredential | null> | null>(null);
  const redirectHandledRef = useRef<boolean>(false);
  const profileSyncInFlightRef = useRef<{ uid: string; promise: Promise<ProfileSyncResult> } | null>(
    null
  );
  const langRef = useRef<Lang>(lang);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const showToast = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now();
    setToast({ id, message, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr && curr.id === id ? null : curr));
    }, 5000);
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    document.documentElement.lang = next;
  }, []);

  const navigate = useCallback((to: string, opts?: { replace?: boolean }) => {
    const clean = normalizePath(to);
    const hashPart = to.includes('#') ? to.split('#')[1] : '';
    const currentFull = window.location.pathname + window.location.search + window.location.hash;
    if (opts?.replace) {
      window.history.replaceState({}, '', to);
    } else if (currentFull !== to) {
      window.history.pushState({}, '', to);
    }
    setPath(clean);
    if (hashPart) {
      window.setTimeout(() => {
        const target = document.getElementById(hashPart);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    const onPopState = () => setPath(normalizePath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Update SEO document title & canonical link dynamically per route
  useEffect(() => {
    const brand = normalizeBrandDisplay(settings?.brandName);
    const titles: Record<string, string> = {
      '/': `${brand} — ${lang === 'fr' ? 'Formation IA, Solutions Digitales & Boutique' : 'AI Academy, Digital Solutions & Market'}`,
      '/a-propos': `${lang === 'fr' ? 'À propos' : 'About'} — ${brand}`,
      '/academy': `LUDO ACADEMY — ${brand}`,
      '/solutions': `LUDO TECH — ${brand}`,
      '/market': `LUDO SHOP — ${brand}`,
      '/contact': `${lang === 'fr' ? 'Contact & Assistance' : 'Contact & Support'} — ${brand}`,
      '/faq': `FAQ — ${brand}`,
      '/confidentialite': `${lang === 'fr' ? 'Politique de confidentialité' : 'Privacy Policy'} — ${brand}`,
      '/cgu': `${lang === 'fr' ? 'Conditions générales d’utilisation' : 'Terms of Use'} — ${brand}`,
      '/mentions-legales': `${lang === 'fr' ? 'Mentions légales' : 'Legal Notice'} — ${brand}`,
      '/auth': `${lang === 'fr' ? 'Connexion' : 'Sign in'} — ${brand}`,
      '/espace': `${lang === 'fr' ? 'Espace client & apprenant' : 'Client & Learner Space'} — ${brand}`,
      '/live': `LUDO LIVE CLASS — ${lang === 'fr' ? 'Mes cours en direct' : 'Live Courses'} | ${brand}`,
      '/live/enseignant': `LUDO LIVE CLASS — ${lang === 'fr' ? 'Espace enseignant' : 'Teacher Space'} | ${brand}`,
      '/commande': `${lang === 'fr' ? 'Commande & paiement' : 'Checkout & Payment'} — ${brand}`,
      '/admin': `${lang === 'fr' ? 'Administration' : 'Admin Dashboard'} — ${brand}`,
    };
    const matched =
      titles[path] ||
      (path.startsWith('/live/salle/')
        ? `Salle virtuelle — LUDO LIVE CLASS | ${brand}`
        : path.startsWith('/academy/')
          ? `Formation — LUDO ACADEMY | ${brand}`
          : path.startsWith('/market/')
            ? `Produit — LUDO SHOP | ${brand}`
            : path.startsWith('/commande/') || path.startsWith('/paiement/')
              ? `${lang === 'fr' ? 'Suivi de paiement' : 'Payment tracking'} — ${brand}`
              : `${brand}`);
    document.title = matched;

    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
    let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'canonical';
      document.head.appendChild(link);
    }
    link.href = canonicalUrl;
  }, [path, lang, settings?.brandName]);

  const getValidIdToken = useCallback(async (user: User, forceRefresh = false): Promise<string> => {
    let token = await user.getIdToken(forceRefresh);
    if (!forceRefresh && (!token || token.split('.').length !== 3)) {
      token = await user.getIdToken(true);
    }
    return token;
  }, []);

  const apiFetch = useCallback(
    async <T = unknown>(url: string, init?: RequestInit & { requireAuth?: boolean }): Promise<T> => {
      const executeFetch = async (forceRefresh: boolean) => {
        const headers = new Headers(init?.headers || {});
        if (!headers.has('Content-Type') && init?.body && typeof init.body === 'string') {
          headers.set('Content-Type', 'application/json');
        }

        const activeUser = auth.currentUser;
        if (activeUser) {
          const token = await getValidIdToken(activeUser, forceRefresh);
          headers.set('Authorization', `Bearer ${token}`);
        } else if (init?.requireAuth) {
          throw new Error(
            lang === 'fr'
              ? 'Veuillez vous connecter pour effectuer cette action.'
              : 'Please sign in to perform this action.'
          );
        }

        const res = await fetch(resolveApiUrl(url), {
          ...init,
          headers,
        });

        const contentType = res.headers.get('content-type') || '';
        const data = contentType.includes('application/json') ? await res.json() : await res.text();
        return { res, data, hasUser: Boolean(activeUser) };
      };

      let { res, data, hasUser } = await executeFetch(false);

      if (res.status === 401 && hasUser) {
        const errCode =
          typeof data === 'object' && data && 'code' in data && typeof data.code === 'string'
            ? data.code
            : '';
        if (errCode !== 'FIREBASE_PROJECT_MISMATCH' && errCode !== 'TOKEN_REVOKED') {
          ({ res, data } = await executeFetch(true));
        }
      }

      if (!res.ok) {
        const msg =
          typeof data === 'object' && data && 'error' in data && typeof data.error === 'string'
            ? data.error
            : `Erreur HTTP ${res.status}`;
        throw new Error(msg);
      }

      return data as T;
    },
    [getValidIdToken, lang]
  );

  const syncProfileDetailed = useCallback(
    async (user: User | null, opts?: { forceTokenRefresh?: boolean }): Promise<ProfileSyncResult> => {
      if (!user) {
        setProfile(null);
        return { profile: null, error: null };
      }

      const activeSync = profileSyncInFlightRef.current;
      if (activeSync && activeSync.uid === user.uid && !opts?.forceTokenRefresh) {
        return activeSync.promise;
      }

      const fetchMe = async (forceRefresh: boolean) => {
        const token = await getValidIdToken(user, forceRefresh);
        const res = await fetch(resolveApiUrl('/api/me'), {
          headers: { Authorization: `Bearer ${token}` },
        });
        return res;
      };

      const promise = (async (): Promise<ProfileSyncResult> => {
        try {
          const initialForce = Boolean(opts?.forceTokenRefresh);
          let res = await fetchMe(initialForce);

          const parseErrorPayload = async (response: Response) => {
            let serverMsg: string | undefined;
            let serverCode: string | undefined;
            let expectedProject: string | undefined;
            let tokenProject: string | undefined;
            try {
              const ct = response.headers.get('content-type') || '';
              if (ct.includes('application/json')) {
                const payload = (await response.json()) as {
                  error?: unknown;
                  code?: unknown;
                  expectedProject?: unknown;
                  tokenProject?: unknown;
                };
                if (typeof payload.error === 'string' && payload.error.trim()) {
                  serverMsg = payload.error.trim();
                }
                if (typeof payload.code === 'string' && payload.code.trim()) {
                  serverCode = payload.code.trim();
                }
                if (typeof payload.expectedProject === 'string' && payload.expectedProject.trim()) {
                  expectedProject = payload.expectedProject.trim();
                }
                if (typeof payload.tokenProject === 'string' && payload.tokenProject.trim()) {
                  tokenProject = payload.tokenProject.trim();
                }
              }
            } catch {
              // ignore non-JSON error body
            }
            return { serverMsg, serverCode, expectedProject, tokenProject };
          };

          if (!res.ok) {
            let parsed = await parseErrorPayload(res);

            // Automatic one-time forced token refresh when /api/me returns 401 (expired/rotated token),
            // unless the failure is explicitly a Firebase project mismatch or revoked session.
            if (
              res.status === 401 &&
              !initialForce &&
              parsed.serverCode !== 'FIREBASE_PROJECT_MISMATCH' &&
              parsed.serverCode !== 'TOKEN_REVOKED'
            ) {
              res = await fetchMe(true);
              if (!res.ok) {
                parsed = await parseErrorPayload(res);
              }
            }

            if (!res.ok) {
              if (
                res.status === 401 &&
                (parsed.serverCode === 'FIREBASE_PROJECT_MISMATCH' ||
                  parsed.serverCode === 'TOKEN_REVOKED')
              ) {
                void signOut(auth).catch(() => {});
              }
              const mapped = buildSessionSyncError(
                res.status,
                langRef.current,
                parsed.serverMsg,
                parsed.serverCode,
                {
                  expectedProject: parsed.expectedProject,
                  tokenProject: parsed.tokenProject,
                }
              );
              logAuthError(
                'profile-sync',
                { status: res.status, serverCode: parsed.serverCode },
                mapped
              );
              setProfile(null);
              return { profile: null, error: mapped };
            }
          }

          const data = (await res.json()) as Profile;
          setProfile(data);
          setAuthError(null);
          return { profile: data, error: null };
        } catch (err) {
          const mapped = buildSessionSyncError(null, langRef.current);
          logAuthError('profile-sync-network', err, mapped);
          setProfile(null);
          return { profile: null, error: mapped };
        } finally {
          if (profileSyncInFlightRef.current?.uid === user.uid) {
            profileSyncInFlightRef.current = null;
          }
        }
      })();

      profileSyncInFlightRef.current = { uid: user.uid, promise };
      return promise;
    },
    [getValidIdToken]
  );

  const syncProfile = useCallback(
    async (user: User | null): Promise<Profile | null> => {
      const result = await syncProfileDetailed(user);
      if (user && result.error) {
        setAuthError(result.error);
      }
      return result.profile;
    },
    [syncProfileDetailed]
  );

  useEffect(() => {
    let active = true;
    let initialAuthEventReceived = false;
    let redirectCheckDone = redirectHandledRef.current;

    const finalizeInitialLoading = () => {
      if (active && initialAuthEventReceived && redirectCheckDone) {
        setAuthLoading(false);
      }
    };

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      setFirebaseUser(user);
      if (user) {
        const res = await syncProfileDetailed(user);
        if (!active) return;
        if (res.error) {
          setAuthError(res.error);
        } else {
          setAuthError(null);
        }
      } else {
        setProfile(null);
      }
      initialAuthEventReceived = true;
      finalizeInitialLoading();
    });

    if (!redirectHandledRef.current) {
      const pending = readPendingRedirect();
      if (pending) {
        setAuthBusy(true);
      }
      if (!redirectPromiseRef.current) {
        redirectPromiseRef.current = getRedirectResult(auth);
      }

      void redirectPromiseRef.current
        .then(async (cred) => {
          if (!active || redirectHandledRef.current) return;
          redirectHandledRef.current = true;
          if (cred?.user) {
            clearPendingRedirect();
            setFirebaseUser(cred.user);
            const res = await syncProfileDetailed(cred.user);
            if (!active) return;
            if (res.profile) {
              setAuthError(null);
              const name = res.profile.fullName || cred.user.displayName || cred.user.email || '';
              showToast(
                langRef.current === 'fr' ? `Bienvenue, ${name}.` : `Welcome, ${name}.`,
                'success'
              );
              const target =
                pending?.returnTo && pending.returnTo !== '/espace'
                  ? sanitizeReturnPath(pending.returnTo, getDefaultDashboardPath(res.profile.role))
                  : getDefaultDashboardPath(res.profile.role);
              if (normalizePath(window.location.pathname) === '/auth') {
                navigate(target, { replace: true });
              }
            } else if (res.error) {
              setAuthError(res.error);
              showToast(res.error.message, 'error');
            }
          } else if (pending) {
            clearPendingRedirect();
            // Some browsers resolve onAuthStateChanged slightly before getRedirectResult returns null
            const existingUser = auth.currentUser;
            if (existingUser) {
              const res = await syncProfileDetailed(existingUser);
              if (!active) return;
              if (res.profile && normalizePath(window.location.pathname) === '/auth') {
                const target =
                  pending.returnTo && pending.returnTo !== '/espace'
                    ? sanitizeReturnPath(pending.returnTo, getDefaultDashboardPath(res.profile.role))
                    : getDefaultDashboardPath(res.profile.role);
                navigate(target, { replace: true });
              }
            } else {
              const emptyErr = buildEmptyRedirectResultError(langRef.current);
              logAuthError('redirect-callback-empty', null, emptyErr);
              setAuthError(emptyErr);
              showToast(emptyErr.message, 'error');
            }
          }
        })
        .catch((err) => {
          if (!active || redirectHandledRef.current) return;
          redirectHandledRef.current = true;
          clearPendingRedirect();
          const mapped = classifyFirebaseAuthError(err, langRef.current, 'redirect-callback', {
            projectId: firebaseConfigStatus.projectId,
            authDomain: firebaseConfigStatus.authDomain,
          });
          logAuthError('redirect-callback', err, mapped);
          if (!mapped.isSilentCancel) {
            setAuthError(mapped);
            showToast(mapped.message, 'error');
          }
        })
        .finally(() => {
          if (!active) return;
          if (pending) {
            setAuthBusy(false);
          }
          redirectCheckDone = true;
          finalizeInitialLoading();
        });
    }

    return () => {
      active = false;
      unsub();
    };
  }, [navigate, showToast, syncProfileDetailed]);

  const refreshSettings = useCallback(async () => {
    try {
      const res = await fetch(resolveApiUrl('/api/public/settings'));
      if (res.ok) {
        const data = (await res.json()) as SiteSettings;
        setSettings(data);
      }
    } catch {
      // Keep default fallback settings if offline/transient
    }
  }, []);

  useEffect(() => {
    void refreshSettings();
  }, [refreshSettings]);

  const signInWithGoogle = useCallback(
    async (options?: GoogleSignInOptions): Promise<Profile | null> => {
      if (signInInFlightRef.current) {
        return null;
      }

      const mode = options?.mode ?? 'auto';
      const currentLang = langRef.current;

      // Synchronous pre-checks BEFORE any await (preserves browser user-gesture activation!)
      if (!firebaseConfigStatus.isValid) {
        const missingErr = buildMissingConfigError(firebaseConfigStatus.missingKeys, currentLang, {
          isMixedProject: firebaseConfigStatus.isMixedProject,
          mismatchReason: firebaseConfigStatus.mismatchReason,
        });
        logAuthError('config', {
          source: firebaseConfigStatus.source,
          projectId: firebaseConfigStatus.projectId,
          missingKeys: firebaseConfigStatus.missingKeys,
          isMixedProject: firebaseConfigStatus.isMixedProject,
        }, missingErr);
        setAuthError(missingErr);
        showToast(missingErr.message, 'error');
        return null;
      }

      const envInfo = detectPwaEnvironment();
      if (envInfo.isInAppWebView) {
        const webviewErr = classifyFirebaseAuthError(
          { code: 'webview/blocked' },
          currentLang,
          'popup'
        );
        logAuthError('webview', { browser: envInfo.browserLabel }, webviewErr);
        setAuthError(webviewErr);
        showToast(webviewErr.message, 'error');
        return null;
      }

      // Compute safe post-login return path synchronously
      const nextFromUrl = readNextPathFromLocation();
      const rawReturnTo =
        options?.returnTo ||
        nextFromUrl ||
        (normalizePath(window.location.pathname) !== '/auth'
          ? window.location.pathname + window.location.search
          : '/espace');
      const safeReturnTo = sanitizeReturnPath(rawReturnTo, '/espace');

      // Guard against creating a duplicate session when already authenticated
      if (auth.currentUser && profile) {
        setAuthError(null);
        return profile;
      }

      signInInFlightRef.current = true;
      setAuthBusy(true);
      setAuthError(null);

      try {
        // Explicit redirect mode requested by user
        if (mode === 'redirect') {
          setAuthRedirecting(true);
          markPendingRedirect(safeReturnTo, 'manual-redirect');
          await signInWithRedirect(auth, googleAuthProvider);
          return null;
        }

        // Default: trigger signInWithPopup as the VERY FIRST await inside the click gesture
        const cred = await signInWithPopup(auth, googleAuthProvider);
        setFirebaseUser(cred.user);
        const res = await syncProfileDetailed(cred.user);

        if (!res.profile) {
          if (res.error) {
            setAuthError(res.error);
            showToast(res.error.message, 'error');
          }
          return null;
        }

        setAuthError(null);
        const displayName =
          res.profile.fullName || cred.user.displayName || cred.user.email || '';
        showToast(
          currentLang === 'fr' ? `Bienvenue, ${displayName}.` : `Welcome, ${displayName}.`,
          'success'
        );
        return res.profile;
      } catch (err) {
        const stage = mode === 'redirect' ? 'redirect-start' : 'popup';
        const runtimeMeta = {
          projectId: firebaseConfigStatus.projectId,
          authDomain: firebaseConfigStatus.authDomain,
        };
        const mapped = classifyFirebaseAuthError(err, currentLang, stage, runtimeMeta);
        logAuthError(stage, err, mapped);

        // Automatic fallback to signInWithRedirect ONLY when popup is genuinely blocked/unsupported
        // and the loop-protection cooldown allows it (never on unauthorized-domain or config errors).
        if (
          mode === 'auto' &&
          mapped.shouldFallbackToRedirect &&
          canTriggerAutoRedirectFallback()
        ) {
          try {
            setAuthRedirecting(true);
            showToast(
              currentLang === 'fr'
                ? 'Fenêtre contextuelle bloquée : redirection vers Google en cours…'
                : 'Popup blocked: redirecting to Google sign-in…',
              'info'
            );
            markPendingRedirect(safeReturnTo, 'auto-fallback');
            await signInWithRedirect(auth, googleAuthProvider);
            return null;
          } catch (redirectErr) {
            clearPendingRedirect();
            setAuthRedirecting(false);
            const redirectMapped = classifyFirebaseAuthError(
              redirectErr,
              currentLang,
              'redirect-start',
              runtimeMeta
            );
            logAuthError('redirect-fallback-start', redirectErr, redirectMapped);
            setAuthError(redirectMapped);
            showToast(redirectMapped.message, 'error');
            return null;
          }
        }

        if (mode === 'redirect') {
          clearPendingRedirect();
          setAuthRedirecting(false);
        }

        if (!mapped.isSilentCancel) {
          setAuthError(mapped);
          showToast(mapped.message, 'error');
        }
        return null;
      } finally {
        signInInFlightRef.current = false;
        setAuthBusy(false);
      }
    },
    [profile, showToast, syncProfileDetailed]
  );

  const retryProfileSync = useCallback(async (): Promise<Profile | null> => {
    const currentUser = auth.currentUser;
    if (!currentUser) return null;
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await syncProfileDetailed(currentUser, { forceTokenRefresh: true });
      if (res.profile) {
        const displayName =
          res.profile.fullName || currentUser.displayName || currentUser.email || '';
        showToast(
          langRef.current === 'fr' ? `Bienvenue, ${displayName}.` : `Welcome, ${displayName}.`,
          'success'
        );
        return res.profile;
      }
      if (res.error) {
        setAuthError(res.error);
        showToast(res.error.message, 'error');
      }
      return null;
    } finally {
      setAuthBusy(false);
    }
  }, [showToast, syncProfileDetailed]);

  const signOutUser = useCallback(async () => {
    clearPendingRedirect();
    setAuthError(null);
    setAuthRedirecting(false);
    await signOut(auth);
    await clearUserSensitiveCachesOnLogout();
    setFirebaseUser(null);
    setProfile(null);
    showToast(lang === 'fr' ? 'Vous êtes déconnecté(e).' : 'You have been signed out.', 'info');
    if (
      path === '/admin' ||
      path === '/espace' ||
      path === '/live/enseignant' ||
      path.startsWith('/live/salle/')
    ) {
      navigate('/');
    }
  }, [lang, navigate, path, showToast]);

  const refreshProfile = useCallback(async () => {
    return syncProfile(auth.currentUser);
  }, [syncProfile]);

  const addToCart = useCallback(
    (product: Product) => {
      setCart((prev) => {
        const existing = prev.find((i) => i.product.id === product.id);
        if (existing) {
          return prev.map((i) =>
            i.product.id === product.id ? { ...i, quantity: Math.min(20, i.quantity + 1) } : i
          );
        }
        return [...prev, { product, quantity: 1 }];
      });
      showToast(
        lang === 'fr'
          ? `« ${product.title} » ajouté au panier.`
          : `“${product.titleEn || product.title}” added to cart.`,
        'success'
      );
    },
    [lang, showToast]
  );

  const removeFromCart = useCallback((productId: number) => {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
  }, []);

  const updateCartQty = useCallback((productId: number, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((i) => i.product.id !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((i) => (i.product.id === productId ? { ...i, quantity: Math.min(20, qty) } : i))
    );
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);
  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0),
    [cart]
  );

  const value: AppContextValue = {
    path,
    navigate,
    lang,
    setLang,
    t: copy[lang],
    firebaseUser,
    profile,
    authLoading,
    authBusy,
    authRedirecting,
    authError,
    clearAuthError,
    signInWithGoogle,
    retryProfileSync,
    signOutUser,
    refreshProfile,
    apiFetch,
    settings,
    refreshSettings,
    cart,
    addToCart,
    removeFromCart,
    updateCartQty,
    clearCart,
    cartCount,
    cartTotal,
    cartOpen,
    setCartOpen,
    toast,
    showToast,
    dismissToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
