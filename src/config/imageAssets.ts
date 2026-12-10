import type { Course, Lang, Product, ServiceItem } from '../types/platform';

export interface ImageAssetMeta {
  src: string;
  width: number;
  height: number;
  altFr: string;
  altEn: string;
}

export const SECTION_IMAGES = {
  hero: {
    src: '/images/general/hero-studio-technova.webp',
    width: 1280,
    height: 714,
    altFr:
      'Jeunes ingénieurs logiciels et consultants IA gabonais dans les bureaux modernes de LUDO_CONSULTING-TECHNOVA à Libreville',
    altEn:
      'Young Gabonese software engineers and AI consultants inside the modern LUDO_CONSULTING-TECHNOVA studio in Libreville',
  },
  studioInnovation: {
    src: '/images/general/studio-innovation-ia.webp',
    width: 1280,
    height: 714,
    altFr: 'Studio d’innovation logicielle et intelligence artificielle LUDO_CONSULTING-TECHNOVA',
    altEn: 'LUDO_CONSULTING-TECHNOVA software innovation and AI studio',
  },
  academyCohort: {
    src: '/images/academy/academy-cohorte-libreville.webp',
    width: 1280,
    height: 714,
    altFr: 'Jeunes apprenants gabonais en session de formation programmation et IA à Libreville',
    altEn: 'Young Gabonese learners in a practical programming and AI training cohort in Libreville',
  },
  liveClass: {
    src: '/images/live/live-classe-visioconference.webp',
    width: 1280,
    height: 714,
    altFr: 'Formateur gabonais animant un cours en visioconférence en direct sur LUDO LIVE CLASS',
    altEn: 'Gabonese instructor hosting a live interactive videoconference session on LUDO LIVE CLASS',
  },
  teamEngineers: {
    src: '/images/team/team-ingenieurs-libreville.webp',
    width: 1280,
    height: 714,
    altFr: 'Équipe d’ingénieurs logiciels et consultants digitaux à Libreville',
    altEn: 'Software engineering and digital consulting team in Libreville',
  },
  teamMentoring: {
    src: '/images/team/team-atelier-mentorat.webp',
    width: 1280,
    height: 714,
    altFr: 'Atelier de mentorat technique et revue de code LUDO_CONSULTING-TECHNOVA à Libreville',
    altEn: 'Technical mentoring and code review workshop at LUDO_CONSULTING-TECHNOVA in Libreville',
  },
  shopEntrepreneurs: {
    src: '/images/products/produit-tableau-tresorerie-pme.webp',
    width: 1200,
    height: 896,
    altFr: 'Entrepreneurs gabonais utilisant des modèles financiers et kits numériques',
    altEn: 'Gabonese entrepreneurs working with digital financial templates and business kits',
  },
  brandingDark: {
    src: '/images/branding/ludo-emblem-dark.webp',
    width: 257,
    height: 200,
    altFr: 'Emblème officiel LUDO_CONSULTING-TECHNOVA (version sombre)',
    altEn: 'Official LUDO_CONSULTING-TECHNOVA emblem (dark variant)',
  },
  brandingLight: {
    src: '/images/branding/ludo-emblem-light.webp',
    width: 257,
    height: 200,
    altFr: 'Emblème officiel LUDO_CONSULTING-TECHNOVA (version claire)',
    altEn: 'Official LUDO_CONSULTING-TECHNOVA emblem (light variant)',
  },
  testimonialBadge: {
    src: '/images/testimonials/testimonial-badge.svg',
    width: 400,
    height: 300,
    altFr: 'Badge vérification retour client LUDO_CONSULTING-TECHNOVA',
    altEn: 'LUDO_CONSULTING-TECHNOVA verified testimonial badge',
  },
  fallback: {
    src: '/images/general/fallback-media.svg',
    width: 800,
    height: 600,
    altFr: 'Visuel institutionnel LUDO_CONSULTING-TECHNOVA',
    altEn: 'LUDO_CONSULTING-TECHNOVA institutional visual',
  },
} as const satisfies Record<string, ImageAssetMeta>;

