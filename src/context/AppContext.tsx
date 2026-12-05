import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { clearUserSensitiveCachesOnLogout } from '../lib/pwa/version';
import { auth, googleAuthProvider } from '../lib/firebase';
import { copy } from '../lib/i18n';
import type { CartItem, Lang, Product, Profile, SiteSettings } from '../types/platform';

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
  signInWithGoogle: () => Promise<Profile | null>;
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
  brandName: 'LUDO_CONSULTING - TECHOVA',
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
  const [settings, setSettings] = useState<SiteSettings | null>(DEFAULT_SETTINGS);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastState | null>(null);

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
    const brand = settings?.brandName || 'LUDO_CONSULTING - TECHOVA';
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

  const apiFetch = useCallback(
    async <T = unknown>(url: string, init?: RequestInit & { requireAuth?: boolean }): Promise<T> => {
      const headers = new Headers(init?.headers || {});
      if (!headers.has('Content-Type') && init?.body && typeof init.body === 'string') {
        headers.set('Content-Type', 'application/json');
      }

      const activeUser = auth.currentUser;
      if (activeUser) {
        const token = await activeUser.getIdToken();
        headers.set('Authorization', `Bearer ${token}`);
      } else if (init?.requireAuth) {
        throw new Error(
          lang === 'fr'
            ? 'Veuillez vous connecter pour effectuer cette action.'
            : 'Please sign in to perform this action.'
        );
      }

      const res = await fetch(url, {
        ...init,
        headers,
      });

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await res.json() : await res.text();

      if (!res.ok) {
        const msg =
          typeof data === 'object' && data && 'error' in data && typeof data.error === 'string'
            ? data.error
            : `Erreur HTTP ${res.status}`;
        throw new Error(msg);
      }

      return data as T;
    },
    [lang]
  );

  const syncProfile = useCallback(async (user: User | null): Promise<Profile | null> => {
    if (!user) {
      setProfile(null);
      return null;
    }
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setProfile(null);
        return null;
      }
      const data = (await res.json()) as Profile;
      setProfile(data);
      return data;
    } catch {
      setProfile(null);
      return null;
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      await syncProfile(user);
      setAuthLoading(false);
    });
    return () => unsub();
  }, [syncProfile]);

  const refreshSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/public/settings');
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

  const signInWithGoogle = useCallback(async (): Promise<Profile | null> => {
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      setFirebaseUser(cred.user);
      const prof = await syncProfile(cred.user);
      showToast(
        lang === 'fr'
          ? `Bienvenue, ${prof?.fullName || cred.user.displayName || cred.user.email}.`
          : `Welcome, ${prof?.fullName || cred.user.displayName || cred.user.email}.`,
        'success'
      );
      return prof;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connexion annulée ou impossible.';
      if (!msg.includes('popup-closed-by-user')) {
        showToast(
          lang === 'fr'
            ? 'Impossible de finaliser la connexion Google. Autorisez la fenêtre contextuelle et réessayez.'
            : 'Unable to complete Google sign-in. Allow popups and try again.',
          'error'
        );
      }
      return null;
    }
  }, [lang, showToast, syncProfile]);

  const signOutUser = useCallback(async () => {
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
    signInWithGoogle,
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
