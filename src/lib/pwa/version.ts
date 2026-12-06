import { resolveApiUrl } from '../apiUrl';

export interface AppVersionInfo {
  name: string;
  shortName: string;
  version: string;
  buildId: string;
  commitSha: string;
  publishedAt: string;
  environment: string;
  releaseNotes?: string;
  serverTime?: string;
}

export interface OfflineSavedResource {
  id: string;
  url: string;
  title: string;
  category: string;
  savedAt: string;
  sizeBytes: number;
}

export const OFFLINE_RESOURCES_CACHE = 'ludo-offline-resources-v1';
const OFFLINE_META_KEY = 'ludo_pwa_offline_resources_meta_v1';
const SAFE_FORM_DRAFT_PREFIX = 'ludo_pwa_draft_';

export function getInstalledVersionInfo(): AppVersionInfo {
  return {
    name: 'Ludo_Consulting-Academy',
    shortName: 'Ludo Academy',
    version: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0',
    buildId: typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : '1.0.0-dev',
    commitSha: typeof __APP_COMMIT_SHA__ !== 'undefined' ? __APP_COMMIT_SHA__ : 'local',
    publishedAt:
      typeof __APP_PUBLISHED_AT__ !== 'undefined'
        ? __APP_PUBLISHED_AT__
        : new Date().toISOString(),
    environment: typeof __APP_ENV__ !== 'undefined' ? __APP_ENV__ : 'production',
  };
}

export async function fetchLatestVersionInfo(): Promise<AppVersionInfo | null> {
  if (typeof window === 'undefined' || !navigator.onLine) return null;
  const bust = Date.now();
  const urls = [`/version.json?t=${bust}`, resolveApiUrl(`/api/app-version?t=${bust}`)];

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });
      if (!res.ok) continue;
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) continue;
      const data = (await res.json()) as Partial<AppVersionInfo>;
      if (data && typeof data.version === 'string' && typeof data.buildId === 'string') {
        return {
          name: data.name || 'Ludo_Consulting-Academy',
          shortName: data.shortName || 'Ludo Academy',
          version: data.version,
          buildId: data.buildId,
          commitSha: data.commitSha || 'unknown',
          publishedAt: data.publishedAt || new Date().toISOString(),
          environment: data.environment || 'production',
          releaseNotes: data.releaseNotes,
          serverTime: data.serverTime,
        };
      }
    } catch {
      // try fallback URL
    }
  }
  return null;
}

export function isDifferentBuild(
  installed: AppVersionInfo,
  latest: AppVersionInfo | null
): boolean {
  if (!latest) return false;
  if (!latest.buildId || !installed.buildId) return false;
  return latest.buildId !== installed.buildId || latest.version !== installed.version;
}

/**
 * Security safeguard: called on user sign-out to guarantee no user-saved offline copies
 * or dynamic form drafts remain on a shared device.
 */
export async function clearUserSensitiveCachesOnLogout(): Promise<void> {
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      await caches.delete(OFFLINE_RESOURCES_CACHE);
    }
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(OFFLINE_META_KEY);
    const keysToRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(SAFE_FORM_DRAFT_PREFIX)) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export async function clearOutdatedStaticCaches(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0;
  try {
    const names = await caches.keys();
    let deleted = 0;
    for (const name of names) {
      if (name === 'ludo-public-catalog-v1' || name === 'ludo-public-images-v1') {
        const ok = await caches.delete(name);
        if (ok) deleted++;
      }
    }
    return deleted;
  } catch {
    return 0;
  }
}

