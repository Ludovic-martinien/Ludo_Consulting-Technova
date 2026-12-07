import { Mail, MapPin, Phone } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  normalizeBrandDisplay,
  OFFICIAL_EMAIL,
  OFFICIAL_PHONE,
  OFFICIAL_SITE_URL,
} from '../lib/siteConfig';

export type LegalVariant = 'privacy' | 'terms' | 'legal';

interface LegalPageProps {
  variant: LegalVariant;
}

export function LegalPage({ variant }: LegalPageProps) {
  const { lang, navigate, settings } = useApp();
  const brand = normalizeBrandDisplay(settings?.brandName);
  const phone = settings?.contactPhone || OFFICIAL_PHONE;
  const email = settings?.contactEmail || OFFICIAL_EMAIL;
  const location = settings?.cityCountry || 'Libreville, Gabon';

  const navLinks: Array<{ id: LegalVariant; href: string; labelFr: string; labelEn: string }> = [
    {
      id: 'privacy',
      href: '/confidentialite',
      labelFr: 'Politique de confidentialité',
      labelEn: 'Privacy Policy',
    },
    {
      id: 'terms',
      href: '/cgu',
      labelFr: 'Conditions générales d’utilisation',
      labelEn: 'Terms of Use',
    },
    {
      id: 'legal',
      href: '/mentions-legales',
      labelFr: 'Mentions légales',
      labelEn: 'Legal Notice',
    },
  ];

  const meta = {
    privacy: {
      kickerFr: 'Protection des données personnelles',
      kickerEn: 'Personal data protection',
      titleFr: 'Politique de confidentialité',
      titleEn: 'Privacy Policy',
    },
    terms: {
      kickerFr: 'Cadre contractuel de la plateforme',
      kickerEn: 'Platform terms & rules',
      titleFr: 'Conditions générales d’utilisation',
      titleEn: 'Terms of Use',
    },
    legal: {
      kickerFr: 'Informations réglementaires',
      kickerEn: 'Regulatory information',
      titleFr: 'Mentions légales',
      titleEn: 'Legal Notice',
    },
  }[variant];

  return (
    <div className="bg-[#F8FAFC] pb-20">
      <section className="bg-[#0B132B] text-white border-b border-white/10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
          <p className="text-xs font-medium text-[#C5A059] tracking-wide mb-3">
            {brand} · {lang === 'fr' ? meta.kickerFr : meta.kickerEn}
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">
            {lang === 'fr' ? meta.titleFr : meta.titleEn}
          </h1>
          <p className="mt-3 text-xs font-mono text-slate-400">
            {lang === 'fr' ? 'Dernière mise à jour : 2026' : 'Last updated: 2026'}
          </p>
        </div>
      </section>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Sidebar switcher */}
        <aside className="lg:col-span-4 space-y-4">
          <nav
            aria-label={lang === 'fr' ? 'Documents légaux' : 'Legal documents'}
            className="bg-white border border-slate-200 rounded-xl p-2 space-y-1"
          >
            {navLinks.map((item) => {
              const active = item.id === variant;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(item.href);
                  }}
                  className={`block px-4 py-3 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#0B132B] text-white'
                      : 'text-slate-700 hover:bg-slate-50 hover:text-[#0B132B]'
                  }`}
                >
                  {lang === 'fr' ? item.labelFr : item.labelEn}
                </a>
              );
            })}
          </nav>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs text-slate-600">
            <p className="font-semibold text-[#0B132B] text-sm">{brand}</p>
            <p className="flex items-center gap-2">
              <MapPin className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
              <span>{location}</span>
            </p>
            <p className="flex items-center gap-2 font-mono tabular-nums">
              <Phone className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
              <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className="hover:text-[#0B132B]">
                {phone}
              </a>
            </p>
            <p className="flex items-center gap-2 break-all">
              <Mail className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
              <a href={`mailto:${email}`} className="hover:text-[#0B132B]">
                {email}
              </a>
            </p>
          </div>
        </aside>

        {/* Main legal text */}
        <article className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-7 sm:p-10 space-y-7 text-sm text-slate-600 leading-relaxed">
          {variant === 'privacy' && (
            <>
              <section className="space-y-2">
                <h2 className="text-lg font-bold text-[#0B132B]">
                  {lang === 'fr' ? '1. Responsable du traitement' : '1. Data controller'}
                </h2>
                <p>
                  {lang === 'fr'
                    ? `La plateforme ${brand} (basée à ${location}) collecte et traite les données personnelles strictement nécessaires au fonctionnement de ses services de formation (LUDO ACADEMY), d’ingénierie digitale (LUDO TECH) et de vente de produits numériques (LUDO SHOP).`
                    : `The ${brand} platform (based in ${location}) collects and processes personal data strictly required to deliver its training (LUDO ACADEMY), digital engineering (LUDO TECH), and digital store (LUDO SHOP) services.`}
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-lg font-bold text-[#0B132B]">
                  {lang === 'fr' ? '2. Données collectées' : '2. Data collected'}
                </h2>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    {lang === 'fr'
                      ? 'Identité et coordonnées fournies lors de la connexion ou des formulaires : nom complet, adresse e-mail, numéro de téléphone, organisation éventuelle.'
                      : 'Identity and contact details provided via sign-in or forms: full name, email address, phone number, optional organization.'}
                  </li>
                  <li>
                    {lang === 'fr'
                      ? 'Données liées aux inscriptions, commandes, demandes de devis et références de paiement manuel (Airtel Money, Moov Money, virement bancaire).'
                      : 'Records related to enrollments, orders, quote requests, and manual payment references (Airtel Money, Moov Money, bank transfer).'}
                  </li>
                  <li>
                    {lang === 'fr'
                      ? 'Aucune donnée de carte bancaire sensible n’est stockée sur nos serveurs.'
                      : 'No sensitive payment card data is stored on our servers.'}
                  </li>
                </ul>
              </section>
              <section className="space-y-2">
                <h2 className="text-lg font-bold text-[#0B132B]">
                  {lang === 'fr' ? '3. Sécurité & accès protégés' : '3. Security & protected access'}
                </h2>
                <p>
                  {lang === 'fr'
                    ? 'L’authentification repose sur Firebase Authentication avec jetons vérifiés côté serveur. Les fichiers numériques et supports pédagogiques privés sont stockés hors accès public direct et délivrés uniquement via des liens temporaires signés après validation du paiement.'
                    : 'Authentication relies on Firebase Authentication with server-verified tokens. Private digital products and learning materials are stored outside direct public access and delivered strictly through short-lived signed links after payment validation.'}
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-lg font-bold text-[#0B132B]">
                  {lang === 'fr' ? '4. Vos droits' : '4. Your rights'}
                </h2>
                <p>
                  {lang === 'fr'
                    ? `Vous disposez d’un droit d’accès, de rectification et de suppression de vos données personnelles. Pour exercer vos droits, contactez-nous à l’adresse ${email} ou par téléphone au ${phone}.`
                    : `You have the right to access, correct, or request deletion of your personal data. To exercise these rights, contact us at ${email} or by phone at ${phone}.`}
                </p>
              </section>
            </>
          )}

          {variant === 'terms' && (
            <>
              <section className="space-y-2">
                <h2 className="text-lg font-bold text-[#0B132B]">
                  {lang === 'fr' ? '1. Objet' : '1. Purpose'}
                </h2>
                <p>
                  {lang === 'fr'
                    ? `Les présentes Conditions Générales d’Utilisation régissent l’accès et l’usage de la plateforme ${brand}, incluant les pôles LUDO ACADEMY, LUDO TECH et LUDO SHOP.`
                    : `These Terms of Use govern access to and use of the ${brand} platform, including LUDO ACADEMY, LUDO TECH, and LUDO SHOP.`}
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-lg font-bold text-[#0B132B]">
                  {lang === 'fr' ? '2. Compte utilisateur' : '2. User account'}
                </h2>
                <p>
                  {lang === 'fr'
                    ? 'L’accès à l’espace client et apprenant nécessite une authentification sécurisée. L’utilisateur s’engage à fournir des informations exactes et à préserver la confidentialité de ses accès.'
                    : 'Access to the client and learner area requires authenticated sign-in. Users agree to provide accurate details and safeguard their account credentials.'}
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-lg font-bold text-[#0B132B]">
                  {lang === 'fr' ? '3. Tarifs & validation des paiements' : '3. Pricing & payment verification'}
                </h2>
                <p>
                  {lang === 'fr'
                    ? 'Les tarifs affichés sont exprimés en Francs CFA (XAF), sauf mention contraire « sur demande / configurable ». En mode paiement manuel (Airtel Money, Moov Money, virement bancaire), l’activation d’une inscription ou le déblocage d’un téléchargement intervient exclusivement après vérification effective du règlement par notre équipe.'
                    : 'Prices are displayed in CFA Francs (XAF) unless stated as configurable / on request. Under manual payment mode (Airtel Money, Moov Money, bank transfer), enrollment activation and download unlocking occur strictly after payment confirmation by our team.'}
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-lg font-bold text-[#0B132B]">
                  {lang === 'fr' ? '4. Propriété intellectuelle' : '4. Intellectual property'}
                </h2>
                <p>
                  {lang === 'fr'
                    ? 'Les contenus de formation, supports pédagogiques, modèles bureautiques, guides, codes sources et éléments graphiques (dont le logo Ludo_Consulting®) sont protégés. Tout partage commercial ou redistribution non autorisée est interdit.'
                    : 'Training content, learning resources, templates, guides, source code, and visual assets (including the Ludo_Consulting® logo) are protected. Unauthorized redistribution or resale is prohibited.'}
                </p>
              </section>
            </>
          )}

          {variant === 'legal' && (
            <>
              <section className="space-y-2">
                <h2 className="text-lg font-bold text-[#0B132B]">
                  {lang === 'fr' ? '1. Éditeur du site' : '1. Publisher'}
                </h2>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="p-3.5 bg-[#F8FAFC] border border-slate-200 rounded-lg">
                    <dt className="text-xs text-slate-500">
                      {lang === 'fr' ? 'Nom commercial' : 'Trade name'}
                    </dt>
                    <dd className="font-semibold text-[#0B132B] mt-0.5">{brand}</dd>
                  </div>
                  <div className="p-3.5 bg-[#F8FAFC] border border-slate-200 rounded-lg">
                    <dt className="text-xs text-slate-500">
                      {lang === 'fr' ? 'Localisation' : 'Location'}
                    </dt>
                    <dd className="font-semibold text-[#0B132B] mt-0.5">{location}</dd>
                  </div>
                  <div className="p-3.5 bg-[#F8FAFC] border border-slate-200 rounded-lg">
                    <dt className="text-xs text-slate-500">
                      {lang === 'fr' ? 'Téléphone officiel' : 'Official phone'}
                    </dt>
                    <dd className="font-mono text-xs font-semibold text-[#0B132B] tabular-nums mt-0.5">
                      {phone}
                    </dd>
                  </div>
                  <div className="p-3.5 bg-[#F8FAFC] border border-slate-200 rounded-lg">
                    <dt className="text-xs text-slate-500">
                      {lang === 'fr' ? 'E-mail officiel' : 'Official email'}
                    </dt>
                    <dd className="font-semibold text-[#0B132B] break-all mt-0.5">{email}</dd>
                  </div>
                </dl>
                <p className="text-xs text-slate-500 pt-2">
                  {lang === 'fr'
                    ? 'Forme juridique, numéro RCCM, NIF et nom du directeur de publication : à compléter lors de la publication légale définitive.'
                    : 'Legal form, RCCM registration number, tax ID (NIF), and publication director: to be completed upon final legal publication.'}
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-lg font-bold text-[#0B132B]">
                  {lang === 'fr' ? '2. Adresse officielle & canaux' : '2. Official website & channels'}
                </h2>
                <p>
                  {lang === 'fr' ? 'Site Internet : ' : 'Website: '}
                  <a
                    href={OFFICIAL_SITE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#2563EB] hover:underline break-all"
                  >
                    {OFFICIAL_SITE_URL}
                  </a>
                </p>
                <p>
                  {lang === 'fr' ? 'Catalogue WhatsApp : ' : 'WhatsApp Catalog: '}
                  <a
                    href="https://wa.me/c/24106654235"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#2563EB] hover:underline"
                  >
                    https://wa.me/c/24106654235
                  </a>
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-lg font-bold text-[#0B132B]">
                  {lang === 'fr' ? '3. Propriété intellectuelle & marques' : '3. Intellectual property'}
                </h2>
                <p>
                  {lang === 'fr'
                    ? 'Tous les textes, icônes, visuels, logos et éléments logiciels présents sur cette plateforme sont la propriété de LUDO_CONSULTING-TECHNOVA ou utilisés avec autorisation.'
                    : 'All texts, icons, visuals, logos, and software assets on this platform are owned by LUDO_CONSULTING-TECHNOVA or used under authorization.'}
                </p>
              </section>
            </>
          )}
        </article>
      </div>
    </div>
  );
}
