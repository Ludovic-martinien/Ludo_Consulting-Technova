import type { Lang } from '../types/platform';

export const PRODUCT_CATEGORIES = [
  'Modèles de CV',
  'Modèles Word',
  'Tableaux Excel',
  'Guides pratiques sur l’intelligence artificielle',
  'Packs de prompts',
  'Templates Canva',
  'Kits de gestion pour petites entreprises',
  'Supports pédagogiques',
  'Documents professionnels',
];

export const SERVICE_CATEGORIES = [
  'Développement web et mobile',
  'Création d’applications avec l’intelligence artificielle',
  'Automatisation des tâches et intégration d’outils IA',
  'Création de sites internet professionnels',
  'Assistance et maintenance informatique à distance',
  'Cybersécurité et administration des réseaux',
  'Infographie, logos et identité visuelle',
  'Création de supports professionnels et documents numériques',
];

export function pickLang(lang: Lang, fr: string | null | undefined, en?: string | null): string {
  if (lang === 'en' && en && en.trim().length > 0) return en;
  return fr || '';
}

export const copy = {
  fr: {
    navHome: 'Accueil',
    navAcademy: 'Academy',
    navSolutions: 'Solutions',
    navMarket: 'Market',
    navContact: 'Contact',
    signIn: 'Connexion',
    mySpace: 'Mon espace',
    adminSpace: 'Administration',
    cart: 'Panier',
    addToCart: 'Ajouter au panier',
    viewDetails: 'Voir le détail',
    requestQuote: 'Demander un devis',
    enrollNow: 'S’inscrire à la formation',
    demoNotice: 'Contenu de démonstration modifiable',
    configurablePrice: 'Tarif modifiable par l’administration',
    configurableDate: 'Dates configurables par l’administration',
    whatsappCta: 'Discuter sur WhatsApp',
    whatsappUnconfigured: 'Numéro WhatsApp à renseigner dans l’administration',
    manualModeTitle: 'Mode paiement manuel actif',
    checkoutTitle: 'Finaliser la commande',
    emptyCart: 'Votre panier est vide.',
    continueShopping: 'Parcourir la boutique',
    placeOrder: 'Valider la commande (paiement manuel)',
    signInRequired: 'Connectez-vous avec votre compte Google pour poursuivre.',
  },
  en: {
    navHome: 'Home',
    navAcademy: 'Academy',
    navSolutions: 'Solutions',
    navMarket: 'Market',
    navContact: 'Contact',
    signIn: 'Sign in',
    mySpace: 'My space',
    adminSpace: 'Admin',
    cart: 'Cart',
    addToCart: 'Add to cart',
    viewDetails: 'View details',
    requestQuote: 'Request a quote',
    enrollNow: 'Enroll in course',
    demoNotice: 'Editable demo content',
    configurablePrice: 'Pricing editable by admin',
    configurableDate: 'Dates configurable by admin',
    whatsappCta: 'Chat on WhatsApp',
    whatsappUnconfigured: 'WhatsApp number configurable in Admin Settings',
    manualModeTitle: 'Manual payment mode active',
    checkoutTitle: 'Complete your order',
    emptyCart: 'Your cart is empty.',
    continueShopping: 'Browse the market',
    placeOrder: 'Place order (manual payment)',
    signInRequired: 'Sign in with your Google account to continue.',
  },
} as const;
