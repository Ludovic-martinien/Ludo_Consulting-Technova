import {
  ArrowRight,
  Code2,
  Compass,
  Globe2,
  GraduationCap,
  Mail,
  Phone,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { MediaFrame } from '../components/MediaFrame';
import { SECTION_IMAGES } from '../config/imageAssets';
import { useApp } from '../context/AppContext';
import { BRAND_MEDIA } from '../lib/brandMedia';

export function AboutPage() {
  const { lang, navigate, settings } = useApp();
  const prefersReducedMotion = useReducedMotion();
  const isFr = lang === 'fr';
  const phone = settings?.contactPhone || '+241 06 65 42 35';
  const email = settings?.contactEmail || 'ludo.consulting3@gmail.com';
  const telHref = `tel:${phone.replace(/[^\d+]/g, '')}`;

  const founderFocus = [
    {
      index: '01.',
      titleFr: 'Formation pratique & montée en compétence IA',
      titleEn: 'Practical training & applied AI fluency',
      bodyFr:
        'Transmettre aux jeunes professionnels gabonais et africains des méthodes concrètes en Vibe Coding, programmation, bureautique et outils numériques modernes.',
      bodyEn:
        'Equipping young Gabonese and African professionals with hands-on methods in Vibe Coding, programming, productivity suites, and modern digital tools.',
    },
    {
      index: '02.',
      titleFr: 'Ingénierie logicielle & accompagnement entreprises',
      titleEn: 'Software engineering & business advisory',
      bodyFr:
        'Concevoir des plateformes web, applications métier et automatisations fiables, adaptées aux réalités opérationnelles des PME et institutions locales.',
      bodyEn:
        'Building reliable web platforms, business applications, and automation workflows tailored to regional SMEs and institutions.',
    },
    {
      index: '03.',
      titleFr: 'Écosystème technologique ancré au Gabon',
      titleEn: 'Technology ecosystem rooted in Gabon',
      bodyFr:
        'Valoriser une nouvelle génération de créateurs, développeurs et entrepreneurs capables de bâtir des solutions compétitives depuis Libreville vers toute l’Afrique francophone.',
      bodyEn:
        'Empowering a new generation of creators, developers, and founders building competitive digital solutions from Libreville across Francophone Africa.',
    },
  ];

  const poles = [
    {
      title: 'LUDO ACADEMY',
      icon: GraduationCap,
      href: '/academy',
      image: SECTION_IMAGES.academyCohort,
      imageAltFr: SECTION_IMAGES.academyCohort.altFr,
      imageAltEn: SECTION_IMAGES.academyCohort.altEn,
      accent: 'text-[#2563EB] bg-[#2563EB]/10',
      descFr:
        'Formations professionnelles pratiques orientées terrain : Vibe Coding, intelligence artificielle appliquée, développement logiciel, bureautique avancée et compétences numériques recherchées.',
      descEn:
        'Hands-on professional training: Vibe Coding, applied artificial intelligence, software engineering, productivity suites, and in-demand digital skills.',
      ctaFr: 'Découvrir les formations',
      ctaEn: 'Explore training',
    },
    {
      title: 'LUDO TECH',
      icon: Code2,
      href: '/solutions',
      image: SECTION_IMAGES.teamEngineers,
      imageAltFr: SECTION_IMAGES.teamEngineers.altFr,
      imageAltEn: SECTION_IMAGES.teamEngineers.altEn,
      accent: 'text-[#0B132B] bg-slate-100',
      descFr:
        'Conception et développement de sites web, applications mobiles, plateformes métier, automatisations IA et architectures informatiques fiables pour entreprises et institutions.',
      descEn:
        'Custom design and development of websites, mobile apps, business platforms, AI automation workflows, and reliable IT architectures for organizations.',
      ctaFr: 'Voir nos services',
      ctaEn: 'View our services',
    },
    {
      title: 'LUDO SHOP',
      icon: ShoppingBag,
      href: '/market',
      image: SECTION_IMAGES.shopEntrepreneurs,
      imageAltFr: SECTION_IMAGES.shopEntrepreneurs.altFr,
      imageAltEn: SECTION_IMAGES.shopEntrepreneurs.altEn,
      accent: 'text-[#A9833C] bg-[#F7F1E3]',
      descFr:
        'Boutique de ressources numériques prêtes à l’emploi : kits de gestion PME en FCFA, guides pratiques IA, packs de prompts professionnels et modèles bureautiques sécurisés.',
      descEn:
        'Digital store offering ready-to-use business kits in FCFA, practical AI guides, professional prompt packs, and downloadable office templates.',
      ctaFr: 'Accéder à la boutique',
      ctaEn: 'Visit the shop',
    },
  ];

  const pillars = [
    {
      icon: Compass,
      titleFr: 'Approche concrète & pragmatique',
      titleEn: 'Practical, results-driven approach',
      bodyFr:
        'Chaque formation, outil numérique ou solution logicielle répond à un besoin opérationnel réel des entrepreneurs, salariés, étudiants et organisations.',
      bodyEn:
        'Every course, digital asset, or software solution addresses real operational needs of entrepreneurs, employees, students, and institutions.',
    },
    {
      icon: ShieldCheck,
      titleFr: 'Transparence & fiabilité technique',
      titleEn: 'Transparency & technical reliability',
      bodyFr:
        'Tarification claire en FCFA (XAF), validation rigoureuse des paiements, accès protégé aux ressources téléchargeables et accompagnement humain dédié.',
      bodyEn:
        'Clear pricing in FCFA (XAF), verified payment workflows, protected access to downloadable assets, and dedicated human support.',
    },
    {
      icon: Sparkles,
      titleFr: 'Maîtrise de l’IA moderne',
      titleEn: 'Modern AI fluency',
      bodyFr:
        'Nous intégrons l’intelligence artificielle comme levier d’accélération éthique et productif dans l’apprentissage comme dans l’ingénierie logicielle.',
      bodyEn:
        'We integrate artificial intelligence as an ethical, productive accelerator across both learning programs and software delivery.',
    },
  ];

  return (
    <div className="bg-[#F8FAFC] pb-20">
      {/* Hero */}
      <section className="bg-[#0B132B] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-8 space-y-4">
              <p className="text-xs font-medium text-[#C5A059] tracking-wide">
                {isFr ? 'À propos · LUDO_CONSULTING-TECHNOVA' : 'About · LUDO_CONSULTING-TECHNOVA'}
              </p>
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-[1.12] text-balance">
                {isFr
                  ? 'Innover, développer et réussir ensemble dans l’économie numérique'
                  : 'Innovating, building, and succeeding together in the digital economy'}
              </h1>
              <p className="text-base text-slate-300 max-w-2xl leading-relaxed">
                {isFr
                  ? 'Votre partenaire numérique pour la formation, le développement informatique, l’intelligence artificielle et la création de solutions digitales innovantes au Gabon, en Afrique francophone et auprès de la diaspora.'
                  : 'Your digital partner for professional training, software development, artificial intelligence, and innovative digital solutions across Gabon, Francophone Africa, and the diaspora.'}
              </p>
            </div>
            <div className="lg:col-span-4 flex lg:justify-end">
              <div className="w-full max-w-xs bg-[#060B1A]/75 border border-white/12 rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-3.5">
                  <img
                    src={SECTION_IMAGES.brandingDark.src}
                    alt="Emblème officiel LUDO_CONSULTING"
                    width={SECTION_IMAGES.brandingDark.width}
                    height={SECTION_IMAGES.brandingDark.height}
                    decoding="async"
                    className="h-12 w-auto object-contain shrink-0"
                  />
                  <div className="h-9 w-px bg-gradient-to-b from-transparent via-[#C5A059]/70 to-transparent" />
                  <div>
                    <p className="font-display text-base font-bold text-white leading-tight">
                      LUDO_CONSULTING
                    </p>
                    <p className="text-[11px] font-mono tracking-[0.2em] text-[#C5A059] mt-0.5">
                      TECHNOVA
                    </p>
                  </div>
                </div>
                <div className="h-px bg-gradient-to-r from-[#C5A059]/50 via-white/10 to-transparent" />
                <p className="text-xs italic text-slate-300">
                  « {isFr ? 'Innover - Développer - Réussir' : 'Innovate - Develop - Succeed'} »
                </p>
                <p className="text-xs text-slate-400 flex items-center gap-2">
                  <Globe2 className="w-3.5 h-3.5 text-[#C5A059] shrink-0" />
                  <span>{settings?.cityCountry || 'Libreville, Gabon'} · FCFA (XAF)</span>
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Official Founder Presentation */}
      <section id="fondateur" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 lg:pt-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          <div className="lg:col-span-5">
            <figure className="space-y-3">
              <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white">
                {BRAND_MEDIA.founderPortrait ? (
                  <MediaFrame
                    src={BRAND_MEDIA.founderPortrait}
                    alt={
                      isFr
                        ? 'Portrait officiel du fondateur de LUDO_CONSULTING-TECHNOVA dans ses bureaux à Libreville'
                        : 'Official portrait of the founder of LUDO_CONSULTING-TECHNOVA in Libreville'
                    }
                    fallbackLabel="Fondateur — LUDO_CONSULTING-TECHNOVA"
                    aspectClass="aspect-[3/4]"
                    imgClassName="object-top"
                  />
                ) : (
                  <div
                    className="aspect-[3/4] bg-[#0B132B] text-white flex flex-col items-center justify-center p-10 text-center relative overflow-hidden"
                    role="img"
                    aria-label={
                      isFr
                        ? 'Emplacement du portrait officiel du fondateur de LUDO_CONSULTING-TECHNOVA'
                        : 'Official founder portrait frame for LUDO_CONSULTING-TECHNOVA'
                    }
                  >
                    <img
                      src={SECTION_IMAGES.brandingDark.src}
                      alt=""
                      width={SECTION_IMAGES.brandingDark.width}
                      height={SECTION_IMAGES.brandingDark.height}
                      decoding="async"
                      aria-hidden="true"
                      className="h-20 w-auto object-contain mb-6"
                    />
                    <div className="w-12 h-px bg-[#C5A059] mb-5" />
                    <p className="font-display text-lg font-bold tracking-tight text-white">
                      {isFr ? 'Fondateur & Directeur' : 'Founder & Director'}
                    </p>
                    <p className="text-xs font-mono tracking-[0.18em] text-[#C5A059] mt-1">
                      LUDO_CONSULTING-TECHNOVA
                    </p>
                    <p className="text-xs text-slate-400 mt-5 max-w-[26ch] leading-relaxed">
                      {isFr
                        ? 'Portrait officiel en attente de la photo de référence.'
                        : 'Official portrait awaiting reference photo.'}
                    </p>
                  </div>
                )}
              </div>
              <figcaption className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
                <span className="font-semibold text-[#0B132B]">
                  {isFr ? 'Fondateur & Directeur' : 'Founder & Managing Director'}
                </span>
                <span>LUDO_CONSULTING-TECHNOVA · {settings?.cityCountry || 'Libreville, Gabon'}</span>
              </figcaption>
            </figure>
          </div>

          <div className="lg:col-span-7 space-y-6 lg:pt-2">
            <div className="space-y-3">
              <p className="text-xs font-medium text-[#A9833C] tracking-wide">
                {isFr ? 'Direction & identité · Le fondateur' : 'Leadership & vision · The founder'}
              </p>
              <h2 className="text-3xl sm:text-4xl font-bold text-[#0B132B] tracking-tight leading-[1.15] text-balance">
                {isFr
                  ? 'Bâtir une génération africaine compétente, créative et actrice du numérique'
                  : 'Building a skilled, creative African generation leading the digital future'}
              </h2>
            </div>

            <div className="space-y-4 text-[15px] text-slate-600 leading-relaxed max-w-[66ch]">
              <p>
                {isFr
                  ? 'À l’origine de LUDO_CONSULTING-TECHNOVA se trouve une conviction simple : les jeunes talents, entrepreneurs et organisations du Gabon et d’Afrique francophone disposent du potentiel nécessaire pour concevoir leurs propres solutions technologiques, à condition d’accéder à une formation exigeante, pragmatique et ancrée dans la réalité du marché.'
                  : 'LUDO_CONSULTING-TECHNOVA was founded on a clear conviction: young talents, entrepreneurs, and organizations across Gabon and Francophone Africa have the potential to build their own technology solutions when supported by practical, rigorous, market-grounded training.'}
              </p>
              <p>
                {isFr
                  ? 'De l’apprentissage du Vibe Coding et de l’intelligence artificielle jusqu’au développement de plateformes métier sur mesure et aux cours en direct sur LUDO LIVE CLASS, chaque programme est piloté avec un souci constant de clarté pédagogique, de fiabilité technique et d’accompagnement humain.'
                  : 'From Vibe Coding and applied artificial intelligence to bespoke business software and live interactive cohorts on LUDO LIVE CLASS, every initiative is guided by pedagogical clarity, technical reliability, and human mentorship.'}
              </p>
            </div>

            <p className="pt-4 border-t border-slate-200 text-sm italic text-[#0B132B] leading-relaxed max-w-[60ch]">
              {isFr
                ? '« Notre ambition n’est pas seulement d’enseigner des outils, mais de donner à chaque apprenant et à chaque entreprise la confiance et la méthode pour innover, développer et réussir durablement. »'
                : '“Our ambition is not merely to teach tools, but to give every learner and every company the confidence and method to innovate, build, and succeed for the long term.”'}
            </p>

            <div className="pt-2 divide-y divide-slate-200 border-t border-b border-slate-200">
              {founderFocus.map((item) => (
                <div key={item.index} className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4">
                  <div className="sm:col-span-5 flex items-baseline gap-2.5">
                    <span className="font-mono text-xs font-semibold text-[#2563EB] tabular-nums">
                      {item.index}
                    </span>
                    <h3 className="text-sm font-semibold text-[#0B132B]">
                      {isFr ? item.titleFr : item.titleEn}
                    </h3>
                  </div>
                  <p className="sm:col-span-7 text-sm text-slate-600 leading-relaxed">
                    {isFr ? item.bodyFr : item.bodyEn}
                  </p>
                </div>
              ))}
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/contact')}
                className="inline-flex items-center gap-2 h-11 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>{isFr ? 'Échanger avec la direction' : 'Contact leadership'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/academy')}
                className="inline-flex items-center gap-2 h-11 px-5 text-sm font-medium text-[#0B132B] bg-white border border-slate-300 hover:border-[#0B132B] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {isFr ? 'Découvrir nos parcours' : 'Explore our programs'}
              </button>
            </div>
          </div>
        </div>

        {/* Institutional mentoring scene */}
        <figure className="mt-12 space-y-3">
          <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white">
            <MediaFrame
              src={SECTION_IMAGES.teamMentoring.src}
              alt={
                isFr
                  ? SECTION_IMAGES.teamMentoring.altFr
                  : SECTION_IMAGES.teamMentoring.altEn
              }
              width={SECTION_IMAGES.teamMentoring.width}
              height={SECTION_IMAGES.teamMentoring.height}
              hoverZoom
              aspectClass="aspect-[16/9]"
              imgClassName="object-[center_18%]"
            />
          </div>
          <figcaption className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
            <span>
              {isFr
                ? 'Accompagnement technique & mentorat · Atelier de développement web et IA'
                : 'Technical mentoring · Web development & AI workshop'}
            </span>
            <span>Libreville, Gabon</span>
          </figcaption>
        </figure>
      </section>

      {/* Mission & Vision */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-3">
            <p className="text-xs font-medium text-[#2563EB] tracking-wide">
              {isFr ? 'Notre mission' : 'Our mission'}
            </p>
            <h2 className="text-2xl font-bold text-[#0B132B]">
              {isFr
                ? 'Rendre la transformation numérique accessible, utile et durable'
                : 'Make digital transformation accessible, practical, and sustainable'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {isFr
                ? 'LUDO_CONSULTING-TECHNOVA accompagne les particuliers, porteurs de projets, PME et institutions afin de combler le fossé entre le potentiel des technologies modernes — notamment l’intelligence artificielle — et leur mise en œuvre concrète sur le terrain.'
                : 'LUDO_CONSULTING-TECHNOVA supports individuals, founders, SMEs, and institutions to bridge the gap between modern technologies — especially AI — and real-world execution.'}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-3">
            <p className="text-xs font-medium text-[#A9833C] tracking-wide">
              {isFr ? 'Notre ancrage' : 'Our footprint'}
            </p>
            <h2 className="text-2xl font-bold text-[#0B132B]">
              {isFr
                ? 'Gabon, Afrique francophone & diaspora'
                : 'Gabon, Francophone Africa & diaspora'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {isFr
                ? 'Basée à Libreville (Gabon), notre plateforme a été conçue pour s’adapter aux réalités locales : formation à distance ou hybride, tarification en FCFA (XAF), suivi humain sur WhatsApp et moyens de paiement accessibles (Airtel Money, Moov Money, virement bancaire).'
                : 'Based in Libreville (Gabon), our platform is tailored to regional realities: remote and hybrid learning, transparent FCFA (XAF) pricing, direct WhatsApp support, and accessible local payment methods (Airtel Money, Moov Money, bank transfer).'}
            </p>
          </div>
        </div>
      </section>

      {/* Three poles */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16">
        <div className="max-w-2xl mb-8">
          <p className="text-xs font-medium text-[#A9833C] tracking-wide mb-2">
            {isFr ? 'Architecture de nos activités' : 'Our business divisions'}
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0B132B] tracking-tight">
            {isFr ? 'Trois pôles complémentaires' : 'Three complementary divisions'}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {poles.map((pole, idx) => {
            const Icon = pole.icon;
            return (
              <motion.div
                key={pole.title}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.35, delay: idx * 0.08, ease: 'easeOut' }}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between hover:border-[#2563EB]/40 hover:shadow-md transition-all duration-200"
              >
                <div>
                  <MediaFrame
                    src={pole.image.src}
                    alt={isFr ? pole.imageAltFr : pole.imageAltEn}
                    width={pole.image.width}
                    height={pole.image.height}
                    hoverZoom
                    aspectClass="aspect-[16/10]"
                    imgClassName="object-[center_18%]"
                  />
                  <div className="p-7 space-y-3.5">
                    <div className={`w-10 h-10 rounded-lg inline-flex items-center justify-center ${pole.accent}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-lg font-bold text-[#0B132B] tracking-tight">{pole.title}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      {isFr ? pole.descFr : pole.descEn}
                    </p>
                  </div>
                </div>
                <div className="px-7 pb-7">
                  <button
                    type="button"
                    onClick={() => navigate(pole.href)}
                    className="inline-flex items-center gap-2 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] transition-colors cursor-pointer"
                  >
                    <span>{isFr ? pole.ctaFr : pole.ctaEn}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Commitments */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10">
          <h2 className="text-xl sm:text-2xl font-bold text-[#0B132B] mb-8">
            {isFr ? 'Nos engagements qualité' : 'Our quality commitments'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {pillars.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.titleFr} className="space-y-2.5">
                  <Icon className="w-5 h-5 text-[#2563EB]" />
                  <h3 className="text-base font-bold text-[#0B132B]">
                    {isFr ? item.titleFr : item.titleEn}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {isFr ? item.bodyFr : item.bodyEn}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14">
        <div className="bg-[#0B132B] text-white rounded-2xl p-8 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6 border border-white/10">
          <div className="space-y-2 max-w-xl">
            <h2 className="text-2xl font-bold tracking-tight">
              {isFr ? 'Parlons de votre projet ou de votre formation' : 'Let’s discuss your project or training'}
            </h2>
            <p className="text-sm text-slate-300">
              {isFr
                ? 'Notre équipe vous répond directement par téléphone, e-mail ou WhatsApp.'
                : 'Our team responds directly by phone, email, or WhatsApp.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/contact')}
              className="h-11 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {isFr ? 'Nous contacter' : 'Contact us'}
            </button>
            <a
              href={telHref}
              className="inline-flex items-center gap-2 h-11 px-4 text-sm font-mono tabular-nums text-slate-200 border border-white/20 hover:border-[#C5A059] hover:text-white rounded-lg transition-colors whitespace-nowrap"
            >
              <Phone className="w-4 h-4 text-[#C5A059]" />
              {phone}
            </a>
            <a
              href={`mailto:${email}`}
              className="inline-flex items-center gap-2 h-11 px-4 text-sm text-slate-200 border border-white/20 hover:border-[#C5A059] hover:text-white rounded-lg transition-colors whitespace-nowrap"
            >
              <Mail className="w-4 h-4 text-[#C5A059]" />
              {email}
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