export const COURSE_IMAGES_BY_SLUG: Record<string, ImageAssetMeta> = {
  'vibe-coding-creation-applications-ia': {
    src: '/images/formations/formation-vibe-coding-ia.webp',
    width: 1200,
    height: 896,
    altFr: 'Formation Vibe Coding et création d’applications modernes assistées par l’IA',
    altEn: 'Vibe Coding and AI-assisted modern application engineering course',
  },
  'intelligence-artificielle-chatgpt': {
    src: '/images/formations/formation-ia-chatgpt-pro.webp',
    width: 1200,
    height: 896,
    altFr: 'Formation Intelligence Artificielle et maîtrise professionnelle de ChatGPT',
    altEn: 'Applied Artificial Intelligence and professional ChatGPT workflows course',
  },
  'canva-et-infographie': {
    src: '/images/formations/formation-canva-infographie.webp',
    width: 1200,
    height: 896,
    altFr: 'Formation Canva, design graphique et infographie professionnelle',
    altEn: 'Canva, graphic design and professional visual communication training',
  },
  'programmation-python': {
    src: '/images/formations/formation-programmation-python.webp',
    width: 1200,
    height: 896,
    altFr: 'Formation Programmation Python, automatisation et data',
    altEn: 'Python programming, automation and data workflows training',
  },
  'bureautique-professionnelle': {
    src: '/images/formations/formation-bureautique-pro.webp',
    width: 1200,
    height: 896,
    altFr: 'Formation Bureautique professionnelle Word, Excel et PowerPoint',
    altEn: 'Professional office productivity suite training (Word, Excel, PowerPoint)',
  },
  'developpement-web-et-mobile': {
    src: '/images/formations/formation-dev-web-mobile.webp',
    width: 1280,
    height: 714,
    altFr: 'Formation Développement web et mobile Full-Stack',
    altEn: 'Full-Stack web and mobile development training',
  },
  'automatisation-et-agents-ia': {
    src: '/images/formations/formation-automatisation-agents-ia.webp',
    width: 1200,
    height: 896,
    altFr: 'Formation Automatisation des processus et Agents IA pour entreprises',
    altEn: 'Business workflow automation and AI Agents training',
  },
};

const COURSE_IMAGES_BY_ID: Record<number, ImageAssetMeta> = {
  1: COURSE_IMAGES_BY_SLUG['vibe-coding-creation-applications-ia'],
  2: COURSE_IMAGES_BY_SLUG['intelligence-artificielle-chatgpt'],
  3: COURSE_IMAGES_BY_SLUG['canva-et-infographie'],
  4: COURSE_IMAGES_BY_SLUG['programmation-python'],
  5: COURSE_IMAGES_BY_SLUG['bureautique-professionnelle'],
  6: COURSE_IMAGES_BY_SLUG['developpement-web-et-mobile'],
  7: COURSE_IMAGES_BY_SLUG['automatisation-et-agents-ia'],
};

