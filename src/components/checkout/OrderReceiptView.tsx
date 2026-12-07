import { CheckCircle2, Clock, Download, Printer } from 'lucide-react';
import {
  formatDateTime,
  formatXaf,
  orderDisplayStatusMeta,
  paymentMethodLabel,
  paymentStatusMeta,
} from '../../lib/format';
import { pickLang } from '../../lib/i18n';
import {
  normalizeBrandDisplay,
  OFFICIAL_EMAIL,
  OFFICIAL_PHONE,
} from '../../lib/siteConfig';
import type { Lang, PaymentTrackingResponse, SiteSettings } from '../../types/platform';

interface OrderReceiptViewProps {
  tracking: PaymentTrackingResponse;
  settings: SiteSettings | null;
  lang: Lang;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildDownloadableReceiptHtml(
  tracking: PaymentTrackingResponse,
  settings: SiteSettings | null,
  lang: Lang
): string {
  const { payment, customer, documentNumber, order, enrollment, beneficiary } = tracking;
  const isPaid = payment.paymentStatus === 'paid';
  const brand = normalizeBrandDisplay(settings?.brandName);
  const contactEmail = settings?.contactEmail || OFFICIAL_EMAIL;
  const contactPhone = settings?.contactPhone || OFFICIAL_PHONE;
  const address = settings?.address || 'Libreville, Gabon';
  const baseAmt = payment.baseAmount ?? Math.max(0, payment.amount - (payment.serviceFeeAmount || 0));
  const feeAmt = payment.serviceFeeAmount ?? 0;
  const feePct = ((payment.feeRateBps || 0) / 100).toFixed(1);
  const statusLabel = paymentStatusMeta(payment.paymentStatus, lang).label;

  const lines: Array<{ title: string; qty: number; unit: number; sub: number }> = order
    ? order.items.map((it) => ({
        title: pickLang(lang, it.productTitle, it.productTitleEn),
        qty: it.quantity,
        unit: it.unitPrice,
        sub: it.subtotal,
      }))
    : enrollment
      ? [
          {
            title: enrollment.course
              ? pickLang(lang, enrollment.course.title, enrollment.course.titleEn)
              : `Formation (${enrollment.enrollmentNumber})`,
            qty: 1,
            unit: baseAmt,
            sub: baseAmt,
          },
        ]
      : [{ title: 'Prestation plateforme', qty: 1, unit: baseAmt, sub: baseAmt }];

  const rowsHtml = lines
    .map(
      (l) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0B1537;">${escapeHtml(l.title)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:center;font-family:monospace;">${l.qty}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">${escapeHtml(formatXaf(l.unit, lang))}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;font-weight:700;">${escapeHtml(formatXaf(l.sub, lang))}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(isPaid ? 'Reçu' : 'Récapitulatif')} ${escapeHtml(documentNumber)} — ${escapeHtml(brand)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0B1537; background: #f8fafc; margin: 0; padding: 32px; }
    .sheet { max-width: 780px; margin: 0 auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 14px; overflow: hidden; }
    .hdr { background: #0B1537; color: #ffffff; padding: 28px 32px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
    .gold { color: #C5A059; font-size: 12px; letter-spacing: 0.04em; margin-top: 4px; }
    .stamp { padding: 8px 14px; border-radius: 8px; font-size: 12px; font-weight: 700; border: 1px solid ${isPaid ? '#34d399' : '#fbbf24'}; color: ${isPaid ? '#a7f3d0' : '#fde68a'}; background: rgba(255,255,255,0.06); text-align: right; }
    .body { padding: 28px 32px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
    .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px; font-size: 13px; line-height: 1.55; }
    .lbl { font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 8px; }
    th { background: #f1f5f9; color: #475569; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; padding: 10px 12px; text-align: left; border-bottom: 1px solid #cbd5e1; }
    .totals { width: 320px; margin-left: auto; margin-top: 20px; font-size: 13px; }
    .trow { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #f1f5f9; }
    .tgrand { display: flex; justify-content: space-between; padding: 12px 0 4px; font-size: 16px; font-weight: 800; color: #0B1537; border-top: 2px solid #0B1537; margin-top: 6px; }
    .foot { background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 18px 32px; font-size: 11px; color: #64748b; line-height: 1.5; }
    @media print { body { background: #fff; padding: 0; } .sheet { border: none; border-radius: 0; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="hdr">
      <div>
        <div style="font-size:20px;font-weight:800;">${escapeHtml(brand)}</div>
        <div class="gold">Innover - Développer - Réussir</div>
        <div style="font-size:12px;color:#cbd5e1;margin-top:10px;">
          ${escapeHtml(address)} · ${escapeHtml(contactPhone)} · ${escapeHtml(contactEmail)}
        </div>
      </div>
      <div class="stamp">
        ${escapeHtml(isPaid ? 'REÇU OFFICIEL · PAYÉ' : 'RÉCAPITULATIF PROVISOIRE')}<br />
        <span style="font-weight:500;font-size:11px;">${escapeHtml(statusLabel)}</span>
      </div>
    </div>
    <div class="body">
      <div class="grid">
        <div class="box">
          <div class="lbl">Client</div>
          <strong>${escapeHtml(customer.fullName)}</strong><br />
          ${escapeHtml(customer.email)}<br />
          ${customer.phone ? escapeHtml(customer.phone) : ''}
        </div>
        <div class="box">
          <div class="lbl">Références de transaction</div>
          N° document : <strong style="font-family:monospace;">${escapeHtml(documentNumber)}</strong><br />
          Réf. paiement : <strong style="font-family:monospace;">${escapeHtml(payment.transactionReference)}</strong><br />
          Moyen : <strong>${escapeHtml(paymentMethodLabel(payment.paymentMethod, lang))}</strong><br />
          Date création : ${escapeHtml(formatDateTime(payment.createdAt, lang))}<br />
          ${payment.paidAt ? `Confirmé le : <strong>${escapeHtml(formatDateTime(payment.paidAt, lang))}</strong>` : ''}
        </div>
      </div>
      <table>
        <thead>
          <tr>
            <th>Désignation</th>
            <th style="text-align:center;">Qté</th>
            <th style="text-align:right;">Prix unitaire</th>
            <th style="text-align:right;">Sous-total</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div class="totals">
        <div class="trow"><span>Sous-total HT / initial</span><span style="font-family:monospace;">${escapeHtml(formatXaf(baseAmt, lang))}</span></div>
        <div class="trow"><span>Frais de service (${escapeHtml(feePct)} %)</span><span style="font-family:monospace;">${escapeHtml(formatXaf(feeAmt, lang))}</span></div>
        <div class="tgrand"><span>${isPaid ? 'Montant réglé' : 'Total à régler'}</span><span style="font-family:monospace;">${escapeHtml(formatXaf(payment.amount, lang))}</span></div>
      </div>
      ${payment.clientProofReference || beneficiary ? `<div class="box" style="margin-top:24px;">
        <div class="lbl">Traçabilité du règlement</div>
        ${beneficiary ? `Compte bénéficiaire : <strong>${escapeHtml(beneficiary.bankName || beneficiary.operatorName)}</strong> — ${escapeHtml(beneficiary.beneficiaryName)}${beneficiary.receptionNumber ? ` (${escapeHtml(beneficiary.receptionNumber)})` : ''}<br />` : ''}
        ${payment.clientProofReference ? `Référence client transmise : <strong style="font-family:monospace;">${escapeHtml(payment.clientProofReference)}</strong><br />` : ''}
        ${payment.adminNote ? `Note comptabilité : ${escapeHtml(payment.adminNote)}` : ''}
      </div>` : ''}
    </div>
    <div class="foot">
      ${escapeHtml(
        isPaid
          ? 'Ce document confirme que le paiement a été vérifié et validé par l’administration LUDO_CONSULTING-TECHNOVA.'
          : 'Document provisoire : ce récapitulatif ne vaut pas preuve d’encaissement tant que le statut n’est pas confirmé côté serveur.'
      )}
    </div>
  </div>
</body>
</html>`;
}

export function OrderReceiptView({ tracking, settings, lang }: OrderReceiptViewProps) {
  const { payment, customer, documentNumber, order, enrollment, beneficiary } = tracking;
  const isPaid = payment.paymentStatus === 'paid';
  const brand = normalizeBrandDisplay(settings?.brandName);
  const baseAmt = payment.baseAmount ?? Math.max(0, payment.amount - (payment.serviceFeeAmount || 0));
  const feeAmt = payment.serviceFeeAmount ?? 0;
  const feePct = ((payment.feeRateBps || 0) / 100).toFixed(1);
  const statusMeta = paymentStatusMeta(payment.paymentStatus, lang);
  const orderMeta = orderDisplayStatusMeta(payment.paymentStatus, lang);

  const handleDownloadHtml = () => {
    const html = buildDownloadableReceiptHtml(tracking, settings, lang);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${isPaid ? 'recu' : 'recapitulatif'}-${documentNumber.toLowerCase()}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs print:border-0 print:shadow-none print:rounded-none">
      {/* Header strip */}
      <div className="bg-[#0B1537] text-white px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="font-display text-lg font-bold tracking-tight">{brand}</p>
          <p className="text-xs text-[#C5A059] mt-0.5">
            {lang === 'fr' ? 'Innover - Développer - Réussir' : 'Innovate - Develop - Succeed'}
          </p>
          <p className="text-[11px] text-slate-300 mt-1.5">
            {settings?.address || 'Libreville, Gabon'} · {settings?.contactPhone || '+241 06 65 42 35'} ·{' '}
            {settings?.contactEmail || 'ludo.consulting3@gmail.com'}
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-2">
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
              isPaid
                ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                : 'border-amber-400/40 bg-amber-500/10 text-amber-200'
            }`}
          >
            {isPaid ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
            <span>
              {isPaid
                ? lang === 'fr'
                  ? 'Reçu officiel · Paiement confirmé'
                  : 'Official receipt · Confirmed'
                : lang === 'fr'
                  ? 'Récapitulatif provisoire'
                  : 'Provisional summary'}
            </span>
          </div>
          <div className="inline-flex items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={handlePrint}
              className="h-8 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{lang === 'fr' ? 'Imprimer / PDF' : 'Print / PDF'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="h-8 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{lang === 'fr' ? 'Télécharger reçu' : 'Download receipt'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Details body */}
      <div className="p-6 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {lang === 'fr' ? 'Informations client' : 'Customer details'}
            </p>
            <p className="text-sm font-bold text-[#0B1537]">{customer.fullName}</p>
            <p className="text-slate-600 break-all">{customer.email}</p>
            {customer.phone && <p className="font-mono text-slate-600">{customer.phone}</p>}
          </div>

          <dl className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {lang === 'fr' ? 'Références de l’opération' : 'Transaction details'}
            </p>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">
                {tracking.kind === 'enrollment'
                  ? lang === 'fr'
                    ? 'N° inscription'
                    : 'Enrollment #'
                  : lang === 'fr'
                    ? 'N° commande'
                    : 'Order #'}
              </dt>
              <dd className="font-mono font-bold text-[#0B1537]">{documentNumber}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{lang === 'fr' ? 'Réf. transaction' : 'Payment ref.'}</dt>
              <dd className="font-mono font-semibold text-[#2563EB]">{payment.transactionReference}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{lang === 'fr' ? 'Moyen utilisé' : 'Payment method'}</dt>
              <dd className="font-medium text-[#0B1537] text-right">
                {paymentMethodLabel(payment.paymentMethod, lang)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{lang === 'fr' ? 'Date & heure' : 'Date & time'}</dt>
              <dd className="font-mono tabular-nums text-slate-700">
                {formatDateTime(payment.paidAt || payment.createdAt, lang)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{lang === 'fr' ? 'Statut actuel' : 'Status'}</dt>
              <dd className={`font-semibold text-right ${statusMeta.textClass}`}>
                {isPaid ? `${statusMeta.label} · ${orderMeta.label}` : statusMeta.label}
              </dd>
            </div>
          </dl>
        </div>

        {/* Itemized table */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">{lang === 'fr' ? 'Désignation' : 'Item'}</th>
                <th className="py-3 px-3 text-center">{lang === 'fr' ? 'Qté' : 'Qty'}</th>
                <th className="py-3 px-4 text-right">{lang === 'fr' ? 'Prix unit.' : 'Unit price'}</th>
                <th className="py-3 px-4 text-right">{lang === 'fr' ? 'Sous-total' : 'Subtotal'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {order
                ? order.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0B1537]">
                          {pickLang(lang, item.productTitle, item.productTitleEn)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {item.productCategory}
                          {item.fileFormat ? ` · ${item.fileFormat}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-center font-mono tabular-nums text-slate-700">
                        {item.quantity}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatXaf(item.unitPrice, lang)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-[#0B1537] whitespace-nowrap">
                        {formatXaf(item.subtotal, lang)}
                      </td>
                    </tr>
                  ))
                : enrollment && (
                    <tr>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0B1537]">
                          {enrollment.course
                            ? pickLang(lang, enrollment.course.title, enrollment.course.titleEn)
                            : `Formation (${enrollment.enrollmentNumber})`}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Ludo Academy
                          {enrollment.session ? ` · ${enrollment.session.title}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-center font-mono tabular-nums text-slate-700">1</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatXaf(baseAmt, lang)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-[#0B1537] whitespace-nowrap">
                        {formatXaf(baseAmt, lang)}
                      </td>
                    </tr>
                  )}
            </tbody>
          </table>
        </div>

        {/* Totals */}
        <div className="flex justify-end">
          <dl className="w-full sm:w-80 space-y-2 text-xs">
            <div className="flex items-center justify-between text-slate-600">
              <dt>{lang === 'fr' ? 'Sous-total initial' : 'Subtotal'}</dt>
              <dd className="font-mono tabular-nums">{formatXaf(baseAmt, lang)}</dd>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <dt>
                {lang === 'fr' ? 'Frais de service' : 'Service fees'}
                {(payment.feeRateBps || 0) > 0 ? ` (${feePct} %)` : ''}
              </dt>
              <dd className="font-mono tabular-nums">{formatXaf(feeAmt, lang)}</dd>
            </div>
            <div className="flex items-center justify-between pt-3 border-t-2 border-[#0B1537] text-sm font-bold text-[#0B1537]">
              <dt>
                {isPaid
                  ? lang === 'fr'
                    ? 'Total payé (FCFA)'
                    : 'Total paid (XAF)'
                  : lang === 'fr'
                    ? 'Montant total dû'
                    : 'Total amount due'}
              </dt>
              <dd className="font-mono text-base tabular-nums">{formatXaf(payment.amount, lang)}</dd>
            </div>
          </dl>
        </div>

        {/* Traceability footer */}
        {(payment.clientProofReference || beneficiary) && (
          <div className="pt-4 border-t border-slate-100 text-[11px] text-slate-500 flex flex-wrap gap-x-6 gap-y-1">
            {beneficiary && (
              <span>
                {lang === 'fr' ? 'Bénéficiaire : ' : 'Beneficiary: '}
                <strong className="text-slate-700">
                  {beneficiary.bankName || beneficiary.operatorName} — {beneficiary.beneficiaryName}
                </strong>
              </span>
            )}
            {payment.clientProofReference && (
              <span>
                {lang === 'fr' ? 'Réf. justificatif client : ' : 'Customer ref.: '}
                <strong className="font-mono text-slate-700">{payment.clientProofReference}</strong>
              </span>
            )}
          </div>
        )}

        <p className="text-[11px] text-slate-500 leading-relaxed bg-[#F8FAFC] border border-slate-200 rounded-lg px-3.5 py-2.5">
          {isPaid
            ? lang === 'fr'
              ? 'Paiement vérifié et confirmé par la direction financière LUDO_CONSULTING-TECHNOVA. Conservez ce reçu pour vos archives.'
              : 'Payment verified and confirmed by LUDO_CONSULTING-TECHNOVA finance administration.'
            : lang === 'fr'
              ? 'Attention : ce document est un récapitulatif provisoire et ne vaut pas preuve d’encaissement tant que le statut n’est pas « Paiement confirmé ».'
              : 'Notice: this is a provisional summary and does not constitute proof of payment until confirmed by administration.'}
        </p>
      </div>
    </div>
  );
}
