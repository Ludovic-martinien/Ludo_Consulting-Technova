import { AlertTriangle, RefreshCw } from 'lucide-react';
import type { Lang } from '../types/platform';
import { API_BASE_URL } from '../lib/apiUrl';

interface ApiErrorPayload {
  error?: string;
  message?: string;
  code?: string;
}

/**
 * Produces a clear, truthful user-facing message for failed catalog fetches
 * without inventing fake data or exposing stack traces.
 */
export async function classifyCatalogResponseError(
  res: Response,
  lang: Lang,
  fallbackFr: string,
  fallbackEn: string,
): Promise<string> {
  let payload: ApiErrorPayload | null = null;
  try {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      payload = (await res.json()) as ApiErrorPayload;
    }
  } catch {
    payload = null;
  }

  if (
    res.status === 404 &&
    (payload?.code === 'API_HOSTED_ON_CLOUD_RUN' || !API_BASE_URL)
  ) {
    return lang === 'fr'
      ? 'Le serveur de données n’est pas encore connecté à cette adresse web. Configurez la variable VITE_API_BASE_URL ou réessayez plus tard.'
      : 'The data server is not yet connected to this web address. Configure VITE_API_BASE_URL or try again later.';
  }

  if (res.status >= 500) {
    return lang === 'fr'
      ? 'Le serveur rencontre une indisponibilité temporaire. Veuillez réessayer dans quelques instants.'
      : 'The server is temporarily unavailable. Please try again in a few moments.';
  }

  const serverMsg = payload?.error || payload?.message;
  if (typeof serverMsg === 'string' && serverMsg.trim().length > 0 && serverMsg.length <= 240) {
    return serverMsg.trim();
  }

  return lang === 'fr' ? fallbackFr : fallbackEn;
}

export function classifyCatalogNetworkError(
  err: unknown,
  lang: Lang,
  fallbackFr: string,
  fallbackEn: string,
): string {
  if (err instanceof Error && err.message) {
    const msg = err.message.trim();
    if (msg === 'Failed to fetch' || msg.toLowerCase().includes('networkerror')) {
      return lang === 'fr'
        ? 'Impossible de joindre le serveur. Vérifiez votre connexion internet ou la disponibilité de l’API, puis réessayez.'
        : 'Unable to reach the server. Check your internet connection or API availability, then try again.';
    }
    if (msg.length <= 240 && !msg.startsWith('HTTP ')) {
      return msg;
    }
  }
  return lang === 'fr' ? fallbackFr : fallbackEn;
}

interface CatalogErrorBannerProps {
  message: string;
  lang: Lang;
  onRetry: () => void;
  retrying?: boolean;
  hasExistingData?: boolean;
  className?: string;
}

export function CatalogErrorBanner({
  message,
  lang,
  onRetry,
  retrying = false,
  hasExistingData = false,
  className = '',
}: CatalogErrorBannerProps) {
  const isFr = lang === 'fr';
  return (
    <div
      role="alert"
      className={`rounded-xl border border-amber-200 bg-amber-50/95 px-4 py-3.5 sm:px-5 sm:py-4 text-amber-950 ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5 text-sm leading-relaxed">
            <p className="font-semibold text-amber-950">
              {isFr ? 'Chargement des données interrompu' : 'Unable to load latest data'}
            </p>
            <p className="text-amber-900/90">{message}</p>
            {hasExistingData && (
              <p className="text-xs text-amber-800/85 pt-0.5">
                {isFr
                  ? 'Les données déjà chargées restent affichées ci-dessous.'
                  : 'Previously loaded data remains visible below.'}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className="inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium rounded-lg border border-amber-300 bg-white text-[#0B132B] hover:bg-amber-100/70 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>
            {retrying
              ? isFr
                ? 'Nouvelle tentative…'
                : 'Retrying…'
              : isFr
                ? 'Réessayer'
                : 'Retry'}
          </span>
        </button>
      </div>
    </div>
  );
}
