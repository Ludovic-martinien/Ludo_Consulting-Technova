export const OFFICIAL_SITE_URL = 'https://ludoconsulting-technova.vercel.app';
export const OFFICIAL_SITE_HOST = 'ludoconsulting-technova.vercel.app';
export const OFFICIAL_BRAND_NAME = 'LUDO_CONSULTING-TECHNOVA';
export const OFFICIAL_PHONE = '+241 06 65 42 35';
export const OFFICIAL_EMAIL = 'ludo.consulting3@gmail.com';

const LEGACY_BRAND_PATTERN = /^ludo[\s_-]*consulting[\s_-]*(techova|technolova|technova)$/i;

/**
 * Normalizes legacy brand spelling variants (e.g. from persisted DB settings)
 * to the official display name without mutating backend records.
 */
export function normalizeBrandDisplay(raw?: string | null): string {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return OFFICIAL_BRAND_NAME;
  }
  if (LEGACY_BRAND_PATTERN.test(trimmed)) {
    return OFFICIAL_BRAND_NAME;
  }
  return trimmed
    .replace(/LUDO_CONSULTING\s*-\s*TECHOVA/gi, OFFICIAL_BRAND_NAME)
    .replace(/Ludo_Consulting[_ -]*Technolova/gi, OFFICIAL_BRAND_NAME)
    .replace(/\bTECHOVA\b/g, 'TECHNOVA')
    .replace(/\bTechnolova\b/gi, 'TECHNOVA');
}
