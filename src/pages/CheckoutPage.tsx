import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Lock,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { CheckoutStepper, type CheckoutStepNumber } from '../components/checkout/CheckoutStepper';
import {
  PaymentMethodSelector,
  PaymentMethodWorkspace,
} from '../components/checkout/PaymentMethodPanels';
import { resolveProductImage } from '../config/imageAssets';
import { formatXaf, paymentMethodLabel } from '../lib/format';
import { pickLang } from '../lib/i18n';
import type {
  CheckoutConfigResponse,
  CheckoutFeeBreakdown,
  PaymentMethod,
} from '../types/platform';

interface CheckoutPreviewResponse {
  feeBreakdown: CheckoutFeeBreakdown;
  matchedBeneficiary: { id: number } | null;
}

export function CheckoutPage() {
  const {
    cart,
    cartTotal,
    updateCartQty,
    removeFromCart,
    clearCart,
    lang,
    profile,
    signInWithGoogle,
    apiFetch,
    showToast,
    navigate,
  } = useApp();

  const [step, setStep] = useState<CheckoutStepNumber>(1);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bank_transfer');
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [config, setConfig] = useState<CheckoutConfigResponse | null>(null);
  const [feeBreakdown, setFeeBreakdown] = useState<CheckoutFeeBreakdown | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [failedThumbIds, setFailedThumbIds] = useState<Record<number, string>>({});

  // Load real checkout beneficiaries & notices
  useEffect(() => {
    let active = true;
    apiFetch<CheckoutConfigResponse>('/api/checkout/config')
      .then((res) => {
        if (!active) return;
        setConfig(res);
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      active = false;
    };
  }, [apiFetch]);

  const cartSignature = useMemo(
    () => cart.map((c) => `${c.product.id}:${c.quantity}`).join(','),
    [cart]
  );

  // Authoritative server-side fee calculation preview whenever cart or payment method changes
  useEffect(() => {
    if (cart.length === 0) {
      setFeeBreakdown(null);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    apiFetch<CheckoutPreviewResponse>('/api/checkout/preview', {
      method: 'POST',
      body: JSON.stringify({
        items: cart.map((i) => ({ productId: i.product.id, quantity: i.quantity })),
        paymentMethod,
        beneficiaryId: selectedBeneficiaryId,
      }),
    })
      .then((res) => {
        if (cancelled) return;
        setFeeBreakdown(res.feeBreakdown);
        if (res.matchedBeneficiary && !selectedBeneficiaryId) {
          setSelectedBeneficiaryId(res.matchedBeneficiary.id);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setFeeBreakdown(null);
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartSignature, paymentMethod]);

  const handleSelectMethod = (next: PaymentMethod) => {
    setPaymentMethod(next);
    setSelectedBeneficiaryId(null);
    if (step === 1) setStep(2);
  };

  const baseAmount = feeBreakdown?.baseAmount ?? cartTotal;
  const serviceFeeAmount = feeBreakdown?.serviceFeeAmount ?? 0;
  const feeRateBps = feeBreakdown?.feeRateBps ?? 0;
  const totalAmount = feeBreakdown?.totalAmount ?? cartTotal;
  const totalUnits = cart.reduce((sum, i) => sum + i.quantity, 0);

  const handleCreateOrder = async () => {
    if (cart.length === 0) return;

    if (!profile) {
      const signed = await signInWithGoogle();
      if (!signed) return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        order: { orderNumber: string };
        payment: { id: number; transactionReference: string };
      }>('/api/orders', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          items: cart.map((i) => ({ productId: i.product.id, quantity: i.quantity })),
          paymentMethod,
          beneficiaryId: selectedBeneficiaryId,
          notes: notes.trim(),
        }),
      });

      clearCart();

      if (paymentMethod === 'saspay') {
        try {
          const checkoutRes = await apiFetch<{ checkoutUrl: string }>(
            `/api/payments/${res.payment.id}/saspay/checkout`,
            {
              method: 'POST',
              requireAuth: true,
              body: JSON.stringify({}),
            }
          );
          if (checkoutRes.checkoutUrl) {
            window.location.assign(checkoutRes.checkoutUrl);
            return;
          }
        } catch (sasErr) {
          showToast(
            sasErr instanceof Error
              ? sasErr.message
              : lang === 'fr'
                ? 'Commande créée, mais la redirection SasPay a échoué. Reprenez depuis le suivi.'
                : 'Order created, but SasPay redirect failed. Continue from tracking.',
            'error'
          );
          navigate(`/commande/${encodeURIComponent(res.payment.transactionReference)}`);
          return;
        }
      }

      showToast(
        lang === 'fr'
          ? `Commande ${res.order.orderNumber} créée. Finalisez votre règlement avec la réf. ${res.payment.transactionReference}.`
          : `Order ${res.order.orderNumber} created. Complete payment with ref. ${res.payment.transactionReference}.`,
        'success'
      );
      navigate(`/commande/${encodeURIComponent(res.payment.transactionReference)}`);
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : lang === 'fr'
            ? 'Impossible d’enregistrer votre commande.'
            : 'Unable to create order.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#F8FAFC] min-h-[75vh] pb-20">
      {/* Executive Header Strip */}
      <section className="bg-[#0B1537] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => navigate('/market')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-200 hover:text-white transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{lang === 'fr' ? 'Retour à la boutique' : 'Back to market'}</span>
              </button>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                {lang === 'fr' ? 'Finaliser votre commande' : 'Complete your order'}
              </h1>
              <p className="text-sm text-slate-300 max-w-2xl">
                {lang === 'fr'
                  ? 'Vérifiez vos articles, consultez les frais de service calculés en temps réel et choisissez votre moyen de paiement dédié.'
                  : 'Review your items, check server-calculated service fees, and choose your preferred payment experience.'}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-blue-200 shrink-0">
              <Lock className="w-4 h-4 text-[#C5A059]" />
              <span>
                {lang === 'fr' ? 'Calcul serveur · FCFA (XAF)' : 'Server verified · XAF'}
              </span>
            </div>
          </div>

          <CheckoutStepper
            currentStep={step}
            lang={lang}
            maxClickableStep={2}
            onStepClick={(next) => setStep(next)}
          />
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        {cart.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="max-w-xl mx-auto bg-white border border-slate-200 rounded-2xl p-10 sm:p-12 text-center space-y-5 shadow-xs"
          >
            <span className="w-14 h-14 rounded-2xl bg-[#EFF6FF] text-[#2563EB] inline-flex items-center justify-center mx-auto">
              <ShoppingBag className="w-7 h-7" />
            </span>
            <div className="space-y-1.5">
              <h2 className="font-display text-xl font-bold text-[#0B1537]">
                {lang === 'fr' ? 'Votre panier est actuellement vide' : 'Your cart is currently empty'}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {lang === 'fr'
                  ? 'Ajoutez des kits numériques, modèles ou ressources depuis Ludo Digital Market, ou retrouvez vos commandes en cours dans votre espace client.'
                  : 'Browse digital kits and templates in Ludo Digital Market, or check your existing orders in your client area.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => navigate('/market')}
                className="h-10 px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <span>{lang === 'fr' ? 'Découvrir la boutique' : 'Browse market'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              {profile && (
                <button
                  type="button"
                  onClick={() => navigate('/espace')}
                  className="h-10 px-5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0B1537] text-sm font-semibold cursor-pointer"
                >
                  {lang === 'fr' ? 'Voir mes commandes' : 'View my orders'}
                </button>
              )}
            </div>
          </motion.div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
            {/* LEFT COLUMN: Items + Payment method selector + Dedicated interface preview */}
            <div className="lg:col-span-8 space-y-6">
              {/* Step 1: Detailed editable cart items */}
              <motion.section
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22 }}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs"
              >
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-lg bg-[#0B1537] text-white text-xs font-mono font-bold inline-flex items-center justify-center">
                      1
                    </span>
                    <div>
                      <h2 className="font-display text-base font-bold text-[#0B1537]">
                        {lang === 'fr' ? 'Articles de votre commande' : 'Order items'}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {totalUnits}{' '}
                        {totalUnits > 1
                          ? lang === 'fr'
                            ? 'unités · Livraison numérique sécurisée après validation'
                            : 'units · Secure digital delivery after confirmation'
                          : lang === 'fr'
                            ? 'unité · Livraison numérique sécurisée après validation'
                            : 'unit · Secure digital delivery after confirmation'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/market')}
                    className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'fr' ? '+ Ajouter' : '+ Add more'}
                  </button>
                </div>

                <ul className="divide-y divide-slate-100">
                  {cart.map((item) => (
                    <li
                      key={item.product.id}
                      className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-4 min-w-0 flex-1">
                        {(() => {
                          const thumbMeta = resolveProductImage(item.product);
                          const thumbSrc = thumbMeta.src;
                          const isBroken = !thumbSrc || failedThumbIds[item.product.id] === thumbSrc;
                          return !isBroken ? (
                            <img
                              src={thumbSrc}
                              alt={pickLang(lang, item.product.title, item.product.titleEn)}
                              width={64}
                              height={64}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedThumbIds((prev) => ({ ...prev, [item.product.id]: thumbSrc }))
                              }
                              className="w-16 h-16 rounded-xl object-cover border border-slate-200 bg-slate-100 shrink-0"
                            />
                          ) : (
                            <span className="w-16 h-16 rounded-xl bg-[#EFF6FF] border border-blue-100 text-[#2563EB] inline-flex items-center justify-center shrink-0">
                              <Package className="w-6 h-6" />
                            </span>
                          );
                        })()}
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium text-slate-500">
                            {item.product.category}
                            {item.product.fileFormat ? ` · ${item.product.fileFormat}` : ''}
                          </p>
                          <h3 className="text-sm font-bold text-[#0B1537] leading-snug mt-0.5">
                            {pickLang(lang, item.product.title, item.product.titleEn)}
                          </h3>
                          <p className="text-xs font-mono tabular-nums text-slate-500 mt-1">
                            {lang === 'fr' ? 'Prix unitaire : ' : 'Unit price: '}
                            <span className="text-[#0B1537] font-semibold">
                              {formatXaf(item.product.price, lang)}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        <div className="inline-flex items-center border border-slate-200 rounded-xl bg-[#F8FAFC] p-0.5">
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.product.id, item.quantity - 1)}
                            aria-label="Diminuer la quantité"
                            className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-slate-600 hover:bg-white hover:text-[#0B1537] transition-colors cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-8 text-center text-xs font-mono font-bold tabular-nums text-[#0B1537]">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.product.id, item.quantity + 1)}
                            aria-label="Augmenter la quantité"
                            className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-slate-600 hover:bg-white hover:text-[#0B1537] transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="text-right min-w-[96px]">
                          <p className="text-sm font-mono font-bold tabular-nums text-[#0B1537]">
                            {formatXaf(item.product.price * item.quantity, lang)}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeFromCart(item.product.id)}
                          aria-label="Retirer l’article"
                          className="w-8 h-8 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 inline-flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </motion.section>

              {/* Step 2: Dedicated payment method selector */}
              <motion.section
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: 0.04 }}
                className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4"
              >
                <div className="flex items-center gap-3">
                  <span className="w-7 h-7 rounded-lg bg-[#2563EB] text-white text-xs font-mono font-bold inline-flex items-center justify-center">
                    2
                  </span>
                  <div>
                    <h2 className="font-display text-base font-bold text-[#0B1537]">
                      {lang === 'fr' ? 'Choisissez votre moyen de paiement' : 'Select your payment method'}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {lang === 'fr'
                        ? 'Chaque mode de règlement dispose de son interface dédiée, de sa référence unique et d’un suivi temps réel.'
                        : 'Each payment method opens its own dedicated workspace with instructions and live tracking.'}
                    </p>
                  </div>
                </div>

                <PaymentMethodSelector
                  selected={paymentMethod}
                  onSelect={handleSelectMethod}
                  lang={lang}
                  disabled={submitting}
                  saspayConfig={config?.saspay}
                />
              </motion.section>

              {/* Live preview of the selected payment method interface */}
              <motion.div
                key={paymentMethod}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
              >
                <PaymentMethodWorkspace
                  mode="preview"
                  method={paymentMethod}
                  amount={totalAmount}
                  baseAmount={baseAmount}
                  serviceFeeAmount={serviceFeeAmount}
                  feeRateBps={feeRateBps}
                  beneficiaries={config?.beneficiaries || []}
                  selectedBeneficiaryId={selectedBeneficiaryId}
                  onSelectBeneficiary={(id) => setSelectedBeneficiaryId(id)}
                  onSwitchMethod={handleSelectMethod}
                  notices={config?.notices}
                  saspayConfig={config?.saspay}
                  lang={lang}
                  onToast={showToast}
                />
              </motion.div>

              {/* Optional order note */}
              <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-2.5">
                <label
                  htmlFor="checkout-order-notes"
                  className="block text-xs font-bold text-[#0B1537]"
                >
                  {lang === 'fr'
                    ? 'Note ou précision pour notre équipe (facultatif)'
                    : 'Order note for our team (optional)'}
                </label>
                <textarea
                  id="checkout-order-notes"
                  rows={2}
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    lang === 'fr'
                      ? 'Ex. nom d’entreprise pour le reçu, numéro téléphone alternatif, créneau de contact...'
                      : 'E.g. company name for receipt, alternate phone number...'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-[#F8FAFC] focus:bg-white focus:border-[#2563EB] text-sm text-[#0B1537] outline-none"
                />
              </section>
            </div>

            {/* RIGHT COLUMN: Sticky Executive Order Summary */}
            <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                <div className="px-6 py-4 bg-[#F8FAFC] border-b border-slate-200">
                  <h2 className="font-display text-base font-bold text-[#0B1537]">
                    {lang === 'fr' ? 'Récapitulatif financier' : 'Order summary'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {paymentMethodLabel(paymentMethod, lang)}
                  </p>
                </div>

                <div className="p-6 space-y-5">
                  {/* Customer account status */}
                  <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs flex items-start gap-2.5">
                    <UserCheck
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        profile ? 'text-emerald-600' : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      {profile ? (
                        <>
                          <p className="font-semibold text-[#0B1537] truncate">
                            {profile.fullName || profile.email}
                          </p>
                          <p className="text-slate-500 truncate">{profile.email}</p>
                        </>
                      ) : (
                        <>
                          <p className="font-semibold text-[#0B1537]">
                            {lang === 'fr' ? 'Connexion requise à la validation' : 'Sign in required'}
                          </p>
                          <p className="text-slate-500 mt-0.5">
                            {lang === 'fr'
                              ? 'Votre panier est conservé. Le reçu et vos téléchargements seront liés à votre compte.'
                              : 'Your cart is preserved. Receipts and downloads link to your account.'}
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Line item mini recap */}
                  <ul className="space-y-2 text-xs pb-4 border-b border-slate-100">
                    {cart.map((item) => (
                      <li key={item.product.id} className="flex items-start justify-between gap-3">
                        <span className="text-slate-600 leading-snug">
                          {pickLang(lang, item.product.title, item.product.titleEn)}{' '}
                          <span className="font-mono text-slate-400">×{item.quantity}</span>
                        </span>
                        <span className="font-mono font-medium tabular-nums text-[#0B1537] whitespace-nowrap">
                          {formatXaf(item.product.price * item.quantity, lang)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {/* Breakdown */}
                  <dl className="space-y-2.5 text-sm">
                    <div className="flex items-center justify-between text-slate-600">
                      <dt className="text-xs">{lang === 'fr' ? 'Sous-total produits' : 'Subtotal'}</dt>
                      <dd className="font-mono text-xs font-semibold tabular-nums text-[#0B1537]">
                        {formatXaf(baseAmount, lang)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between text-slate-600">
                      <dt className="text-xs">
                        {lang === 'fr' ? 'Frais de service' : 'Service fees'}
                        {feeRateBps > 0 ? ` (${(feeRateBps / 100).toFixed(1)} %)` : ''}
                      </dt>
                      <dd className="font-mono text-xs font-semibold tabular-nums text-[#A9833C]">
                        {previewLoading ? (
                          <span className="inline-block h-3.5 w-16 bg-slate-200 rounded animate-pulse" />
                        ) : (
                          formatXaf(serviceFeeAmount, lang)
                        )}
                      </dd>
                    </div>
                    {feeBreakdown?.appliedRuleLabel && feeBreakdown.serviceFeeAmount > 0 && (
                      <p className="text-[11px] text-slate-400 leading-snug">
                        {feeBreakdown.appliedRuleLabel}
                      </p>
                    )}

                    <div className="pt-3.5 border-t border-slate-200 flex items-baseline justify-between gap-2">
                      <dt className="font-display text-sm font-bold text-[#0B1537]">
                        {lang === 'fr' ? 'Montant total' : 'Total due'}
                      </dt>
                      <dd className="font-mono text-xl font-extrabold tabular-nums text-[#0B1537]">
                        {previewLoading ? (
                          <span className="inline-block h-6 w-28 bg-slate-200 rounded animate-pulse" />
                        ) : (
                          formatXaf(totalAmount, lang)
                        )}
                      </dd>
                    </div>
                  </dl>

                  <button
                    type="button"
                    disabled={submitting || previewLoading}
                    onClick={() => void handleCreateOrder()}
                    className="w-full h-12 px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <span>
                      {submitting
                        ? paymentMethod === 'saspay'
                          ? lang === 'fr'
                            ? 'Redirection vers SasPay...'
                            : 'Redirecting to SasPay...'
                          : lang === 'fr'
                            ? 'Création de la commande...'
                            : 'Creating order...'
                        : profile
                          ? paymentMethod === 'saspay'
                            ? lang === 'fr'
                              ? 'Confirmer & payer avec SasPay'
                              : 'Confirm & pay with SasPay'
                            : lang === 'fr'
                              ? 'Confirmer & passer au règlement'
                              : 'Confirm & proceed to payment'
                          : lang === 'fr'
                            ? 'Se connecter & passer au règlement'
                            : 'Sign in & proceed to payment'}
                    </span>
                    {!submitting && <ArrowRight className="w-4 h-4" />}
                  </button>

                  <p className="text-[11px] text-slate-500 leading-relaxed text-center">
                    {paymentMethod === 'saspay'
                      ? lang === 'fr'
                        ? 'Vous serez redirigé vers la page sécurisée SasPay pour effectuer votre règlement.'
                        : 'You will be redirected to SasPay secure hosted checkout.'
                      : lang === 'fr'
                        ? 'Votre référence unique de paiement sera générée à l’étape suivante. Aucun débit automatique.'
                        : 'Your unique payment reference is generated on the next screen. No automatic charge.'}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-slate-600">
                <ShieldCheck className="w-4 h-4 text-[#C5A059] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  {paymentMethod === 'saspay'
                    ? lang === 'fr'
                      ? 'Tous les montants et frais sont calculés côté serveur. Confirmation sécurisée par webhook HMAC et vérification API SasPay.'
                      : 'All totals and fees are calculated server-side. Confirmed via signed webhook and SasPay API.'
                    : lang === 'fr'
                      ? 'Tous les montants et frais (5 % à 10 % selon la règle active) sont vérifiés côté serveur avant enregistrement. Validation comptable manuelle obligatoire avant déblocage.'
                      : 'All prices and service fees are verified server-side. Manual finance review protects every transaction.'}
                </p>
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
