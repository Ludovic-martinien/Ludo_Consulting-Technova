import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Hourglass,
  RefreshCw,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { formatDateTime, orderDisplayStatusMeta, paymentStatusMeta } from '../../lib/format';
import type { Lang, PaymentTrackingResponse } from '../../types/platform';

interface PaymentStatusTrackerProps {
  tracking: PaymentTrackingResponse;
  lang: Lang;
  refreshing: boolean;
  lastSyncedAt: Date | null;
  onRefresh: () => void;
}

function formatRemaining(expiresAtIso: string | null | undefined, nowMs: number, lang: Lang): string | null {
  if (!expiresAtIso) return null;
  const target = new Date(expiresAtIso).getTime();
  if (Number.isNaN(target)) return null;
  const diff = target - nowMs;
  if (diff <= 0) return lang === 'fr' ? 'Délai écoulé' : 'Expired';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const hh = String(hours).padStart(2, '0');
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (days > 0) return `${days}j ${hh}h ${mm}m`;
  return `${hh}:${mm}:${ss}`;
}

export function PaymentStatusTracker({
  tracking,
  lang,
  refreshing,
  lastSyncedAt,
  onRefresh,
}: PaymentStatusTrackerProps) {
  const { payment, timeline, kind, orderValidated } = tracking;
  const status = payment.paymentStatus;
  const meta = paymentStatusMeta(status, lang);
  const orderMeta = orderDisplayStatusMeta(status, lang);

  const showCountdown =
    (status === 'pending' || status === 'initiated') && Boolean(payment.expiresAt);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!showCountdown) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [showCountdown]);

  const remaining = showCountdown ? formatRemaining(payment.expiresAt, nowMs, lang) : null;

  const StatusIcon =
    status === 'paid'
      ? CheckCircle2
      : status === 'processing'
        ? ShieldCheck
        : status === 'initiated'
          ? Send
          : status === 'failed'
            ? XCircle
            : status === 'expired'
              ? Hourglass
              : status === 'cancelled' || status === 'refunded'
                ? AlertCircle
                : Clock;

  const isAutoPolling =
    status === 'pending' || status === 'initiated' || status === 'processing';

  return (
    <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
      {/* Live status header banner */}
      <div className={`px-5 py-4 border-b ${meta.borderClass} ${meta.surfaceClass}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              className={`w-9 h-9 rounded-xl bg-white border ${meta.borderClass} inline-flex items-center justify-center shrink-0 ${meta.textClass}`}
            >
              <StatusIcon className="w-5 h-5" />
            </span>
            <div>
              <p className="text-[11px] font-medium text-slate-500">
                {lang === 'fr' ? 'Statut du paiement en direct' : 'Live payment status'}
              </p>
              <h2 className={`font-display text-base font-bold ${meta.textClass} leading-snug`}>
                {meta.label}
              </h2>
              {orderValidated && (
                <p className="text-xs font-semibold text-emerald-800 mt-0.5">
                  {kind === 'enrollment'
                    ? lang === 'fr'
                      ? 'Inscription validée · Accès actif'
                      : 'Enrollment validated · Access active'
                    : orderMeta.label}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={onRefresh}
            className="h-8 px-3 rounded-lg bg-white border border-slate-200 hover:border-[#2563EB] text-xs font-medium text-[#0B1537] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 print:hidden"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#2563EB] ${refreshing ? 'animate-spin' : ''}`} />
            <span>{lang === 'fr' ? 'Actualiser' : 'Refresh'}</span>
          </button>
        </div>

        {remaining && (
          <div className="mt-3 pt-3 border-t border-black/5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600">
              {lang === 'fr' ? 'Délai restant pour régler :' : 'Time remaining to pay:'}
            </span>
            <span className="font-mono font-bold tabular-nums text-[#0B1537]">{remaining}</span>
          </div>
        )}
      </div>

      {/* Admin feedback notice if declined or annotated */}
      {payment.adminNote && (
        <div
          className={`mx-5 mt-4 p-3.5 rounded-xl border text-xs leading-relaxed ${
            status === 'failed'
              ? 'bg-red-50 border-red-200 text-red-900'
              : status === 'paid'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          <p className="font-semibold mb-0.5">
            {lang === 'fr' ? 'Message de l’équipe financière :' : 'Finance team note:'}
          </p>
          <p>{payment.adminNote}</p>
        </div>
      )}

      {/* Vertical timeline */}
      <div className="p-5">
        <ol className="space-y-4">
          {timeline.map((item, idx) => {
            const isLast = idx === timeline.length - 1;
            const dotStyle =
              item.state === 'done'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : item.state === 'current'
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : item.state === 'error'
                    ? 'bg-red-600 text-white border-red-600'
                    : item.state === 'expired'
                      ? 'bg-slate-400 text-white border-slate-400'
                      : 'bg-white text-slate-400 border-slate-300';

            return (
              <li key={item.key} className="relative flex gap-3.5">
                <div className="flex flex-col items-center">
                  <span
                    className={`w-6 h-6 rounded-full border inline-flex items-center justify-center text-[11px] font-mono font-bold shrink-0 ${dotStyle}`}
                  >
                    {item.state === 'done' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : item.state === 'error' ? (
                      <XCircle className="w-3.5 h-3.5" />
                    ) : (
                      idx + 1
                    )}
                  </span>
                  {!isLast && (
                    <span
                      className={`w-px flex-1 min-h-[24px] my-1 ${
                        item.state === 'done' ? 'bg-emerald-300' : 'bg-slate-200'
                      }`}
                    />
                  )}
                </div>
                <div className="pb-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p
                      className={`text-xs font-semibold ${
                        item.state === 'upcoming'
                          ? 'text-slate-400'
                          : item.state === 'error'
                            ? 'text-red-700'
                            : 'text-[#0B1537]'
                      }`}
                    >
                      {lang === 'fr' ? item.labelFr : item.labelEn}
                    </p>
                    {item.timestamp && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">
                        {formatDateTime(item.timestamp, lang)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed mt-0.5">
                    {lang === 'fr' ? item.descriptionFr : item.descriptionEn}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            {isAutoPolling
              ? lang === 'fr'
                ? 'Synchronisation automatique toutes les 12 s'
                : 'Auto-refreshing every 12 s'
              : lang === 'fr'
                ? 'Statut finalisé côté serveur'
                : 'Final server status'}
          </span>
          {lastSyncedAt && (
            <span className="font-mono tabular-nums">
              {lang === 'fr' ? 'Maj ' : 'Updated '}
              {lastSyncedAt.toLocaleTimeString(lang === 'fr' ? 'fr-FR' : 'en-US', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
