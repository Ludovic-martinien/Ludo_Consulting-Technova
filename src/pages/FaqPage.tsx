import { useState } from 'react';
import { ChevronDown, Headphones, Mail, MessageCircle, Phone } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface FaqItem {
  id: string;
  category: 'academy' | 'payments' | 'shop' | 'tech';
  qFr: string;
  qEn: string;
  aFr: string;
  aEn: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'academy-enroll',
    category: 'academy',
    qFr: 'Comment m’inscrire à une formation sur LUDO ACADEMY ?',
    qEn: 'How do I enroll in a LUDO ACADEMY course?',
    aFr: 'Consultez la page Nos formations, choisissez le programme souhaité (par exemple notre parcours phare Vibe Coding & Création d’applications IA), sélectionnez une session ouverte puis connectez-vous pour enregistrer votre inscription. Toutes les instructions de suivi apparaissent immédiatement dans votre Espace client & apprenant.',
    aEn: 'Browse the Academy page, select your desired program (such as our flagship Vibe Coding & AI App Creation track), choose an open session, and sign in to register. Full follow-up instructions appear immediately in your Client & Learner Space.',
  },
  {
    id: 'academy-prereq',
    category: 'academy',
    qFr: 'Faut-il déjà savoir coder pour suivre la formation Vibe Coding IA ?',
    qEn: 'Do I need prior coding experience for the AI Vibe Coding course?',
    aFr: 'Non. Le programme est conçu de manière progressive pour accompagner aussi bien les débutants motivés et entrepreneurs que les professionnels souhaitant accélérer la création d’applications web avec l’intelligence artificielle.',
    aEn: 'No. The curriculum is structured progressively for both motivated beginners and entrepreneurs as well as professionals looking to accelerate web app delivery with AI.',
  },
  {
    id: 'academy-access',
    category: 'academy',
    qFr: 'Quand les leçons et ressources privées d’une formation sont-elles débloquées ?',
    qEn: 'When are private course lessons and resources unlocked?',
    aFr: 'Les leçons d’aperçu sont consultables librement. L’accès complet aux modules et fichiers téléchargeables est activé dès la validation de votre inscription et de votre règlement par notre équipe administrative.',
    aEn: 'Preview lessons are freely accessible. Full access to course modules and downloadable files is unlocked as soon as our administrative team validates your enrollment and payment.',
  },
  {
    id: 'pay-methods',
    category: 'payments',
    qFr: 'Quels moyens de paiement acceptez-vous ?',
    qEn: 'Which payment methods do you accept?',
    aFr: 'Tous les tarifs sont exprimés en FCFA (XAF). Nous acceptons les règlements manuels par Airtel Money, Moov Money et virement bancaire. Après votre transfert, il vous suffit de transmettre votre référence de transaction depuis votre Espace client pour vérification.',
    aEn: 'All prices are listed in FCFA (XAF). We accept manual payments via Airtel Money, Moov Money, and bank transfer. After completing your transfer, submit your transaction reference in your Client Space for verification.',
  },
  {
    id: 'pay-validation',
    category: 'payments',
    qFr: 'Combien de temps prend la validation d’un paiement ?',
    qEn: 'How long does payment verification take?',
    aFr: 'Par mesure de sécurité, aucune commande ni inscription n’est validée automatiquement sans vérification réelle. Notre équipe vérifie généralement les références transmises sous quelques heures ouvrées. Vous pouvez aussi nous joindre directement par téléphone ou WhatsApp en cas d’urgence.',
    aEn: 'For security, no order or enrollment is activated without actual verification. Our team typically reviews submitted references within a few business hours. You may also contact us directly by phone or WhatsApp for urgent requests.',
  },
  {
    id: 'shop-download',
    category: 'shop',
    qFr: 'Comment télécharger un produit numérique acheté sur LUDO SHOP ?',
    qEn: 'How do I download a digital product purchased on LUDO SHOP?',
    aFr: 'Une fois votre commande confirmée et marquée « Payé · Confirmé » par un administrateur, rendez-vous dans votre Espace client → Commandes & téléchargements. Le bouton de téléchargement génère un lien temporaire signé et sécurisé dédié à votre compte.',
    aEn: 'Once your order is verified and marked Paid · Confirmed by an administrator, open your Client Space → Orders & downloads. The download button generates a short-lived signed link dedicated to your account.',
  },
  {
    id: 'shop-whatsapp',
    category: 'shop',
    qFr: 'Puis-je aussi consulter vos offres sur WhatsApp ?',
    qEn: 'Can I also browse your offerings on WhatsApp?',
    aFr: 'Oui. Notre catalogue WhatsApp officiel (wa.me/c/24106654235) présente nos produits, prestations et solutions numériques, et notre chaîne WhatsApp diffuse nos actualités, formations et conseils numériques.',
    aEn: 'Yes. Our official WhatsApp catalog (wa.me/c/24106654235) showcases our digital products and services, and our WhatsApp channel shares news, upcoming courses, and digital tips.',
  },
  {
    id: 'tech-quote',
    category: 'tech',
    qFr: 'Comment demander un devis pour un site web, une application mobile ou un projet IA ?',
    qEn: 'How do I request a quote for a website, mobile app, or AI project?',
    aFr: 'Rendez-vous dans la section Nos services (LUDO TECH) et complétez le formulaire de demande de devis avec vos objectifs, délais et budget indicatif. Un code de référence unique vous est attribué pour le suivi.',
    aEn: 'Visit our Services section (LUDO TECH) and submit the quote request form with your objectives, timeline, and indicative budget. A unique reference code is issued for tracking.',
  },
];

