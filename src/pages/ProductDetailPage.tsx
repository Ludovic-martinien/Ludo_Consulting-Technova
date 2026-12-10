import { useEffect, useState } from 'react';
import { ArrowLeft, Download, FileText, ShieldCheck, ShoppingBag } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { MediaFrame } from '../components/MediaFrame';
import { pickAssetAlt, resolveProductImage } from '../config/imageAssets';
import { formatXaf } from '../lib/format';
import { resolveApiUrl } from '../lib/apiUrl';
import { pickLang } from '../lib/i18n';
import type { Product } from '../types/platform';

export function ProductDetailPage({ slug }: { slug: string }) {
  const { navigate, lang, t, addToCart, setCartOpen, apiFetch, profile, showToast, settings } = useApp();
  const prefersReducedMotion = useReducedMotion();
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const data = await apiFetch<Product>(`/api/public/products/${encodeURIComponent(slug)}`);
        if (active) {
          setProduct(data);
          setError(null);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Produit introuvable.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
  }, [slug, profile?.id, apiFetch]);

  const handleSecureDownload = async () => {
    if (!product) return;
    setDownloading(true);
    try {
      const res = await apiFetch<{ downloadUrl: string; fileName: string }>('/api/downloads/token', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({ kind: 'product', itemId: product.id }),
      });
      const link = document.createElement('a');
      link.href = resolveApiUrl(res.downloadUrl);
      link.download = res.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      showToast(
        lang === 'fr'
          ? 'Lien temporaire généré (valide 2 min). Téléchargement lancé.'
          : 'Temporary signed link issued (valid 2 min). Download started.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Téléchargement impossible.', 'error');
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="h-96 bg-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-24 text-center space-y-4">
        <h1 className="text-2xl font-bold text-[#0B132B]">
          {lang === 'fr' ? 'Produit introuvable' : 'Product not found'}
        </h1>
        <p className="text-sm text-slate-600">{error}</p>
        <button
          type="button"
          onClick={() => navigate('/market')}
          className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium text-white bg-[#2563EB] rounded-lg cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {lang === 'fr' ? 'Retour à la boutique' : 'Back to market'}
        </button>
      </div>
    );
  }

  return (
    <div className="bg-[#F8FAFC] py-12 lg:py-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => navigate('/market')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0B132B] mb-8 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {lang === 'fr' ? 'Retour à Ludo Digital Market' : 'Back to Ludo Digital Market'}
        </button>

        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch shadow-xs"
        >
          <div className="lg:col-span-6">
            {(() => {
              const productImg = resolveProductImage(product);
              return (
                <MediaFrame
                  src={productImg.src}
                  alt={pickAssetAlt(productImg, lang, pickLang(lang, product.title, product.titleEn))}
                  width={productImg.width}
                  height={productImg.height}
                  priority
                  hoverZoom
                  aspectClass="aspect-[4/3] lg:aspect-auto lg:h-full"
                />
              );
            })()}
          </div>

          <div className="lg:col-span-6 p-7 sm:p-10 flex flex-col justify-between gap-8">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-medium text-[#A9833C]">{product.category}</span>
                <span aria-hidden="true">·</span>
                <span>{product.fileFormat}</span>
                {product.isDemo && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{t.demoNotice}</span>
                  </>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-[#0B132B] leading-tight">
                {pickLang(lang, product.title, product.titleEn)}
              </h1>

              <p className="text-3xl font-mono font-bold tabular-nums text-[#0B132B]">
                {formatXaf(product.price, lang)}
              </p>

              <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                {pickLang(lang, product.description, product.descriptionEn)}
              </p>

              {product.previewSummary && (
                <div className="p-4 bg-[#F8FAFC] border border-slate-200 rounded-lg space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0B132B]">
                    <FileText className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>{lang === 'fr' ? 'Aperçu du contenu inclus' : 'Preview of included content'}</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{product.previewSummary}</p>
                </div>
              )}
            </div>

            <div className="space-y-4 pt-6 border-t border-slate-200">
              {product.canDownload ? (
                <button
                  type="button"
                  disabled={downloading}
                  onClick={handleSecureDownload}
                  className="w-full inline-flex items-center justify-center gap-2 h-12 px-5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  {downloading
                    ? lang === 'fr'
                      ? 'Génération du lien sécurisé...'
                      : 'Generating signed link...'
                    : lang === 'fr'
                      ? 'Télécharger le fichier sécurisé'
                      : 'Download protected file'}
                </button>
              ) : (
                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      addToCart(product);
                      setCartOpen(true);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-2 h-12 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    {lang === 'fr' ? 'Commander (paiement manuel)' : 'Order (manual payment)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => addToCart(product)}
                    className="h-12 px-4 text-sm font-medium text-[#0B132B] border border-slate-300 hover:border-[#0B132B] rounded-lg transition-colors cursor-pointer"
                  >
                    {t.addToCart}
                  </button>
                </div>
              )}

              <div className="p-3.5 bg-[#F8FAFC] border border-slate-200 rounded-lg text-xs text-slate-600 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-[#C5A059] mt-0.5 shrink-0" />
                <p className="leading-relaxed">
                  {pickLang(lang, settings?.manualPaymentNoticeFr, settings?.manualPaymentNoticeEn)}
                </p>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
