import { useState } from 'react';
import { Minus, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatXaf } from '../lib/format';
import { pickLang } from '../lib/i18n';
import type { PaymentMethod } from '../types/platform';

export function CartDrawer() {
  const {
    cart,
    cartOpen,
    setCartOpen,
    removeFromCart,
    updateCartQty,
    clearCart,
    cartTotal,
    lang,
    t,
    profile,
    signInWithGoogle,
    apiFetch,
    showToast,
    navigate,
    settings,
  } = useApp();

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('airtel_money');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!cartOpen) return null;

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    if (!profile) {
      const signedIn = await signInWithGoogle();
      if (!signedIn) return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        order: { orderNumber: string };
        payment: { transactionReference: string };
      }>('/api/orders', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          items: cart.map((i) => ({ productId: i.product.id, quantity: i.quantity })),
          paymentMethod,
          notes,
        }),
      });
      clearCart();
      setNotes('');
      setCartOpen(false);
      showToast(
        lang === 'fr'
          ? `Commande ${res.order.orderNumber} enregistrée (En attente de paiement · réf. ${res.payment.transactionReference}).`
          : `Order ${res.order.orderNumber} created (Pending manual payment · ref. ${res.payment.transactionReference}).`,
        'success'
      );
      navigate('/espace');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erreur lors de la création de la commande.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={t.cart}>
      <div
        className="fixed inset-0 bg-[#0B132B]/50 backdrop-blur-[2px]"
        onClick={() => setCartOpen(false)}
      />
      <aside className="relative z-10 w-full max-w-md bg-white h-full flex flex-col border-l border-slate-200 shadow-xl">
        <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#0B132B]">{t.cart}</h2>
            <p className="text-xs text-slate-500">
              {lang === 'fr' ? 'Ludo Digital Market · Prix en FCFA (XAF)' : 'Ludo Digital Market · XAF Pricing'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            aria-label="Fermer le panier"
            className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-[#0B132B] hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {cart.length === 0 ? (
            <div className="py-16 text-center space-y-4">
              <p className="text-sm text-slate-600">{t.emptyCart}</p>
              <button
                type="button"
                onClick={() => {
                  setCartOpen(false);
                  navigate('/market');
                }}
                className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
              >
                {t.continueShopping}
              </button>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-slate-200">
                {cart.map((item) => (
                  <li key={item.product.id} className="py-4 first:pt-0 flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-500">{item.product.category}</p>
                      <h3 className="text-sm font-semibold text-[#0B132B] leading-snug mt-0.5">
                        {pickLang(lang, item.product.title, item.product.titleEn)}
                      </h3>
                      <p className="text-xs font-mono tabular-nums text-slate-700 mt-1">
                        {formatXaf(item.product.price, lang)}
                      </p>
                      <div className="mt-2.5 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.product.id, item.quantity - 1)}
                          aria-label="Diminuer la quantité"
                          className="w-8 h-8 inline-flex items-center justify-center border border-slate-200 rounded text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-6 text-center text-xs font-mono tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.product.id, item.quantity + 1)}
                          aria-label="Augmenter la quantité"
                          className="w-8 h-8 inline-flex items-center justify-center border border-slate-200 rounded text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.product.id)}
                      aria-label="Retirer du panier"
                      className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>

              <div className="pt-4 border-t border-slate-200 space-y-4">
                <div>
                  <label htmlFor="cart-payment-method" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                    {lang === 'fr' ? 'Moyen de paiement souhaité (mode manuel)' : 'Preferred payment method (manual mode)'}
                  </label>
                  <select
                    id="cart-payment-method"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-[#0B132B]"
                  >
                    <option value="airtel_money">Airtel Money (validation manuelle)</option>
                    <option value="moov_money">Moov Money (validation manuelle)</option>
                    <option value="bank_transfer">
                      {lang === 'fr' ? 'Virement bancaire (validation manuelle)' : 'Bank transfer (manual review)'}
                    </option>
                    <option value="bank_card">
                      {lang === 'fr'
                        ? 'Carte bancaire (agrégateur Gabon à venir — manuel)'
                        : 'Bank card (aggregator pending — manual)'}
                    </option>
                  </select>
                </div>

                <div>
                  <label htmlFor="cart-notes" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                    {lang === 'fr' ? 'Note de commande (facultatif)' : 'Order note (optional)'}
                  </label>
                  <textarea
                    id="cart-notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={
                      lang === 'fr'
                        ? 'Ex. numéro utilisé pour le transfert Mobile Money...'
                        : 'E.g. phone number used for Mobile Money transfer...'
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-[#0B132B]"
                  />
                </div>

                <div className="p-3.5 bg-[#F8FAFC] border border-slate-200 rounded-lg text-xs text-slate-600 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-[#0B132B]">
                    <ShieldCheck className="w-4 h-4 text-[#C5A059] shrink-0" />
                    <span>{t.manualModeTitle}</span>
                  </div>
                  <p className="leading-relaxed">
                    {pickLang(lang, settings?.manualPaymentNoticeFr, settings?.manualPaymentNoticeEn)}
                  </p>
                </div>
              </div>
            </>
          )}
        </div>

        {cart.length > 0 && (
          <div className="px-6 py-5 border-t border-slate-200 bg-[#F8FAFC] space-y-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">{lang === 'fr' ? 'Total à vérifier' : 'Total due'}</span>
              <span className="text-lg font-mono font-bold tabular-nums text-[#0B132B]">
                {formatXaf(cartTotal, lang)}
              </span>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={handleCheckout}
              className="w-full h-11 px-4 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {submitting
                ? lang === 'fr'
                  ? 'Enregistrement en cours...'
                  : 'Submitting order...'
                : profile
                  ? t.placeOrder
                  : lang === 'fr'
                    ? 'Se connecter et passer commande'
                    : 'Sign in & place order'}
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
