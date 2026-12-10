import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Building2,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Handshake,
  Info,
  Landmark,
  Lock,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Zap,
} from 'lucide-react';
import { buildWhatsAppUrl, formatXaf, paymentStatusMeta } from '../../lib/format';
import type {
  CheckoutConfigResponse,
  Lang,
  PaymentBeneficiary,
  PaymentMethod,
  PaymentStatus,
} from '../../types/platform';
import { ProofUploader, type SelectedProofFile } from './ProofUploader';

interface CopyableFieldProps {
  label: string;
  value: string | null | undefined;
  mono?: boolean;
  highlight?: boolean;
  placeholder?: string;
  onCopied?: (label: string) => void;
  lang: Lang;
}

function CopyableField({
  label,
  value,
  mono = true,
  highlight = false,
  placeholder,
  onCopied,
  lang,
}: CopyableFieldProps) {
  const [copied, setCopied] = useState(false);
  const clean = (value || '').trim();

  const handleCopy = async () => {
    if (!clean) return;
    try {
      await navigator.clipboard.writeText(clean);
      setCopied(true);
      onCopied?.(label);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback for constrained iframes
      const ta = document.createElement('textarea');
      ta.value = clean;
      ta.className = 'fixed opacity-0 pointer-events-none';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        onCopied?.(label);
        window.setTimeout(() => setCopied(false), 1800);
      } finally {
        ta.remove();
      }
    }
  };

  return (
    <div
      className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border transition-colors ${
        highlight
          ? 'bg-[#EFF6FF] border-[#2563EB]/35'
          : 'bg-[#F8FAFC] border-slate-200/90'
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium text-slate-500">{label}</p>
        {clean ? (
          <p
            className={`text-sm font-semibold break-all mt-0.5 ${
              mono ? 'font-mono tabular-nums tracking-tight' : ''
            } ${highlight ? 'text-[#0B1537]' : 'text-[#0B1537]'}`}
          >
            {clean}
          </p>
        ) : (
          <p className="text-xs italic text-slate-400 mt-0.5">
            {placeholder || (lang === 'fr' ? 'À configurer par l’administration' : 'Pending admin setup')}
          </p>
        )}
      </div>
      {clean && (
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label={`${lang === 'fr' ? 'Copier' : 'Copy'} ${label}`}
          className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
            copied
              ? 'bg-emerald-600 border-emerald-600 text-white'
              : 'bg-white border-slate-200 text-[#0B1537] hover:border-[#2563EB] hover:text-[#2563EB]'
          }`}
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? (lang === 'fr' ? 'Copié' : 'Copied') : lang === 'fr' ? 'Copier' : 'Copy'}</span>
        </button>
      )}
    </div>
  );
}

interface PaymentMethodSelectorProps {
  selected: PaymentMethod;
  onSelect: (method: PaymentMethod) => void;
  lang: Lang;
  disabled?: boolean;
  compact?: boolean;
  saspayConfig?: CheckoutConfigResponse['saspay'] | null;
}

const METHOD_OPTIONS: Array<{
  key: PaymentMethod;
  titleFr: string;
  titleEn: string;
  descFr: string;
  descEn: string;
  delayFr: string;
  delayEn: string;
  icon: typeof Landmark;
  accentBg: string;
  accentText: string;
}> = [
  {
    key: 'saspay',
    titleFr: 'SasPay (En ligne)',
    titleEn: 'SasPay (Online)',
    descFr: 'Mobile Money & Carte bancaire avec page sécurisée et confirmation automatique',
    descEn: 'Mobile Money & Card via secure hosted checkout with automatic confirmation',
    delayFr: 'Confirmation temps réel',
    delayEn: 'Real-time confirmation',
    icon: Zap,
    accentBg: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80',
    accentText: 'text-emerald-700',
  },
  {
    key: 'bank_transfer',
    titleFr: 'Virement bancaire',
    titleEn: 'Bank transfer',
    descFr: 'Coordonnées RIB/IBAN dédiées, référence unique & dépôt de bordereau',
    descEn: 'Dedicated bank details, unique reference & receipt upload',
    delayFr: 'Validation manuelle · 72h',
    delayEn: 'Manual review · 72h',
    icon: Landmark,
    accentBg: 'bg-[#0B1537] text-[#C5A059]',
    accentText: 'text-[#0B1537]',
  },
  {
    key: 'airtel_money',
    titleFr: 'Airtel Money',
    titleEn: 'Airtel Money',
    descFr: 'Transfert Mobile Money avec référence & vérification rapide',
    descEn: 'Mobile Money transfer with reference & manual verification',
    delayFr: 'Mode manuel · 48h',
    delayEn: 'Manual mode · 48h',
    icon: Smartphone,
    accentBg: 'bg-rose-50 text-rose-700 border border-rose-200/80',
    accentText: 'text-rose-700',
  },
  {
    key: 'moov_money',
    titleFr: 'Moov Money',
    titleEn: 'Moov Money',
    descFr: 'Transfert Mobile Money avec référence & suivi en direct',
    descEn: 'Mobile Money transfer with reference & live tracking',
    delayFr: 'Mode manuel · 48h',
    delayEn: 'Manual mode · 48h',
    icon: Smartphone,
    accentBg: 'bg-sky-50 text-sky-700 border border-sky-200/80',
    accentText: 'text-sky-700',
  },
  {
    key: 'bank_card',
    titleFr: 'Carte bancaire',
    titleEn: 'Bank card',
    descFr: 'Passerelle Visa / Mastercard via agrégateur en préparation',
    descEn: 'Visa / Mastercard gateway via aggregator pending',
    delayFr: 'Coordination manuelle',
    delayEn: 'Manual coordination',
    icon: CreditCard,
    accentBg: 'bg-indigo-50 text-indigo-700 border border-indigo-200/80',
    accentText: 'text-indigo-700',
  },
  {
    key: 'other',
    titleFr: 'Autre moyen convenu',
    titleEn: 'Other agreed method',
    descFr: 'Règlement en agence à Libreville ou transfert partenaire',
    descEn: 'Office settlement in Libreville or partner transfer',
    delayFr: 'Sur accord préalable',
    delayEn: 'By arrangement',
    icon: Handshake,
    accentBg: 'bg-amber-50 text-amber-800 border border-amber-200/80',
    accentText: 'text-amber-800',
  },
];

export function PaymentMethodSelector({
  selected,
  onSelect,
  lang,
  disabled,
  compact = false,
  saspayConfig,
}: PaymentMethodSelectorProps) {
  return (
    <div
      role="radiogroup"
      aria-label={lang === 'fr' ? 'Choisir un moyen de paiement' : 'Choose payment method'}
      className={
        compact
          ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5'
          : 'grid grid-cols-1 sm:grid-cols-2 gap-3'
      }
    >
      {METHOD_OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = selected === opt.key;
        const delayText =
          opt.key === 'saspay' && saspayConfig
            ? !saspayConfig.configured
              ? lang === 'fr'
                ? 'En attente de configuration serveur'
                : 'Awaiting server config'
              : saspayConfig.environment === 'sandbox'
                ? lang === 'fr'
                  ? 'Mode Sandbox · Confirmation auto'
                  : 'Sandbox mode · Auto verify'
                : lang === 'fr'
                  ? 'Confirmation temps réel'
                  : 'Real-time confirmation'
            : lang === 'fr'
              ? opt.delayFr
              : opt.delayEn;
        return (
          <button
            key={opt.key}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onSelect(opt.key)}
            className={`group text-left rounded-2xl border p-4 transition-all cursor-pointer disabled:opacity-50 ${
              active
                ? 'border-[#2563EB] bg-[#EFF6FF]/65 ring-2 ring-[#2563EB]/20 shadow-xs'
                : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <span
                  className={`w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0 ${opt.accentBg}`}
                >
                  <Icon className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#0B1537] leading-snug">
                    {lang === 'fr' ? opt.titleFr : opt.titleEn}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-snug">
                    {lang === 'fr' ? opt.descFr : opt.descEn}
                  </p>
                  <p className="text-[11px] font-medium text-slate-400 mt-1.5">{delayText}</p>
                </div>
              </div>
              <span
                className={`w-5 h-5 rounded-full border inline-flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                  active
                    ? 'border-[#2563EB] bg-[#2563EB] text-white'
                    : 'border-slate-300 bg-white group-hover:border-slate-400'
                }`}
              >
                {active && <Check className="w-3 h-3" />}
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export interface PaymentMethodWorkspaceProps {
  mode: 'preview' | 'active';
  method: PaymentMethod;
  amount: number;
  baseAmount: number;
  serviceFeeAmount: number;
  feeRateBps: number;
  transactionReference?: string;
  documentNumber?: string;
  paymentStatus?: PaymentStatus;
  beneficiaries: PaymentBeneficiary[];
  selectedBeneficiaryId: number | null;
  onSelectBeneficiary?: (id: number) => void;
  onSwitchMethod?: (method: PaymentMethod) => void;
  notices?: CheckoutConfigResponse['notices'] | null;
  saspayConfig?: CheckoutConfigResponse['saspay'] | null;
  providerEnvironment?: string | null;
  providerCheckoutId?: string | null;
  providerCheckoutUrl?: string | null;
  providerStatusRaw?: string | null;
  onLaunchSasPay?: () => Promise<void>;
  launchingSasPay?: boolean;
  onVerifySasPay?: () => Promise<void>;
  verifyingSasPay?: boolean;
  lang: Lang;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  // Active-mode actions
  onMarkInitiated?: () => Promise<void>;
  initiating?: boolean;
  onSubmitProof?: (payload: {
    clientProofReference: string;
    clientProofNote: string;
    proofFile: SelectedProofFile | null;
  }) => Promise<void>;
  submittingProof?: boolean;
  initialProofRef?: string;
  initialProofNote?: string;
  existingFileName?: string | null;
  existingMimeType?: string | null;
  existingSizeBytes?: number | null;
}

export function PaymentMethodWorkspace({
  mode,
  method,
  amount,
  baseAmount,
  serviceFeeAmount,
  feeRateBps,
  transactionReference,
  documentNumber,
  paymentStatus = 'pending',
  beneficiaries,
  selectedBeneficiaryId,
  onSelectBeneficiary,
  onSwitchMethod,
  notices,
  saspayConfig,
  providerEnvironment,
  providerCheckoutId,
  providerStatusRaw,
  onLaunchSasPay,
  launchingSasPay = false,
  onVerifySasPay,
  verifyingSasPay = false,
  lang,
  onToast,
  onMarkInitiated,
  initiating = false,
  onSubmitProof,
  submittingProof = false,
  initialProofRef = '',
  initialProofNote = '',
  existingFileName,
  existingMimeType,
  existingSizeBytes,
}: PaymentMethodWorkspaceProps) {
  const [proofRef, setProofRef] = useState(initialProofRef);
  const [proofNote, setProofNote] = useState(initialProofNote);
  const [proofFile, setProofFile] = useState<SelectedProofFile | null>(null);

  const mobileMoneyAccounts = useMemo(
    () => beneficiaries.filter((b) => b.methodType === 'mobile_money' && b.isActive),
    [beneficiaries]
  );

  const bankAccounts = useMemo(
    () => beneficiaries.filter((b) => b.methodType === 'bank_transfer'),
    [beneficiaries]
  );

  const activeBankAccount = useMemo(() => {
    const active = bankAccounts.find((b) => b.id === selectedBeneficiaryId && b.isActive);
    if (active) return active;
    return bankAccounts.find((b) => b.isActive) || bankAccounts[0] || null;
  }, [bankAccounts, selectedBeneficiaryId]);

  const selectedMobileAccount = useMemo(() => {
    const byId = mobileMoneyAccounts.find((b) => b.id === selectedBeneficiaryId);
    if (byId) return byId;
    if (method === 'airtel_money' || method === 'moov_money') {
      const needle = method === 'airtel_money' ? 'airtel' : 'moov';
      const verifiedMatch = mobileMoneyAccounts.find(
        (b) => b.operatorVerified && b.operatorName.toLowerCase().includes(needle)
      );
      if (verifiedMatch) return verifiedMatch;
    }
    return mobileMoneyAccounts[0] || null;
  }, [mobileMoneyAccounts, selectedBeneficiaryId, method]);

  const handleCopied = (label: string) => {
    onToast(
      lang === 'fr' ? `${label} copié dans le presse-papiers.` : `${label} copied to clipboard.`,
      'info'
    );
  };

  const whatsappUrl = buildWhatsAppUrl(
    notices?.whatsappNumber || '24106654235',
    `Bonjour LUDO_CONSULTING-TECHNOVA, je souhaite coordonner le règlement ${
      documentNumber ? `(${documentNumber}` : '('
    }${transactionReference ? ` · réf. ${transactionReference}` : ''}) d’un montant de ${formatXaf(amount, 'fr')}.`
  );

  const bankHasCoordinates = Boolean(
    activeBankAccount &&
      activeBankAccount.isActive &&
      (activeBankAccount.iban?.trim() ||
        activeBankAccount.accountNumber?.trim() ||
        activeBankAccount.receptionNumber?.trim())
  );

  const canSubmitProof =
    mode === 'active' &&
    method !== 'saspay' &&
    ['pending', 'initiated', 'processing', 'failed'].includes(paymentStatus);

  const saspayEnv =
    providerEnvironment === 'live' || providerEnvironment === 'sandbox'
      ? providerEnvironment
      : saspayConfig?.environment || 'sandbox';
  const saspayConfigured = saspayConfig ? saspayConfig.configured : true;

  const statusMeta = paymentStatusMeta(paymentStatus, lang);

  const handleProofSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitProof) return;
    const trimmed = proofRef.trim();
    if (trimmed.length < 3) {
      onToast(
        lang === 'fr'
          ? 'Veuillez saisir la référence exacte de votre transaction (min. 3 caractères).'
          : 'Please enter your exact transaction reference (min. 3 chars).',
        'error'
      );
      return;
    }
    await onSubmitProof({
      clientProofReference: trimmed,
      clientProofNote: proofNote.trim(),
      proofFile,
    });
    setProofFile(null);
  };

  return (
    <div className="space-y-5">
      {/* ===================================================================
       * 0. SASPAY HOSTED CHECKOUT GATEWAY
       * =================================================================== */}
      {method === 'saspay' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-6 py-5 bg-gradient-to-r from-[#0B1537] to-[#13255B] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 inline-flex items-center justify-center shrink-0">
                <Zap className="w-5 h-5" />
              </span>
              <div>
                <p className="text-[11px] font-medium text-emerald-300">
                  {lang === 'fr'
                    ? `Passerelle SasPay · ${saspayEnv === 'live' ? 'Production' : 'Sandbox'}`
                    : `SasPay Gateway · ${saspayEnv === 'live' ? 'Live' : 'Sandbox'}`}
                </p>
                <h3 className="font-display text-lg font-bold">
                  {lang === 'fr'
                    ? 'Paiement sécurisé en ligne via SasPay'
                    : 'Secure online payment via SasPay'}
                </h3>
              </div>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-[11px] text-blue-200">
                {lang === 'fr' ? 'Montant exact à régler' : 'Exact total due'}
              </p>
              <p className="font-mono text-xl font-extrabold tabular-nums">
                {formatXaf(amount, lang)}
              </p>
            </div>
          </div>

          <div className="p-6 space-y-5">
            {!saspayConfigured && (
              <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 flex items-start gap-3 text-xs text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <p className="font-bold">
                    {lang === 'fr'
                      ? 'Passerelle SasPay temporairement indisponible'
                      : 'SasPay gateway temporarily unavailable'}
                  </p>
                  <p className="leading-relaxed">
                    {lang === 'fr'
                      ? 'La passerelle SasPay n’est pas encore activée sur le serveur. Vous pouvez choisir Airtel Money, Moov Money ou le virement bancaire en attendant.'
                      : 'The SasPay payment gateway is not enabled on the server yet. Please select a manual payment method meanwhile.'}
                  </p>
                </div>
              </div>
            )}

            {saspayConfigured && saspayEnv === 'sandbox' && (
              <div className="p-3.5 rounded-xl border border-blue-200 bg-[#EFF6FF] flex items-start gap-2.5 text-xs text-[#102A56]">
                <Info className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  {lang === 'fr'
                    ? 'Environnement SasPay Sandbox actif : les règlements passent par l’espace de test SasPay sans débit réel.'
                    : 'SasPay Sandbox environment active: transactions use test mode without real charges.'}
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200">
                <p className="text-[11px] text-slate-500">
                  {lang === 'fr' ? 'Montant initial' : 'Subtotal'}
                </p>
                <p className="font-mono font-bold text-[#0B1537] mt-0.5">
                  {formatXaf(baseAmount, lang)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200">
                <p className="text-[11px] text-slate-500">
                  {lang === 'fr'
                    ? `Frais (${(feeRateBps / 100).toFixed(1)} %)`
                    : `Service fee (${(feeRateBps / 100).toFixed(1)}%)`}
                </p>
                <p className="font-mono font-bold text-[#A9833C] mt-0.5">
                  {formatXaf(serviceFeeAmount, lang)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200">
                <p className="text-[11px] text-slate-500">
                  {lang === 'fr' ? 'Confirmation' : 'Confirmation'}
                </p>
                <p className="font-semibold text-emerald-700 mt-0.5">
                  {lang === 'fr' ? 'Automatique (Webhook & API)' : 'Automatic (Webhook & API)'}
                </p>
              </div>
            </div>

            {mode === 'preview' ? (
              <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-4 space-y-2 text-xs text-slate-600">
                <p className="font-bold text-[#0B1537]">
                  {lang === 'fr' ? 'Déroulement du paiement SasPay' : 'How SasPay checkout works'}
                </p>
                <ol className="space-y-1.5 list-decimal list-inside leading-relaxed">
                  <li>
                    {lang === 'fr'
                      ? 'Validez votre commande pour ouvrir votre page de paiement sécurisée SasPay.'
                      : 'Confirm your order to open your secure SasPay hosted checkout page.'}
                  </li>
                  <li>
                    {lang === 'fr'
                      ? 'Réglez par Mobile Money ou carte bancaire directement sur SasPay.'
                      : 'Pay using Mobile Money or bank card directly on SasPay.'}
                  </li>
                  <li>
                    {lang === 'fr'
                      ? 'Dès confirmation vérifiée par notre serveur, vos formations ou téléchargements sont immédiatement débloqués.'
                      : 'Once server-verified, your courses or downloads unlock immediately.'}
                  </li>
                </ol>
              </div>
            ) : (
              <div className="space-y-4">
                {providerCheckoutId && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <CopyableField
                      lang={lang}
                      label={lang === 'fr' ? 'Session SasPay' : 'SasPay session'}
                      value={providerCheckoutId}
                      onCopied={handleCopied}
                    />
                    <CopyableField
                      lang={lang}
                      label={lang === 'fr' ? 'Dernier statut prestataire' : 'Last provider status'}
                      value={providerStatusRaw || 'PENDING'}
                      onCopied={handleCopied}
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  {onLaunchSasPay && (
                    <button
                      type="button"
                      disabled={launchingSasPay || !saspayConfigured}
                      onClick={() => void onLaunchSasPay()}
                      className="h-11 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>
                        {launchingSasPay
                          ? lang === 'fr'
                            ? 'Redirection vers SasPay...'
                            : 'Redirecting to SasPay...'
                          : providerCheckoutId
                            ? lang === 'fr'
                              ? 'Reprendre le paiement sur SasPay'
                              : 'Resume payment on SasPay'
                            : lang === 'fr'
                              ? 'Payer maintenant avec SasPay'
                              : 'Pay now with SasPay'}
                      </span>
                    </button>
                  )}

                  {onVerifySasPay && providerCheckoutId && (
                    <button
                      type="button"
                      disabled={verifyingSasPay || !saspayConfigured}
                      onClick={() => void onVerifySasPay()}
                      className="h-11 px-4 rounded-xl border border-slate-300 bg-white hover:border-[#2563EB] hover:text-[#2563EB] text-[#0B1537] text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-4 h-4 ${verifyingSasPay ? 'animate-spin' : ''}`} />
                      <span>
                        {verifyingSasPay
                          ? lang === 'fr'
                            ? 'Vérification auprès de SasPay...'
                            : 'Checking with SasPay...'
                          : lang === 'fr'
                            ? 'Vérifier le paiement SasPay'
                            : 'Verify SasPay payment'}
                      </span>
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-slate-500 flex items-start gap-1.5 leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-[#C5A059] shrink-0 mt-0.5" />
                  <span>
                    {lang === 'fr'
                      ? 'La confirmation finale est validée exclusivement côté serveur après retour API SasPay ou webhook HMAC signé — aucun justificatif manuel n’est requis.'
                      : 'Final confirmation is strictly server-verified via SasPay API or signed webhook — no manual receipt upload required.'}
                  </span>
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================
       * A. VIREMENT BANCAIRE
       * =================================================================== */}
      {method === 'bank_transfer' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          {/* Executive Navy Bank Card Header */}
          <div className="bg-gradient-to-br from-[#0B1537] via-[#102A56] to-[#1D3B72] text-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl bg-white/10 border border-white/15 inline-flex items-center justify-center text-[#C5A059]">
                  <Landmark className="w-5 h-5" />
                </span>
                <div>
                  <p className="text-[11px] font-medium text-blue-200">
                    {lang === 'fr' ? 'Interface dédiée · Virement bancaire' : 'Dedicated Bank Transfer'}
                  </p>
                  <h3 className="font-display text-lg font-bold tracking-tight">
                    {bankHasCoordinates
                      ? activeBankAccount?.bankName || activeBankAccount?.operatorName
                      : lang === 'fr'
                        ? 'Virement bancaire · Coordonnées LUDO_CONSULTING'
                        : 'Bank Transfer · LUDO_CONSULTING'}
                  </h3>
                </div>
              </div>

              <div className="text-left sm:text-right">
                <p className="text-[11px] text-blue-200">
                  {lang === 'fr' ? 'Montant exact à virer' : 'Exact amount to transfer'}
                </p>
                <p className="font-mono text-2xl font-extrabold tabular-nums text-white mt-0.5">
                  {formatXaf(amount, lang)}
                </p>
                {serviceFeeAmount > 0 && (
                  <p className="text-[11px] text-blue-200/90 font-mono tabular-nums">
                    {formatXaf(baseAmount, lang)} + {formatXaf(serviceFeeAmount, lang)} (
                    {(feeRateBps / 100).toFixed(1)} %)
                  </p>
                )}
              </div>
            </div>

            {mode === 'active' && (
              <div className="mt-4 pt-3.5 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-blue-100">
                  {lang === 'fr' ? 'Statut actuel :' : 'Current status:'}{' '}
                  <strong className="text-white">{statusMeta.label}</strong>
                </span>
                <span className="text-[#C5A059] font-medium">
                  {lang === 'fr'
                    ? 'Vérification manuelle par la comptabilité (délai 72h)'
                    : 'Manual finance verification (72h window)'}
                </span>
              </div>
            )}
          </div>

          <div className="p-6 space-y-5">
            {!bankHasCoordinates && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-xs text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                <div className="space-y-1.5 leading-relaxed">
                  <p className="font-semibold">
                    {lang === 'fr'
                      ? 'Coordonnées bancaires en cours de finalisation dans le back-office'
                      : 'Bank account coordinates pending admin configuration'}
                  </p>
                  <p>
                    {lang === 'fr'
                      ? 'Pour garantir des informations 100 % exactes, aucun RIB/IBAN fictif n’est affiché. Vous pouvez tout de même enregistrer votre commande en virement bancaire et obtenir le RIB officiel sur demande immédiate, ou choisir Mobile Money.'
                      : 'To ensure 100% accuracy, no placeholder IBAN is shown. You can register this bank transfer order and request the official RIB from our team, or switch to Mobile Money.'}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {whatsappUrl && (
                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#0B1537] text-white font-semibold hover:bg-[#2563EB] transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        {lang === 'fr' ? 'Demander le RIB officiel sur WhatsApp' : 'Request official RIB'}
                      </a>
                    )}
                    {onSwitchMethod && (
                      <button
                        type="button"
                        onClick={() => onSwitchMethod('airtel_money')}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white border border-amber-300 text-amber-950 font-semibold hover:bg-amber-100/60 cursor-pointer"
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        {lang === 'fr' ? 'Basculer vers Mobile Money' : 'Switch to Mobile Money'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Structured Beneficiary Bank Coordinates */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#2563EB]" />
                  {lang === 'fr' ? 'Coordonnées bancaires du bénéficiaire' : 'Beneficiary bank details'}
                </h4>
                {bankAccounts.filter((b) => b.isActive).length > 1 && onSelectBeneficiary && (
                  <select
                    value={activeBankAccount?.id || ''}
                    onChange={(e) => onSelectBeneficiary(Number(e.target.value))}
                    className="h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-white text-[#0B1537]"
                  >
                    {bankAccounts
                      .filter((b) => b.isActive)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.bankName || b.operatorName}
                        </option>
                      ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <CopyableField
                  lang={lang}
                  mono={false}
                  label={lang === 'fr' ? 'Banque' : 'Bank name'}
                  value={
                    bankHasCoordinates
                      ? activeBankAccount?.bankName || activeBankAccount?.operatorName
                      : ''
                  }
                  onCopied={handleCopied}
                />
                <CopyableField
                  lang={lang}
                  mono={false}
                  label={lang === 'fr' ? 'Titulaire du compte' : 'Account holder'}
                  value={bankHasCoordinates ? activeBankAccount?.beneficiaryName : ''}
                  onCopied={handleCopied}
                />
                <CopyableField
                  lang={lang}
                  label={lang === 'fr' ? 'Numéro de compte / RIB' : 'Account number'}
                  value={
                    bankHasCoordinates
                      ? activeBankAccount?.accountNumber || activeBankAccount?.receptionNumber
                      : ''
                  }
                  onCopied={handleCopied}
                />
                <CopyableField
                  lang={lang}
                  label="IBAN"
                  value={bankHasCoordinates ? activeBankAccount?.iban : ''}
                  placeholder={lang === 'fr' ? 'Non renseigné / si applicable' : 'If applicable'}
                  onCopied={handleCopied}
                />
                <CopyableField
                  lang={lang}
                  label="Code SWIFT / BIC"
                  value={bankHasCoordinates ? activeBankAccount?.swiftBic : ''}
                  placeholder={lang === 'fr' ? 'Pour virements internationaux' : 'For international wires'}
                  onCopied={handleCopied}
                />
                <CopyableField
                  lang={lang}
                  mono={false}
                  label={lang === 'fr' ? 'Agence / Guichet' : 'Branch'}
                  value={bankHasCoordinates ? activeBankAccount?.branchName : ''}
                  placeholder={lang === 'fr' ? 'Libreville, Gabon' : 'Optional'}
                  onCopied={handleCopied}
                />
              </div>

              {/* Exact amount & unique transaction reference */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <CopyableField
                  lang={lang}
                  highlight
                  label={lang === 'fr' ? 'Montant exact (FCFA)' : 'Exact amount (XAF)'}
                  value={String(amount)}
                  onCopied={handleCopied}
                />
                <CopyableField
                  lang={lang}
                  highlight
                  label={
                    lang === 'fr'
                      ? 'Référence unique (motif obligatoire)'
                      : 'Unique reference (required memo)'
                  }
                  value={transactionReference || ''}
                  placeholder={
                    lang === 'fr'
                      ? 'Générée automatiquement après validation'
                      : 'Auto-generated once order is created'
                  }
                  onCopied={handleCopied}
                />
              </div>
            </div>

            {/* Step-by-step clear transfer guide */}
            <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-4 space-y-3">
              <p className="text-xs font-bold text-[#0B1537]">
                {lang === 'fr'
                  ? 'Instructions étape par étape pour réussir votre virement'
                  : 'Step-by-step bank transfer guide'}
              </p>
              <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-600">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-md bg-[#0B1537] text-white font-mono text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    {lang === 'fr'
                      ? 'Enregistrez le bénéficiaire depuis votre application bancaire ou au guichet.'
                      : 'Add the beneficiary inside your banking app or at a branch.'}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-md bg-[#0B1537] text-white font-mono text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    {lang === 'fr'
                      ? `Effectuez le virement du montant exact (${formatXaf(amount, 'fr')}), frais bancaires à votre charge.`
                      : `Transfer the exact amount (${formatXaf(amount, 'en')}).`}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-md bg-[#0B1537] text-white font-mono text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span>
                    {lang === 'fr'
                      ? 'Copiez impérativement votre référence unique dans le libellé / motif du virement.'
                      : 'Include your unique transaction reference in the wire memo.'}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-md bg-[#0B1537] text-white font-mono text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                    4
                  </span>
                  <span>
                    {lang === 'fr'
                      ? 'Déposez le bordereau ou la capture ci-dessous pour accélérer la validation.'
                      : 'Upload your transfer slip or receipt below for verification.'}
                  </span>
                </li>
              </ol>
              {activeBankAccount?.instructions && (
                <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-200/80">
                  {activeBankAccount.instructions}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
       * B. MOBILE MONEY (AIRTEL MONEY / MOOV MONEY — STRICT COMPLIANCE)
       * =================================================================== */}
      {(method === 'airtel_money' || method === 'moov_money') && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div
            className={`p-6 text-white ${
              method === 'airtel_money'
                ? 'bg-gradient-to-br from-[#0B1537] via-[#1C1B43] to-[#6B1228]'
                : 'bg-gradient-to-br from-[#0B1537] via-[#102A56] to-[#0B4F8A]'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl bg-white/12 border border-white/15 inline-flex items-center justify-center text-white">
                  <Smartphone className="w-5 h-5" />
                </span>
                <div>
                  <p className="text-[11px] text-white/75">
                    {lang === 'fr' ? 'Interface dédiée · Mobile Money' : 'Dedicated Mobile Money'}
                  </p>
                  <h3 className="font-display text-lg font-bold tracking-tight">
                    {method === 'airtel_money' ? 'Airtel Money' : 'Moov Money'}
                  </h3>
                </div>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-[11px] text-white/75">
                  {lang === 'fr' ? 'Montant exact à envoyer' : 'Exact amount to send'}
                </p>
                <p className="font-mono text-2xl font-extrabold tabular-nums mt-0.5">
                  {formatXaf(amount, lang)}
                </p>
                {serviceFeeAmount > 0 && (
                  <p className="text-[11px] text-white/80 font-mono tabular-nums">
                    {formatXaf(baseAmount, lang)} + {formatXaf(serviceFeeAmount, lang)} (
                    {(feeRateBps / 100).toFixed(1)} %)
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="p-6 space-y-5">
            {/* Honesty & compliance banner for unverified provisional numbers */}
            {mobileMoneyAccounts.some(
              (a) => !a.operatorVerified || a.accountKind === 'personal_provisional'
            ) && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 flex items-start gap-2.5 text-xs text-amber-950">
                <Info className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                <p className="leading-relaxed">
                  <strong>
                    {lang === 'fr'
                      ? 'Transparence comptes de réception :'
                      : 'Reception account transparency:'}
                  </strong>{' '}
                  {lang === 'fr'
                    ? 'les numéros ci-dessous sont actuellement enregistrés en configuration personnelle provisoire (sans attribution automatique d’opérateur tant que l’administration ne l’a pas vérifiée). Sélectionnez le numéro correspondant à votre réseau avant d’effectuer le transfert.'
                    : 'The numbers below are provisional personal accounts without automated operator attribution until verified by administration. Confirm the matching network before transferring.'}
                </p>
              </div>
            )}

            {/* Available reception accounts from PostgreSQL */}
            {mobileMoneyAccounts.length > 0 ? (
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {lang === 'fr'
                    ? 'Compte(s) de réception configuré(s)'
                    : 'Configured reception account(s)'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {mobileMoneyAccounts.map((acc) => {
                    const isSelected = selectedMobileAccount?.id === acc.id;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => onSelectBeneficiary?.(acc.id)}
                        className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                          isSelected
                            ? 'border-[#2563EB] bg-[#EFF6FF]/65 ring-2 ring-[#2563EB]/15'
                            : 'border-slate-200 bg-[#F8FAFC] hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#0B1537] inline-flex items-center gap-1.5">
                            {acc.operatorVerified ? (
                              <BadgeCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            )}
                            {acc.operatorVerified
                              ? acc.operatorName
                              : lang === 'fr'
                                ? 'Opérateur à vérifier'
                                : 'Operator to verify'}
                          </span>
                          <span className="text-[10.5px] font-mono text-slate-400">{acc.code}</span>
                        </div>
                        <p className="font-mono text-lg font-extrabold tabular-nums text-[#0B1537] mt-2">
                          {acc.receptionNumber || '—'}
                        </p>
                        <p className="text-[11px] text-slate-600 mt-0.5 truncate">
                          {acc.beneficiaryName}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-1">
                          {acc.accountKind === 'merchant_official'
                            ? lang === 'fr'
                              ? 'Compte marchand officiel'
                              : 'Official merchant account'
                            : lang === 'fr'
                              ? 'Compte personnel provisoire'
                              : 'Provisional personal account'}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {selectedMobileAccount && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                    <CopyableField
                      lang={lang}
                      highlight
                      label={lang === 'fr' ? 'Numéro à créditer' : 'Number to credit'}
                      value={selectedMobileAccount.receptionNumber}
                      onCopied={handleCopied}
                    />
                    <CopyableField
                      lang={lang}
                      label={lang === 'fr' ? 'Montant exact (FCFA)' : 'Exact amount (XAF)'}
                      value={String(amount)}
                      onCopied={handleCopied}
                    />
                    <CopyableField
                      lang={lang}
                      label={lang === 'fr' ? 'Réf. de suivi' : 'Tracking ref.'}
                      value={transactionReference || ''}
                      placeholder={lang === 'fr' ? 'Après validation' : 'After submit'}
                      onCopied={handleCopied}
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-600">
                {lang === 'fr'
                  ? 'Aucun numéro Mobile Money actif n’est encore configuré. Contactez l’équipe via WhatsApp pour obtenir le numéro de réception.'
                  : 'No active Mobile Money number is configured yet.'}
              </div>
            )}

            {/* Step-by-step Mobile Money instructions */}
            <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-4 space-y-2.5 text-xs text-slate-600">
              <p className="font-bold text-[#0B1537]">
                {lang === 'fr' ? 'Procédure de règlement Mobile Money' : 'Mobile Money steps'}
              </p>
              <ol className="space-y-1.5 list-decimal list-inside leading-relaxed">
                <li>
                  {lang === 'fr'
                    ? `Ouvrez votre menu ${method === 'airtel_money' ? 'Airtel Money' : 'Moov Money'} sur votre téléphone.`
                    : `Open your ${method === 'airtel_money' ? 'Airtel Money' : 'Moov Money'} menu.`}
                </li>
                <li>
                  {lang === 'fr'
                    ? `Envoyez exactement ${formatXaf(amount, 'fr')} vers le numéro sélectionné ci-dessus (en vérifiant que l’opérateur correspond).`
                    : `Send exactly ${formatXaf(amount, 'en')} to the selected number above.`}
                </li>
                <li>
                  {lang === 'fr'
                    ? 'Conservez l’ID de transaction figurant dans le SMS de confirmation opérateur.'
                    : 'Keep the transaction ID from your confirmation SMS.'}
                </li>
                <li>
                  {lang === 'fr'
                    ? 'Renseignez cet ID (et joignez la capture si disponible) afin que notre équipe valide manuellement votre accès.'
                    : 'Submit that ID (and screenshot if available) for manual administrator approval.'}
                </li>
              </ol>
              {selectedMobileAccount?.instructions && (
                <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-200/80">
                  {selectedMobileAccount.instructions}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
       * C. CARTE BANCAIRE (HONEST AGGREGATOR-PENDING EXPERIENCE)
       * =================================================================== */}
      {method === 'bank_card' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="p-6 grid grid-cols-1 md:grid-cols-5 gap-6 items-center bg-gradient-to-br from-[#F8FAFC] to-[#EFF6FF]/60 border-b border-slate-200">
            <div className="md:col-span-3 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
                {lang === 'fr'
                  ? 'Carte Visa / Mastercard · Passerelle en préparation'
                  : 'Visa / Mastercard · Gateway pending'}
              </p>
              <h3 className="font-display text-lg font-bold text-[#0B1537]">
                {lang === 'fr'
                  ? 'Paiement par carte via agrégateur sécurisé'
                  : 'Card payment via certified aggregator'}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {lang === 'fr'
                  ? 'Par sécurité, LUDO_CONSULTING ne collecte jamais votre numéro de carte bancaire sur ce formulaire tant que la passerelle agréée n’est pas activée. Vous pouvez finaliser la commande pour recevoir un lien de règlement sécurisé ou choisir un autre moyen immédiat.'
                  : 'For your security, we never collect raw card numbers directly while our payment aggregator is being finalized. You may place the order for manual coordination or switch to another method.'}
              </p>
            </div>

            {/* Sleek non-interactive visual card summary */}
            <div className="md:col-span-2 rounded-2xl bg-gradient-to-br from-[#0B1537] to-[#1D4ED8] text-white p-5 shadow-md space-y-5">
              <div className="flex items-center justify-between">
                <span className="w-8 h-6 rounded bg-[#C5A059]/85 inline-block" />
                <Lock className="w-4 h-4 text-blue-200" />
              </div>
              <div>
                <p className="font-mono text-xs tracking-widest text-blue-200">•••• •••• •••• ••••</p>
                <p className="font-mono text-lg font-bold tabular-nums mt-1">
                  {formatXaf(amount, lang)}
                </p>
              </div>
              <div className="flex items-center justify-between text-[10px] text-blue-200 uppercase tracking-wider">
                <span>LUDO_CONSULTING</span>
                <span>3D Secure</span>
              </div>
            </div>
          </div>

          <div className="p-6 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap gap-2">
              {onSwitchMethod && (
                <>
                  <button
                    type="button"
                    onClick={() => onSwitchMethod('bank_transfer')}
                    className="h-9 px-3.5 rounded-lg bg-[#0B1537] hover:bg-[#102A56] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Landmark className="w-3.5 h-3.5 text-[#C5A059]" />
                    {lang === 'fr' ? 'Payer par virement bancaire' : 'Pay by bank transfer'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSwitchMethod('airtel_money')}
                    className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:border-[#2563EB] text-[#0B1537] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Smartphone className="w-3.5 h-3.5 text-[#2563EB]" />
                    {lang === 'fr' ? 'Payer via Mobile Money' : 'Pay with Mobile Money'}
                  </button>
                </>
              )}
            </div>
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-[#2563EB] hover:underline"
              >
                <MessageCircle className="w-4 h-4" />
                {lang === 'fr' ? 'Contacter le service client' : 'Contact support'}
              </a>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================
       * D. AUTRE MOYEN CONVENU
       * =================================================================== */}
      {method === 'other' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 inline-flex items-center justify-center shrink-0">
                <Handshake className="w-5 h-5" />
              </span>
              <div>
                <h3 className="font-display text-base font-bold text-[#0B1537]">
                  {lang === 'fr' ? 'Autre moyen de paiement convenu' : 'Other agreed payment method'}
                </h3>
                <p className="text-xs text-slate-600">
                  {lang === 'fr'
                    ? 'Règlement en présentiel à Libreville, chèque ou transfert partenaire convenu avec notre équipe.'
                    : 'In-person settlement in Libreville or partner transfer agreed with our team.'}
                </p>
              </div>
            </div>
            <p className="font-mono text-lg font-extrabold tabular-nums text-[#0B1537] whitespace-nowrap">
              {formatXaf(amount, lang)}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200 flex items-center gap-2.5">
              <Phone className="w-4 h-4 text-[#2563EB] shrink-0" />
              <div>
                <p className="text-[11px] text-slate-500">Téléphone</p>
                <p className="font-mono font-semibold text-[#0B1537]">
                  {notices?.contactPhone || '+241 06 65 42 35'}
                </p>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200 flex items-center gap-2.5">
              <Mail className="w-4 h-4 text-[#2563EB] shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500">E-mail</p>
                <p className="font-medium text-[#0B1537] truncate">
                  {notices?.contactEmail || 'ludo.consulting3@gmail.com'}
                </p>
              </div>
            </div>
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100/70 flex items-center gap-2.5 text-emerald-900 font-semibold transition-colors"
              >
                <MessageCircle className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{lang === 'fr' ? 'Coordonner sur WhatsApp' : 'Coordinate on WhatsApp'}</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================
       * ACTIVE MODE: INITIATE + PROOF OF PAYMENT SUBMISSION FORM
       * =================================================================== */}
      {canSubmitProof && onSubmitProof && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h3 className="font-display text-base font-bold text-[#0B1537]">
                {paymentStatus === 'processing'
                  ? lang === 'fr'
                    ? 'Mettre à jour votre justificatif de paiement'
                    : 'Update your payment proof'
                  : paymentStatus === 'failed'
                    ? lang === 'fr'
                      ? 'Soumettre un nouveau justificatif corrigé'
                      : 'Submit a corrected proof of payment'
                    : lang === 'fr'
                      ? 'Confirmer l’envoi et joindre votre justificatif'
                      : 'Submit your transfer reference & receipt'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {lang === 'fr'
                  ? 'Une fois transmis, le statut passe en « Paiement en cours de vérification » jusqu’au contrôle bancaire/opérateur.'
                  : 'Once submitted, your status changes to “Payment under verification” pending manual review.'}
              </p>
            </div>

            {paymentStatus === 'pending' && onMarkInitiated && (
              <button
                type="button"
                disabled={initiating}
                onClick={() => void onMarkInitiated()}
                className="h-9 px-3.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {initiating
                    ? lang === 'fr'
                      ? 'Enregistrement...'
                      : 'Saving...'
                    : lang === 'fr'
                      ? 'J’ai initié le paiement'
                      : 'Mark payment initiated'}
                </span>
              </button>
            )}
          </div>

          <form onSubmit={(e) => void handleProofSubmit(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="proof-reference-input"
                  className="block text-xs font-semibold text-[#0B1537] mb-1.5"
                >
                  {method === 'bank_transfer'
                    ? lang === 'fr'
                      ? 'N° de bordereau / référence de virement *'
                      : 'Bank wire reference number *'
                    : method === 'airtel_money' || method === 'moov_money'
                      ? lang === 'fr'
                        ? 'ID de transaction SMS opérateur *'
                        : 'Mobile Money SMS transaction ID *'
                      : lang === 'fr'
                        ? 'Référence du reçu ou de paiement *'
                        : 'Payment receipt reference *'}
                </label>
                <input
                  id="proof-reference-input"
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  value={proofRef}
                  onChange={(e) => setProofRef(e.target.value)}
                  placeholder={
                    method === 'bank_transfer'
                      ? 'Ex. VIR-2026-8472910'
                      : method === 'airtel_money' || method === 'moov_money'
                        ? 'Ex. MP261205.1045.A82914'
                        : 'Ex. RECU-2026-0042'
                  }
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-300 bg-white font-mono text-sm text-[#0B1537] focus:border-[#2563EB] outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="proof-note-input"
                  className="block text-xs font-semibold text-[#0B1537] mb-1.5"
                >
                  {method === 'airtel_money' || method === 'moov_money'
                    ? lang === 'fr'
                      ? 'Numéro émetteur / précision (facultatif)'
                      : 'Sender phone / note (optional)'
                    : lang === 'fr'
                      ? 'Banque émettrice / commentaire (facultatif)'
                      : 'Sender bank / note (optional)'}
                </label>
                <input
                  id="proof-note-input"
                  type="text"
                  maxLength={600}
                  value={proofNote}
                  onChange={(e) => setProofNote(e.target.value)}
                  placeholder={
                    method === 'airtel_money' || method === 'moov_money'
                      ? 'Ex. Envoyé depuis le 077 XX XX XX'
                      : 'Ex. Virement émis depuis BGFI / UGB...'
                  }
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-[#0B1537] focus:border-[#2563EB] outline-none"
                />
              </div>
            </div>

            <ProofUploader
              value={proofFile}
              onChange={setProofFile}
              onError={(msg) => onToast(msg, 'error')}
              lang={lang}
              disabled={submittingProof}
              existingFileName={existingFileName}
              existingMimeType={existingMimeType}
              existingSizeBytes={existingSizeBytes}
            />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <p className="text-[11px] text-slate-500 flex items-start gap-1.5 max-w-md">
                <ShieldCheck className="w-4 h-4 text-[#C5A059] shrink-0 mt-0.5" />
                <span>
                  {lang === 'fr'
                    ? 'Aucune confirmation automatique : votre justificatif est contrôlé manuellement par rapport au relevé bancaire ou opérateur.'
                    : 'No automatic confirmation: every proof is reconciled manually against bank or operator statements.'}
                </span>
              </p>

              <button
                type="submit"
                disabled={submittingProof}
                className="h-11 px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {submittingProof
                    ? lang === 'fr'
                      ? 'Envoi sécurisé...'
                      : 'Submitting...'
                    : paymentStatus === 'processing'
                      ? lang === 'fr'
                        ? 'Mettre à jour le justificatif'
                        : 'Update proof'
                      : lang === 'fr'
                        ? 'Envoyer pour vérification'
                        : 'Submit for verification'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
