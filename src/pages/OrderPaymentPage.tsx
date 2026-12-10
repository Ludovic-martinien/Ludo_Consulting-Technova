import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Download,
  FileCheck2,
  Hourglass,
  Lock,
  Receipt,
  Repeat,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { resolveApiUrl } from '../lib/apiUrl';
import { CheckoutStepper } from '../components/checkout/CheckoutStepper';
import { OrderReceiptView } from '../components/checkout/OrderReceiptView';
import {
  PaymentMethodSelector,
  PaymentMethodWorkspace,
} from '../components/checkout/PaymentMethodPanels';
import { PaymentStatusTracker } from '../components/checkout/PaymentStatusTracker';
import {
  AuthenticatedProofActions,
  type SelectedProofFile,
} from '../components/checkout/ProofUploader';
import {
  formatDateTime,
  formatXaf,
  orderDisplayStatusMeta,
  paymentMethodLabel,
  paymentStatusMeta,
} from '../lib/format';
import { pickLang } from '../lib/i18n';
import type {
  CheckoutConfigResponse,
  PaymentMethod,
  PaymentStatus,
  PaymentTrackingResponse,
} from '../types/platform';

const POLL_INTERVAL_MS = 12_000;

export function OrderPaymentPage({ reference }: { reference: string }) {
  const {
    lang,
    profile,
    authLoading,
    signInWithGoogle,
    apiFetch,
    showToast,
    navigate,
    settings,
  } = useApp();

  const [tracking, setTracking] = useState<PaymentTrackingResponse | null>(null);
  const [config, setConfig] = useState<CheckoutConfigResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const [activeView, setActiveView] = useState<'workspace' | 'receipt'>('workspace');
  const [showMethodSwitcher, setShowMethodSwitcher] = useState(false);
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState<number | null>(null);
  const [initiating, setInitiating] = useState(false);
  const [launchingSasPay, setLaunchingSasPay] = useState(false);
  const [verifyingSasPay, setVerifyingSasPay] = useState(false);
  const [submittingProof, setSubmittingProof] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const prevStatusRef = useRef<PaymentStatus | null>(null);
  const saspayReturnCheckedRef = useRef<string | null>(null);

  const fetchTracking = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!profile) return;
      if (!opts?.silent) setRefreshing(true);
      try {
        const res = await apiFetch<PaymentTrackingResponse>(
          `/api/payments/by-reference/${encodeURIComponent(reference)}`,
          { requireAuth: true }
        );
        const prev = prevStatusRef.current;
        const next = res.payment.paymentStatus;
        if (prev && prev !== next) {
          if (next === 'paid') {
            showToast(
              lang === 'fr'
                ? 'Paiement confirmé ! Votre commande est désormais validée et débloquée.'
                : 'Payment confirmed! Your order is now validated and unlocked.',
              'success'
            );
          } else if (next === 'failed') {
            showToast(
              lang === 'fr'
                ? 'Votre paiement a été refusé par l’administration. Consultez le motif indiqué.'
                : 'Your payment was declined. Please check the finance note.',
              'error'
            );
          } else if (next === 'expired') {
            showToast(
              lang === 'fr'
                ? 'Le délai de règlement de cette commande a expiré.'
                : 'The payment window for this order has expired.',
              'error'
            );
          } else {
            showToast(
              `${lang === 'fr' ? 'Statut mis à jour : ' : 'Status updated: '}${paymentStatusMeta(next, lang).label}`,
              'info'
            );
          }
        }
        prevStatusRef.current = next;
        setTracking(res);
        setSelectedBeneficiaryId(res.payment.beneficiaryId ?? res.beneficiary?.id ?? null);
        setLastSyncedAt(new Date());
        setError(null);
      } catch (err) {
        if (!opts?.silent) {
          setError(
            err instanceof Error
              ? err.message
              : lang === 'fr'
                ? 'Commande introuvable.'
                : 'Order not found.'
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiFetch, lang, profile, reference, showToast]
  );

  useEffect(() => {
    apiFetch<CheckoutConfigResponse>('/api/checkout/config')
      .then((res) => setConfig(res))
      .catch(() => undefined);
  }, [apiFetch]);

  useEffect(() => {
    if (authLoading) return;
    if (!profile) {
      setLoading(false);
      return;
    }
    setLoading(true);
    prevStatusRef.current = null;
    void fetchTracking();
  }, [authLoading, profile, reference, fetchTracking]);

  // Automatic real-time polling while payment is awaiting confirmation
  const currentStatus = tracking?.payment.paymentStatus;
  useEffect(() => {
    if (!profile || !currentStatus) return;
    const activePolling =
      currentStatus === 'pending' ||
      currentStatus === 'initiated' ||
      currentStatus === 'processing';
    if (!activePolling) return;

    const tick = () => {
      if (document.hidden) return;
      void fetchTracking({ silent: true });
    };

    const timer = window.setInterval(tick, POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (!document.hidden) void fetchTracking({ silent: true });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [profile, currentStatus, fetchTracking]);

  const handleSwitchMethod = async (nextMethod: PaymentMethod) => {
    if (!tracking) return;
    setInitiating(true);
    try {
      const res = await apiFetch<{ tracking: PaymentTrackingResponse; message: string }>(
        `/api/payments/${tracking.payment.id}/initiate`,
        {
          method: 'POST',
          requireAuth: true,
          body: JSON.stringify({
            paymentMethod: nextMethod,
            beneficiaryId: null,
            markInitiated: false,
          }),
        }
      );
      setTracking(res.tracking);
      setSelectedBeneficiaryId(res.tracking.payment.beneficiaryId ?? null);
      prevStatusRef.current = res.tracking.payment.paymentStatus;
      setLastSyncedAt(new Date());
      setShowMethodSwitcher(false);
      showToast(res.message, 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Impossible de changer le moyen de paiement.',
        'error'
      );
    } finally {
      setInitiating(false);
    }
  };

  const handleMarkInitiated = async () => {
    if (!tracking) return;
    setInitiating(true);
    try {
      const res = await apiFetch<{ tracking: PaymentTrackingResponse; message: string }>(
        `/api/payments/${tracking.payment.id}/initiate`,
        {
          method: 'POST',
          requireAuth: true,
          body: JSON.stringify({
            paymentMethod: tracking.payment.paymentMethod,
            beneficiaryId: selectedBeneficiaryId,
            markInitiated: true,
          }),
        }
      );
      setTracking(res.tracking);
      prevStatusRef.current = res.tracking.payment.paymentStatus;
      setLastSyncedAt(new Date());
      showToast(res.message, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Action impossible.',
        'error'
      );
    } finally {
      setInitiating(false);
    }
  };

  const handleSubmitProof = async (payload: {
    clientProofReference: string;
    clientProofNote: string;
    proofFile: SelectedProofFile | null;
  }) => {
    if (!tracking) return;
    setSubmittingProof(true);
    try {
      const res = await apiFetch<{ tracking: PaymentTrackingResponse; message: string }>(
        `/api/payments/${tracking.payment.id}/submit-proof`,
        {
          method: 'POST',
          requireAuth: true,
          body: JSON.stringify({
            clientProofReference: payload.clientProofReference,
            clientProofNote: payload.clientProofNote,
            paymentMethod: tracking.payment.paymentMethod,
            beneficiaryId: selectedBeneficiaryId,
            ...(payload.proofFile
              ? {
                  proofFile: {
                    fileName: payload.proofFile.fileName,
                    mimeType: payload.proofFile.mimeType,
                    dataBase64: payload.proofFile.dataBase64,
                  },
                }
              : {}),
          }),
        }
      );
      setTracking(res.tracking);
      prevStatusRef.current = res.tracking.payment.paymentStatus;
      setLastSyncedAt(new Date());
      showToast(res.message, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erreur lors de l’envoi du justificatif.',
        'error'
      );
    } finally {
      setSubmittingProof(false);
    }
  };

  const handleLaunchSasPay = async () => {
    if (!tracking) return;
    setLaunchingSasPay(true);
    try {
      const res = await apiFetch<{
        checkoutUrl: string;
        tracking?: PaymentTrackingResponse;
      }>(`/api/payments/${tracking.payment.id}/saspay/checkout`, {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({}),
      });
      if (res.tracking) {
        setTracking(res.tracking);
        prevStatusRef.current = res.tracking.payment.paymentStatus;
      }
      if (res.checkoutUrl) {
        window.location.assign(res.checkoutUrl);
      }
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : lang === 'fr'
            ? 'Impossible d’ouvrir la page de paiement SasPay.'
            : 'Unable to open SasPay checkout.',
        'error'
      );
      setLaunchingSasPay(false);
    }
  };

  const handleVerifySasPay = useCallback(
    async (paymentIdOverride?: number, fromReturn = false) => {
      const targetId = paymentIdOverride ?? tracking?.payment.id;
      if (!targetId) return;
      setVerifyingSasPay(true);
      try {
        const res = await apiFetch<{
          changed: boolean;
          status: PaymentStatus;
          providerStatusRaw: string;
          tracking: PaymentTrackingResponse;
        }>(`/api/payments/${targetId}/saspay/verify`, {
          method: 'POST',
          requireAuth: true,
          body: JSON.stringify({}),
        });
        setTracking(res.tracking);
        prevStatusRef.current = res.tracking.payment.paymentStatus;
        setLastSyncedAt(new Date());

        if (res.status === 'paid') {
          showToast(
            lang === 'fr'
              ? 'Paiement SasPay confirmé ! Votre accès est désormais débloqué.'
              : 'SasPay payment confirmed! Access is now unlocked.',
            'success'
          );
        } else if (res.status === 'failed' || res.status === 'cancelled' || res.status === 'expired') {
          showToast(
            lang === 'fr'
              ? `Paiement SasPay non confirmé (${res.providerStatusRaw || res.status}).`
              : `SasPay payment not confirmed (${res.providerStatusRaw || res.status}).`,
            'error'
          );
        } else if (fromReturn || !res.changed) {
          showToast(
            lang === 'fr'
              ? `Statut SasPay vérifié (${res.providerStatusRaw || 'PENDING'}) : en attente de confirmation définitive.`
              : `SasPay status checked (${res.providerStatusRaw || 'PENDING'}): awaiting confirmation.`,
            'info'
          );
        }
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : lang === 'fr'
              ? 'Impossible de vérifier le paiement auprès de SasPay.'
              : 'Unable to verify SasPay payment status.',
          'error'
        );
      } finally {
        setVerifyingSasPay(false);
      }
    },
    [apiFetch, lang, showToast, tracking?.payment.id]
  );

  // Automatic server-side verification when returning from SasPay hosted checkout
  useEffect(() => {
    if (!profile || !tracking?.payment.id) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('gateway') !== 'saspay') return;
    const key = `${reference}:${tracking.payment.id}`;
    if (saspayReturnCheckedRef.current === key) return;
    saspayReturnCheckedRef.current = key;

    window.history.replaceState({}, '', window.location.pathname);

    if (tracking.payment.paymentStatus !== 'paid') {
      void handleVerifySasPay(tracking.payment.id, true);
    }
  }, [profile, reference, tracking?.payment.id, tracking?.payment.paymentStatus, handleVerifySasPay]);

  const handleDownloadProduct = async (productId: number) => {
    setDownloadingId(productId);
    try {
      const res = await apiFetch<{ downloadUrl: string; fileName: string }>('/api/downloads/token', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({ kind: 'product', itemId: productId }),
      });
      const link = document.createElement('a');
      link.href = resolveApiUrl(res.downloadUrl);
      link.download = res.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Téléchargement refusé.', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
        <div className="h-32 bg-slate-200 rounded-2xl animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-96 bg-slate-200 rounded-2xl animate-pulse" />
          <div className="lg:col-span-4 h-72 bg-slate-200 rounded-2xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 space-y-5 shadow-xs">
          <span className="w-12 h-12 rounded-2xl bg-[#EFF6FF] text-[#2563EB] inline-flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </span>
          <h1 className="font-display text-xl font-bold text-[#0B1537]">
            {lang === 'fr' ? 'Connexion requise pour consulter votre commande' : 'Sign in to view your order'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {lang === 'fr'
              ? 'Les informations de paiement, justificatifs et reçus sont privés et accessibles uniquement au titulaire de la commande.'
              : 'Payment instructions, proofs, and receipts are private to the order owner.'}
          </p>
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="h-11 px-6 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold cursor-pointer"
          >
            {lang === 'fr' ? 'Se connecter avec Google' : 'Sign in with Google'}
          </button>
        </div>
      </div>
    );
  }

  if (error || !tracking) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 space-y-5 shadow-xs">
          <span className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 inline-flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </span>
          <h1 className="font-display text-xl font-bold text-[#0B1537]">
            {lang === 'fr' ? 'Transaction inaccessible' : 'Transaction unavailable'}
          </h1>
          <p className="text-sm text-slate-600">{error}</p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/espace')}
              className="h-10 px-5 rounded-xl bg-[#0B1537] text-white text-sm font-semibold cursor-pointer"
            >
              {lang === 'fr' ? 'Retour à mon espace' : 'Back to my space'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const { payment, documentNumber, kind, order, enrollment } = tracking;
  const status = payment.paymentStatus;
  const isPaid = status === 'paid';
  const isExpired = status === 'expired';
  const isClosed = status === 'cancelled' || status === 'refunded';
  const canSwitchMethod = ['pending', 'initiated', 'failed'].includes(status);
  const statusMeta = paymentStatusMeta(status, lang);
  const orderMeta = orderDisplayStatusMeta(status, lang);
  const baseAmt = payment.baseAmount ?? Math.max(0, payment.amount - (payment.serviceFeeAmount || 0));
  const feeAmt = payment.serviceFeeAmount ?? 0;
  const feeRateBps = payment.feeRateBps ?? 0;

  return (
    <div className="bg-[#F8FAFC] min-h-[80vh] pb-20 print:bg-white print:pb-0">
      {/* PRINT-ONLY CLEAN RECEIPT */}
      <div className="hidden print:block p-4">
        <OrderReceiptView tracking={tracking} settings={settings} lang={lang} />
      </div>

      {/* SCREEN INTERFACE */}
      <div className="print:hidden">
        {/* Executive Header */}
        <section className="bg-[#0B1537] text-white border-b border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => navigate('/espace')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-200 hover:text-white transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'fr' ? 'Retour à mon espace client' : 'Back to my client area'}
                  </span>
                </button>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-blue-200">
                  <span>{documentNumber}</span>
                  <span>·</span>
                  <span>{payment.transactionReference}</span>
                  <span>·</span>
                  <span>{formatDateTime(payment.createdAt, lang)}</span>
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                  {isPaid
                    ? kind === 'enrollment'
                      ? lang === 'fr'
                        ? 'Inscription validée & paiement confirmé'
                        : 'Enrollment validated & payment confirmed'
                      : lang === 'fr'
                        ? 'Commande validée & paiement confirmé'
                        : 'Order validated & payment confirmed'
                    : isExpired
                      ? lang === 'fr'
                        ? 'Paiement expiré'
                        : 'Payment expired'
                      : status === 'failed'
                        ? lang === 'fr'
                          ? 'Paiement refusé — action requise'
                          : 'Payment declined — action required'
                        : status === 'processing'
                          ? lang === 'fr'
                            ? 'Paiement en cours de vérification'
                            : 'Payment under verification'
                          : lang === 'fr'
                            ? 'Règlement et suivi en direct'
                            : 'Payment & live tracking'}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="px-4 py-2.5 rounded-xl bg-white/8 border border-white/15 text-right">
                  <p className="text-[11px] text-blue-200">
                    {isPaid
                      ? lang === 'fr'
                        ? 'Montant réglé'
                        : 'Amount paid'
                      : lang === 'fr'
                        ? 'Montant à régler'
                        : 'Amount due'}
                  </p>
                  <p className="font-mono text-lg font-extrabold tabular-nums text-white">
                    {formatXaf(payment.amount, lang)}
                  </p>
                </div>

                <div className="inline-flex rounded-xl bg-white/8 border border-white/15 p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setActiveView('workspace')}
                    className={`h-9 px-3.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                      activeView === 'workspace'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-blue-100 hover:text-white'
                    }`}
                  >
                    {lang === 'fr' ? 'Suivi & paiement' : 'Tracking & pay'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView('receipt')}
                    className={`h-9 px-3.5 rounded-lg font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      activeView === 'receipt'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-blue-100 hover:text-white'
                    }`}
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    <span>{lang === 'fr' ? 'Reçu' : 'Receipt'}</span>
                  </button>
                </div>
              </div>
            </div>

            <CheckoutStepper currentStep={isPaid ? 4 : 3} lang={lang} />
          </div>
        </section>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
          {activeView === 'receipt' ? (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="max-w-4xl mx-auto space-y-4"
            >
              <OrderReceiptView tracking={tracking} settings={settings} lang={lang} />
            </motion.div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
              {/* LEFT COLUMN */}
              <div className="lg:col-span-8 space-y-6">
                {/* PAID CONFIRMATION + UNLOCKED ENTITLEMENTS */}
                {isPaid && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-6"
                  >
                    <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 space-y-4">
                      <div className="flex items-start gap-3.5">
                        <span className="w-11 h-11 rounded-xl bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                          <CheckCircle2 className="w-6 h-6" />
                        </span>
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-emerald-800">
                            {statusMeta.label} · {orderMeta.label}
                          </p>
                          <h2 className="font-display text-xl font-bold text-[#0B1537]">
                            {lang === 'fr'
                              ? 'Merci ! Votre accès est désormais actif.'
                              : 'Thank you! Your access is now unlocked.'}
                          </h2>
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {lang === 'fr'
                              ? `Confirmé le ${formatDateTime(payment.paidAt || payment.updatedAt, 'fr')} via ${paymentMethodLabel(payment.paymentMethod, 'fr')}.`
                              : `Confirmed on ${formatDateTime(payment.paidAt || payment.updatedAt, 'en')}.`}
                          </p>
                        </div>
                      </div>

                      {/* Digital product downloads */}
                      {order && order.items.length > 0 && (
                        <div className="bg-white border border-emerald-200/80 rounded-xl divide-y divide-slate-100">
                          {order.items.map((item) => (
                            <div
                              key={item.id}
                              className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-[#0B1537]">
                                  {pickLang(lang, item.productTitle, item.productTitleEn)}
                                </p>
                                <p className="text-xs text-slate-500">
                                  {item.fileFormat || 'Numérique'} · Qté {item.quantity}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={downloadingId === item.productId}
                                onClick={() => void handleDownloadProduct(item.productId)}
                                className="h-9 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap cursor-pointer disabled:opacity-50"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>
                                  {downloadingId === item.productId
                                    ? lang === 'fr'
                                      ? 'Préparation...'
                                      : 'Preparing...'
                                    : lang === 'fr'
                                      ? 'Télécharger (sécurisé)'
                                      : 'Secure download'}
                                </span>
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Course access CTA */}
                      {enrollment?.course && (
                        <div className="flex flex-wrap gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => navigate(`/academy/${enrollment.course!.slug}`)}
                            className="h-10 px-5 rounded-xl bg-[#0B1537] hover:bg-[#2563EB] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
                          >
                            <BookOpen className="w-4 h-4" />
                            <span>
                              {lang === 'fr' ? 'Ouvrir ma formation' : 'Open my course'}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate('/espace')}
                            className="h-10 px-4 rounded-xl bg-white border border-emerald-300 text-[#0B1537] text-xs font-semibold cursor-pointer"
                          >
                            {lang === 'fr' ? 'Espace apprenant' : 'Learner space'}
                          </button>
                        </div>
                      )}
                    </div>

                    <OrderReceiptView tracking={tracking} settings={settings} lang={lang} />
                  </motion.div>
                )}

                {/* EXPIRED OR CLOSED STATE */}
                {(isExpired || isClosed) && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5 shadow-xs">
                    <div className="flex items-start gap-3.5">
                      <span className="w-11 h-11 rounded-xl bg-slate-100 text-slate-600 inline-flex items-center justify-center shrink-0">
                        {isExpired ? (
                          <Hourglass className="w-5 h-5" />
                        ) : (
                          <XCircle className="w-5 h-5" />
                        )}
                      </span>
                      <div className="space-y-1">
                        <h2 className="font-display text-lg font-bold text-[#0B1537]">
                          {statusMeta.label}
                        </h2>
                        <p className="text-sm text-slate-600 leading-relaxed">
                          {isExpired
                            ? lang === 'fr'
                              ? 'Le délai imparti pour soumettre le règlement est arrivé à échéance. Aucun paiement n’a été encaissé. Vous pouvez passer une nouvelle commande à tout moment.'
                              : 'The payment deadline passed without submission. No funds were charged. You can place a new order anytime.'
                            : payment.adminNote ||
                              (lang === 'fr'
                                ? 'Cette transaction a été clôturée par l’administration.'
                                : 'This transaction was closed by administration.')}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={() => navigate(kind === 'enrollment' ? '/academy' : '/market')}
                        className="h-10 px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer"
                      >
                        {kind === 'enrollment'
                          ? lang === 'fr'
                            ? 'Retour à Ludo Academy'
                            : 'Back to Ludo Academy'
                          : lang === 'fr'
                            ? 'Retourner à la boutique'
                            : 'Return to market'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveView('receipt')}
                        className="h-10 px-4 rounded-xl border border-slate-300 bg-white text-[#0B1537] text-xs font-semibold cursor-pointer"
                      >
                        {lang === 'fr' ? 'Voir le récapitulatif' : 'View summary'}
                      </button>
                    </div>
                  </div>
                )}

                {/* ACTIVE PAYMENT WORKSPACE (pending / initiated / processing / failed) */}
                {!isPaid && !isExpired && !isClosed && (
                  <>
                    {/* Optional method switcher while unpaid */}
                    {canSwitchMethod && (
                      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="text-xs">
                            <span className="text-slate-500">
                              {lang === 'fr' ? 'Moyen sélectionné : ' : 'Selected method: '}
                            </span>
                            <strong className="text-[#0B1537]">
                              {paymentMethodLabel(payment.paymentMethod, lang)}
                            </strong>
                          </div>
                          <button
                            type="button"
                            disabled={initiating}
                            onClick={() => setShowMethodSwitcher((v) => !v)}
                            className="h-8 px-3 rounded-lg border border-slate-200 bg-[#F8FAFC] hover:border-[#2563EB] text-xs font-semibold text-[#0B1537] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Repeat className="w-3.5 h-3.5 text-[#2563EB]" />
                            <span>
                              {showMethodSwitcher
                                ? lang === 'fr'
                                  ? 'Fermer'
                                  : 'Close'
                                : lang === 'fr'
                                  ? 'Changer de moyen'
                                  : 'Switch method'}
                            </span>
                          </button>
                        </div>

                        {showMethodSwitcher && (
                          <div className="pt-2 border-t border-slate-100">
                            <PaymentMethodSelector
                              compact
                              selected={payment.paymentMethod}
                              onSelect={(m) => {
                                if (m === payment.paymentMethod) {
                                  setShowMethodSwitcher(false);
                                  return;
                                }
                                void handleSwitchMethod(m);
                              }}
                              lang={lang}
                              disabled={initiating}
                              saspayConfig={config?.saspay}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Already uploaded proof confirmation card */}
                    {(payment.clientProofReference || payment.proofFileUrl) && (
                      <div className="bg-white border border-blue-200 rounded-2xl p-5 shadow-xs space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <span className="w-9 h-9 rounded-xl bg-[#EFF6FF] text-[#2563EB] inline-flex items-center justify-center shrink-0">
                              <FileCheck2 className="w-5 h-5" />
                            </span>
                            <div>
                              <h3 className="text-sm font-bold text-[#0B1537]">
                                {lang === 'fr'
                                  ? 'Justificatif transmis et enregistré'
                                  : 'Submitted proof on record'}
                              </h3>
                              <p className="text-xs text-slate-500">
                                {payment.proofSubmittedAt
                                  ? `${lang === 'fr' ? 'Déposé le ' : 'Uploaded on '}${formatDateTime(payment.proofSubmittedAt, lang)}`
                                  : formatDateTime(payment.updatedAt, lang)}
                              </p>
                            </div>
                          </div>
                          <span className={`text-xs font-semibold ${statusMeta.textClass}`}>
                            {statusMeta.label}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                          <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200">
                            <p className="text-[11px] text-slate-500">
                              {lang === 'fr' ? 'Référence communiquée' : 'Submitted reference'}
                            </p>
                            <p className="font-mono font-bold text-[#0B1537] mt-0.5 break-all">
                              {payment.clientProofReference || '—'}
                            </p>
                          </div>
                          {payment.clientProofNote && (
                            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200">
                              <p className="text-[11px] text-slate-500">
                                {lang === 'fr' ? 'Note jointe' : 'Attached note'}
                              </p>
                              <p className="text-slate-700 mt-0.5">{payment.clientProofNote}</p>
                            </div>
                          )}
                        </div>

                        {payment.proofFileUrl && (
                          <AuthenticatedProofActions
                            paymentId={payment.id}
                            fileName={payment.proofOriginalName}
                            mimeType={payment.proofMimeType}
                            sizeBytes={payment.proofSizeBytes}
                            lang={lang}
                            onError={(msg) => showToast(msg, 'error')}
                          />
                        )}
                      </div>
                    )}

                    {/* Dedicated Payment Method Workspace + Proof Submission */}
                    <PaymentMethodWorkspace
                      mode="active"
                      method={payment.paymentMethod}
                      amount={payment.amount}
                      baseAmount={baseAmt}
                      serviceFeeAmount={feeAmt}
                      feeRateBps={feeRateBps}
                      transactionReference={payment.transactionReference}
                      documentNumber={documentNumber}
                      paymentStatus={payment.paymentStatus}
                      beneficiaries={tracking.availableBeneficiaries}
                      selectedBeneficiaryId={selectedBeneficiaryId}
                      onSelectBeneficiary={(id) => setSelectedBeneficiaryId(id)}
                      onSwitchMethod={canSwitchMethod ? (m) => void handleSwitchMethod(m) : undefined}
                      notices={config?.notices}
                      saspayConfig={config?.saspay}
                      providerEnvironment={payment.providerEnvironment}
                      providerCheckoutId={payment.providerCheckoutId}
                      providerCheckoutUrl={payment.providerCheckoutUrl}
                      providerStatusRaw={payment.providerStatusRaw}
                      onLaunchSasPay={handleLaunchSasPay}
                      launchingSasPay={launchingSasPay}
                      onVerifySasPay={() => handleVerifySasPay()}
                      verifyingSasPay={verifyingSasPay}
                      lang={lang}
                      onToast={showToast}
                      onMarkInitiated={handleMarkInitiated}
                      initiating={initiating}
                      onSubmitProof={handleSubmitProof}
                      submittingProof={submittingProof}
                      initialProofRef={payment.clientProofReference || ''}
                      initialProofNote={payment.clientProofNote || ''}
                      existingFileName={payment.proofOriginalName}
                      existingMimeType={payment.proofMimeType}
                      existingSizeBytes={payment.proofSizeBytes}
                    />
                  </>
                )}
              </div>

              {/* RIGHT COLUMN: Live Status Tracker & Detailed Order Recap */}
              <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-5">
                <PaymentStatusTracker
                  tracking={tracking}
                  lang={lang}
                  refreshing={refreshing}
                  lastSyncedAt={lastSyncedAt}
                  onRefresh={() => void fetchTracking()}
                />

                {/* Compact Itemized Recap */}
                <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                  <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-slate-200 flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-[#0B1537]">
                      {kind === 'enrollment'
                        ? lang === 'fr'
                          ? 'Détail de l’inscription'
                          : 'Enrollment summary'
                        : lang === 'fr'
                          ? 'Détail de la commande'
                          : 'Order details'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveView('receipt')}
                      className="text-xs font-semibold text-[#2563EB] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>{lang === 'fr' ? 'Reçu' : 'Receipt'}</span>
                    </button>
                  </div>

                  <div className="p-5 space-y-4 text-xs">
                    {order ? (
                      <ul className="space-y-2.5 pb-3.5 border-b border-slate-100">
                        {order.items.map((item) => (
                          <li key={item.id} className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-semibold text-[#0B1537] leading-snug">
                                {pickLang(lang, item.productTitle, item.productTitleEn)}
                              </p>
                              <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                                {item.quantity} × {formatXaf(item.unitPrice, lang)}
                              </p>
                            </div>
                            <span className="font-mono font-semibold tabular-nums text-[#0B1537] whitespace-nowrap">
                              {formatXaf(item.subtotal, lang)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : enrollment ? (
                      <div className="pb-3.5 border-b border-slate-100 space-y-1">
                        <p className="font-semibold text-[#0B1537] text-sm">
                          {enrollment.course
                            ? pickLang(lang, enrollment.course.title, enrollment.course.titleEn)
                            : enrollment.enrollmentNumber}
                        </p>
                        {enrollment.session && (
                          <p className="text-[11px] text-slate-500">{enrollment.session.title}</p>
                        )}
                      </div>
                    ) : null}

                    <dl className="space-y-2">
                      <div className="flex justify-between text-slate-600">
                        <dt>{lang === 'fr' ? 'Sous-total initial' : 'Subtotal'}</dt>
                        <dd className="font-mono tabular-nums">{formatXaf(baseAmt, lang)}</dd>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <dt>
                          {lang === 'fr' ? 'Frais de service' : 'Service fees'}
                          {feeRateBps > 0 ? ` (${(feeRateBps / 100).toFixed(1)} %)` : ''}
                        </dt>
                        <dd className="font-mono tabular-nums text-[#A9833C]">
                          {formatXaf(feeAmt, lang)}
                        </dd>
                      </div>
                      <div className="flex justify-between pt-2.5 border-t border-slate-200 font-bold text-[#0B1537] text-sm">
                        <dt>{lang === 'fr' ? 'Total FCFA' : 'Total XAF'}</dt>
                        <dd className="font-mono tabular-nums">{formatXaf(payment.amount, lang)}</dd>
                      </div>
                    </dl>
                  </div>
                </section>
              </aside>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