export const SERVICE_IMAGES_BY_SLUG: Record<string, ImageAssetMeta> = {
  'developpement-web-et-mobile': {
    src: '/images/services/service-dev-web-mobile.webp',
    width: 1280,
    height: 714,
    altFr: 'Service de développement d’applications web et mobiles sur mesure',
    altEn: 'Custom web and mobile software engineering service',
  },
  'creation-applications-ia': {
    src: '/images/services/service-applications-ia.webp',
    width: 1280,
    height: 714,
    altFr: 'Service de création d’applications intégrant l’intelligence artificielle',
    altEn: 'AI-powered business application development service',
  },
  'automatisation-integration-ia': {
    src: '/images/services/service-automatisation-ia.webp',
    width: 1200,
    height: 896,
    altFr: 'Service d’automatisation des tâches et intégration d’outils IA',
    altEn: 'Workflow automation and AI integration service',
  },
  'creation-sites-internet-professionnels': {
    src: '/images/services/service-sites-internet-pro.webp',
    width: 1200,
    height: 896,
    altFr: 'Service de création de sites internet professionnels et plateformes vitrines',
    altEn: 'Professional websites and corporate web platforms design service',
  },
  'assistance-maintenance-informatique': {
    src: '/images/services/service-assistance-maintenance-it.webp',
    width: 1280,
    height: 714,
    altFr: 'Service d’assistance et maintenance informatique à distance',
    altEn: 'Remote IT support and systems maintenance service',
  },
  'cybersecurite-administration-reseaux': {
    src: '/images/services/service-cybersecurite-reseaux.webp',
    width: 1280,
    height: 714,
    altFr: 'Service de cybersécurité et administration des réseaux d’entreprise',
    altEn: 'Cybersecurity and enterprise network administration service',
  },
  'infographie-logos-identite-visuelle': {
    src: '/images/services/service-infographie-identite-visuelle.webp',
    width: 1200,
    height: 896,
    altFr: 'Service d’infographie, création de logos et identité visuelle',
    altEn: 'Graphic design, brand identity and logo creation service',
  },
  'supports-professionnels-documents-numeriques': {
    src: '/images/services/service-supports-documents-pro.webp',
    width: 1200,
    height: 896,
    altFr: 'Service de création de supports professionnels et documents numériques',
    altEn: 'Executive presentations and digital documentation design service',
  },
};

const SERVICE_IMAGES_BY_ID: Record<number, ImageAssetMeta> = {
  1: SERVICE_IMAGES_BY_SLUG['developpement-web-et-mobile'],
  2: SERVICE_IMAGES_BY_SLUG['creation-applications-ia'],
  3: SERVICE_IMAGES_BY_SLUG['automatisation-integration-ia'],
  4: SERVICE_IMAGES_BY_SLUG['creation-sites-internet-professionnels'],
  5: SERVICE_IMAGES_BY_SLUG['assistance-maintenance-informatique'],
  6: SERVICE_IMAGES_BY_SLUG['cybersecurite-administration-reseaux'],
  7: SERVICE_IMAGES_BY_SLUG['infographie-logos-identite-visuelle'],
  8: SERVICE_IMAGES_BY_SLUG['supports-professionnels-documents-numeriques'],
};

export const PRODUCT_IMAGES_BY_SLUG: Record<string, ImageAssetMeta> = {
  'pack-modeles-cv-executifs': {
    src: '/images/products/produit-pack-cv-executifs.webp',
    width: 1200,
    height: 896,
    altFr: 'Pack de modèles de CV exécutifs et lettres de motivation professionnels',
    altEn: 'Executive CV and cover letter templates pack',
  },
  'guide-pratique-vibe-coding-ia': {
    src: '/images/products/produit-guide-vibe-coding-ia.webp',
    width: 1200,
    height: 896,
    altFr: 'Guide pratique du Vibe Coding et création d’applications avec l’IA',
    altEn: 'Practical Vibe Coding and AI application building guide',
  },
  'pack-50-prompts-professionnels': {
    src: '/images/products/produit-pack-50-prompts-pro.webp',
    width: 1200,
    height: 896,
    altFr: 'Pack de 50 prompts professionnels pour dirigeants, formateurs et PME',
    altEn: '50 professional AI prompt templates pack for business leaders and teams',
  },
  'tableau-suivi-tresorerie-pme-fcfa': {
    src: '/images/products/produit-tableau-tresorerie-pme.webp',
    width: 1200,
    height: 896,
    altFr: 'Tableau Excel automatisé de suivi de trésorerie PME en FCFA',
    altEn: 'Automated SME cashflow and treasury tracking spreadsheet in XAF',
  },
  'kit-modeles-word-entreprise': {
    src: '/images/products/produit-kit-modeles-word.webp',
    width: 1200,
    height: 896,
    altFr: 'Kit complet de modèles Word et documents d’entreprise',
    altEn: 'Corporate Word templates and administrative documents kit',
  },
  'kit-gestion-petites-entreprises': {
    src: '/images/products/produit-kit-gestion-pme.webp',
    width: 1280,
    height: 714,
    altFr: 'Kit tout-en-un de gestion opérationnelle pour petites entreprises',
    altEn: 'All-in-one small business operations management kit',
  },
};

