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
import { useApp } from '../context/AppContext';

export function AboutPage() {
  const { lang, navigate, settings } = useApp();
  const phone = settings?.contactPhone || '+241 06 65 42 35';
  const email = settings?.contactEmail || 'ludo.consulting3@gmail.com';
  const telHref = `tel:${phone.replace(/[^\d+]/g, '')}`;

  const poles = [
    {
      title: 'LUDO ACADEMY',
      icon: GraduationCap,
      href: '/academy',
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
                {lang === 'fr' ? 'À propos · LUDO_CONSULTING - TECHOVA' : 'About · LUDO_CONSULTING - TECHOVA'}
              </p>
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-[1.12]">
                {lang === 'fr'
                  ? 'Innover, développer et réussir ensemble dans l’économie numérique'
                  : 'Innovating, building, and succeeding together in the digital economy'}
              </h1>
              <p className="text-base text-slate-300 max-w-2xl leading-relaxed">
                {lang === 'fr'
                  ? 'Votre partenaire numérique pour la formation, le développement informatique, l’intelligence artificielle et la création de solutions digitales innovantes au Gabon, en Afrique francophone et auprès de la diaspora.'
                  : 'Your digital partner for professional training, software development, artificial intelligence, and innovative digital solutions across Gabon, Francophone Africa, and the diaspora.'}
              </p>
            </div>
            <div className="lg:col-span-4 flex lg:justify-end">
              <div className="w-full max-w-xs bg-[#060B1A]/75 border border-white/12 rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-3.5">
                  <img
                    src="/assets/ludo-emblem-dark.png"
                    alt="Emblème officiel LUDO_CONSULTING"
                    className="h-12 w-auto object-contain shrink-0"
                  />
                  <div className="h-9 w-px bg-gradient-to-b from-transparent via-[#C5A059]/70 to-transparent" />
                  <div>
                    <p className="font-display text-base font-bold text-white leading-tight">
                      LUDO_CONSULTING
                    </p>
                    <p className="text-[11px] font-mono tracking-[0.2em] text-[#C5A059] uppercase mt-0.5">
                      TECHOVA
                    </p>
                  </div>
                </div>
                <div className="h-px bg-gradient-to-r from-[#C5A059]/50 via-white/10 to-transparent" />
                <p className="text-xs italic text-slate-300">
                  « {lang === 'fr' ? 'Innover - Développer - Réussir' : 'Innovate - Develop - Succeed'} »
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

      {/* Mission & Vision */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-3">
            <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#2563EB]">
              {lang === 'fr' ? 'Notre mission' : 'Our mission'}
            </p>
            <h2 className="text-2xl font-bold text-[#0B132B]">
              {lang === 'fr'
                ? 'Rendre la transformation numérique accessible, utile et durable'
                : 'Make digital transformation accessible, practical, and sustainable'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {lang === 'fr'
                ? 'LUDO_CONSULTING - TECHOVA accompagne les particuliers, porteurs de projets, PME et institutions afin de combler le fossé entre le potentiel des technologies modernes — notamment l’intelligence artificielle — et leur mise en œuvre concrète sur le terrain.'
                : 'LUDO_CONSULTING - TECHOVA supports individuals, founders, SMEs, and institutions to bridge the gap between modern technologies — especially AI — and real-world execution.'}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-3">
            <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#A9833C]">
              {lang === 'fr' ? 'Notre ancrage' : 'Our footprint'}
            </p>
            <h2 className="text-2xl font-bold text-[#0B132B]">
              {lang === 'fr'
                ? 'Gabon, Afrique francophone & diaspora'
                : 'Gabon, Francophone Africa & diaspora'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {lang === 'fr'
                ? 'Basée à Libreville (Gabon), notre plateforme a été conçue pour s’adapter aux réalités locales : formation à distance ou hybride, tarification en FCFA (XAF), suivi humain sur WhatsApp et moyens de paiement accessibles (Airtel Money, Moov Money, virement bancaire).'
                : 'Based in Libreville (Gabon), our platform is tailored to regional realities: remote and hybrid learning, transparent FCFA (XAF) pricing, direct WhatsApp support, and accessible local payment methods (Airtel Money, Moov Money, bank transfer).'}
            </p>
          </div>
        </div>
      </section>

      {/* Three poles */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16">
        <div className="max-w-2xl mb-8">
          <p className="text-xs font-medium text-[#A9833C] uppercase tracking-wider mb-2">
            {lang === 'fr' ? 'Architecture de nos activités' : 'Our business divisions'}
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0B132B] tracking-tight">
            {lang === 'fr' ? 'Trois pôles complémentaires' : 'Three complementary divisions'}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {poles.map((pole) => {
            const Icon = pole.icon;
            return (
              <div
                key={pole.title}
                className="bg-white border border-slate-200 rounded-xl p-7 flex flex-col justify-between gap-6 hover:border-[#2563EB]/40 transition-colors"
              >
                <div className="space-y-4">
                  <div className={`w-11 h-11 rounded-lg inline-flex items-center justify-center ${pole.accent}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg font-bold text-[#0B132B] tracking-tight">{pole.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {lang === 'fr' ? pole.descFr : pole.descEn}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(pole.href)}
                  className="inline-flex items-center gap-2 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] transition-colors cursor-pointer self-start"
                >
                  <span>{lang === 'fr' ? pole.ctaFr : pole.ctaEn}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Commitments */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10">
          <h2 className="text-xl sm:text-2xl font-bold text-[#0B132B] mb-8">
            {lang === 'fr' ? 'Nos engagements qualité' : 'Our quality commitments'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {pillars.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.titleFr} className="space-y-2.5">
                  <Icon className="w-5 h-5 text-[#2563EB]" />
                  <h3 className="text-base font-bold text-[#0B132B]">
                    {lang === 'fr' ? item.titleFr : item.titleEn}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {lang === 'fr' ? item.bodyFr : item.bodyEn}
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
              {lang === 'fr' ? 'Parlons de votre projet ou de votre formation' : 'Let’s discuss your project or training'}
            </h2>
            <p className="text-sm text-slate-300">
              {lang === 'fr'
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
              {lang === 'fr' ? 'Nous contacter' : 'Contact us'}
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
