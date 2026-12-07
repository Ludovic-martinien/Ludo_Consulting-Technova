import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Code2,
  Copy,
  Globe,
  GraduationCap,
  Headphones,
  Layers,
  Link2,
  Mail,
  MapPin,
  Phone,
  ShoppingBag,
  Store,
  Radio,
  Video,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { buildWhatsAppUrl, sanitizeHref } from '../lib/format';
import { pickLang } from '../lib/i18n';
import {
  normalizeBrandDisplay,
  OFFICIAL_EMAIL,
  OFFICIAL_PHONE,
  OFFICIAL_SITE_URL,
} from '../lib/siteConfig';
import { BrandMark } from './BrandMark';

const OFFICIAL_WEBSITE = OFFICIAL_SITE_URL;
const WHATSAPP_CHANNEL_URL = 'https://whatsapp.com/channel/0029Vb89zwc84OmE3NfiNV28';
const WHATSAPP_CATALOG_URL = 'https://wa.me/c/24106654235';
const WHATSAPP_DEFAULT_NUMBER = '24106654235';

function WhatsAppIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.79 14.01c-.24.68-1.42 1.3-1.97 1.38-.51.08-1.15.11-1.85-.12-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.29-5.06-4.49-.15-.2-1.21-1.61-1.21-3.07 0-1.46.77-2.18 1.04-2.48.27-.3.6-.37.8-.37.2 0 .4 0 .57.01.18.01.43-.07.67.51.25.6.84 2.06.92 2.21.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.39-.45.52-.15.15-.3.31-.13.61.17.3.77 1.27 1.65 2.05 1.13 1.01 2.09 1.32 2.39 1.47.3.15.47.12.65-.07.17-.2.75-.87.95-1.17.2-.3.4-.25.67-.15.27.1 1.73.82 2.03.97.3.15.5.22.57.35.08.12.08.72-.16 1.4z" />
    </svg>
  );
}

function YouTubeIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M23.5 6.2a3.01 3.01 0 0 0-2.12-2.13C19.5 3.56 12 3.56 12 3.56s-7.5 0-9.38.51A3.01 3.01 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3.01 3.01 0 0 0 2.12 2.13c1.88.51 9.38.51 9.38.51s7.5 0 9.38-.51a3.01 3.01 0 0 0 2.12-2.13A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8zM9.6 15.62V8.38L15.88 12 9.6 15.62z" />
    </svg>
  );
}

function FacebookIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M13.5 22v-8.2h2.76l.41-3.2H13.5V8.55c0-.93.26-1.56 1.59-1.56h1.7V4.12c-.29-.04-1.31-.12-2.48-.12-2.45 0-4.13 1.5-4.13 4.24v2.36H7.4v3.2h2.78V22h3.32z" />
    </svg>
  );
}

function LinkedInIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M6.94 8.5H3.56V19.5H6.94V8.5ZM5.25 3.5a1.97 1.97 0 1 0 0 3.94 1.97 1.97 0 0 0 0-3.94ZM20.44 13.02c0-3.24-1.73-4.75-4.04-4.75-1.86 0-2.7 1.02-3.16 1.74V8.5H9.86c.04.96 0 11 0 11h3.38v-6.14c0-.33.02-.66.12-.89.26-.66.86-1.34 1.87-1.34 1.32 0 1.85 1 1.85 2.48V19.5h3.38l-.02-6.48Z" />
    </svg>
  );
}

function InstagramIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 2.16c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.22.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.42.36 1.05.41 2.22.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.22a3.7 3.7 0 0 1-.9 1.38 3.7 3.7 0 0 1-1.38.9c-.42.16-1.05.36-2.22.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.22-.41a3.7 3.7 0 0 1-1.38-.9 3.7 3.7 0 0 1-.9-1.38c-.16-.42-.36-1.05-.41-2.22C2.17 15.58 2.16 15.2 2.16 12s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.22.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.42-.16 1.05-.36 2.22-.41C8.42 2.17 8.8 2.16 12 2.16ZM12 6.86a5.14 5.14 0 1 0 0 10.28 5.14 5.14 0 0 0 0-10.28Zm0 8.48a3.34 3.34 0 1 1 0-6.68 3.34 3.34 0 0 1 0 6.68Zm6.54-8.68a1.2 1.2 0 1 1-2.4 0 1.2 1.2 0 0 1 2.4 0Z" />
    </svg>
  );
}