const PRODUCT_IMAGES_BY_ID: Record<number, ImageAssetMeta> = {
  1: PRODUCT_IMAGES_BY_SLUG['pack-modeles-cv-executifs'],
  2: PRODUCT_IMAGES_BY_SLUG['guide-pratique-vibe-coding-ia'],
  3: PRODUCT_IMAGES_BY_SLUG['pack-50-prompts-professionnels'],
  4: PRODUCT_IMAGES_BY_SLUG['tableau-suivi-tresorerie-pme-fcfa'],
  5: PRODUCT_IMAGES_BY_SLUG['kit-modeles-word-entreprise'],
  6: PRODUCT_IMAGES_BY_SLUG['kit-gestion-petites-entreprises'],
};

function normalizeLookup(value: string | null | undefined): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function resolveCourseImage(
  course: Partial<Pick<Course, 'id' | 'slug' | 'category' | 'title' | 'titleEn'>> | null | undefined,
): ImageAssetMeta {
  if (!course) return SECTION_IMAGES.academyCohort;

  const slug = (course.slug || '').trim().toLowerCase();
  if (slug && COURSE_IMAGES_BY_SLUG[slug]) {
    return COURSE_IMAGES_BY_SLUG[slug];
  }
  if (typeof course.id === 'number' && COURSE_IMAGES_BY_ID[course.id]) {
    return COURSE_IMAGES_BY_ID[course.id];
  }

  const hay = normalizeLookup(`${slug} ${course.category || ''} ${course.title || ''} ${course.titleEn || ''}`);
  if (hay.includes('vibe')) return COURSE_IMAGES_BY_SLUG['vibe-coding-creation-applications-ia'];
  if (hay.includes('python')) return COURSE_IMAGES_BY_SLUG['programmation-python'];
  if (hay.includes('canva') || hay.includes('infograph') || hay.includes('design')) {
    return COURSE_IMAGES_BY_SLUG['canva-et-infographie'];
  }
  if (hay.includes('automatis') || hay.includes('agent')) {
    return COURSE_IMAGES_BY_SLUG['automatisation-et-agents-ia'];
  }
  if (hay.includes('chatgpt') || hay.includes('intelligence') || hay.includes('prompt')) {
    return COURSE_IMAGES_BY_SLUG['intelligence-artificielle-chatgpt'];
  }
  if (hay.includes('bureautique') || hay.includes('excel') || hay.includes('word')) {
    return COURSE_IMAGES_BY_SLUG['bureautique-professionnelle'];
  }
  if (hay.includes('web') || hay.includes('mobile') || hay.includes('developpement')) {
    return COURSE_IMAGES_BY_SLUG['developpement-web-et-mobile'];
  }

  return SECTION_IMAGES.academyCohort;
}

