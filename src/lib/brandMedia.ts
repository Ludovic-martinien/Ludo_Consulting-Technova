/**
 * Official visual asset URLs for LUDO_CONSULTING - TECHOVA.
 * Stored as root-relative strings (copied into dist/src/assets during Vite build)
 * so this module never triggers raw binary imports under server/tsx runtimes.
 */
export const BRAND_MEDIA = {
  /** Official executive portrait of the founder (identity-preserved from uploaded reference photo) */
  founderPortrait: '/src/assets/images/founder_executive_portrait_1796504434336.jpg',
  /** Official institutional mentoring scene with the founder and two young Gabonese developers */
  founderMentoring: '/src/assets/images/founder_training_studio_1796504443336.jpg',
  /** LUDO ACADEMY — diverse young Black Gabonese cohort & female trainer in Libreville */
  academyCohort: '/src/assets/images/ludo_academy_cohort_1796504441447.jpg',
  /** LUDO TECH & ESPACE ENTREPRISES — young Black Gabonese software engineers & AI consultant */
  techEngineers: '/src/assets/images/ludo_tech_engineers_1796504445588.jpg',
  /** LUDO LIVE CLASS — young Black Gabonese instructor hosting live videoconference class */
  liveClassSession: '/src/assets/images/ludo_live_class_session_1796504449089.jpg',
  /** LUDO SHOP — young Black Gabonese entrepreneurs using digital spreadsheets & design kits */
  shopEntrepreneurs: '/src/assets/images/ludo_shop_entrepreneurs_1796504448553.jpg',
} as const;