/** Subtle stylized dotted Africa silhouette highlighting Gabon (Libreville) inspired by the official brand visual */
function AfricaGabonBackdrop() {
  return (
    <svg
      viewBox="0 0 320 340"
      fill="none"
      aria-hidden="true"
      className="pointer-events-none select-none absolute right-2 bottom-10 w-[260px] sm:w-[320px] h-auto opacity-[0.11]"
    >
      <defs>
        <pattern id="africa-dots" width="7" height="7" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.25" fill="#60A5FA" />
        </pattern>
        <radialGradient id="gabon-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#E6C987" stopOpacity="1" />
          <stop offset="40%" stopColor="#3B82F6" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#3B82F6" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path
        d="M112 22 C142 18, 178 24, 212 36 C228 42, 240 58, 252 84 C264 108, 286 116, 294 128 C298 140, 284 166, 266 184 C256 196, 250 220, 238 248 C226 276, 206 306, 186 314 C168 320, 152 304, 146 284 C138 256, 134 226, 128 202 C122 180, 114 168, 102 162 C82 154, 52 154, 38 138 C24 122, 22 96, 36 74 C52 50, 82 28, 112 22 Z"
        fill="url(#africa-dots)"
      />
      {/* Madagascar */}
      <path
        d="M266 228 C274 222, 282 232, 279 254 C276 272, 266 282, 260 274 C256 264, 258 238, 266 228 Z"
        fill="url(#africa-dots)"
      />
      {/* Gabon subtle luminous star */}
      <circle cx="136" cy="172" r="24" fill="url(#gabon-glow)" />
      <circle cx="136" cy="172" r="3.2" fill="#F8E7B9" />
    </svg>
  );
}