export function listOfflineResources(): OfflineSavedResource[] {
  try {
    const raw = localStorage.getItem(OFFLINE_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Explicitly caches a same-origin public/pedagogical summary URL for offline reading.
 * Rejects external URLs and private API endpoints carrying auth credentials.
 */
export async function saveResourceForOffline(input: {
  id: string;
  url: string;
  title: string;
  category: string;
}): Promise<OfflineSavedResource | null> {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  if (!input.url.startsWith('/') || input.url.startsWith('//')) return null;
  // Never store authenticated private API endpoints in CacheStorage
  if (
    input.url.startsWith('/api/me') ||
    input.url.startsWith('/api/admin') ||
    input.url.startsWith('/api/orders') ||
    input.url.startsWith('/api/payments') ||
    input.url.startsWith('/api/live')
  ) {
    return null;
  }

  const res = await fetch(resolveApiUrl(input.url), { method: 'GET', credentials: 'omit' });
  if (!res.ok) return null;
  const clone = res.clone();
  const blob = await res.blob();
  const cache = await caches.open(OFFLINE_RESOURCES_CACHE);
  await cache.put(input.url, clone);

  const entry: OfflineSavedResource = {
    id: input.id,
    url: input.url,
    title: input.title,
    category: input.category,
    savedAt: new Date().toISOString(),
    sizeBytes: blob.size,
  };
  const next = [entry, ...listOfflineResources().filter((item) => item.id !== input.id)].slice(
    0,
    25
  );
  localStorage.setItem(OFFLINE_META_KEY, JSON.stringify(next));
  return entry;
}

export async function removeOfflineResource(id: string): Promise<void> {
  const current = listOfflineResources();
  const target = current.find((item) => item.id === id);
  if (target && typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await caches.open(OFFLINE_RESOURCES_CACHE);
      await cache.delete(target.url);
    } catch {
      // ignore
    }
  }
  const next = current.filter((item) => item.id !== id);
  try {
    localStorage.setItem(OFFLINE_META_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export async function getStorageEstimate(): Promise<{
  usageBytes: number;
  quotaBytes: number;
  cacheCount: number;
}> {
  let usageBytes = 0;
  let quotaBytes = 0;
  let cacheCount = 0;
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      usageBytes = est.usage || 0;
      quotaBytes = est.quota || 0;
    }
    if ('caches' in window) {
      cacheCount = (await caches.keys()).length;
    }
  } catch {
    // ignore
  }
  return { usageBytes, quotaBytes, cacheCount };
}

/**
 * Safely captures non-sensitive text drafts on the current page when connection drops.
 * Explicitly skips password, payment card, CVV, OTP, and auth/checkout routes.
 */
export function snapshotSafeFormDrafts(pathname: string): number {
  if (
    pathname === '/auth' ||
    pathname.startsWith('/commande') ||
    pathname.startsWith('/paiement') ||
    pathname.startsWith('/admin')
  ) {
    return 0;
  }
  try {
    const fields = document.querySelectorAll<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >('form input, form textarea, form select');
    const draft: Record<string, string> = {};
    let count = 0;
    fields.forEach((el, idx) => {
      if (el instanceof HTMLInputElement) {
        const t = (el.type || 'text').toLowerCase();
        if (
          t === 'password' ||
          t === 'hidden' ||
          t === 'file' ||
          t === 'submit' ||
          t === 'button' ||
          t === 'checkbox' ||
          t === 'radio'
        ) {
          return;
        }
      }
      const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
      const nameOrId = (el.id || el.name || `field_${idx}`).toLowerCase();
      if (
        ac.includes('cc-') ||
        ac.includes('password') ||
        ac.includes('one-time') ||
        /card|cvv|cvc|iban|secret|token|pin|password|otp/.test(nameOrId)
      ) {
        return;
      }
      if (el.value && el.value.trim().length > 0 && el.value.length <= 8000) {
        draft[el.id || el.name || `field_${idx}`] = el.value;
        count++;
      }
    });
    if (count > 0) {
      sessionStorage.setItem(
        `${SAFE_FORM_DRAFT_PREFIX}${pathname}`,
        JSON.stringify({ savedAt: Date.now(), fields: draft })
      );
    }
    return count;
  } catch {
    return 0;
  }
}
