import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function AuthPage() {
  const { lang, profile, authLoading, signInWithGoogle, navigate } = useApp();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!authLoading && profile) {
      navigate('/espace', { replace: true });
    }
  }, [authLoading, profile, navigate]);

  const handleGoogleSignIn = async () => {
    setBusy(true);
    try {
      const prof = await signInWithGoogle();
      if (prof) {
        navigate('/espace', { replace: true });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-[#F8FAFC] py-16 lg:py-24 px-4">
      <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 space-y-7">
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#A9833C] tracking-wide">
            Ludo_Consulting_Technolova
          </p>
          <h1 className="text-2xl font-bold text-[#0B132B]">
            {lang === 'fr' ? 'Connexion & inscription' : 'Sign in or create account'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {lang === 'fr'
              ? 'Accédez à votre espace client et apprenant : inscriptions aux formations, progression, commandes numériques, justificatifs de paiement et téléchargements privés.'
              : 'Access your client and learner workspace: course enrollments, progress tracking, digital orders, manual payment references, and protected downloads.'}
          </p>
        </div>

        <button
          type="button"
          disabled={busy || authLoading}
          onClick={handleGoogleSignIn}
          className="w-full inline-flex items-center justify-center gap-3 h-12 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
        >
          <svg className="w-4 h-4 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45c-.28 1.48-1.12 2.74-2.39 3.58v2.98h3.87c2.26-2.08 3.56-5.15 3.56-8.59z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-2.98c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.08C3.26 21.3 7.31 24 12 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.29 14.31A7.2 7.2 0 0 1 4.91 12c0-.8.14-1.58.38-2.31V6.61H1.29A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.29 5.39l4-3.08z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.61l4 3.08c.94-2.84 3.59-4.94 6.71-4.94z"
            />
          </svg>
          {busy
            ? lang === 'fr'
              ? 'Connexion en cours...'
              : 'Signing in...'
            : lang === 'fr'
              ? 'Continuer avec Google'
              : 'Continue with Google'}
        </button>

        <div className="pt-5 border-t border-slate-200 space-y-3 text-xs text-slate-600 leading-relaxed">
          <div className="flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-[#C5A059] mt-0.5 shrink-0" />
            <p>
              {lang === 'fr'
                ? 'Authentification sécurisée via Firebase Auth (Google). Votre compte profil PostgreSQL est créé automatiquement lors de la première connexion et isolé des autres clients.'
                : 'Secured with Firebase Auth (Google). Your PostgreSQL profile is provisioned automatically on first sign-in and strictly isolated from other clients.'}
            </p>
          </div>
          <p className="text-slate-500">
            {lang === 'fr'
              ? 'Réinitialisation de mot de passe : la gestion et récupération de votre mot de passe s’effectuent directement via votre compte Google. Aucun mot de passe administrateur n’est codé en dur.'
              : 'Password reset: password recovery is handled directly through Google Account security. No hardcoded admin password exists.'}
          </p>
        </div>
      </div>
    </div>
  );
}
