/**
 * Centralized API & WebSocket URL resolution for split deployments
 * (e.g. React/Vite on Vercel -> Express 4 + WebSocket on Google Cloud Run).
 *
 * Guarantees:
 *  - When VITE_API_BASE_URL is empty, returns same-origin relative URLs (/api/... and current host WS).
 *  - Strips trailing slashes and any accidental trailing `/api` suffix so `/api/api/...` never happens.
 *  - Leaves absolute http(s)/ws(s)/blob/data URLs untouched.
 */

function readRawApiBaseUrl(): string {
  try {
    const raw = (import.meta as { env?: Record<string, unknown> }).env?.VITE_API_BASE_URL;
    return typeof raw === 'string' ? raw.trim() : '';
  } catch {
    return '';
  }
}

export function normalizeApiBaseUrl(raw: string | undefined | null): string {
  const cleaned =
    typeof raw === 'string'
      ? raw
          .trim()
          .replace(/^(['"])(.*)\1$/, '$2')
          .trim()
      : '';
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    // Strip trailing slashes and an accidental trailing `/api` to prevent `/api/api/...`
    let pathname = parsed.pathname.replace(/\/+$/, '');
    if (pathname.toLowerCase() === '/api') {
      pathname = '';
    }
    return `${parsed.origin}${pathname}`;
  } catch {
    return '';
  }
}

export const API_BASE_URL = normalizeApiBaseUrl(readRawApiBaseUrl());

/**
 * Resolves a backend HTTP/SSE/download path against `VITE_API_BASE_URL`.
 * Safe against double `/api/api/` prefixes.
 */
export function resolveApiUrl(pathOrUrl: string, baseOverride?: string): string {
  if (!pathOrUrl) return pathOrUrl;
  if (/^(?:https?:|blob:|data:)/i.test(pathOrUrl)) {
    return pathOrUrl;
  }

  const base = baseOverride !== undefined ? normalizeApiBaseUrl(baseOverride) : API_BASE_URL;
  const normalizedPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;

  // Collapse any accidental leading `/api/api/` in caller strings
  const dedupedPath = normalizedPath.replace(/^\/api\/api(\/|$|\?)/i, '/api$1');

  if (!base) return dedupedPath;

  if (dedupedPath === '/api' || dedupedPath.startsWith('/api/') || dedupedPath.startsWith('/api?')) {
    return `${base}${dedupedPath}`;
  }

  return dedupedPath;
}

/**
 * Resolves a backend WebSocket path (e.g. `/ws/live-class?sessionId=1&token=...`)
 * using `wss://`/`ws://` derived from `VITE_API_BASE_URL`, or falling back to
 * the current browser origin when running in same-origin mode.
 */
export function resolveWsUrl(pathOrUrl: string, baseOverride?: string): string {
  if (!pathOrUrl) return pathOrUrl;
  if (/^wss?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }

  const normalizedPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  const base = baseOverride !== undefined ? normalizeApiBaseUrl(baseOverride) : API_BASE_URL;

  if (base) {
    try {
      const parsed = new URL(base);
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      const basePath = parsed.pathname.replace(/\/+$/, '');
      return `${wsProto}//${parsed.host}${basePath}${normalizedPath}`;
    } catch {
      // fall through to window.location
    }
  }

  if (typeof window !== 'undefined' && window.location) {
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${window.location.host}${normalizedPath}`;
  }

  return normalizedPath;
}
