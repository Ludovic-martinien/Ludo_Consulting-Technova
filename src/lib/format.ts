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
    saspay: {
      fr: 'SasPay (Mobile Money & Carte en ligne)',
      en: 'SasPay (Online Mobile Money & Card)',
    },
    airtel_money: { fr: 'Airtel Money (Mobile Money)', en: 'Airtel Money (Mobile Money)' },
    moov_money: { fr: 'Moov Money (Mobile Money)', en: 'Moov Money (Mobile Money)' },
    bank_card: { fr: 'Carte bancaire (agrégateur à venir)', en: 'Bank card (aggregator pending)' },
    bank_transfer: { fr: 'Virement bancaire', en: 'Bank transfer' },
    other: { fr: 'Autre moyen convenu', en: 'Other agreed method' },
  };
  return map[method]?.[lang] || method;
}

export function paymentStatusMeta(
  status: PaymentStatus | string,
  lang: Lang = 'fr'
): { label: string; textClass: string; surfaceClass: string; borderClass: string } {
  const map: Record<
    string,
    { fr: string; en: string; textClass: string; surfaceClass: string; borderClass: string }
  > = {
    pending: {
      fr: 'En attente de paiement',
      en: 'Pending payment',
      textClass: 'text-amber-700',
      surfaceClass: 'bg-amber-50',
      borderClass: 'border-amber-200',
    },
    initiated: {
      fr: 'Paiement initié',
      en: 'Payment initiated',
      textClass: 'text-indigo-700',
      surfaceClass: 'bg-indigo-50',
      borderClass: 'border-indigo-200',
    },
    processing: {
      fr: 'Paiement en cours de vérification',
      en: 'Payment under verification',
      textClass: 'text-[#2563EB]',
      surfaceClass: 'bg-blue-50',
      borderClass: 'border-blue-200',
    },
    paid: {
      fr: 'Paiement confirmé',
      en: 'Payment confirmed',
      textClass: 'text-emerald-700',
      surfaceClass: 'bg-emerald-50',
      borderClass: 'border-emerald-200',
    },
    failed: {
      fr: 'Paiement refusé',
      en: 'Payment declined',
      textClass: 'text-red-700',
      surfaceClass: 'bg-red-50',
      borderClass: 'border-red-200',
    },
    expired: {
      fr: 'Paiement expiré',
      en: 'Payment expired',
      textClass: 'text-slate-600',
      surfaceClass: 'bg-slate-100',
      borderClass: 'border-slate-300',
    },
    cancelled: {
      fr: 'Annulé',
      en: 'Cancelled',
      textClass: 'text-slate-500',
      surfaceClass: 'bg-slate-100',
      borderClass: 'border-slate-200',
    },
    refunded: {
      fr: 'Remboursé',
      en: 'Refunded',
      textClass: 'text-violet-700',
      surfaceClass: 'bg-violet-50',
      borderClass: 'border-violet-200',
    },
  };
  const entry = map[status];
  if (!entry) {
    return {
      label: status,
      textClass: 'text-slate-600',
      surfaceClass: 'bg-slate-100',
      borderClass: 'border-slate-200',
    };
  }
  return {
    label: entry[lang],
    textClass: entry.textClass,
    surfaceClass: entry.surfaceClass,
    borderClass: entry.borderClass,
  };
}

export function orderDisplayStatusMeta(
  status: PaymentStatus | string,
  lang: Lang = 'fr'
): { label: string; textClass: string } {
  if (status === 'paid') {
    return {
      label: lang === 'fr' ? 'Commande validée' : 'Order validated',
      textClass: 'text-emerald-700',
    };
  }
  const meta = paymentStatusMeta(status, lang);
  return { label: meta.label, textClass: meta.textClass };
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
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
