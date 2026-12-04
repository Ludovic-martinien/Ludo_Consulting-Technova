/**
 * Safe CSV export with UTF-8 BOM (opens cleanly in Excel) and CSV formula-injection neutralization,
 * plus safe HTML/text receipt download via Blob (no window.open needed).
 */
function neutralizeCell(raw: unknown): string {
  const str = raw === null || raw === undefined ? '' : String(raw);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<unknown>>
): void {
  const lines = [
    headers.map(neutralizeCell).join(';'),
    ...rows.map((row) => row.map(neutralizeCell).join(';')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeHtml(raw: unknown): string {
  const s = raw === null || raw === undefined ? '' : String(raw);
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function downloadTransactionReceipt(tx: {
  transactionReference: string;
  orderOrEnrollmentRef: string;
  userName: string;
  userEmail: string;
  itemLabel: string;
  baseAmount: number;
  serviceFeeAmount: number;
  feeRateBps: number;
  amount: number;
  paymentMethodLabel: string;
  beneficiaryLabel: string;
  paymentStatusLabel: string;
  clientProofReference?: string | null;
  paidAt?: string | null;
  createdAt: string;
  adminNote?: string | null;
}): void {
  const feePct = (tx.feeRateBps / 100).toFixed(tx.feeRateBps % 100 === 0 ? 0 : 1);
  const fmt = (n: number) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;
  const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>Reçu ${escapeHtml(tx.transactionReference)} — LUDO_CONSULTING</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #0B132B; background: #F8FAFC; padding: 32px; }
  .sheet { max-width: 680px; margin: 0 auto; background: #fff; border: 1px solid #CBD5E1; border-radius: 14px; overflow: hidden; }
  .head { background: #0B132B; color: #fff; padding: 28px 32px; border-bottom: 3px solid #C5A059; display: flex; justify-content: space-between; align-items: flex-start; }
  .head h1 { margin: 0; font-size: 20px; }
  .head p { margin: 4px 0 0; font-size: 12px; color: #CBD5E1; }
  .body { padding: 28px 32px; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; }
  th, td { text-align: left; padding: 10px 0; border-bottom: 1px solid #E2E8F0; font-size: 13px; }
  th { color: #64748B; font-weight: 500; width: 42%; }
  td { font-weight: 600; text-align: right; }
  .total th, .total td { font-size: 16px; color: #0B132B; border-top: 2px solid #0B132B; border-bottom: none; padding-top: 14px; }
  .foot { background: #F8FAFC; padding: 18px 32px; font-size: 11px; color: #64748B; border-top: 1px solid #E2E8F0; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="head">
      <div>
        <h1>LUDO_CONSULTING - TECHOVA</h1>
        <p>Innover - Développer - Réussir · Libreville, Gabon</p>
        <p>Tél. +241 06 65 42 35 · ludo.consulting3@gmail.com</p>
      </div>
      <div style="text-align:right">
        <div style="font-size:11px;color:#DFC07C;letter-spacing:0.12em;text-transform:uppercase">Reçu de transaction</div>
        <div style="font-family:monospace;font-size:15px;font-weight:700;margin-top:4px">${escapeHtml(tx.transactionReference)}</div>
      </div>
    </div>
    <div class="body">
      <table>
        <tr><th>Référence commande / inscription</th><td>${escapeHtml(tx.orderOrEnrollmentRef)}</td></tr>
        <tr><th>Client</th><td>${escapeHtml(tx.userName)} (${escapeHtml(tx.userEmail)})</td></tr>
        <tr><th>Objet (formation / produit)</th><td>${escapeHtml(tx.itemLabel)}</td></tr>
        <tr><th>Statut de la transaction</th><td>${escapeHtml(tx.paymentStatusLabel)}</td></tr>
        <tr><th>Moyen de paiement</th><td>${escapeHtml(tx.paymentMethodLabel)}</td></tr>
        <tr><th>Compte bénéficiaire</th><td>${escapeHtml(tx.beneficiaryLabel || 'Non spécifié')}</td></tr>
        <tr><th>Justificatif / Réf. client</th><td>${escapeHtml(tx.clientProofReference || 'Non transmis')}</td></tr>
        <tr><th>Date d'enregistrement</th><td>${escapeHtml(tx.createdAt)}</td></tr>
        ${tx.paidAt ? `<tr><th>Date de confirmation</th><td>${escapeHtml(tx.paidAt)}</td></tr>` : ''}
        <tr><th>Montant initial (HT / net)</th><td>${escapeHtml(fmt(tx.baseAmount))}</td></tr>
        <tr><th>Frais de service (${escapeHtml(feePct)} %)</th><td>${escapeHtml(fmt(tx.serviceFeeAmount))}</td></tr>
        <tr class="total"><th>Montant total</th><td>${escapeHtml(fmt(tx.amount))}</td></tr>
      </table>
      ${tx.adminNote ? `<p style="margin-top:18px;font-size:12px;color:#334155"><strong>Note administrative :</strong> ${escapeHtml(tx.adminNote)}</p>` : ''}
    </div>
    <div class="foot">
      Document généré depuis le back-office sécurisé LUDO_CONSULTING - TECHOVA. La confirmation d'encaissement fait foi uniquement après vérification officielle par l'administration.
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `recu-${tx.transactionReference}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
