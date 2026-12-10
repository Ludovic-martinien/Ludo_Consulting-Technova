import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Calendar, Check, MessageCircle, ShoppingBag } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { MediaFrame } from '../components/MediaFrame';
import {
  pickAssetAlt,
  resolveCourseImage,
  resolveProductImage,
  SECTION_IMAGES,
} from '../config/imageAssets';
import {
  CatalogErrorBanner,
  classifyCatalogNetworkError,
  classifyCatalogResponseError,
} from '../components/CatalogErrorBanner';
import { BRAND_MEDIA } from '../lib/brandMedia';
import { buildWhatsAppUrl, formatDate, formatXaf } from '../lib/format';
import { resolveApiUrl } from '../lib/apiUrl';
import { pickLang } from '../lib/i18n';
import type { Course, Product, ServiceItem, SiteSettings, Testimonial } from '../types/platform';

interface HomePayload {
  settings: SiteSettings;
  featuredCourse: Course | null;
  coursesCount: number;
  upcomingCourses: Course[];
  services: ServiceItem[];
  totalServicesCount: number;
  featuredProducts: Product[];
  totalProductsCount: number;
  testimonials: Testimonial[];
}

export function HomePage() {
  const { navigate, lang, t, settings: ctxSettings, addToCart, setCartOpen } = useApp();
  const prefersReducedMotion = useReducedMotion();
  const [data, setData] = useState<HomePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const langRef = useRef(lang);
  langRef.current = lang;

  const loadHome = useCallback(async (isRetry = false) => {
    if (isRetry) {
      setRetrying(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch(resolveApiUrl('/api/public/home'));
      if (!res.ok) {
        const message = await classifyCatalogResponseError(
          res,
          langRef.current,
          'Erreur lors du chargement des contenus de la page d’accueil.',
          'Unable to load homepage content.',
        );
        if (mountedRef.current) setError(message);
        return;
      }
      const json = (await res.json()) as HomePayload;
      if (mountedRef.current) {
        setData(json);
        setError(null);
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(
          classifyCatalogNetworkError(
            err,
            langRef.current,
            'Service momentanément indisponible.',
            'Service temporarily unavailable.',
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
    void loadHome(false);
    return () => {
      mountedRef.current = false;
    };
  }, [loadHome]);

  const settings = data?.settings || ctxSettings;
  const heroTitle = pickLang(lang, settings?.heroTitleFr, settings?.heroTitleEn);
  const heroSubtitle = pickLang(lang, settings?.heroSubtitleFr, settings?.heroSubtitleEn);
  const slogan = pickLang(lang, settings?.sloganFr, settings?.sloganEn);
  const waUrl = buildWhatsAppUrl(
    settings?.whatsappNumber,
    lang === 'fr'
      ? 'Bonjour LUDO_CONSULTING-TECHNOVA, je souhaite échanger sur vos formations ou services.'
      : 'Hello LUDO_CONSULTING-TECHNOVA, I would like to discuss your courses or services.'
  );

  const featured = data?.featuredCourse;
  const firstSession = featured?.sessions?.[0];

  return (
    <div className="bg-[#F8FAFC]">
      {/* HERO SECTION — Deep Midnight Navy architectural split */}
      <section className="bg-[#0B132B] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-16 lg:pt-20 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
              className="lg:col-span-6 flex flex-col justify-between py-1"
            >
              <div className="space-y-6">
                <div className="flex items-center gap-3 text-xs font-medium tracking-wide text-[#C5A059]">
                  <span>{slogan || 'Innover - Développer - Réussir'}</span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span className="text-slate-300">
                    {lang === 'fr' ? 'Gabon & Afrique francophone' : 'Gabon & Francophone Africa'}
                  </span>
                </div>

                <h1 className="font-display text-[clamp(2.15rem,4vw,3.5rem)] font-bold tracking-[-0.028em] leading-[1.08] text-white">
                  {heroTitle}
                </h1>

                <p className="text-base sm:text-[17px] text-slate-300 leading-relaxed max-w-[60ch]">
                  {heroSubtitle}
                </p>

                <div className="pt-2 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => navigate('/academy')}
                    className="inline-flex items-center gap-2 h-12 px-6 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {lang === 'fr' ? 'Découvrir Ludo Academy' : 'Explore Ludo Academy'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/solutions')}
                    className="inline-flex items-center gap-1.5 h-12 px-4 text-sm font-medium text-slate-200 hover:text-white border border-white/15 hover:border-white/35 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {t.requestQuote}
                  </button>
                </div>
              </div>

              <p className="mt-10 pt-6 border-t border-white/10 text-xs text-slate-400">
                {lang === 'fr'
                  ? 'LUDO_CONSULTING-TECHNOVA · Paiement manuel sécurisé (Airtel Money, Moov Money, virement) · Devise : FCFA (XAF)'
                  : 'LUDO_CONSULTING-TECHNOVA · Verified manual payments (Airtel Money, Moov Money, transfer) · Currency: FCFA (XAF)'}
              </p>
            </motion.div>

            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, delay: 0.08, ease: 'easeOut' }}
              className="lg:col-span-6 flex"
            >
              <div className="w-full rounded-xl overflow-hidden border border-white/10 lg:min-h-[420px]">
                <MediaFrame
                  src={SECTION_IMAGES.hero.src}
                  alt={lang === 'fr' ? SECTION_IMAGES.hero.altFr : SECTION_IMAGES.hero.altEn}
                  fallbackLabel="LUDO_CONSULTING-TECHNOVA — Studio Numérique"
                  width={SECTION_IMAGES.hero.width}
                  height={SECTION_IMAGES.hero.height}
                  priority
                  hoverZoom
                  aspectClass="aspect-[16/9] lg:aspect-auto lg:h-full"
                  imgClassName="object-[center_18%]"
                />
              </div>
            </motion.div>
          </div>

          {/* 4-column structural overview strip below hero split */}
          <div className="mt-12 pt-8 border-t border-white/10 grid grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
            <div>
              <p className="text-2xl font-display font-bold tabular-nums text-white">03</p>
              <p className="text-xs text-slate-400 mt-1">
                {lang === 'fr' ? 'Pôles complémentaires' : 'Integrated digital divisions'}
              </p>
            </div>
            <div>
              <p className="text-2xl font-display font-bold tabular-nums text-white">
                {String(data?.coursesCount ?? 7).padStart(2, '0')}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {lang === 'fr' ? 'Parcours Academy structurés' : 'Structured Academy tracks'}
              </p>
            </div>
            <div>
              <p className="text-2xl font-display font-bold tabular-nums text-white">
                {String(data?.totalServicesCount ?? 8).padStart(2, '0')}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {lang === 'fr' ? 'Catégories de services digitaux' : 'Digital service categories'}
              </p>
            </div>
            <div>
              <p className="text-2xl font-display font-bold tabular-nums text-[#C5A059]">XAF</p>
              <p className="text-xs text-slate-400 mt-1">
                {lang === 'fr' ? 'Facturation adaptée FCFA' : 'FCFA local currency billing'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
          <CatalogErrorBanner
            message={error}
            lang={lang}
            retrying={retrying}
            hasExistingData={Boolean(data)}
            onRetry={() => void loadHome(true)}
          />
        </div>
      )}

      {/* THE THREE POLES — Asymmetric editorial Bento */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-medium text-[#A9833C] tracking-wide mb-2">
            {lang === 'fr' ? 'Nos trois pôles d’expertise' : 'Our three core divisions'}
          </p>
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#0B132B]">
            {lang === 'fr'
              ? 'Une plateforme unique pour apprendre, concevoir et équiper votre activité'
              : 'One unified platform to learn, build, and equip your organization'}
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Pole A: Ludo Academy (Primary wider column) */}
          <motion.article
            initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.12 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
            className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-between transition-shadow duration-200 hover:shadow-md"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-mono text-[#A9833C] font-medium">01. Ludo Academy</span>
                <span>{lang === 'fr' ? 'Formation en ligne' : 'Online training'}</span>
              </div>
              <h3 className="text-2xl font-bold text-[#0B132B]">
                {lang === 'fr'
                  ? 'Formations pratiques en direct et ressources pédagogiques'
                  : 'Live practical cohorts & structured learning resources'}
              </h3>
              <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                {lang === 'fr'
                  ? 'Montez en compétence sur le Vibe Coding, l’intelligence artificielle, Python, la bureautique professionnelle et le design graphique avec suivi de progression dans votre espace apprenant.'
                  : 'Build hands-on mastery in Vibe Coding, AI, Python, professional office tools, and graphic design with progress tracking inside your personal learner space.'}
              </p>
              <div className="pt-2">
                <MediaFrame
                  src={SECTION_IMAGES.academyCohort.src}
                  alt={lang === 'fr' ? SECTION_IMAGES.academyCohort.altFr : SECTION_IMAGES.academyCohort.altEn}
                  width={SECTION_IMAGES.academyCohort.width}
                  height={SECTION_IMAGES.academyCohort.height}
                  hoverZoom
                  aspectClass="aspect-[16/9]"
                  className="rounded-lg"
                  imgClassName="object-[center_18%]"
                />
              </div>
            </div>
            <div className="pt-6 mt-6 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                {lang === 'fr' ? 'Cohorte phare ouverte aux pré-inscriptions' : 'Flagship cohort open'}
              </span>
              <button
                type="button"
                onClick={() => navigate('/academy')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer whitespace-nowrap"
              >
                {lang === 'fr' ? 'Voir le catalogue' : 'Browse courses'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </motion.article>

          <div className="lg:col-span-6 grid grid-cols-1 gap-6">
            {/* Pole B: Ludo Digital Solutions */}
            <article className="bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-mono text-[#A9833C] font-medium">02. Ludo Digital Solutions</span>
                  <span>{lang === 'fr' ? 'Services sur mesure' : 'Digital services'}</span>
                </div>
                <h3 className="text-xl font-bold text-[#0B132B]">
                  {lang === 'fr'
                    ? 'Ingénierie web, IA, automatisation et cybersécurité'
                    : 'Web & mobile engineering, AI integration, and cybersecurity'}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {lang === 'fr'
                    ? 'Huit domaines d’intervention pour accompagner les PME, cabinets et entrepreneurs : sites vitrines, applications métier, maintenance à distance, identité visuelle et sécurisation des réseaux.'
                    : 'Eight specialized service tracks for SMEs, consultancies, and founders: websites, business apps, remote IT maintenance, branding, and network security.'}
                </p>
              </div>
              <div className="pt-5 mt-5 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  {lang === 'fr' ? 'Suivi des devis par référence unique' : 'Tracked quote requests'}
                </span>
                <button
                  type="button"
                  onClick={() => navigate('/solutions')}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer whitespace-nowrap"
                >
                  {t.requestQuote}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </article>

            {/* Pole C: Ludo Digital Market */}
            <article className="bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-mono text-[#A9833C] font-medium">03. Ludo Digital Market</span>
                  <span>{lang === 'fr' ? 'Boutique numérique' : 'Digital store'}</span>
                </div>
                <h3 className="text-xl font-bold text-[#0B132B]">
                  {lang === 'fr'
                    ? 'Modèles, guides IA, prompts et kits PME en FCFA'
                    : 'Templates, AI guides, prompt packs & SME kits in XAF'}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {lang === 'fr'
                    ? 'Des ressources immédiatement exploitables : CV exécutifs, tableaux Excel en FCFA, modèles Word, packs de prompts et guides pratiques. Téléchargement privé sécurisé après confirmation du paiement.'
                    : 'Ready-to-use professional assets: executive resumes, XAF Excel sheets, Word templates, prompt packs, and practical guides. Protected private downloads unlocked after payment confirmation.'}
                </p>
              </div>
              <div className="pt-5 mt-5 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  {lang === 'fr' ? 'Stockage privé · Liens temporaires signés' : 'Private storage · Signed links'}
                </span>
                <button
                  type="button"
                  onClick={() => navigate('/market')}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer whitespace-nowrap"
                >
                  {lang === 'fr' ? 'Visiter la boutique' : 'Open the market'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* FLAGSHIP COURSE SPOTLIGHT */}
      <section className="bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
          {loading ? (
            <div className="h-72 bg-slate-100 rounded-xl animate-pulse" />
          ) : featured ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-5 flex flex-col">
                {(() => {
                  const featuredImg = resolveCourseImage(featured);
                  return (
                    <MediaFrame
                      src={featuredImg.src}
                      alt={pickAssetAlt(featuredImg, lang, pickLang(lang, featured.title, featured.titleEn))}
                      width={featuredImg.width}
                      height={featuredImg.height}
                      hoverZoom
                      aspectClass="aspect-[4/3] lg:aspect-auto lg:h-full"
                      className="rounded-xl border border-slate-200"
                    />
                  );
                })()}
              </div>
              <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-[#A9833C]">
                      {lang === 'fr' ? 'Formation phare · Ludo Academy' : 'Flagship course · Ludo Academy'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{featured.level}</span>
                    <span aria-hidden="true">·</span>
                    <span>{featured.duration}</span>
                  </div>

                  <h2 className="text-2xl sm:text-3xl lg:text-[34px] font-bold tracking-tight text-[#0B132B] leading-tight">
                    {pickLang(lang, featured.title, featured.titleEn)}
                  </h2>

                  <p className="text-[15px] text-slate-600 leading-relaxed">
                    {pickLang(lang, featured.description, featured.descriptionEn)}
                  </p>

                  {featured.objectives.length > 0 && (
                    <ul className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-700">
                      {featured.objectives.slice(0, 4).map((obj, idx) => (
                        <li key={idx} className="flex items-start gap-2.5">
                          <Check className="w-4 h-4 text-[#2563EB] mt-1 shrink-0" />
                          <span>{obj}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                  <div className="space-y-1">
                    <p className="text-sm font-mono font-semibold text-[#0B132B] tabular-nums">
                      {formatXaf(featured.price, lang)}
                    </p>
                    <p className="text-xs text-slate-500 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#A9833C]" />
                      {firstSession
                        ? firstSession.startDate
                          ? `${formatDate(firstSession.startDate, lang)} · ${firstSession.seatsRemaining ?? firstSession.capacity} places`
                          : `${lang === 'fr' ? 'Dates à définir par l’administration' : 'Dates configurable by admin'} · ${firstSession.seatsRemaining ?? firstSession.capacity} ${lang === 'fr' ? 'places disponibles' : 'seats left'}`
                        : t.configurableDate}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => navigate(`/academy/${featured.slug}`)}
                      className="inline-flex items-center gap-2 h-11 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {lang === 'fr' ? 'Programme & inscription' : 'Curriculum & enroll'}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* DIGITAL SOLUTIONS — Numbered editorial capabilities */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#A9833C] tracking-wide mb-2">
              Ludo Digital Solutions
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-[#0B132B]">
              {lang === 'fr'
                ? 'Des prestations techniques fiables pour accélérer vos projets'
                : 'Reliable digital engineering tailored to your operations'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => navigate('/solutions')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer whitespace-nowrap self-start md:self-auto"
          >
            {lang === 'fr' ? 'Voir les 8 services et demander un devis' : 'View all 8 services & request quote'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {(data?.services || []).map((srv, index) => (
            <div
              key={srv.id}
              className="p-6 sm:px-8 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
            >
              <div className="md:max-w-2xl space-y-1">
                <h3 className="text-base sm:text-lg font-semibold text-[#0B132B]">
                  <span className="font-mono text-xs text-[#A9833C] mr-3 tabular-nums">
                    {String(index + 1).padStart(2, '0')}.
                  </span>
                  {pickLang(lang, srv.title, srv.titleEn)}
                </h3>
                <p className="text-sm text-slate-600 md:pl-8">
                  {pickLang(lang, srv.shortPresentation, srv.shortPresentationEn)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/solutions?service=${encodeURIComponent(srv.category)}`)}
                className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-medium text-[#0B132B] border border-slate-200 hover:border-[#2563EB] hover:text-[#2563EB] rounded-lg transition-colors whitespace-nowrap shrink-0 self-start md:self-center cursor-pointer"
              >
                {t.requestQuote}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* POPULAR DIGITAL PRODUCTS */}
      <section className="bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-[#A9833C] tracking-wide mb-2">
                Ludo Digital Market · {t.demoNotice}
              </p>
              <h2 className="text-3xl font-bold tracking-tight text-[#0B132B]">
                {lang === 'fr' ? 'Produits numériques populaires' : 'Featured digital products'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('/market')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer whitespace-nowrap self-start md:self-auto"
            >
              {lang === 'fr' ? 'Accéder à la boutique' : 'Browse full catalog'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {(data?.featuredProducts || []).map((product, idx) => {
              const productImg = resolveProductImage(product);
              return (
                <motion.article
                  key={product.id}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.1 }}
                  transition={{ duration: 0.3, delay: idx * 0.05, ease: 'easeOut' }}
                  className="bg-[#F8FAFC] border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between transition-shadow duration-200 hover:shadow-md"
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
                        hoverZoom
                        aspectClass="aspect-[4/3]"
                      />
                    </a>
                    <div className="p-5 space-y-2">
                      <p className="text-xs text-slate-500 truncate">
                        {product.category} · {product.fileFormat}
                      </p>
                      <h3 className="text-[15px] font-semibold text-[#0B132B] leading-snug">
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
                      </h3>
                    </div>
                  </div>
                  <div className="px-5 pb-5 pt-3 border-t border-slate-200/80 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-mono font-bold tabular-nums text-[#0B132B]">
                        {formatXaf(product.price, lang)}
                      </p>
                      {product.isDemo && (
                        <p className="text-[11px] text-slate-500">
                          {lang === 'fr' ? 'Prix démo modifiable' : 'Editable demo price'}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        addToCart(product);
                        setCartOpen(true);
                      }}
                      aria-label={`${t.addToCart} : ${product.title}`}
                      className="inline-flex items-center justify-center h-9 px-3 text-xs font-medium text-white bg-[#0B132B] hover:bg-[#2563EB] rounded-lg transition-colors cursor-pointer shrink-0"
                    >
                      <ShoppingBag className="w-3.5 h-3.5 mr-1.5" />
                      {lang === 'fr' ? 'Ajouter' : 'Add'}
                    </button>
                  </div>
                </motion.article>
              );
            })}
          </div>
        </div>
      </section>

      {/* CONFIGURABLE TESTIMONIALS */}
      {(data?.testimonials?.length || 0) > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-medium text-[#A9833C] tracking-wide mb-2">
              {lang === 'fr'
                ? 'Retours clients & apprenants · Modifiables dans l’administration'
                : 'Client & learner stories · Editable in Admin'}
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-[#0B132B]">
              {lang === 'fr' ? 'Témoignages configurables' : 'Configurable testimonials'}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {data!.testimonials.map((item) => (
              <figure
                key={item.id}
                className="bg-white border border-slate-200 rounded-xl p-7 flex flex-col justify-between gap-6"
              >
                <div className="space-y-3">
                  <p className="text-xs text-slate-500">
                    {item.context}
                    {item.isDemo ? ` · ${lang === 'fr' ? 'Démo' : 'Demo'}` : ''}
                  </p>
                  <blockquote className="text-sm text-slate-700 leading-relaxed">
                    {pickLang(lang, item.quoteFr, item.quoteEn)}
                  </blockquote>
                </div>
                <figcaption className="pt-4 border-t border-slate-100">
                  <p className="text-sm font-semibold text-[#0B132B]">{item.authorName}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {item.authorRole}
                    {item.organization ? ` · ${item.organization}` : ''}
                  </p>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {/* INSTITUTIONAL FOUNDER SPOTLIGHT */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 lg:pb-20">
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-center">
          <div className="lg:col-span-4 h-full">
            <MediaFrame
              src={BRAND_MEDIA.founderPortrait || SECTION_IMAGES.teamMentoring.src}
              alt={
                BRAND_MEDIA.founderPortrait
                  ? lang === 'fr'
                    ? 'Portrait officiel du fondateur de LUDO_CONSULTING-TECHNOVA'
                    : 'Official portrait of the founder of LUDO_CONSULTING-TECHNOVA'
                  : lang === 'fr'
                    ? SECTION_IMAGES.teamMentoring.altFr
                    : SECTION_IMAGES.teamMentoring.altEn
              }
              width={SECTION_IMAGES.teamMentoring.width}
              height={SECTION_IMAGES.teamMentoring.height}
              hoverZoom
              aspectClass="aspect-[4/3] lg:aspect-[3/4] lg:h-full"
              imgClassName={BRAND_MEDIA.founderPortrait ? 'object-top' : 'object-[center_20%]'}
            />
          </div>
          <div className="lg:col-span-8 p-8 sm:p-10 lg:p-12 space-y-5">
            <p className="text-xs font-medium text-[#A9833C] tracking-wide">
              {lang === 'fr'
                ? 'Le fondateur · LUDO_CONSULTING-TECHNOVA'
                : 'The founder · LUDO_CONSULTING-TECHNOVA'}
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B132B] text-balance">
              {lang === 'fr'
                ? 'Une vision portée depuis Libreville pour la jeunesse numérique africaine'
                : 'A vision led from Libreville for Africa’s digital generation'}
            </h2>
            <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed max-w-[62ch]">
              {lang === 'fr'
                ? '« Nous accompagnons une nouvelle génération de développeurs, créateurs et entrepreneurs gabonais et francophones avec des formations pratiques, des cours en direct et des solutions logicielles conçues pour des résultats réels. »'
                : '“We empower a new generation of Gabonese and Francophone developers, creators, and entrepreneurs through practical training, live classes, and software solutions engineered for real outcomes.”'}
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100">
              <p className="text-xs text-slate-500">
                <span className="font-semibold text-[#0B132B]">
                  {lang === 'fr' ? 'Fondateur & Directeur' : 'Founder & Director'}
                </span>
                <span aria-hidden="true"> · </span>
                <span>{settings?.cityCountry || 'Libreville, Gabon'}</span>
              </p>
              <button
                type="button"
                onClick={() => navigate('/a-propos#fondateur')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>{lang === 'fr' ? 'Découvrir la vision du fondateur' : 'Meet the founder'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* FINAL CONVERSION BAND */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20">
        <div className="bg-[#0B132B] text-white rounded-2xl p-8 sm:p-12 lg:p-14 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-medium text-[#C5A059] tracking-wide">
              {lang === 'fr' ? 'Un projet numérique ou une formation ?' : 'Planning a digital project or cohort?'}
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              {lang === 'fr'
                ? 'Échangeons sur vos objectifs dès aujourd’hui'
                : 'Let’s discuss your objectives today'}
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              {lang === 'fr'
                ? 'Demandez un devis détaillé, inscrivez-vous à la prochaine cohorte Vibe Coding ou contactez directement notre équipe depuis le Gabon ou la diaspora.'
                : 'Request a tailored quote, reserve a seat in the upcoming Vibe Coding cohort, or message our team from Gabon or abroad.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/contact')}
              className="inline-flex items-center justify-center h-11 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {lang === 'fr' ? 'Nous contacter' : 'Contact us'}
            </button>
            {waUrl ? (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 h-11 px-5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" />
                WhatsApp
              </a>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/solutions')}
                className="inline-flex items-center justify-center h-11 px-5 text-sm font-medium text-slate-200 border border-white/20 hover:border-white/40 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {t.requestQuote}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
