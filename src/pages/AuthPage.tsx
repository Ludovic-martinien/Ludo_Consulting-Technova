import { useEffect } from 'react';
import { AlertCircle, ArrowUpRight, Loader2, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  getDefaultDashboardPath,
  readNextPathFromLocation,
  sanitizeReturnPath,
} from '../lib/authErrors';

export function AuthPage() {
  const {
    lang,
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
    navigate,
  } = useApp();

  const isFr = lang === 'fr';
  const busy = authBusy || authRedirecting;

  const resolveDestination = (role: string | null | undefined) => {
    const nextPath = readNextPathFromLocation();
    const fallback = getDefaultDashboardPath(role);
    return nextPath ? sanitizeReturnPath(nextPath, fallback) : fallback;
  };

  useEffect(() => {
    if (!authLoading && profile) {
      navigate(resolveDestination(profile.role), { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, profile, navigate]);

  // Trigger signInWithGoogle directly inside the user click gesture (no prior await)
  const handleGoogleSignIn = () => {
    if (busy || authLoading) return;
    void signInWithGoogle({ mode: 'auto' }).then((prof) => {
      if (prof) {
        navigate(resolveDestination(prof.role), { replace: true });
      }
    });
  };

  const handleGoogleRedirectSignIn = () => {
    if (busy || authLoading) return;
    void signInWithGoogle({ mode: 'redirect' });
  };

  const handleRetrySync = () => {
    if (busy) return;
    void retryProfileSync().then((prof) => {
      if (prof) {
        navigate(resolveDestination(prof.role), { replace: true });
      }
    });
  };

  const buttonLabel = authRedirecting
    ? isFr
      ? 'Redirection vers Google en cours…'
      : 'Redirecting to Google…'
    : authBusy
      ? isFr
        ? 'Authentification en cours…'
        : 'Authenticating…'
      : authLoading
        ? isFr
          ? 'Vérification de la session…'
          : 'Checking session…'
        : isFr
          ? 'Continuer avec Google'
          : 'Continue with Google';

  const isSignedInWithoutProfile = !authLoading && Boolean(firebaseUser) && !profile;

  return (
    <div className="bg-[#F8FAFC] py-16 lg:py-24 px-4">
      <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 space-y-6">
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#A9833C] tracking-wide">
            Ludo_Consulting_Technolova
          </p>
          <h1 className="text-2xl font-bold text-[#0B132B]">
            {isFr ? 'Connexion & inscription' : 'Sign in or create account'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {isFr
              ? 'Accédez à votre espace client et apprenant : inscriptions aux formations, progression, commandes numériques, justificatifs de paiement et téléchargements privés.'
              : 'Access your client and learner workspace: course enrollments, progress tracking, digital orders, manual payment references, and protected downloads.'}
          </p>
        </div>

        {authError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50/80 p-4 space-y-2 text-left"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-red-900">{authError.title}</p>
                  <span className="text-[11px] font-mono text-red-700 bg-red-100 px-1.5 py-0.5 rounded">
                    {authError.code}
                  </span>
                </div>
                <p className="text-xs text-red-800 leading-relaxed">{authError.message}</p>
                {authError.hint && (
                  <p className="text-[11px] text-red-700/90 leading-relaxed pt-0.5">
                    {authError.hint}
                  </p>
                )}
              </div>
            </div>
            {authError.offerRedirectOption && !busy && (
              <div className="pt-1 pl-6">
                <button
                  type="button"
                  onClick={handleGoogleRedirectSignIn}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:text-[#0B1537] underline underline-offset-2 cursor-pointer"
                >
                  {isFr
                    ? 'Essayer la connexion par redirection'
                    : 'Try sign-in with redirect'}
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {isSignedInWithoutProfile ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
              <p className="font-medium text-[#0B132B]">
                {isFr ? 'Compte Google authentifié :' : 'Signed-in Google account:'}
              </p>
              <p className="text-slate-600 truncate mt-0.5">{firebaseUser?.email}</p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleRetrySync}
              className="w-full inline-flex items-center justify-center gap-2 h-11 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              {isFr ? 'Réessayer la synchronisation' : 'Retry profile sync'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                clearAuthError();
                void signOutUser();
              }}
              className="w-full inline-flex items-center justify-center gap-2 h-10 px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              {isFr ? 'Se déconnecter et changer de compte' : 'Sign out and switch account'}
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={busy || authLoading}
              aria-busy={busy || authLoading}
              onClick={handleGoogleSignIn}
              className="w-full inline-flex items-center justify-center gap-3 h-12 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
            >
              {busy || authLoading ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <svg
                  className="w-4 h-4 bg-white rounded-full p-0.5 shrink-0"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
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
              )}
              <span>{buttonLabel}</span>
            </button>

            {busy && (
              <p className="text-[11px] text-center text-slate-500" aria-live="polite">
                {authRedirecting
                  ? isFr
                    ? 'Patientez pendant le transfert sécurisé vers votre compte Google…'
                    : 'Please wait while transferring securely to Google…'
                  : isFr
                    ? 'Complétez la sélection de votre compte dans la fenêtre Google.'
                    : 'Complete selecting your account in the Google window.'}
              </p>
            )}
          </div>
        )}

        <div className="pt-5 border-t border-slate-200 space-y-3 text-xs text-slate-600 leading-relaxed">
          <div className="flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-[#C5A059] mt-0.5 shrink-0" />
            <p>
              {isFr
                ? 'Authentification sécurisée via Firebase Auth (Google). Votre compte profil PostgreSQL est créé automatiquement lors de la première connexion et isolé des autres clients.'
                : 'Secured with Firebase Auth (Google). Your PostgreSQL profile is provisioned automatically on first sign-in and strictly isolated from other clients.'}
            </p>
          </div>
          <p className="text-slate-500">
            {isFr
              ? 'Réinitialisation de mot de passe : la gestion et récupération de votre mot de passe s’effectuent directement via votre compte Google. Aucun mot de passe administrateur n’est codé en dur.'
              : 'Password reset: password recovery is handled directly through Google Account security. No hardcoded admin password exists.'}
          </p>
        </div>
      </div>
    </div>
  );
}
