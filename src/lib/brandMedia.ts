/**
 * Official visual asset URLs for LUDO_CONSULTING - TECHOVA.
 * Stored as root-relative strings (copied into dist/src/assets during Vite build)
 * so this module never triggers raw binary imports under server/tsx runtimes.
 */
export const BRAND_MEDIA = {
  /**
   * Official executive portrait of the founder.
   * Intentionally left empty until the founder's reference photo is re-attached
   * so no synthetic unverified face is ever substituted.
   */
  founderPortrait: '',
  /** LUDO ACADEMY & TECH — Lead engineer mentoring two young Gabonese developers in Libreville */
  mentoringWorkshop: '/src/assets/images/ludo_mentoring_workshop_1796547671883.jpg',
  /** Alias preserved for institutional mentoring slot until founder reference photo is re-attached */
  founderMentoring: '/src/assets/images/ludo_mentoring_workshop_1796547671883.jpg',
  /** LUDO ACADEMY — diverse young Black Gabonese cohort & female trainer in Libreville */
  academyCohort: '/src/assets/images/ludo_academy_cohort_1796547661040.jpg',
  /** LUDO TECH & ESPACE ENTREPRISES — young Black Gabonese software engineers & AI consultant */
  techEngineers: '/src/assets/images/ludo_tech_engineers_1796547664038.jpg',
  /** LUDO LIVE CLASS — young Black Gabonese instructor hosting live videoconference class */
  liveClassSession: '/src/assets/images/ludo_live_class_session_1796547666719.jpg',
  /** LUDO SHOP — young Black Gabonese entrepreneurs using digital spreadsheets & design kits */
  shopEntrepreneurs: '/src/assets/images/ludo_shop_entrepreneurs_1796547670459.jpg',
} as const;
