import { useState } from 'react';
import { ArrowRight, Landmark, Minus, Package, Plus, ShieldCheck, Smartphone, Trash2, X } from 'lucide-react';
import { resolveProductImage } from '../config/imageAssets';
import { useApp } from '../context/AppContext';
import { formatXaf } from '../lib/format';
import { pickLang } from '../lib/i18n';

export function CartDrawer() {
  const {
    cart,
    cartOpen,
    setCartOpen,
    removeFromCart,
    updateCartQty,
    cartTotal,
    lang,
    t,
    navigate,
  } = useApp();
  const [failedThumbIds, setFailedThumbIds] = useState<Record<number, string>>({});

  if (!cartOpen) return null;

  const totalUnits = cart.reduce((sum, i) => sum + i.quantity, 0);

  const handleGoToCheckout = () => {
    setCartOpen(false);
    navigate('/commande');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={t.cart}
    >
      <div
        className="fixed inset-0 bg-[#0B1537]/50 backdrop-blur-[2px]"
        onClick={() => setCartOpen(false)}
      />
      <aside className="relative z-10 w-full max-w-md bg-white h-full flex flex-col border-l border-slate-200 shadow-2xl">
        <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0B1537]">
              {t.cart}
              {totalUnits > 0 ? ` (${totalUnits})` : ''}
            </h2>
            <p className="text-xs text-slate-500">
              {lang === 'fr'
                ? 'Ludo Digital Market · Prix en FCFA (XAF)'
                : 'Ludo Digital Market · XAF Pricing'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            aria-label="Fermer le panier"
            className="w-10 h-10 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-[#0B1537] hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {cart.length === 0 ? (
            <div className="py-16 text-center space-y-4">
              <span className="w-12 h-12 rounded-2xl bg-[#EFF6FF] text-[#2563EB] inline-flex items-center justify-center mx-auto">
                <Package className="w-6 h-6" />
              </span>
              <p className="text-sm text-slate-600">{t.emptyCart}</p>
              <button
                type="button"
                onClick={() => {
                  setCartOpen(false);
                  navigate('/market');
                }}
                className="inline-flex items-center justify-center h-10 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer"
              >
                {t.continueShopping}
              </button>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-slate-100">
                {cart.map((item) => (
                  <li
                    key={item.product.id}
                    className="py-4 first:pt-0 flex items-start justify-between gap-3.5"
                  >
                    {(() => {
                      const thumbMeta = resolveProductImage(item.product);
                      const thumbSrc = thumbMeta.src;
                      const isBroken = !thumbSrc || failedThumbIds[item.product.id] === thumbSrc;
                      return !isBroken ? (
                        <img
                          src={thumbSrc}
                          alt={pickLang(lang, item.product.title, item.product.titleEn)}
                          width={56}
                          height={56}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedThumbIds((prev) => ({ ...prev, [item.product.id]: thumbSrc }))
                          }
                          className="w-14 h-14 rounded-xl object-cover border border-slate-200 bg-slate-100 shrink-0"
                        />
                      ) : (
                        <span className="w-14 h-14 rounded-xl bg-[#EFF6FF] border border-blue-100 text-[#2563EB] inline-flex items-center justify-center shrink-0">
                          <Package className="w-5 h-5" />
                        </span>
                      );
                    })()}
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] text-slate-500 truncate">{item.product.category}</p>
                      <h3 className="text-sm font-semibold text-[#0B1537] leading-snug mt-0.5">
                        {pickLang(lang, item.product.title, item.product.titleEn)}
                      </h3>
                      <p className="text-xs font-mono font-semibold tabular-nums text-[#0B1537] mt-1">
                        {formatXaf(item.product.price * item.quantity, lang)}
                        {item.quantity > 1 && (
                          <span className="text-slate-400 font-normal">
                            {' '}
                            ({formatXaf(item.product.price, lang)}/u)
                          </span>
                        )}
                      </p>
                      <div className="mt-2.5 inline-flex items-center border border-slate-200 rounded-lg bg-[#F8FAFC] p-0.5">
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.product.id, item.quantity - 1)}
                          aria-label="Diminuer la quantité"
                          className="w-7 h-7 inline-flex items-center justify-center rounded text-slate-700 hover:bg-white cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center text-xs font-mono font-bold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.product.id, item.quantity + 1)}
                          aria-label="Augmenter la quantité"
                          className="w-7 h-7 inline-flex items-center justify-center rounded text-slate-700 hover:bg-white cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.product.id)}
                      aria-label="Retirer du panier"
                      className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>

              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 space-y-2.5 text-xs text-slate-600">
                <p className="font-semibold text-[#0B1537] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#C5A059] shrink-0" />
                  <span>
                    {lang === 'fr'
                      ? 'Moyens de paiement dédiés à l’étape suivante'
                      : 'Dedicated payment methods on next step'}
                  </span>
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Landmark className="w-3.5 h-3.5 text-[#0B1537]" />
                    {lang === 'fr' ? 'Virement bancaire' : 'Bank transfer'}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Smartphone className="w-3.5 h-3.5 text-[#2563EB]" />
                    Airtel / Moov Money
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {lang === 'fr'
                    ? 'Les frais de service (5 % à 10 % selon la règle active) sont calculés de manière transparente côté serveur avant confirmation.'
                    : 'Applicable service fees are calculated server-side transparently before order confirmation.'}
                </p>
              </div>
            </>
          )}
        </div>

        {cart.length > 0 && (
          <div className="px-6 py-5 border-t border-slate-200 bg-[#F8FAFC] space-y-3.5">
            <div className="flex items-baseline justify-between text-sm">
              <div>
                <span className="text-slate-600 font-medium">
                  {lang === 'fr' ? 'Sous-total articles' : 'Items subtotal'}
                </span>
                <p className="text-[11px] text-slate-400">
                  {lang === 'fr' ? 'Hors frais de service' : 'Before service fees'}
                </p>
              </div>
              <span className="text-lg font-mono font-extrabold tabular-nums text-[#0B1537]">
                {formatXaf(cartTotal, lang)}
              </span>
            </div>
            <button
              type="button"
              onClick={handleGoToCheckout}
              className="w-full h-11 px-4 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>
                {lang === 'fr' ? 'Finaliser la commande' : 'Proceed to checkout'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCartOpen(false)}
              className="w-full h-9 text-xs font-medium text-slate-600 hover:text-[#0B1537] cursor-pointer"
            >
              {t.continueShopping}
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
