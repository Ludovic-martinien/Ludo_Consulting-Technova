import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Lock, Search, ShoppingBag } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { MediaFrame } from '../components/MediaFrame';
import { pickAssetAlt, resolveProductImage } from '../config/imageAssets';
import {
  CatalogErrorBanner,
  classifyCatalogNetworkError,
  classifyCatalogResponseError,
} from '../components/CatalogErrorBanner';
import { formatXaf } from '../lib/format';
import { resolveApiUrl } from '../lib/apiUrl';
import { pickLang, PRODUCT_CATEGORIES } from '../lib/i18n';
import type { Product } from '../types/platform';

export function MarketPage() {
  const { navigate, lang, t, addToCart, setCartOpen, cartCount } = useApp();
  const prefersReducedMotion = useReducedMotion();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');
  const mountedRef = useRef(true);
  const langRef = useRef(lang);
  langRef.current = lang;

  const loadProducts = useCallback(async (isRetry = false) => {
    if (isRetry) {
      setRetrying(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch(resolveApiUrl('/api/public/products'));
      if (!res.ok) {
        const message = await classifyCatalogResponseError(
          res,
          langRef.current,
          'Impossible de charger la boutique numérique.',
          'Unable to load the digital store.',
        );
        if (mountedRef.current) setError(message);
        return;
      }
      const data = (await res.json()) as Product[];
      if (mountedRef.current) {
        setProducts(data);
        setError(null);
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(
          classifyCatalogNetworkError(
            err,
            langRef.current,
            'Impossible de charger la boutique numérique.',
            'Unable to load the digital store.',
          ),
        );
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setRetrying(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadProducts(false);
    return () => {
      mountedRef.current = false;
    };
  }, [loadProducts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const catOk = category === 'all' || p.category === category;
      if (!catOk) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.titleEn.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, category, search]);

  return (
    <div className="bg-[#F8FAFC] pb-20">
      {/* Banner */}
      <section className="bg-[#0B132B] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-18 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-medium text-[#C5A059] tracking-wide">
              03. Ludo Digital Market · {lang === 'fr' ? 'Produits numériques en FCFA (XAF)' : 'Digital store in XAF'}
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight">
              {lang === 'fr'
                ? 'Modèles, guides IA et kits prêts à l’emploi'
                : 'Ready-to-use templates, AI guides & business kits'}
            </h1>
            <p className="text-base text-slate-300 leading-relaxed max-w-2xl">
              {lang === 'fr'
                ? 'Articles de démonstration modifiables depuis l’administration. Les fichiers payants restent strictement privés et ne sont téléchargeables qu’après confirmation manuelle du paiement.'
                : 'Editable demo catalog manageable in Admin. Paid files remain strictly private and unlock via signed temporary download links only after manual payment confirmation.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="inline-flex items-center gap-2 h-11 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap self-start lg:self-auto cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            {t.cart} ({cartCount})
          </button>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 space-y-8">
        {/* Search & Categories */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <label htmlFor="market-search" className="sr-only">
                {lang === 'fr' ? 'Rechercher un produit numérique' : 'Search digital products'}
              </label>
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="market-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  lang === 'fr' ? 'Rechercher un modèle, guide, prompt...' : 'Search template, guide, prompt...'
                }
                className="w-full h-10 pl-10 pr-4 text-sm border border-slate-300 rounded-lg bg-white text-[#0B132B]"
              />
            </div>
            <p className="text-xs text-slate-500 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#A9833C]" />
              {lang === 'fr'
                ? 'Téléchargement sécurisé par lien temporaire signé après validation'
                : 'Protected signed downloads after payment confirmation'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={category === 'all'}
              onClick={() => setCategory('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                category === 'all'
                  ? 'bg-[#0B132B] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {lang === 'fr' ? 'Toutes les catégories' : 'All categories'}
            </button>
            {PRODUCT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={category === cat}
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  category === cat
                    ? 'bg-[#0B132B] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <CatalogErrorBanner
            message={error}
            lang={lang}
            retrying={retrying}
            hasExistingData={products.length > 0}
            onRetry={() => void loadProducts(true)}
          />
        )}

        {loading && products.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-96 bg-slate-200/70 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          error && products.length === 0 ? null : (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
              <p className="text-sm text-slate-600">
                {lang === 'fr'
                  ? 'Aucun produit publié dans cette catégorie pour le moment. Vous pouvez en ajouter depuis le tableau de bord administrateur.'
                  : 'No published products match this filter yet. Add new products from the Admin Dashboard.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setCategory('all');
                  setSearch('');
                }}
                className="text-sm font-semibold text-[#2563EB] hover:underline cursor-pointer"
              >
                {lang === 'fr' ? 'Réinitialiser les filtres' : 'Reset filters'}
              </button>
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((product, idx) => {
              const productImg = resolveProductImage(product);
              return (
                <motion.article
                  key={product.id}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.1 }}
                  transition={{ duration: 0.3, delay: Math.min(idx, 5) * 0.05, ease: 'easeOut' }}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between transition-shadow duration-200 hover:shadow-md"
                >
                  <div>
                    <a
                      href={`/market/${product.slug}`}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(`/market/${product.slug}`);
                      }}
                      className="block"
                    >
                      <MediaFrame
                        src={productImg.src}
                        alt={pickAssetAlt(productImg, lang, pickLang(lang, product.title, product.titleEn))}
                        width={productImg.width}
                        height={productImg.height}
                        priority={idx < 2}
                        hoverZoom
                        aspectClass="aspect-[4/3]"
                      />
                    </a>
                  <div className="p-6 space-y-2.5">
                    <p className="text-xs text-slate-500 truncate">
                      {product.category} · {product.fileFormat}
                    </p>
                    <h2 className="text-lg font-bold text-[#0B132B] leading-snug">
                      <a
                        href={`/market/${product.slug}`}
                        onClick={(e) => {
                          e.preventDefault();
                          navigate(`/market/${product.slug}`);
                        }}
                        className="hover:text-[#2563EB] transition-colors"
                      >
                        {pickLang(lang, product.title, product.titleEn)}
                      </a>
                    </h2>
                    <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">
                      {pickLang(lang, product.description, product.descriptionEn)}
                    </p>
                  </div>
                </div>

                <div className="px-6 pb-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-base font-mono font-bold tabular-nums text-[#0B132B]">
                      {formatXaf(product.price, lang)}
                    </p>
                    {product.isDemo && (
                      <p className="text-[11px] text-slate-500">
                        {lang === 'fr' ? 'Offre démo modifiable' : 'Editable demo item'}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => navigate(`/market/${product.slug}`)}
                      className="h-9 px-3 text-xs font-medium text-slate-700 border border-slate-200 hover:border-slate-400 rounded-lg cursor-pointer"
                    >
                      {lang === 'fr' ? 'Aperçu' : 'Preview'}
                    </button>
                    <button
                      type="button"
                      onClick={() => addToCart(product)}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      {lang === 'fr' ? 'Ajouter' : 'Add'}
                    </button>
                  </div>
                </div>
                </motion.article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
