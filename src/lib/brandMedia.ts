import { SECTION_IMAGES } from '../config/imageAssets';

/**
 * Official visual asset URLs for LUDO_CONSULTING-TECHNOVA.
 * Served directly from public/images/ via static CDN without backend dependencies.
 */
export const BRAND_MEDIA = {
  /**
   * Official executive portrait of the founder.
   * Intentionally left empty until the founder's reference photo is re-attached
   * so no synthetic unverified face is ever substituted.
   */
  founderPortrait: '',
  /** LUDO ACADEMY & TECH — Lead engineer mentoring young Gabonese developers in Libreville */
  mentoringWorkshop: SECTION_IMAGES.teamMentoring.src,
  /** Alias preserved for institutional mentoring slot until founder reference photo is re-attached */
  founderMentoring: SECTION_IMAGES.teamMentoring.src,
  /** LUDO ACADEMY — diverse young Black Gabonese cohort & trainer in Libreville */
  academyCohort: SECTION_IMAGES.academyCohort.src,
  /** LUDO TECH & ESPACE ENTREPRISES — young Black Gabonese software engineers & AI consultant */
  techEngineers: SECTION_IMAGES.hero.src,
  /** LUDO LIVE CLASS — young Black Gabonese instructor hosting live videoconference class */
  liveClassSession: SECTION_IMAGES.liveClass.src,
  /** LUDO SHOP — young Black Gabonese entrepreneurs using digital spreadsheets & design kits */
  shopEntrepreneurs: SECTION_IMAGES.shopEntrepreneurs.src,
  /** Branding emblems served directly from public/images/branding/ */
  emblemDark: SECTION_IMAGES.brandingDark.src,
  emblemLight: SECTION_IMAGES.brandingLight.src,
} as const;
