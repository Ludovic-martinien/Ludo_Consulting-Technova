import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownRight, Check, CheckCircle2 } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { MediaFrame } from '../components/MediaFrame';
import { pickAssetAlt, resolveServiceImage, SECTION_IMAGES } from '../config/imageAssets';
import {
  CatalogErrorBanner,
  classifyCatalogNetworkError,
  classifyCatalogResponseError,
} from '../components/CatalogErrorBanner';
import { resolveApiUrl } from '../lib/apiUrl';
import { pickLang, SERVICE_CATEGORIES } from '../lib/i18n';
import type { ServiceItem } from '../types/platform';

export function SolutionsPage() {
  const { lang, t, profile, apiFetch, showToast } = useApp();
  const prefersReducedMotion = useReducedMotion();
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const formRef = useRef<HTMLDivElement | null>(null);
  const mountedRef = useRef(true);
  const langRef = useRef(lang);
  langRef.current = lang;

  const initialServiceParam =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('service') || ''
      : '';

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [serviceType, setServiceType] = useState(initialServiceParam || SERVICE_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [estimatedBudget, setEstimatedBudget] = useState('');
  const [requestedDeadline, setRequestedDeadline] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setFullName((v) => v || profile.fullName || '');
      setEmail((v) => v || profile.email || '');
      setPhone((v) => v || profile.phone || '');
    }
  }, [profile]);

  const loadServices = useCallback(async (isRetry = false) => {
    if (isRetry) {
      setRetrying(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch(resolveApiUrl('/api/public/services'));
      if (!res.ok) {
        const message = await classifyCatalogResponseError(
          res,
          langRef.current,
          'Impossible de charger le catalogue des services numériques.',
          'Unable to load the digital services catalog.',
        );
        if (mountedRef.current) setError(message);
        return;
      }
      const data = (await res.json()) as ServiceItem[];
      if (mountedRef.current) {
        setServices(data);
        setError(null);
        setExpandedId((prev) => prev ?? data[0]?.id ?? null);
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(
          classifyCatalogNetworkError(
            err,
            langRef.current,
            'Impossible de charger le catalogue des services numériques.',
            'Unable to load the digital services catalog.',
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
    void loadServices(false);
    return () => {
      mountedRef.current = false;
    };
  }, [loadServices]);

  const selectServiceForQuote = (category: string) => {
    setServiceType(category);
    setSubmittedRef(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ referenceCode: string; message: string }>(
        '/api/service-requests',
        {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            email,
            phone,
            company,
            serviceType,
            description,
            estimatedBudget,
            requestedDeadline,
          }),
        }
      );
      setSubmittedRef(res.referenceCode);
      setDescription('');
      setEstimatedBudget('');
      setRequestedDeadline('');
      showToast(
        lang === 'fr'
          ? `Demande de devis enregistrée (${res.referenceCode}).`
          : `Quote request recorded (${res.referenceCode}).`,
        'success'
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erreur lors de l’envoi du devis.');
    } finally {
      setSubmitting(false);
    }
  };

  const portfolioItems = services.flatMap((s) =>
    (s.portfolioExamples || []).map((ex) => ({
      ...ex,
      category: s.category,
      imageUrl: resolveServiceImage(s).src,
    }))
  );

  return (
    <div className="bg-[#F8FAFC] pb-20">
      {/* Banner */}
      <section className="bg-[#0B132B] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-18 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-4">
            <p className="text-xs font-medium text-[#C5A059] tracking-wide">
              02. Ludo Digital Solutions · {lang === 'fr' ? 'Prestations & ingénierie' : 'Digital services'}
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight">
              {lang === 'fr'
                ? 'Des solutions numériques conçues pour la fiabilité et l’usage réel'
                : 'Digital engineering built for reliability and real business outcomes'}
            </h1>
            <p className="text-base text-slate-300 leading-relaxed max-w-2xl">
              {lang === 'fr'
                ? 'Huit pôles de prestations pour entreprises, cabinets, institutions et entrepreneurs au Gabon, en Afrique francophone et dans la diaspora.'
                : 'Eight specialized service tracks for SMEs, consultancies, institutions, and founders across Gabon, Francophone Africa, and the diaspora.'}
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => selectServiceForQuote(serviceType)}
                className="inline-flex items-center gap-2 h-11 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer"
              >
                {t.requestQuote}
                <ArrowDownRight className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="lg:col-span-5">
            <MediaFrame
              src={SECTION_IMAGES.teamEngineers.src}
              alt={lang === 'fr' ? SECTION_IMAGES.teamEngineers.altFr : SECTION_IMAGES.teamEngineers.altEn}
              width={SECTION_IMAGES.teamEngineers.width}
              height={SECTION_IMAGES.teamEngineers.height}
              priority
              hoverZoom
              aspectClass="aspect-[16/10]"
              className="rounded-xl border border-white/10"
              imgClassName="object-[center_18%]"
            />
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 space-y-20">
        {/* All 8 Service Categories */}
        <section className="space-y-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#A9833C] tracking-wide mb-1">
              {lang === 'fr' ? 'Catalogue de prestations · Modifiable par l’administration' : 'Service catalog · Editable by admin'}
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0B132B]">
              {lang === 'fr' ? 'Nos 8 catégories de services numériques' : 'Our 8 digital service tracks'}
            </h2>
          </div>

          {error && (
            <CatalogErrorBanner
              message={error}
              lang={lang}
              retrying={retrying}
              hasExistingData={services.length > 0}
              onRetry={() => void loadServices(true)}
            />
          )}

          {loading && services.length === 0 ? (
            <div className="space-y-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-24 bg-slate-200/70 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : services.length === 0 && !error ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
              {lang === 'fr'
                ? 'Aucun service numérique publié pour le moment.'
                : 'No digital services published yet.'}
            </div>
          ) : services.length > 0 ? (
            <div className="space-y-4">
              {services.map((srv, index) => {
                const open = expandedId === srv.id;
                return (
                  <article
                    key={srv.id}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                  >
                    <div className="p-6 sm:px-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <button
                        type="button"
                        onClick={() => setExpandedId(open ? null : srv.id)}
                        aria-expanded={open}
                        className="text-left flex-1 space-y-1 cursor-pointer"
                      >
                        <h3 className="text-lg font-bold text-[#0B132B] hover:text-[#2563EB] transition-colors">
                          <span className="font-mono text-xs text-[#A9833C] mr-3 tabular-nums">
                            {String(index + 1).padStart(2, '0')}.
                          </span>
                          {pickLang(lang, srv.title, srv.titleEn)}
                        </h3>
                        <p className="text-sm text-slate-600 md:pl-8">
                          {pickLang(lang, srv.shortPresentation, srv.shortPresentationEn)}
                        </p>
                      </button>

                      <div className="flex items-center gap-3 shrink-0 md:pl-4">
                        <button
                          type="button"
                          onClick={() => setExpandedId(open ? null : srv.id)}
                          className="h-10 px-3.5 text-xs font-medium text-slate-600 hover:text-[#0B132B] cursor-pointer"
                        >
                          {open
                            ? lang === 'fr'
                              ? 'Réduire'
                              : 'Collapse'
                            : lang === 'fr'
                              ? 'Détails'
                              : 'Details'}
                        </button>
                        <button
                          type="button"
                          onClick={() => selectServiceForQuote(srv.category)}
                          className="h-10 px-4 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#2563EB] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                        >
                          {t.requestQuote}
                        </button>
                      </div>
                    </div>

                    <AnimatePresence initial={false}>
                      {open && (
                        <motion.div
                          initial={prefersReducedMotion ? false : { opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={prefersReducedMotion ? undefined : { opacity: 0, height: 0 }}
                          transition={{ duration: 0.25, ease: 'easeOut' }}
                          className="overflow-hidden border-t border-slate-100 bg-[#F8FAFC]"
                        >
                          <div className="px-6 sm:px-8 pb-7 pt-5 grid grid-cols-1 lg:grid-cols-12 gap-8">
                            <div className="lg:col-span-7 space-y-4">
                              <h4 className="text-sm font-semibold text-[#0B132B]">
                                {lang === 'fr' ? 'Description détaillée' : 'Detailed scope'}
                              </h4>
                              <p className="text-sm text-slate-700 leading-relaxed">
                                {pickLang(lang, srv.description, srv.descriptionEn)}
                              </p>
                              {srv.benefits.length > 0 && (
                                <div className="pt-2 space-y-2">
                                  <h4 className="text-sm font-semibold text-[#0B132B]">
                                    {lang === 'fr' ? 'Avantages pour le client' : 'Client benefits'}
                                  </h4>
                                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-slate-700">
                                    {srv.benefits.map((b, bIdx) => (
                                      <li key={bIdx} className="flex items-start gap-2">
                                        <Check className="w-4 h-4 text-[#2563EB] mt-0.5 shrink-0" />
                                        <span>{b}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                            <div className="lg:col-span-5">
                              {(() => {
                                const srvImg = resolveServiceImage(srv);
                                return (
                                  <MediaFrame
                                    src={srvImg.src}
                                    alt={pickAssetAlt(srvImg, lang, pickLang(lang, srv.title, srv.titleEn))}
                                    width={srvImg.width}
                                    height={srvImg.height}
                                    hoverZoom
                                    aspectClass="aspect-[16/10]"
                                    className="rounded-lg border border-slate-200"
                                  />
                                );
                              })()}
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </article>
                );
              })}
            </div>
          ) : null}
        </section>

        {/* Portfolio / Examples of Work */}
        {portfolioItems.length > 0 && (
          <section className="space-y-6">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-[#A9833C] tracking-wide mb-1">
                {lang === 'fr' ? 'Exemples de réalisations · Contenu démo modifiable' : 'Portfolio examples · Editable demo'}
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0B132B]">
                {lang === 'fr' ? 'Aperçu de livrables types' : 'Representative deliverables'}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {portfolioItems.map((ex, idx) => (
                <article
                  key={idx}
                  className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7 space-y-3"
                >
                  <p className="text-xs text-slate-500">
                    {ex.category} · {ex.clientType}
                  </p>
                  <h3 className="text-lg font-bold text-[#0B132B]">{ex.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{ex.summary}</p>
                  <p className="text-xs font-medium text-[#0B132B] pt-2 border-t border-slate-100">
                    {lang === 'fr' ? 'Résultat visé : ' : 'Expected outcome: '}
                    <span className="text-slate-600 font-normal">{ex.outcome}</span>
                  </p>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Quote Request Form */}
        <section ref={formRef} id="devis" className="scroll-mt-24">
          <div className="bg-white border border-slate-200 rounded-2xl p-7 sm:p-10 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-4 space-y-4">
              <p className="text-xs font-medium text-[#A9833C] tracking-wide">
                {lang === 'fr' ? 'Demande de prestation' : 'Project intake'}
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0B132B]">
                {t.requestQuote}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {lang === 'fr'
                  ? 'Décrivez votre projet ou besoin technique. Votre demande est enregistrée directement dans notre base de données avec un numéro de référence unique et traitée depuis notre espace d’administration.'
                  : 'Describe your project or technical need. Your request is stored directly in our database with a unique tracking reference and reviewed by our team.'}
              </p>
              <ul className="pt-2 space-y-2 text-xs text-slate-500">
                <li>· {lang === 'fr' ? 'Aucun engagement automatique' : 'No automatic commitment'}</li>
                <li>· {lang === 'fr' ? 'Devis chiffré en FCFA (XAF) ou EUR/USD pour la diaspora' : 'Quotes in XAF (FCFA) or EUR/USD'}</li>
                <li>· {lang === 'fr' ? 'Suivi visible dans votre espace client si connecté(e)' : 'Visible in your client dashboard when signed in'}</li>
              </ul>
            </div>

            <div className="lg:col-span-8">
              {submittedRef ? (
                <div className="p-8 bg-[#F8FAFC] border border-emerald-200 rounded-xl space-y-4">
                  <div className="flex items-center gap-2.5 text-emerald-700 font-semibold">
                    <CheckCircle2 className="w-5 h-5" />
                    <span>
                      {lang === 'fr'
                        ? 'Votre demande de devis a bien été enregistrée'
                        : 'Your quote request has been recorded'}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700">
                    {lang === 'fr' ? 'Référence de suivi : ' : 'Tracking reference: '}
                    <span className="font-mono font-bold text-[#0B132B]">{submittedRef}</span>
                  </p>
                  <p className="text-xs text-slate-600">
                    {lang === 'fr'
                      ? 'Conservez cette référence lors de nos échanges par e-mail ou WhatsApp.'
                      : 'Keep this reference handy for email or WhatsApp follow-ups.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubmittedRef(null)}
                    className="h-10 px-4 text-xs font-semibold text-white bg-[#2563EB] rounded-lg cursor-pointer"
                  >
                    {lang === 'fr' ? 'Envoyer une autre demande' : 'Submit another request'}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                  {formError && (
                    <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                      {formError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="q-name" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                        {lang === 'fr' ? 'Nom et prénom *' : 'Full name *'}
                      </label>
                      <input
                        id="q-name"
                        type="text"
                        required
                        minLength={2}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full h-11 px-3.5 text-sm border border-slate-300 rounded-lg bg-white text-[#0B132B]"
                      />
                    </div>
                    <div>
                      <label htmlFor="q-email" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                        {lang === 'fr' ? 'Adresse e-mail *' : 'Email address *'}
                      </label>
                      <input
                        id="q-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full h-11 px-3.5 text-sm border border-slate-300 rounded-lg bg-white text-[#0B132B]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="q-phone" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                        {lang === 'fr' ? 'Téléphone / WhatsApp *' : 'Phone / WhatsApp *'}
                      </label>
                      <input
                        id="q-phone"
                        type="tel"
                        required
                        minLength={6}
                        placeholder="+241 ..."
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full h-11 px-3.5 text-sm border border-slate-300 rounded-lg bg-white text-[#0B132B]"
                      />
                    </div>
                    <div>
                      <label htmlFor="q-company" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                        {lang === 'fr' ? 'Entreprise / Organisation (facultatif)' : 'Company (optional)'}
                      </label>
                      <input
                        id="q-company"
                        type="text"
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        className="w-full h-11 px-3.5 text-sm border border-slate-300 rounded-lg bg-white text-[#0B132B]"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="q-service" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                      {lang === 'fr' ? 'Type de service demandé *' : 'Requested service *'}
                    </label>
                    <select
                      id="q-service"
                      required
                      value={serviceType}
                      onChange={(e) => setServiceType(e.target.value)}
                      className="w-full h-11 px-3.5 text-sm border border-slate-300 rounded-lg bg-white text-[#0B132B]"
                    >
                      {SERVICE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="q-desc" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                      {lang === 'fr' ? 'Description du besoin *' : 'Project description *'}
                    </label>
                    <textarea
                      id="q-desc"
                      required
                      minLength={15}
                      rows={4}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={
                        lang === 'fr'
                          ? 'Précisez vos objectifs, fonctionnalités souhaitées, public cible et contraintes...'
                          : 'Share your goals, key features, target users, and constraints...'
                      }
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-[#0B132B]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="q-budget" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                        {lang === 'fr' ? 'Budget estimatif en FCFA (facultatif)' : 'Estimated budget (optional)'}
                      </label>
                      <input
                        id="q-budget"
                        type="text"
                        placeholder={lang === 'fr' ? 'Ex. 300 000 - 800 000 FCFA' : 'E.g. 500,000 XAF'}
                        value={estimatedBudget}
                        onChange={(e) => setEstimatedBudget(e.target.value)}
                        className="w-full h-11 px-3.5 text-sm border border-slate-300 rounded-lg bg-white text-[#0B132B]"
                      />
                    </div>
                    <div>
                      <label htmlFor="q-deadline" className="block text-xs font-semibold text-[#0B132B] mb-1.5">
                        {lang === 'fr' ? 'Délai souhaité *' : 'Target deadline *'}
                      </label>
                      <input
                        id="q-deadline"
                        type="text"
                        required
                        placeholder={lang === 'fr' ? 'Ex. Sous 4 semaines, flexible...' : 'E.g. Within 4 weeks'}
                        value={requestedDeadline}
                        onChange={(e) => setRequestedDeadline(e.target.value)}
                        className="w-full h-11 px-3.5 text-sm border border-slate-300 rounded-lg bg-white text-[#0B132B]"
                      />
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center justify-center h-11 px-6 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                    >
                      {submitting
                        ? lang === 'fr'
                          ? 'Envoi en cours...'
                          : 'Sending...'
                        : lang === 'fr'
                          ? 'Envoyer ma demande de devis'
                          : 'Submit quote request'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