export function Footer() {
  const { navigate, settings, lang, setLang, profile, showToast } = useApp();
  const prefersReducedMotion = useReducedMotion();
  const [copiedKey, setCopiedKey] = useState<'phone' | 'email' | 'website' | null>(null);

  const brandName = normalizeBrandDisplay(settings?.brandName);
  const slogan = pickLang(lang, settings?.sloganFr, settings?.sloganEn) || 'Innover - Développer - Réussir';
  const contactPhone = settings?.contactPhone?.trim() || OFFICIAL_PHONE;
  const contactEmail = settings?.contactEmail?.trim() || OFFICIAL_EMAIL;
  const telHref = `tel:${contactPhone.replace(/[^\d+]/g, '')}`;
  const mailHref = `mailto:${contactEmail}`;
  const cityCountry = settings?.cityCountry?.trim() || 'Libreville, Gabon';

  const waDirectUrl =
    buildWhatsAppUrl(
      settings?.whatsappNumber?.trim() || WHATSAPP_DEFAULT_NUMBER,
      lang === 'fr'
        ? 'Bonjour LUDO_CONSULTING-TECHNOVA, je souhaite obtenir des informations.'
        : 'Hello LUDO_CONSULTING-TECHNOVA, I would like more information.'
    ) || `https://wa.me/${WHATSAPP_DEFAULT_NUMBER}`;

  const copyContact = async (key: 'phone' | 'email' | 'website', value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      showToast(
        lang === 'fr' ? `${label} copié : ${value}` : `${label} copied: ${value}`,
        'success'
      );
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2200);
    } catch {
      showToast(value, 'info');
    }
  };

  const solutions = [
    {
      name: 'LUDO ACADEMY',
      href: '/academy',
      icon: GraduationCap,
      iconTone: 'bg-[#2563EB]/18 text-[#60A5FA] border-[#3B82F6]/30 group-hover:bg-[#2563EB] group-hover:text-white',
      desc:
        lang === 'fr'
          ? 'Formations professionnelles et apprentissage numérique.'
          : 'Professional training and digital learning.',
    },
    {
      name: 'LUDO TECH',
      href: '/solutions',
      icon: Code2,
      iconTone: 'bg-sky-500/15 text-sky-300 border-sky-400/25 group-hover:bg-sky-500 group-hover:text-white',
      desc:
        lang === 'fr'
          ? 'Développement web, applications mobiles, intelligence artificielle et solutions informatiques.'
          : 'Web & mobile development, artificial intelligence, and IT solutions.',
    },
    {
      name: 'LUDO SHOP',
      href: '/market',
      icon: ShoppingBag,
      iconTone: 'bg-[#C5A059]/18 text-[#E5C787] border-[#C5A059]/35 group-hover:bg-[#C5A059] group-hover:text-[#0B132B]',
      desc:
        lang === 'fr'
          ? 'Vente de produits numériques et services digitaux.'
          : 'Digital products and online business services.',
    },
    {
      name: 'LUDO LIVE CLASS',
      href: '/live',
      icon: Video,
      iconTone: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30 group-hover:bg-emerald-500 group-hover:text-white',
      desc:
        lang === 'fr'
          ? 'Classes virtuelles en direct, ateliers interactifs et replays sécurisés.'
          : 'Live virtual classrooms, interactive workshops, and protected replays.',
    },
  ];

  const usefulLinks = [
    { label: lang === 'fr' ? 'Accueil' : 'Home', href: '/' },
    { label: lang === 'fr' ? 'À propos' : 'About', href: '/a-propos' },
    { label: lang === 'fr' ? 'Nos formations' : 'Our courses', href: '/academy' },
    { label: 'LUDO LIVE CLASS', href: '/live' },
    { label: lang === 'fr' ? 'Nos services' : 'Our services', href: '/solutions' },
    { label: lang === 'fr' ? 'Boutique' : 'Shop', href: '/market' },
    { label: lang === 'fr' ? 'Contact' : 'Contact', href: '/contact' },
    { label: 'FAQ', href: '/faq' },
    { label: lang === 'fr' ? 'Installer l’application' : 'Install app', href: '/installer' },
    { label: lang === 'fr' ? 'Assistance' : 'Support', href: '/contact#assistance' },
  ];

  const youtubeUrl = sanitizeHref(settings?.youtubeUrl);
  const facebookUrl = sanitizeHref(settings?.facebookUrl);
  const linkedinUrl = sanitizeHref(settings?.linkedinUrl);
  const instagramUrl = sanitizeHref(settings?.instagramUrl);

  const socialChannels: Array<{
    id: string;
    label: string;
    url: string | null;
    icon: typeof WhatsAppIcon;
    hoverClass: string;
  }> = [
    {
      id: 'youtube',
      label: 'YouTube',
      url: youtubeUrl,
      icon: YouTubeIcon,
      hoverClass: 'hover:border-red-500/60 hover:bg-red-500/15 hover:text-red-300',
    },
    {
      id: 'facebook',
      label: 'Facebook',
      url: facebookUrl,
      icon: FacebookIcon,
      hoverClass: 'hover:border-[#3B82F6]/70 hover:bg-[#2563EB]/20 hover:text-blue-300',
    },
    {
      id: 'linkedin',
      label: 'LinkedIn',
      url: linkedinUrl,
      icon: LinkedInIcon,
      hoverClass: 'hover:border-sky-400/70 hover:bg-sky-500/20 hover:text-sky-200',
    },
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      url: waDirectUrl,
      icon: WhatsAppIcon,
      hoverClass: 'hover:border-emerald-400/70 hover:bg-emerald-500/20 hover:text-emerald-300',
    },
    ...(instagramUrl
      ? [
          {
            id: 'instagram',
            label: 'Instagram',
            url: instagramUrl,
            icon: InstagramIcon,
            hoverClass: 'hover:border-pink-400/60 hover:bg-pink-500/15 hover:text-pink-200',
          },
        ]
      : []),
  ];

  const revealProps = (index: number) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 12 },
          whileInView: { opacity: 1, y: 0 },
          viewport: { once: true, amount: 0.05 },
          transition: {
            duration: 0.36,
            delay: index * 0.045,
            ease: [0.22, 1, 0.36, 1] as const,
          },
        };

  return (
    <footer
      aria-label={lang === 'fr' ? 'Pied de page institutionnel' : 'Site footer'}
      className="relative overflow-hidden bg-gradient-to-b from-[#071026] via-[#0B132B] to-[#050A18] text-slate-300"
    >
      {/* Top luminous hairline separator (Electric Blue -> Gold -> Electric Blue) */}
      <div
        aria-hidden="true"
        className="h-[2px] w-full bg-gradient-to-r from-[#0B132B] via-[#C5A059] to-[#2563EB]"
      />

      {/* Subtle atmospheric lighting & dotted Africa/Gabon silhouette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 left-1/4 w-[480px] h-[240px] rounded-full bg-[#2563EB]/12 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-12 -right-24 w-[420px] h-[280px] rounded-full bg-[#2563EB]/14 blur-3xl"
      />
      <AfricaGabonBackdrop />

      {/* Delicate bottom-right gold swoosh accent mirroring official brand sheet */}
      <svg
        viewBox="0 0 600 90"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none select-none absolute right-0 bottom-[76px] w-[360px] sm:w-[480px] h-auto opacity-35"
      >
        <defs>
          <linearGradient id="footer-gold-arc" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#C5A059" stopOpacity="0" />
            <stop offset="55%" stopColor="#C5A059" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#F3DC9E" stopOpacity="0.9" />
          </linearGradient>
        </defs>
        <path d="M0 88 C240 86, 440 62, 600 8 L600 22 C445 72, 240 90, 0 90 Z" fill="url(#footer-gold-arc)" />
      </svg>

      {/* Main 5-column section */}
      <div className="relative max-w-[1380px] mx-auto px-5 sm:px-6 lg:px-8 pt-14 pb-10 lg:pt-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[1.24fr_1.16fr_0.82fr_1.18fr_1.3fr] gap-y-11 gap-x-8 xl:gap-x-0">
          {/* COLUMN 1 — IDENTITÉ DE L'ENTREPRISE */}
          <motion.div {...revealProps(0)} className="xl:pr-7 space-y-4">
            <BrandMark
              logoUrl={settings?.logoUrl}
              inverted
              size="lg"
              showTechova
              onClick={() => navigate('/')}
            />

            <div className="pt-0.5 space-y-1.5">
              <p className="text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-slate-200">
                {brandName}
              </p>
              <p className="text-sm font-medium italic text-[#DFC07C]">
                « {slogan} »
              </p>
            </div>

            <div
              aria-hidden="true"
              className="h-[1.5px] w-16 bg-gradient-to-r from-[#C5A059] via-[#C5A059]/60 to-transparent"
            />

            <p className="text-[13.5px] text-slate-300/90 leading-relaxed max-w-sm">
              {lang === 'fr'
                ? 'Votre partenaire numérique pour la formation, le développement informatique, l’intelligence artificielle et la création de solutions digitales innovantes.'
                : 'Your digital partner for professional training, software development, artificial intelligence, and innovative digital solutions.'}
            </p>

            <p className="inline-flex items-center gap-2 text-xs text-slate-400 pt-1">
              <MapPin className="w-3.5 h-3.5 text-[#C5A059] shrink-0" />
              <span>{cityCountry} · FCFA (XAF)</span>
            </p>
          </motion.div>

          {/* COLUMN 2 — NOS SOLUTIONS */}
          <motion.div
            {...revealProps(1)}
            className="xl:px-6 xl:border-l xl:border-white/[0.08] space-y-4"
          >
            <h2 className="flex items-center gap-2 text-sm font-display font-bold text-white tracking-wide">
              <Layers className="w-4 h-4 text-[#C5A059] shrink-0" />
              <span>{lang === 'fr' ? 'Nos Solutions' : 'Our Solutions'}</span>
            </h2>

            <ul className="space-y-3">
              {solutions.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.name}>
                    <a
                      href={item.href}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(item.href);
                      }}
                      className="group flex items-start gap-3 p-2.5 -mx-2.5 rounded-xl border border-transparent hover:border-white/10 hover:bg-white/[0.04] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                    >
                      <span
                        className={`mt-0.5 w-9 h-9 rounded-lg border inline-flex items-center justify-center shrink-0 transition-colors duration-200 ${item.iconTone}`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-1 text-[13px] font-display font-bold text-white group-hover:text-[#93C5FD] transition-colors">
                          <span>{item.name}</span>
                          <ChevronRight className="w-3.5 h-3.5 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200" />
                        </span>
                        <span className="mt-0.5 block text-xs text-slate-400 group-hover:text-slate-300 leading-snug transition-colors">
                          {item.desc}
                        </span>
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </motion.div>

          {/* COLUMN 3 — LIENS UTILES */}
          <motion.div
            {...revealProps(2)}
            className="xl:px-6 xl:border-l xl:border-white/[0.08] space-y-4"
          >
            <h2 className="flex items-center gap-2 text-sm font-display font-bold text-white tracking-wide">
              <Link2 className="w-4 h-4 text-[#C5A059] shrink-0" />
              <span>{lang === 'fr' ? 'Liens Utiles' : 'Quick Links'}</span>
            </h2>

            <ul className="grid grid-cols-2 sm:grid-cols-1 gap-x-4 gap-y-1">
              {usefulLinks.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    onClick={(e) => {
                      e.preventDefault();
                      navigate(link.href);
                    }}
                    className="group inline-flex items-center gap-2 py-1.5 min-h-[40px] sm:min-h-[30px] text-[13.5px] text-slate-300 hover:text-white transition-colors duration-150"
                  >
                    <ChevronRight className="w-3.5 h-3.5 text-[#C5A059]/80 group-hover:text-[#3B82F6] group-hover:translate-x-0.5 transition-all duration-150 shrink-0" />
                    <span>{link.label}</span>
                  </a>
                </li>
              ))}
              {profile?.role === 'admin' && (
                <li>
                  <a
                    href="/admin"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/admin');
                    }}
                    className="group inline-flex items-center gap-2 py-1.5 min-h-[40px] sm:min-h-[30px] text-[13px] font-medium text-[#DFC07C] hover:text-white transition-colors"
                  >
                    <ChevronRight className="w-3.5 h-3.5 text-[#C5A059] group-hover:translate-x-0.5 transition-transform shrink-0" />
                    <span>{lang === 'fr' ? 'Administration' : 'Admin'}</span>
                  </a>
                </li>
              )}
            </ul>
          </motion.div>

          {/* COLUMN 4 — CONTACT ET COORDONNÉES OFFICIELLES */}
          <motion.div
            {...revealProps(3)}
            className="xl:px-6 xl:border-l xl:border-white/[0.08] space-y-4"
          >
            <h2 className="flex items-center gap-2 text-sm font-display font-bold text-white tracking-wide">
              <Headphones className="w-4 h-4 text-[#C5A059] shrink-0" />
              <span>{lang === 'fr' ? 'Contact & Coordonnées' : 'Official Contact'}</span>
            </h2>

            <ul className="space-y-3">
              {/* Téléphone */}
              <li className="group rounded-xl border border-white/[0.07] bg-white/[0.025] hover:border-[#3B82F6]/40 hover:bg-white/[0.05] transition-all duration-200 p-3">
                <div className="flex items-start justify-between gap-2">
                  <a
                    href={telHref}
                    onClick={() =>
                      showToast(
                        lang === 'fr'
                          ? `Appel vers ${contactPhone}`
                          : `Calling ${contactPhone}`,
                        'info'
                      )
                    }
                    className="flex items-start gap-2.5 min-w-0 flex-1"
                  >
                    <Phone className="w-4 h-4 text-[#C5A059] mt-0.5 shrink-0 group-hover:scale-105 transition-transform" />
                    <span className="min-w-0">
                      <span className="block text-[11px] uppercase tracking-wider text-slate-400">
                        {lang === 'fr' ? 'Téléphone' : 'Phone'}
                      </span>
                      <span className="mt-0.5 block font-mono text-[13px] font-semibold text-white group-hover:text-[#93C5FD] tabular-nums transition-colors">
                        {contactPhone}
                      </span>
                    </span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      void copyContact(
                        'phone',
                        contactPhone,
                        lang === 'fr' ? 'Numéro de téléphone' : 'Phone number'
                      )
                    }
                    aria-label={lang === 'fr' ? 'Copier le numéro de téléphone' : 'Copy phone number'}
                    title={lang === 'fr' ? 'Copier' : 'Copy'}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'phone' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </li>

              {/* E-mail */}
              <li className="group rounded-xl border border-white/[0.07] bg-white/[0.025] hover:border-[#3B82F6]/40 hover:bg-white/[0.05] transition-all duration-200 p-3">
                <div className="flex items-start justify-between gap-2">
                  <a
                    href={mailHref}
                    onClick={() =>
                      showToast(
                        lang === 'fr'
                          ? `Ouverture de la messagerie : ${contactEmail}`
                          : `Opening email client: ${contactEmail}`,
                        'info'
                      )
                    }
                    className="flex items-start gap-2.5 min-w-0 flex-1"
                  >
                    <Mail className="w-4 h-4 text-[#C5A059] mt-0.5 shrink-0 group-hover:scale-105 transition-transform" />
                    <span className="min-w-0">
                      <span className="block text-[11px] uppercase tracking-wider text-slate-400">
                        E-mail
                      </span>
                      <span className="mt-0.5 block text-[13px] font-medium text-white group-hover:text-[#93C5FD] break-all leading-snug transition-colors">
                        {contactEmail}
                      </span>
                    </span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      void copyContact('email', contactEmail, lang === 'fr' ? 'Adresse e-mail' : 'Email')
                    }
                    aria-label={lang === 'fr' ? 'Copier l’adresse e-mail' : 'Copy email address'}
                    title={lang === 'fr' ? 'Copier' : 'Copy'}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'email' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </li>

              {/* Site Internet */}
              <li className="group rounded-xl border border-white/[0.07] bg-white/[0.025] hover:border-[#3B82F6]/40 hover:bg-white/[0.05] transition-all duration-200 p-3">
                <div className="flex items-start justify-between gap-2">
                  <a
                    href={OFFICIAL_WEBSITE}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-start gap-2.5 min-w-0 flex-1"
                  >
                    <Globe className="w-4 h-4 text-[#C5A059] mt-0.5 shrink-0 group-hover:scale-105 transition-transform" />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-slate-400">
                        <span>{lang === 'fr' ? 'Site Internet' : 'Website'}</span>
                        <ArrowUpRight className="w-3 h-3 text-[#60A5FA]" />
                      </span>
                      <span className="mt-0.5 block text-[12px] font-mono text-white/95 group-hover:text-[#93C5FD] break-all leading-snug transition-colors">
                        {OFFICIAL_WEBSITE}
                      </span>
                    </span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      void copyContact(
                        'website',
                        OFFICIAL_WEBSITE,
                        lang === 'fr' ? 'Lien du site' : 'Website URL'
                      )
                    }
                    aria-label={lang === 'fr' ? 'Copier le lien du site internet' : 'Copy website URL'}
                    title={lang === 'fr' ? 'Copier' : 'Copy'}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'website' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </li>
            </ul>
          </motion.div>

          {/* COLUMN 5 — NOS ESPACES WHATSAPP */}
          <motion.div
            {...revealProps(4)}
            className="md:col-span-2 lg:col-span-1 xl:col-span-1 xl:pl-6 xl:border-l xl:border-white/[0.08] space-y-4"
          >
            <h2 className="flex items-center gap-2 text-sm font-display font-bold text-white tracking-wide">
              <WhatsAppIcon className="w-4 h-4 text-[#25D366] shrink-0" />
              <span>{lang === 'fr' ? 'Nos Espaces WhatsApp' : 'Our WhatsApp Spaces'}</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3.5">
              {/* Card 1: CHAÎNE WHATSAPP */}
              <div className="group rounded-xl border border-white/12 bg-gradient-to-br from-white/[0.055] to-emerald-950/25 p-4 space-y-3 hover:border-emerald-400/50 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_-12px_rgba(37,211,102,0.28)] transition-all duration-200">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-[#25D366]/18 border border-[#25D366]/35 text-[#25D366] inline-flex items-center justify-center shrink-0">
                    <WhatsAppIcon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-xs font-display font-bold tracking-wider text-white flex items-center gap-1.5">
                      <span>{lang === 'fr' ? 'CHAÎNE WHATSAPP' : 'WHATSAPP CHANNEL'}</span>
                      <Radio className="w-3 h-3 text-[#25D366] shrink-0" />
                    </h3>
                  </div>
                </div>
                <p className="text-xs text-slate-300/90 leading-relaxed">
                  {lang === 'fr'
                    ? 'Suivez notre actualité, nos nouveautés, nos formations et nos conseils numériques.'
                    : 'Follow our latest news, releases, courses, and digital insights.'}
                </p>
                <a
                  href={WHATSAPP_CHANNEL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-1.5 h-10 px-3 text-[11px] font-display font-bold tracking-wide text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg transition-colors duration-150 whitespace-nowrap"
                >
                  <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{lang === 'fr' ? 'REJOINDRE NOTRE CHAÎNE' : 'JOIN OUR CHANNEL'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                </a>
              </div>

              {/* Card 2: CATALOGUE WHATSAPP */}
              <div className="group rounded-xl border border-white/12 bg-gradient-to-br from-white/[0.05] to-[#132247]/45 p-4 space-y-3 hover:border-[#C5A059]/55 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_-12px_rgba(37,99,235,0.32)] transition-all duration-200">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-[#C5A059]/18 border border-[#C5A059]/40 text-[#E5C787] inline-flex items-center justify-center shrink-0">
                    <Store className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-xs font-display font-bold tracking-wider text-white">
                      {lang === 'fr' ? 'CATALOGUE WHATSAPP' : 'WHATSAPP CATALOG'}
                    </h3>
                  </div>
                </div>
                <p className="text-xs text-slate-300/90 leading-relaxed">
                  {lang === 'fr'
                    ? 'Découvrez notre catalogue de produits, prestations et solutions numériques.'
                    : 'Browse our catalog of digital products, services, and solutions.'}
                </p>
                <a
                  href={WHATSAPP_CATALOG_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-1.5 h-10 px-3 text-[11px] font-display font-bold tracking-wide text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors duration-150 whitespace-nowrap"
                >
                  <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{lang === 'fr' ? 'CONSULTER LE CATALOGUE' : 'VIEW THE CATALOG'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                </a>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Dedicated Social Media & Quick Utility Strip */}
        <div className="mt-12 pt-6 border-t border-white/[0.09] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
          <div className="flex flex-wrap items-center gap-3.5">
            <span className="text-xs font-medium uppercase tracking-[0.14em] text-slate-400">
              {lang === 'fr' ? 'Réseaux sociaux' : 'Social networks'}
            </span>
            <div className="flex items-center gap-2.5">
              {socialChannels.map((item) => {
                const Icon = item.icon;
                if (item.url) {
                  return (
                    <a
                      key={item.id}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={item.label}
                      title={item.label}
                      className={`inline-flex items-center justify-center w-10 h-10 rounded-full border border-white/18 bg-white/[0.04] text-slate-200 transition-all duration-200 hover:-translate-y-0.5 ${item.hoverClass}`}
                    >
                      <Icon className="w-4 h-4" />
                    </a>
                  );
                }
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={`${item.label} — ${lang === 'fr' ? 'lien officiel non encore renseigné' : 'official link not yet configured'}`}
                    title={
                      lang === 'fr'
                        ? `${item.label} (bientôt disponible)`
                        : `${item.label} (coming soon)`
                    }
                    onClick={() =>
                      showToast(
                        lang === 'fr'
                          ? `Le compte officiel ${item.label} sera bientôt renseigné depuis l’administration.`
                          : `The official ${item.label} account will be added soon from Admin Settings.`,
                        'info'
                      )
                    }
                    className="inline-flex items-center justify-center w-10 h-10 rounded-full border border-white/10 bg-white/[0.02] text-slate-500 hover:text-slate-300 hover:border-white/25 transition-colors duration-200 cursor-pointer"
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <a
              href={profile ? '/espace' : '/auth'}
              onClick={(e) => {
                e.preventDefault();
                navigate(profile ? '/espace' : '/auth');
              }}
              className="text-xs font-medium text-slate-300 hover:text-white transition-colors"
            >
              {profile
                ? lang === 'fr'
                  ? 'Mon espace client & apprenant'
                  : 'My client & learner space'
                : lang === 'fr'
                  ? 'Accès client / Se connecter'
                  : 'Client access / Sign in'}
            </a>

            <span aria-hidden="true" className="h-4 w-px bg-white/15" />

            <div
              className="inline-flex items-center p-0.5 bg-white/[0.05] border border-white/12 rounded-lg"
              role="group"
              aria-label={lang === 'fr' ? 'Langue de la plateforme' : 'Platform language'}
            >
              <button
                type="button"
                onClick={() => setLang('fr')}
                className={`px-2.5 py-1 text-[11px] font-mono rounded-md transition-colors cursor-pointer ${
                  lang === 'fr'
                    ? 'bg-white text-[#0B132B] font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                FR
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1 text-[11px] font-mono rounded-md transition-colors cursor-pointer ${
                  lang === 'en'
                    ? 'bg-white text-[#0B132B] font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                EN
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Copyright & Legal Bar */}
      <div className="relative bg-[#040915]/90">
        <div
          aria-hidden="true"
          className="h-px w-full bg-gradient-to-r from-transparent via-[#C5A059]/65 to-transparent"
        />
        <div className="max-w-[1380px] mx-auto px-5 sm:px-6 lg:px-8 py-5 flex flex-col lg:flex-row items-center justify-between gap-4 text-xs">
          <p className="text-slate-300 text-center lg:text-left">
            © 2026 {brandName}.{' '}
            {lang === 'fr' ? 'Tous droits réservés.' : 'All rights reserved.'}
          </p>

          <p className="text-[#DFC07C] italic text-center font-medium tracking-wide">
            {lang === 'fr'
              ? '« Ensemble, construisons un avenir numérique meilleur. »'
              : '“Together, let us build a better digital future.”'}
          </p>

          <nav
            aria-label={lang === 'fr' ? 'Liens légaux' : 'Legal links'}
            className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-slate-400"
          >
            <a
              href="/confidentialite"
              onClick={(e) => {
                e.preventDefault();
                navigate('/confidentialite');
              }}
              className="hover:text-white transition-colors"
            >
              {lang === 'fr' ? 'Politique de confidentialité' : 'Privacy Policy'}
            </a>
            <a
              href="/cgu"
              onClick={(e) => {
                e.preventDefault();
                navigate('/cgu');
              }}
              className="hover:text-white transition-colors"
            >
              {lang === 'fr'
                ? 'Conditions générales d’utilisation'
                : 'Terms of Use'}
            </a>
            <a
              href="/mentions-legales"
              onClick={(e) => {
                e.preventDefault();
                navigate('/mentions-legales');
              }}
              className="hover:text-white transition-colors"
            >
              {lang === 'fr' ? 'Mentions légales' : 'Legal Notice'}
            </a>
          </nav>
        </div>
      </div>
    </footer>
  );
}