export function FaqPage() {
  const { lang, navigate, settings } = useApp();
  const [filter, setFilter] = useState<'all' | 'academy' | 'payments' | 'shop' | 'tech'>('all');
  const [openId, setOpenId] = useState<string>('academy-enroll');

  const phone = settings?.contactPhone || '+241 06 65 42 35';
  const email = settings?.contactEmail || 'ludo.consulting3@gmail.com';
  const telHref = `tel:${phone.replace(/[^\d+]/g, '')}`;

  const tabs: Array<{ id: 'all' | 'academy' | 'payments' | 'shop' | 'tech'; labelFr: string; labelEn: string }> = [
    { id: 'all', labelFr: 'Toutes les questions', labelEn: 'All questions' },
    { id: 'academy', labelFr: 'LUDO ACADEMY', labelEn: 'LUDO ACADEMY' },
    { id: 'payments', labelFr: 'Paiements FCFA', labelEn: 'FCFA Payments' },
    { id: 'shop', labelFr: 'LUDO SHOP', labelEn: 'LUDO SHOP' },
    { id: 'tech', labelFr: 'LUDO TECH', labelEn: 'LUDO TECH' },
  ];

  const visibleItems = filter === 'all' ? FAQ_ITEMS : FAQ_ITEMS.filter((item) => item.category === filter);

  return (
    <div className="bg-[#F8FAFC] pb-20">
      <section className="bg-[#0B132B] text-white border-b border-white/10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-18">
          <p className="text-xs font-medium text-[#C5A059] tracking-wide mb-3">
            {lang === 'fr' ? 'Centre d’aide · FAQ & Assistance' : 'Help Center · FAQ & Support'}
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight">
            {lang === 'fr' ? 'Questions fréquentes' : 'Frequently asked questions'}
          </h1>
          <p className="mt-4 text-base text-slate-300 max-w-2xl leading-relaxed">
            {lang === 'fr'
              ? 'Retrouvez des réponses claires sur nos formations, les paiements manuels en FCFA, le téléchargement de vos produits numériques et vos demandes de devis.'
              : 'Find clear answers on our training tracks, manual FCFA payments, secure digital downloads, and project quote requests.'}
          </p>
        </div>
      </section>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 space-y-10">
        {/* Category tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-4">
          {tabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`h-9 px-4 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0B132B] text-white'
                    : 'bg-white text-slate-600 border border-slate-200 hover:border-[#2563EB] hover:text-[#0B132B]'
                }`}
              >
                {lang === 'fr' ? tab.labelFr : tab.labelEn}
              </button>
            );
          })}
        </div>

        {/* Accordion */}
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {visibleItems.map((item) => {
            const isOpen = openId === item.id;
            return (
              <div key={item.id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenId(isOpen ? '' : item.id)}
                  className="w-full px-6 py-5 flex items-center justify-between gap-4 text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
                >
                  <span className="text-sm sm:text-base font-semibold text-[#0B132B]">
                    {lang === 'fr' ? item.qFr : item.qEn}
                  </span>
                  <ChevronDown
                    className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-[#2563EB]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 text-sm text-slate-600 leading-relaxed">
                    {lang === 'fr' ? item.aFr : item.aEn}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Assistance card */}
        <div className="bg-[#0B132B] text-white rounded-2xl p-8 border border-white/10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#C5A059]">
              <Headphones className="w-4 h-4" />
              <span>{lang === 'fr' ? 'Assistance dédiée' : 'Dedicated support'}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold">
              {lang === 'fr' ? 'Vous n’avez pas trouvé votre réponse ?' : 'Didn’t find your answer?'}
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              {lang === 'fr'
                ? 'Contactez directement l’équipe LUDO_CONSULTING - TECHOVA pour un accompagnement personnalisé sur une inscription, un paiement ou un projet.'
                : 'Reach out directly to the LUDO_CONSULTING - TECHOVA team for help with an enrollment, payment, or custom project.'}
            </p>
          </div>
          <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col gap-2.5">
            <a
              href={telHref}
              className="inline-flex items-center justify-center gap-2 h-10 px-4 text-xs font-mono tabular-nums font-medium text-white bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg transition-colors"
            >
              <Phone className="w-4 h-4 text-[#C5A059]" />
              {phone}
            </a>
            <a
              href={`mailto:${email}`}
              className="inline-flex items-center justify-center gap-2 h-10 px-4 text-xs font-medium text-white bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg transition-colors"
            >
              <Mail className="w-4 h-4 text-[#C5A059]" />
              {email}
            </a>
            <div className="grid grid-cols-2 gap-2.5">
              <a
                href="https://wa.me/24106654235"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 h-10 px-3 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </a>
              <button
                type="button"
                onClick={() => navigate('/contact#assistance')}
                className="inline-flex items-center justify-center h-10 px-3 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer"
              >
                {lang === 'fr' ? 'Écrire un message' : 'Write to us'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