export function resolveServiceImage(
  service: Partial<Pick<ServiceItem, 'id' | 'slug' | 'category' | 'title' | 'titleEn'>> | null | undefined,
): ImageAssetMeta {
  if (!service) return SECTION_IMAGES.teamEngineers;

  const slug = (service.slug || '').trim().toLowerCase();
  if (slug && SERVICE_IMAGES_BY_SLUG[slug]) {
    return SERVICE_IMAGES_BY_SLUG[slug];
  }
  if (typeof service.id === 'number' && SERVICE_IMAGES_BY_ID[service.id]) {
    return SERVICE_IMAGES_BY_ID[service.id];
  }

  const hay = normalizeLookup(`${slug} ${service.category || ''} ${service.title || ''} ${service.titleEn || ''}`);
  if (hay.includes('cyber') || hay.includes('reseau') || hay.includes('securit')) {
    return SERVICE_IMAGES_BY_SLUG['cybersecurite-administration-reseaux'];
  }
  if (hay.includes('maintenance') || hay.includes('assistance')) {
    return SERVICE_IMAGES_BY_SLUG['assistance-maintenance-informatique'];
  }
  if (hay.includes('infograph') || hay.includes('logo') || hay.includes('identite')) {
    return SERVICE_IMAGES_BY_SLUG['infographie-logos-identite-visuelle'];
  }
  if (hay.includes('document') || hay.includes('support')) {
    return SERVICE_IMAGES_BY_SLUG['supports-professionnels-documents-numeriques'];
  }
  if (hay.includes('automatis')) {
    return SERVICE_IMAGES_BY_SLUG['automatisation-integration-ia'];
  }
  if (hay.includes('site')) {
    return SERVICE_IMAGES_BY_SLUG['creation-sites-internet-professionnels'];
  }
  if (hay.includes('intelligence') || hay.includes(' ia')) {
    return SERVICE_IMAGES_BY_SLUG['creation-applications-ia'];
  }
  if (hay.includes('web') || hay.includes('mobile')) {
    return SERVICE_IMAGES_BY_SLUG['developpement-web-et-mobile'];
  }

  return SECTION_IMAGES.teamEngineers;
}

export function resolveProductImage(
  product: Partial<Pick<Product, 'id' | 'slug' | 'category' | 'title' | 'titleEn'>> | null | undefined,
): ImageAssetMeta {
  if (!product) return SECTION_IMAGES.shopEntrepreneurs;

  const slug = (product.slug || '').trim().toLowerCase();
  if (slug && PRODUCT_IMAGES_BY_SLUG[slug]) {
    return PRODUCT_IMAGES_BY_SLUG[slug];
  }
  if (typeof product.id === 'number' && PRODUCT_IMAGES_BY_ID[product.id]) {
    return PRODUCT_IMAGES_BY_ID[product.id];
  }

  const hay = normalizeLookup(`${slug} ${product.category || ''} ${product.title || ''} ${product.titleEn || ''}`);
  if (hay.includes('cv') || hay.includes('resume')) {
    return PRODUCT_IMAGES_BY_SLUG['pack-modeles-cv-executifs'];
  }
  if (hay.includes('vibe') || hay.includes('guide')) {
    return PRODUCT_IMAGES_BY_SLUG['guide-pratique-vibe-coding-ia'];
  }
  if (hay.includes('prompt')) {
    return PRODUCT_IMAGES_BY_SLUG['pack-50-prompts-professionnels'];
  }
  if (hay.includes('tresorerie') || hay.includes('excel') || hay.includes('fcfa')) {
    return PRODUCT_IMAGES_BY_SLUG['tableau-suivi-tresorerie-pme-fcfa'];
  }
  if (hay.includes('word') || hay.includes('document')) {
    return PRODUCT_IMAGES_BY_SLUG['kit-modeles-word-entreprise'];
  }
  if (hay.includes('gestion') || hay.includes('pme') || hay.includes('entreprise')) {
    return PRODUCT_IMAGES_BY_SLUG['kit-gestion-petites-entreprises'];
  }
  if (hay.includes('canva')) {
    return COURSE_IMAGES_BY_SLUG['canva-et-infographie'];
  }

  return SECTION_IMAGES.shopEntrepreneurs;
}

export function pickAssetAlt(asset: ImageAssetMeta, lang: Lang, customTitle?: string | null): string {
  if (customTitle && customTitle.trim().length > 0) return customTitle;
  return lang === 'en' ? asset.altEn : asset.altFr;
}
