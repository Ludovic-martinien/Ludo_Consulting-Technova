import type { Lang, PaymentMethod, PaymentStatus } from '../types/platform';

export function formatXaf(amount: number | null | undefined, lang: Lang = 'fr'): string {
  if (amount === null || amount === undefined) {
    return lang === 'fr' ? 'Tarif configurable (sur demande)' : 'Configurable pricing (on request)';
  }
  const formatted = new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-US', {
    maximumFractionDigits: 0,
  }).format(amount);
  return `${formatted} FCFA`;
}

export function formatDate(input: string | null | undefined, lang: Lang = 'fr'): string {
  if (!input) {
    return lang === 'fr' ? 'Date à définir' : 'Date TBD';
  }
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return input;
  return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateTime(input: string | null | undefined, lang: Lang = 'fr'): string {
  if (!input) return '—';
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return input;
  return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function sanitizeHref(url: string | null | undefined): string | null {
  if (!url || !url.trim()) return null;
  const trimmed = url.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function buildWhatsAppUrl(phoneRaw: string | null | undefined, message?: string): string | null {
  if (!phoneRaw) return null;
  const digits = phoneRaw.replace(/[^\d]/g, '');
  if (digits.length < 7) return null;
  const textParam = message ? `?text=${encodeURIComponent(message)}` : '';
  return `https://wa.me/${digits}${textParam}`;
}

export function paymentMethodLabel(method: PaymentMethod | string, lang: Lang = 'fr'): string {
  const map: Record<string, { fr: string; en: string }> = {
    airtel_money: { fr: 'Airtel Money (manuel)', en: 'Airtel Money (manual)' },
    moov_money: { fr: 'Moov Money (manuel)', en: 'Moov Money (manual)' },
    bank_card: { fr: 'Carte bancaire (via agrégateur à venir)', en: 'Bank card (aggregator pending)' },
    bank_transfer: { fr: 'Virement bancaire (manuel)', en: 'Bank transfer (manual)' },
    other: { fr: 'Autre moyen convenu', en: 'Other agreed method' },
  };
  return map[method]?.[lang] || method;
}

export function paymentStatusMeta(
  status: PaymentStatus | string,
  lang: Lang = 'fr'
): { label: string; textClass: string } {
  const map: Record<string, { fr: string; en: string; textClass: string }> = {
    pending: {
      fr: 'En attente de paiement',
      en: 'Pending payment',
      textClass: 'text-amber-700',
    },
    processing: {
      fr: 'En cours de vérification',
      en: 'Under verification',
      textClass: 'text-[#2563EB]',
    },
    paid: {
      fr: 'Payé · Confirmé',
      en: 'Paid · Confirmed',
      textClass: 'text-emerald-700',
    },
    failed: {
      fr: 'Échec / Non validé',
      en: 'Failed / Rejected',
      textClass: 'text-red-700',
    },
    cancelled: {
      fr: 'Annulé',
      en: 'Cancelled',
      textClass: 'text-slate-500',
    },
    refunded: {
      fr: 'Remboursé',
      en: 'Refunded',
      textClass: 'text-slate-600',
    },
  };
  const entry = map[status];
  if (!entry) return { label: status, textClass: 'text-slate-600' };
  return { label: entry[lang], textClass: entry.textClass };
}

export function requestStatusLabel(status: string, lang: Lang = 'fr'): string {
  const map: Record<string, { fr: string; en: string }> = {
    new: { fr: 'Nouvelle', en: 'New' },
    reviewing: { fr: 'À l’étude', en: 'Reviewing' },
    quoted: { fr: 'Devis envoyé', en: 'Quoted' },
    accepted: { fr: 'Acceptée', en: 'Accepted' },
    completed: { fr: 'Terminée', en: 'Completed' },
    declined: { fr: 'Déclinée', en: 'Declined' },
  };
  return map[status]?.[lang] || status;
}

export function enrollmentStatusLabel(status: string, lang: Lang = 'fr'): string {
  const map: Record<string, { fr: string; en: string }> = {
    pending: { fr: 'En attente de validation', en: 'Pending activation' },
    active: { fr: 'Inscription active', en: 'Active enrollment' },
    completed: { fr: 'Formation terminée', en: 'Completed' },
    cancelled: { fr: 'Annulée', en: 'Cancelled' },
  };
  return map[status]?.[lang] || status;
}
