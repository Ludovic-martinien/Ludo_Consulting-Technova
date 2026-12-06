import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

export interface StoredAttachmentRef {
  fileId: number;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  uploadedAt: string;
}

export interface CourseModule {
  title: string;
  duration: string;
  topics: string[];
}

export interface PortfolioExample {
  title: string;
  clientType: string;
  summary: string;
  outcome: string;
}

export const profiles = pgTable(
  'profiles',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(), // Firebase Auth UID
    fullName: text('full_name').notNull().default(''),
    email: text('email').notNull(),
    phone: text('phone').default(''),
    avatarUrl: text('avatar_url').default(''),
    role: text('role').notNull().default('customer'), // admin | sales_manager | sales_agent | cashier | finance_manager | instructor | student | customer
    accountStatus: text('account_status').notNull().default('active'), // active | suspended | restricted
    lastLoginAt: timestamp('last_login_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_profiles_email').on(table.email),
    index('idx_profiles_role').on(table.role),
  ]
);

export const courses = pgTable(
  'courses',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    titleEn: text('title_en').notNull().default(''),
    slug: text('slug').notNull().unique(),
    category: text('category').notNull().default('Intelligence Artificielle'),
    description: text('description').notNull(),
    descriptionEn: text('description_en').notNull().default(''),
    objectives: jsonb('objectives').$type<string[]>().notNull().default([]),
    program: jsonb('program').$type<CourseModule[]>().notNull().default([]),
    level: text('level').notNull().default('Débutant à intermédiaire'),
    duration: text('duration').notNull().default('Durée configurable'),
    price: integer('price'), // XAF (FCFA); null = configurable par l'administration
    compareAtPrice: integer('compare_at_price'),
    promoPrice: integer('promo_price'),
    promoStartsAt: timestamp('promo_starts_at'),
    promoEndsAt: timestamp('promo_ends_at'),
    coverImage: text('cover_image').default(''),
    featured: boolean('featured').notNull().default(false),
    isDemo: boolean('is_demo').notNull().default(true),
    status: text('status').notNull().default('published'), // published | coming_soon | draft | archived
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_courses_status').on(table.status),
    index('idx_courses_featured').on(table.featured),
  ]
);

export const courseSessions = pgTable(
  'course_sessions',
  {
    id: serial('id').primaryKey(),
    courseId: integer('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    startDate: text('start_date'), // Configurable by admin; null = À définir
    endDate: text('end_date'), // Configurable by admin; null = À définir
    scheduleNote: text('schedule_note').default('Horaires à confirmer par l’administration'),
    capacity: integer('capacity').notNull().default(20),
    status: text('status').notNull().default('open'), // planned | open | full | completed | cancelled
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_course_sessions_course_id').on(table.courseId)]
);

export const lessons = pgTable(
  'lessons',
  {
    id: serial('id').primaryKey(),
    courseId: integer('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    content: text('content').notNull().default(''),
    videoUrl: text('video_url').default(''),
    durationMinutes: integer('duration_minutes').default(30),
    position: integer('position').notNull().default(1),
    isPreview: boolean('is_preview').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_lessons_course_position').on(table.courseId, table.position)]
);

export const resources = pgTable(
  'resources',
  {
    id: serial('id').primaryKey(),
    courseId: integer('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').default(''),
    filePath: text('file_path').notNull(),
    fileType: text('file_type').notNull().default('TXT'),
    visibility: text('visibility').notNull().default('enrolled'), // enrolled | public | admin
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_resources_course_id').on(table.courseId)]
);

export const enrollments = pgTable(
  'enrollments',
  {
    id: serial('id').primaryKey(),
    enrollmentNumber: text('enrollment_number').notNull().unique(),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    courseId: integer('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    sessionId: integer('session_id').references(() => courseSessions.id, {
      onDelete: 'set null',
    }),
    paymentStatus: text('payment_status').notNull().default('pending'), // pending | processing | paid | failed | cancelled | refunded
    enrollmentStatus: text('enrollment_status').notNull().default('pending'), // pending | active | completed | cancelled
    progress: integer('progress').notNull().default(0),
    completedLessonIds: jsonb('completed_lesson_ids').$type<number[]>().notNull().default([]),
    amountDue: integer('amount_due').notNull().default(0),
    baseAmount: integer('base_amount').notNull().default(0),
    serviceFeeAmount: integer('service_fee_amount').notNull().default(0),
    feeRateBps: integer('fee_rate_bps').notNull().default(0),
    customerId: integer('customer_id').references((): AnyPgColumn => customers.id, {
      onDelete: 'set null',
    }),
    channel: text('channel').notNull().default('web'), // web | whatsapp | phone | physical | social | email | agent
    discountAmount: integer('discount_amount').notNull().default(0),
    couponCode: text('coupon_code').default(''),
    paidAmount: integer('paid_amount').notNull().default(0),
    balanceDue: integer('balance_due').notNull().default(0),
    attachments: jsonb('attachments').$type<StoredAttachmentRef[]>().notNull().default([]),
    assignedAgentId: integer('assigned_agent_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_enrollments_user_id').on(table.userId),
    index('idx_enrollments_customer_id').on(table.customerId),
    index('idx_enrollments_course_id').on(table.courseId),
    index('idx_enrollments_session_id').on(table.sessionId),
  ]
);

export const services = pgTable(
  'services',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    titleEn: text('title_en').notNull().default(''),
    slug: text('slug').notNull().unique(),
    category: text('category').notNull(),
    shortPresentation: text('short_presentation').notNull(),
    shortPresentationEn: text('short_presentation_en').notNull().default(''),
    description: text('description').notNull(),
    descriptionEn: text('description_en').notNull().default(''),
    benefits: jsonb('benefits').$type<string[]>().notNull().default([]),
    portfolioExamples: jsonb('portfolio_examples').$type<PortfolioExample[]>().notNull().default([]),
    basePrice: integer('base_price'), // Optional indicative/fixed price in XAF for POS & bundles
    compareAtPrice: integer('compare_at_price'),
    promoPrice: integer('promo_price'),
    promoStartsAt: timestamp('promo_starts_at'),
    promoEndsAt: timestamp('promo_ends_at'),
    imageUrl: text('image_url').default(''),
    position: integer('position').notNull().default(1),
    isActive: boolean('is_active').notNull().default(true),
    isDemo: boolean('is_demo').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_services_position').on(table.position)]
);

export const serviceRequests = pgTable(
  'service_requests',
  {
    id: serial('id').primaryKey(),
    referenceCode: text('reference_code').notNull().unique(),
    userId: integer('user_id').references(() => profiles.id, { onDelete: 'set null' }),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    company: text('company').default(''),
    serviceType: text('service_type').notNull(),
    description: text('description').notNull(),
    estimatedBudget: text('estimated_budget').default(''),
    requestedDeadline: text('requested_deadline').notNull(),
    requestStatus: text('request_status').notNull().default('new'), // new | reviewing | quoted | accepted | completed | declined
    adminNotes: text('admin_notes').default(''),
    customerId: integer('customer_id').references((): AnyPgColumn => customers.id, {
      onDelete: 'set null',
    }),
    channel: text('channel').notNull().default('web'),
    assignedAgentId: integer('assigned_agent_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    convertedOrderId: integer('converted_order_id').references((): AnyPgColumn => orders.id, {
      onDelete: 'set null',
    }),
    attachments: jsonb('attachments').$type<StoredAttachmentRef[]>().notNull().default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_service_requests_user_id').on(table.userId),
    index('idx_service_requests_customer_id').on(table.customerId),
    index('idx_service_requests_status').on(table.requestStatus),
  ]
);

export const products = pgTable(
  'products',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    titleEn: text('title_en').notNull().default(''),
    slug: text('slug').notNull().unique(),
    description: text('description').notNull(),
    descriptionEn: text('description_en').notNull().default(''),
    category: text('category').notNull(),
    price: integer('price').notNull().default(0), // XAF (FCFA)
    compareAtPrice: integer('compare_at_price'),
    promoPrice: integer('promo_price'),
    promoStartsAt: timestamp('promo_starts_at'),
    promoEndsAt: timestamp('promo_ends_at'),
    currency: text('currency').notNull().default('XAF'),
    imageUrl: text('image_url').default(''),
    previewSummary: text('preview_summary').default(''),
    fileFormat: text('file_format').notNull().default('PDF / DOCX'),
    storagePath: text('storage_path').notNull(), // filename inside private_storage/
    featured: boolean('featured').notNull().default(false),
    isDemo: boolean('is_demo').notNull().default(true),
    status: text('status').notNull().default('published'), // published | draft | archived
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_products_category').on(table.category),
    index('idx_products_status').on(table.status),
  ]
);

export const orders = pgTable(
  'orders',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => profiles.id, { onDelete: 'set null' }),
    customerId: integer('customer_id').references((): AnyPgColumn => customers.id, {
      onDelete: 'set null',
    }),
    orderNumber: text('order_number').notNull().unique(),
    channel: text('channel').notNull().default('web'), // web | whatsapp | phone | physical | social | email | agent
    fulfillmentStatus: text('fulfillment_status').notNull().default('new'), // new | in_progress | completed | cancelled
    totalAmount: integer('total_amount').notNull(),
    baseAmount: integer('base_amount').notNull().default(0),
    discountAmount: integer('discount_amount').notNull().default(0),
    taxAmount: integer('tax_amount').notNull().default(0),
    serviceFeeAmount: integer('service_fee_amount').notNull().default(0),
    feeRateBps: integer('fee_rate_bps').notNull().default(0),
    paidAmount: integer('paid_amount').notNull().default(0), // Sum of CONFIRMED (paid) payments ONLY
    balanceDue: integer('balance_due').notNull().default(0),
    couponId: integer('coupon_id').references((): AnyPgColumn => coupons.id, {
      onDelete: 'set null',
    }),
    couponCode: text('coupon_code').default(''),
    loyaltyPointsUsed: integer('loyalty_points_used').notNull().default(0),
    loyaltyDiscountAmount: integer('loyalty_discount_amount').notNull().default(0),
    assignedAgentId: integer('assigned_agent_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    isPosSale: boolean('is_pos_sale').notNull().default(false),
    attachments: jsonb('attachments').$type<StoredAttachmentRef[]>().notNull().default([]),
    currency: text('currency').notNull().default('XAF'),
    orderStatus: text('order_status').notNull().default('pending'), // draft | pending | processing | partially_paid | paid | in_progress | completed | failed | cancelled | refunded
    notes: text('notes').default(''),
    closedAt: timestamp('closed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_orders_user_id').on(table.userId),
    index('idx_orders_customer_id').on(table.customerId),
    index('idx_orders_status').on(table.orderStatus),
    index('idx_orders_channel').on(table.channel),
  ]
);

export const orderItems = pgTable(
  'order_items',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    itemType: text('item_type').notNull().default('product'), // product | course | service | bundle
    productId: integer('product_id').references(() => products.id, { onDelete: 'restrict' }),
    courseId: integer('course_id').references(() => courses.id, { onDelete: 'set null' }),
    serviceId: integer('service_id').references(() => services.id, { onDelete: 'set null' }),
    bundleId: integer('bundle_id').references((): AnyPgColumn => bundles.id, {
      onDelete: 'set null',
    }),
    itemTitle: text('item_title').default(''),
    quantity: integer('quantity').notNull().default(1),
    unitPrice: integer('unit_price').notNull(),
    subtotal: integer('subtotal').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_order_items_order_id').on(table.orderId),
    index('idx_order_items_product_id').on(table.productId),
    index('idx_order_items_type').on(table.itemType),
  ]
);

export const paymentBeneficiaries = pgTable(
  'payment_beneficiaries',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    methodType: text('method_type').notNull().default('mobile_money'), // mobile_money | bank_transfer | bank_card | other
    operatorName: text('operator_name').notNull().default('Opérateur à vérifier'),
    operatorVerified: boolean('operator_verified').notNull().default(false),
    accountKind: text('account_kind').notNull().default('personal_provisional'), // personal_provisional | merchant_official
    beneficiaryName: text('beneficiary_name').notNull().default('LUDO_CONSULTING (Titulaire à confirmer)'),
    receptionNumber: text('reception_number').notNull().default(''),
    bankName: text('bank_name').default(''),
    accountNumber: text('account_number').default(''),
    iban: text('iban').default(''),
    swiftBic: text('swift_bic').default(''),
    branchName: text('branch_name').default(''),
    isActive: boolean('is_active').notNull().default(true),
    instructions: text('instructions').notNull().default(''),
    apiProviderSlug: text('api_provider_slug').default(''),
    apiIntegrationStatus: text('api_integration_status').notNull().default('manual'), // manual | sandbox | live
    lastVerifiedAt: timestamp('last_verified_at'),
    lastVerifiedBy: integer('last_verified_by').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_payment_beneficiaries_method').on(table.methodType),
    index('idx_payment_beneficiaries_active').on(table.isActive),
  ]
);

export const beneficiaryHistory = pgTable(
  'beneficiary_history',
  {
    id: serial('id').primaryKey(),
    beneficiaryId: integer('beneficiary_id')
      .notNull()
      .references(() => paymentBeneficiaries.id, { onDelete: 'cascade' }),
    changedBy: integer('changed_by').references(() => profiles.id, { onDelete: 'set null' }),
    changedByEmail: text('changed_by_email').notNull().default('system'),
    action: text('action').notNull(), // created | updated | verified | migrated_to_merchant | toggled
    previousSnapshot: jsonb('previous_snapshot').$type<Record<string, unknown> | null>(),
    newSnapshot: jsonb('new_snapshot').$type<Record<string, unknown> | null>(),
    note: text('note').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_beneficiary_history_bid').on(table.beneficiaryId)]
);

export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => profiles.id, { onDelete: 'set null' }),
    customerId: integer('customer_id').references((): AnyPgColumn => customers.id, {
      onDelete: 'set null',
    }),
    orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
    enrollmentId: integer('enrollment_id').references(() => enrollments.id, {
      onDelete: 'set null',
    }),
    beneficiaryId: integer('beneficiary_id').references(() => paymentBeneficiaries.id, {
      onDelete: 'set null',
    }),
    beneficiaryLabel: text('beneficiary_label').default(''),
    provider: text('provider').notNull().default('manual'), // manual | saspay | aggregator_pending | airtel_api | moov_api
    providerEnvironment: text('provider_environment').notNull().default('manual'), // manual | sandbox | live
    providerReference: text('provider_reference').default(''),
    providerCheckoutId: text('provider_checkout_id').default(''),
    providerCheckoutUrl: text('provider_checkout_url').default(''),
    providerStatusRaw: text('provider_status_raw').default(''),
    idempotencyKey: text('idempotency_key'),
    transactionReference: text('transaction_reference').notNull().unique(),
    clientProofReference: text('client_proof_reference').default(''),
    clientProofNote: text('client_proof_note').default(''),
    proofFileUrl: text('proof_file_url').default(''),
    proofFileId: integer('proof_file_id').references((): AnyPgColumn => storedFiles.id, {
      onDelete: 'set null',
    }),
    proofHash: text('proof_hash').default(''),
    proofOriginalName: text('proof_original_name').default(''),
    proofMimeType: text('proof_mime_type').default(''),
    proofSizeBytes: integer('proof_size_bytes'),
    proofSubmittedAt: timestamp('proof_submitted_at'),
    paymentKind: text('payment_kind').notNull().default('full'), // full | partial | balance
    baseAmount: integer('base_amount').notNull().default(0),
    feeRateBps: integer('fee_rate_bps').notNull().default(0), // 500 = 5.0%, 1000 = 10.0%
    serviceFeeAmount: integer('service_fee_amount').notNull().default(0),
    amount: integer('amount').notNull(), // total = baseAmount + serviceFeeAmount
    currency: text('currency').notNull().default('XAF'),
    paymentMethod: text('payment_method').notNull().default('airtel_money'), // airtel_money | moov_money | bank_card | bank_transfer | saspay | cash | other
    paymentStatus: text('payment_status').notNull().default('pending'), // pending | initiated | processing | paid | failed | expired | cancelled | refunded
    normalizedStatus: text('normalized_status').notNull().default('PENDING'), // PENDING | PROCESSING | SUCCESS | FAILED | CANCELLED | EXPIRED | REFUNDED
    reconciliationStatus: text('reconciliation_status').notNull().default('unreconciled'), // unreconciled | matched | discrepancy
    verifiedByBankCheck: boolean('verified_by_bank_check').notNull().default(false),
    refundRequested: boolean('refund_requested').notNull().default(false),
    reviewedBy: integer('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    recordedByAgentId: integer('recorded_by_agent_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    adminNote: text('admin_note').default(''),
    initiatedAt: timestamp('initiated_at'),
    verifiedAt: timestamp('verified_at'),
    expiresAt: timestamp('expires_at'),
    paidAt: timestamp('paid_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_payments_user_id').on(table.userId),
    index('idx_payments_customer_id').on(table.customerId),
    index('idx_payments_order_id').on(table.orderId),
    index('idx_payments_enrollment_id').on(table.enrollmentId),
    index('idx_payments_status').on(table.paymentStatus),
    index('idx_payments_provider_ref').on(table.providerReference),
    index('idx_payments_provider_checkout').on(table.providerCheckoutId),
    uniqueIndex('uq_payments_idempotency_key').on(table.idempotencyKey),
  ]
);

export const contactMessages = pgTable(
  'contact_messages',
  {
    id: serial('id').primaryKey(),
    customerId: integer('customer_id').references((): AnyPgColumn => customers.id, {
      onDelete: 'set null',
    }),
    channel: text('channel').notNull().default('web'),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').default(''),
    subject: text('subject').notNull(),
    message: text('message').notNull(),
    attachments: jsonb('attachments').$type<StoredAttachmentRef[]>().notNull().default([]),
    status: text('status').notNull().default('unread'), // unread | read | replied | archived
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_contact_messages_status').on(table.status),
    index('idx_contact_messages_customer_id').on(table.customerId),
  ]
);

export const testimonials = pgTable('testimonials', {
  id: serial('id').primaryKey(),
  authorName: text('author_name').notNull(),
  authorRole: text('author_role').notNull(),
  organization: text('organization').notNull().default(''),
  quoteFr: text('quote_fr').notNull(),
  quoteEn: text('quote_en').notNull().default(''),
  context: text('context').notNull().default('Ludo Academy'),
  isVisible: boolean('is_visible').notNull().default(true),
  isDemo: boolean('is_demo').notNull().default(true),
  position: integer('position').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    message: text('message').notNull(),
    kind: text('kind').notNull().default('system'), // enrollment | order | payment | system
    actionUrl: text('action_url').default(''),
    actionLabel: text('action_label').default(''),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_notifications_user_id').on(table.userId)]
);

export const siteSettings = pgTable('site_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  brandName: text('brand_name').notNull().default('Ludo_Consulting_Technolova'),
  sloganFr: text('slogan_fr').notNull().default('Innover - Développer - Réussir'),
  sloganEn: text('slogan_en').notNull().default('Innovate - Develop - Succeed'),
  logoUrl: text('logo_url').default(''),
  heroTitleFr: text('hero_title_fr')
    .notNull()
    .default('Maîtrisez le numérique et bâtissez vos solutions avec l’IA'),
  heroTitleEn: text('hero_title_en')
    .notNull()
    .default('Master digital skills and build real solutions with AI'),
  heroSubtitleFr: text('hero_subtitle_fr')
    .notNull()
    .default(
      'Formation pratique en Vibe Coding et intelligence artificielle, ingénierie logicielle sur mesure et ressources numériques professionnelles pour le Gabon, l’Afrique francophone et sa diaspora.'
    ),
  heroSubtitleEn: text('hero_subtitle_en')
    .notNull()
    .default(
      'Hands-on Vibe Coding and AI training, custom web and mobile software engineering, and downloadable digital business kits tailored for Gabon, Francophone Africa, and the diaspora.'
    ),
  contactEmail: text('contact_email').default('ludo.consulting3@gmail.com'),
  contactPhone: text('contact_phone').default('+241 06 65 42 35'),
  whatsappNumber: text('whatsapp_number').default('24106654235'),
  address: text('address').default('Libreville, Gabon'),
  cityCountry: text('city_country').default('Libreville, Gabon'),
  linkedinUrl: text('linkedin_url').default(''),
  facebookUrl: text('facebook_url').default(''),
  instagramUrl: text('instagram_url').default(''),
  xUrl: text('x_url').default(''),
  youtubeUrl: text('youtube_url').default(''),
  airtelMoneyInstructions: text('airtel_money_instructions').default(
    'Mode paiement manuel : les coordonnées marchand Airtel Money seront renseignées depuis les paramètres administrateur. Indiquez votre référence unique lors du transfert.'
  ),
  moovMoneyInstructions: text('moov_money_instructions').default(
    'Mode paiement manuel : les coordonnées marchand Moov Money seront renseignées depuis les paramètres administrateur. Indiquez votre référence unique lors du transfert.'
  ),
  bankTransferInstructions: text('bank_transfer_instructions').default(
    'Virement bancaire / carte via agrégateur en attente de contractualisation. Utilisez le paiement manuel et transmettez votre référence de transaction pour validation.'
  ),
  manualPaymentNoticeFr: text('manual_payment_notice_fr').default(
    'Mode paiement manuel actif : aucune commande ni inscription n’est validée automatiquement. Après votre transfert, saisissez la référence de transaction dans votre espace client pour vérification par notre équipe.'
  ),
  manualPaymentNoticeEn: text('manual_payment_notice_en').default(
    'Manual payment mode active: no order or enrollment is confirmed automatically. After completing your transfer, submit your transaction reference in your client area for administrator verification.'
  ),
  whatsappNotificationsEnabled: boolean('whatsapp_notifications_enabled').notNull().default(false),
  emailNotificationsEnabled: boolean('email_notifications_enabled').notNull().default(false),
  adminAlertWhatsapp: text('admin_alert_whatsapp').default(''),
  adminAlertEmail: text('admin_alert_email').default(''),
  invoicePrefix: text('invoice_prefix').notNull().default('LUDO-FAC'),
  receiptPrefix: text('receipt_prefix').notNull().default('LUDO-REC'),
  taxRateBps: integer('tax_rate_bps').notNull().default(0),
  saspayDisplayEnabled: boolean('saspay_display_enabled').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const feeRules = pgTable(
  'fee_rules',
  {
    id: serial('id').primaryKey(),
    scopeType: text('scope_type').notNull(), // global | course | product | payment_method
    scopeTargetId: integer('scope_target_id'),
    scopeTargetKey: text('scope_target_key'),
    label: text('label').notNull(),
    rateBps: integer('rate_bps').notNull().default(500), // Strictly 500..1000 (5.0%..10.0%) when active
    isActive: boolean('is_active').notNull().default(true),
    updatedBy: integer('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_fee_rules_scope').on(table.scopeType, table.scopeTargetId)]
);

export const feeHistory = pgTable(
  'fee_history',
  {
    id: serial('id').primaryKey(),
    feeRuleId: integer('fee_rule_id').references(() => feeRules.id, { onDelete: 'set null' }),
    scopeLabel: text('scope_label').notNull(),
    previousRateBps: integer('previous_rate_bps'),
    newRateBps: integer('new_rate_bps').notNull(),
    previousActive: boolean('previous_active'),
    newActive: boolean('new_active').notNull(),
    changedBy: integer('changed_by').references(() => profiles.id, { onDelete: 'set null' }),
    changedByEmail: text('changed_by_email').notNull().default('system'),
    reason: text('reason').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_fee_history_rule_id').on(table.feeRuleId)]
);

export const fraudAlerts = pgTable(
  'fraud_alerts',
  {
    id: serial('id').primaryKey(),
    paymentId: integer('payment_id').references(() => payments.id, { onDelete: 'set null' }),
    orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
    enrollmentId: integer('enrollment_id').references(() => enrollments.id, {
      onDelete: 'set null',
    }),
    userId: integer('user_id').references(() => profiles.id, { onDelete: 'set null' }),
    alertType: text('alert_type').notNull(), // duplicate_proof | duplicate_reference | amount_mismatch | invalid_beneficiary | suspicious_receipt | order_anomaly | repeated_attempts | unusual_modification
    severity: text('severity').notNull().default('medium'), // low | medium | high | critical
    title: text('title').notNull(),
    details: text('details').notNull(),
    evidence: jsonb('evidence').$type<Record<string, unknown>>().notNull().default({}),
    status: text('status').notNull().default('open'), // open | investigating | resolved | dismissed
    resolvedBy: integer('resolved_by').references(() => profiles.id, { onDelete: 'set null' }),
    resolutionNote: text('resolution_note').default(''),
    resolvedAt: timestamp('resolved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_fraud_alerts_status').on(table.status),
    index('idx_fraud_alerts_severity').on(table.severity),
    index('idx_fraud_alerts_payment').on(table.paymentId),
  ]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorId: integer('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email').notNull().default('system'),
    actorRole: text('actor_role').notNull().default('system'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').default(''),
    summary: text('summary').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    ipAddress: text('ip_address').default(''),
    userAgent: text('user_agent').default(''),
    severity: text('severity').notNull().default('info'), // info | warning | critical
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_audit_logs_created').on(table.createdAt),
    index('idx_audit_logs_action').on(table.action),
    index('idx_audit_logs_entity').on(table.entityType),
  ]
);

// =========================================================================
// LUDO AI MANAGER — Multi-Agent System, Missions, Approvals & Governance
// =========================================================================

export const aiSystemSettings = pgTable('ai_system_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique().default('main'),
  globalEnabled: boolean('global_enabled').notNull().default(true),
  backgroundWorkerEnabled: boolean('background_worker_enabled').notNull().default(true),
  workerIntervalSeconds: integer('worker_interval_seconds').notNull().default(60),
  defaultProvider: text('default_provider').notNull().default('gemini'), // gemini | openai | anthropic
  defaultModel: text('default_model').notNull().default('gemini-4-hydrogen'),
  defaultThinkingLevel: text('default_thinking_level').notNull().default('LOW'), // LOW | MEDIUM | HIGH
  globalDailyTokenLimit: integer('global_daily_token_limit').notNull().default(500000),
  globalDailyMissionLimit: integer('global_daily_mission_limit').notNull().default(120),
  maxRequestsPerMinute: integer('max_requests_per_minute').notNull().default(20),
  usdToXafRate: integer('usd_to_xaf_rate').notNull().default(610),
  inputTokenPricePerMillionUsd: text('input_token_price_per_million_usd').notNull().default('0.15'),
  outputTokenPricePerMillionUsd: text('output_token_price_per_million_usd').notNull().default('0.60'),
  notifyOnApproval: boolean('notify_on_approval').notNull().default(true),
  notifyOnCriticalAnomaly: boolean('notify_on_critical_anomaly').notNull().default(true),
  notifyOnAgentError: boolean('notify_on_agent_error').notNull().default(true),
  notifyOnReport: boolean('notify_on_report').notNull().default(true),
  dedupeWindowMinutes: integer('dedupe_window_minutes').notNull().default(120),
  updatedBy: integer('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const aiAgents = pgTable(
  'ai_agents',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(), // admin | client | academy | business | guardian
    name: text('name').notNull(),
    roleTitle: text('role_title').notNull(),
    description: text('description').notNull(),
    missionStatement: text('mission_statement').notNull(),
    responsibilities: jsonb('responsibilities').$type<string[]>().notNull().default([]),
    avatarIcon: text('avatar_icon').notNull().default('bot'),
    accentColor: text('accent_color').notNull().default('#2563EB'),
    status: text('status').notNull().default('active'), // active | paused | disabled
    autonomyLevel: integer('autonomy_level').notNull().default(1), // 1 = Assistance | 2 = Supervisée | 3 = Autonomie contrôlée
    provider: text('provider').notNull().default('gemini'),
    model: text('model').notNull().default('gemini-4-hydrogen'),
    thinkingLevel: text('thinking_level').notNull().default('LOW'),
    maxDailyMissions: integer('max_daily_missions').notNull().default(40),
    maxDailyTokens: integer('max_daily_tokens').notNull().default(150000),
    maxStepsPerMission: integer('max_steps_per_mission').notNull().default(4),
    systemPromptExtra: text('system_prompt_extra').notNull().default(''),
    config: jsonb('config').$type<Record<string, unknown>>().notNull().default({}),
    lastRunAt: timestamp('last_run_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_ai_agents_code').on(table.code),
    index('idx_ai_agents_status').on(table.status),
  ]
);

export const aiAgentPermissions = pgTable(
  'ai_agent_permissions',
  {
    id: serial('id').primaryKey(),
    agentId: integer('agent_id')
      .notNull()
      .references(() => aiAgents.id, { onDelete: 'cascade' }),
    permissionKey: text('permission_key').notNull(),
    label: text('label').notNull(),
    description: text('description').notNull().default(''),
    category: text('category').notNull().default('read'), // read | draft | write | notify | report | sensitive
    isAllowed: boolean('is_allowed').notNull().default(true),
    requiresApproval: boolean('requires_approval').notNull().default(false),
    minAutonomyLevel: integer('min_autonomy_level').notNull().default(1),
    isHardLocked: boolean('is_hard_locked').notNull().default(false), // true for forbidden irreversible/financial ops
    updatedBy: integer('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_ai_agent_perms_agent').on(table.agentId),
    index('idx_ai_agent_perms_key').on(table.permissionKey),
  ]
);

export const aiMissions = pgTable(
  'ai_missions',
  {
    id: serial('id').primaryKey(),
    referenceCode: text('reference_code').notNull().unique(),
    idempotencyKey: text('idempotency_key').unique(),
    agentId: integer('agent_id')
      .notNull()
      .references(() => aiAgents.id, { onDelete: 'cascade' }),
    requestedBy: integer('requested_by').references(() => profiles.id, { onDelete: 'set null' }),
    triggerType: text('trigger_type').notNull().default('manual'), // manual | event | schedule | visitor | learner
    triggerEvent: text('trigger_event').default(''),
    title: text('title').notNull(),
    description: text('description').notNull(),
    priority: text('priority').notNull().default('normal'), // low | normal | high | urgent
    status: text('status').notNull().default('pending'), // pending | running | completed | failed | awaiting_approval | cancelled
    autonomySnapshot: integer('autonomy_snapshot').notNull().default(1),
    inputPayload: jsonb('input_payload').$type<Record<string, unknown>>().notNull().default({}),
    resultSummary: text('result_summary').default(''),
    resultMarkdown: text('result_markdown').default(''),
    resultData: jsonb('result_data').$type<Record<string, unknown>>().notNull().default({}),
    proposedAction: jsonb('proposed_action').$type<Record<string, unknown> | null>().default(null),
    errorMessage: text('error_message').default(''),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(2),
    durationMs: integer('duration_ms'),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    totalTokens: integer('total_tokens').notNull().default(0),
    estimatedCostUsdMicros: integer('estimated_cost_usd_micros').notNull().default(0),
    startedAt: timestamp('started_at'),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_ai_missions_agent').on(table.agentId),
    index('idx_ai_missions_status').on(table.status),
    index('idx_ai_missions_priority').on(table.priority),
    index('idx_ai_missions_created').on(table.createdAt),
    index('idx_ai_missions_requested_by').on(table.requestedBy),
  ]
);

export const aiMissionLogs = pgTable(
  'ai_mission_logs',
  {
    id: serial('id').primaryKey(),
    missionId: integer('mission_id')
      .notNull()
      .references(() => aiMissions.id, { onDelete: 'cascade' }),
    agentId: integer('agent_id')
      .notNull()
      .references(() => aiAgents.id, { onDelete: 'cascade' }),
    level: text('level').notNull().default('info'), // info | warn | error | tool
    stepNumber: integer('step_number').notNull().default(1),
    toolName: text('tool_name').default(''),
    message: text('message').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_ai_mission_logs_mission').on(table.missionId),
    index('idx_ai_mission_logs_created').on(table.createdAt),
  ]
);

export const aiApprovals = pgTable(
  'ai_approvals',
  {
    id: serial('id').primaryKey(),
    referenceCode: text('reference_code').notNull().unique(),
    missionId: integer('mission_id')
      .notNull()
      .references(() => aiMissions.id, { onDelete: 'cascade' }),
    agentId: integer('agent_id')
      .notNull()
      .references(() => aiAgents.id, { onDelete: 'cascade' }),
    actionType: text('action_type').notNull(), // update_quote_status | update_message_status | save_memory | create_quote_draft | send_client_reply_draft | create_admin_memo | guardian_alert_escalation
    title: text('title').notNull(),
    contextSummary: text('context_summary').notNull(),
    proposedActionSummary: text('proposed_action_summary').notNull(),
    affectedEntityType: text('affected_entity_type').default(''),
    affectedEntityId: text('affected_entity_id').default(''),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    editedPayload: jsonb('edited_payload').$type<Record<string, unknown> | null>().default(null),
    possibleConsequences: text('possible_consequences').notNull().default(''),
    expectedOutcome: text('expected_outcome').notNull().default(''),
    status: text('status').notNull().default('pending'), // pending | approved | rejected | clarification_requested | executed
    adminNote: text('admin_note').default(''),
    clarificationQuestion: text('clarification_question').default(''),
    reviewedBy: integer('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at'),
    executedAt: timestamp('executed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_ai_approvals_status').on(table.status),
    index('idx_ai_approvals_mission').on(table.missionId),
    index('idx_ai_approvals_agent').on(table.agentId),
    index('idx_ai_approvals_created').on(table.createdAt),
  ]
);

export const aiConversations = pgTable(
  'ai_conversations',
  {
    id: serial('id').primaryKey(),
    referenceCode: text('reference_code').notNull().unique(),
    agentId: integer('agent_id')
      .notNull()
      .references(() => aiAgents.id, { onDelete: 'cascade' }),
    userId: integer('user_id').references(() => profiles.id, { onDelete: 'cascade' }),
    sessionKey: text('session_key').default(''),
    channel: text('channel').notNull().default('admin'), // admin | public_client | learner_academy | business
    title: text('title').notNull().default('Nouvelle conversation'),
    contextEntityType: text('context_entity_type').default(''),
    contextEntityId: text('context_entity_id').default(''),
    status: text('status').notNull().default('active'), // active | archived
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_ai_conversations_user').on(table.userId),
    index('idx_ai_conversations_session').on(table.sessionKey),
    index('idx_ai_conversations_agent').on(table.agentId),
    index('idx_ai_conversations_channel').on(table.channel),
  ]
);

export const aiMessages = pgTable(
  'ai_messages',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .notNull()
      .references(() => aiConversations.id, { onDelete: 'cascade' }),
    role: text('role').notNull(), // user | assistant | system
    content: text('content').notNull(),
    toolCalls: jsonb('tool_calls').$type<Array<Record<string, unknown>>>().notNull().default([]),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    totalTokens: integer('total_tokens').notNull().default(0),
    estimatedCostUsdMicros: integer('estimated_cost_usd_micros').notNull().default(0),
    modelUsed: text('model_used').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_ai_messages_conv').on(table.conversationId),
    index('idx_ai_messages_created').on(table.createdAt),
  ]
);

export const aiNotifications = pgTable(
  'ai_notifications',
  {
    id: serial('id').primaryKey(),
    dedupeKey: text('dedupe_key').default(''),
    agentId: integer('agent_id').references(() => aiAgents.id, { onDelete: 'set null' }),
    missionId: integer('mission_id').references(() => aiMissions.id, { onDelete: 'set null' }),
    approvalId: integer('approval_id').references(() => aiApprovals.id, { onDelete: 'set null' }),
    severity: text('severity').notNull().default('info'), // info | attention | important | critical
    category: text('category').notNull().default('system'), // approval | lead | payment | anomaly | error | report | system
    title: text('title').notNull(),
    message: text('message').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    isRead: boolean('is_read').notNull().default(false),
    readAt: timestamp('read_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_ai_notifs_read').on(table.isRead),
    index('idx_ai_notifs_severity').on(table.severity),
    index('idx_ai_notifs_dedupe').on(table.dedupeKey),
    index('idx_ai_notifs_created').on(table.createdAt),
  ]
);

export const aiUsage = pgTable(
  'ai_usage',
  {
    id: serial('id').primaryKey(),
    agentId: integer('agent_id').references(() => aiAgents.id, { onDelete: 'set null' }),
    missionId: integer('mission_id').references(() => aiMissions.id, { onDelete: 'set null' }),
    conversationId: integer('conversation_id').references(() => aiConversations.id, {
      onDelete: 'set null',
    }),
    provider: text('provider').notNull().default('gemini'),
    model: text('model').notNull().default('gemini-4-hydrogen'),
    operationType: text('operation_type').notNull().default('mission'), // mission | routing | chat | report | event | guardian
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    thoughtsTokens: integer('thoughts_tokens').notNull().default(0),
    totalTokens: integer('total_tokens').notNull().default(0),
    estimatedCostUsdMicros: integer('estimated_cost_usd_micros').notNull().default(0),
    estimatedCostXaf: integer('estimated_cost_xaf').notNull().default(0),
    latencyMs: integer('latency_ms').notNull().default(0),
    success: boolean('success').notNull().default(true),
    errorCode: text('error_code').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_ai_usage_agent').on(table.agentId),
    index('idx_ai_usage_created').on(table.createdAt),
    index('idx_ai_usage_provider').on(table.provider),
  ]
);

export const aiSchedules = pgTable(
  'ai_schedules',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    agentId: integer('agent_id')
      .notNull()
      .references(() => aiAgents.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    scheduleType: text('schedule_type').notNull().default('cron'), // cron | event
    cronFrequency: text('cron_frequency').default('daily'), // hourly | daily | weekly | monthly
    runHourUtc: integer('run_hour_utc').default(7),
    runDayOfWeek: integer('run_day_of_week').default(1), // 0-6 (1 = lundi)
    runDayOfMonth: integer('run_day_of_month').default(1), // 1-28
    eventTrigger: text('event_trigger').default(''), // new_enrollment | new_order | new_service_request | new_contact_message | new_payment_proof | payment_failed | technical_error
    missionPromptTemplate: text('mission_prompt_template').notNull(),
    priority: text('priority').notNull().default('normal'),
    isEnabled: boolean('is_enabled').notNull().default(true),
    lastRunAt: timestamp('last_run_at'),
    nextRunAt: timestamp('next_run_at'),
    lastStatus: text('last_status').default('never'), // never | completed | awaiting_approval | failed | skipped
    lastError: text('last_error').default(''),
    runCount: integer('run_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_ai_schedules_type').on(table.scheduleType),
    index('idx_ai_schedules_event').on(table.eventTrigger),
    index('idx_ai_schedules_enabled').on(table.isEnabled),
  ]
);

export const aiMemory = pgTable(
  'ai_memory',
  {
    id: serial('id').primaryKey(),
    agentId: integer('agent_id').references(() => aiAgents.id, { onDelete: 'set null' }), // null = mémoire partagée globale
    category: text('category').notNull().default('official_info'), // official_info | validated_instruction | internal_procedure | admin_decision | preference | temporary_context | ai_proposal
    trustLevel: text('trust_level').notNull().default('official'), // official | validated | temporary | ai_proposal
    title: text('title').notNull(),
    content: text('content').notNull(),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    isActive: boolean('is_active').notNull().default(true),
    expiresAt: timestamp('expires_at'),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    validatedBy: integer('validated_by').references(() => profiles.id, { onDelete: 'set null' }),
    validatedAt: timestamp('validated_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_ai_memory_category').on(table.category),
    index('idx_ai_memory_trust').on(table.trustLevel),
    index('idx_ai_memory_agent').on(table.agentId),
    index('idx_ai_memory_active').on(table.isActive),
  ]
);

export const aiAuditLogs = pgTable(
  'ai_audit_logs',
  {
    id: serial('id').primaryKey(),
    actorType: text('actor_type').notNull().default('system'), // admin | user | visitor | agent | scheduler | system
    actorId: integer('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
    actorLabel: text('actor_label').notNull().default('system'),
    agentId: integer('agent_id').references(() => aiAgents.id, { onDelete: 'set null' }),
    missionId: integer('mission_id').references(() => aiMissions.id, { onDelete: 'set null' }),
    approvalId: integer('approval_id').references(() => aiApprovals.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    severity: text('severity').notNull().default('info'), // info | warning | critical
    summary: text('summary').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    ipAddress: text('ip_address').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_ai_audit_created').on(table.createdAt),
    index('idx_ai_audit_action').on(table.action),
    index('idx_ai_audit_agent').on(table.agentId),
    index('idx_ai_audit_severity').on(table.severity),
  ]
);

// =========================================================================
// LUDO LIVE CLASS — Visioconférence LMS, Contrôle d'Accès, Modération & IA
// =========================================================================

export const teacherAssignments = pgTable(
  'teacher_assignments',
  {
    id: serial('id').primaryKey(),
    teacherId: integer('teacher_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    courseId: integer('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    roleLabel: text('role_label').notNull().default('Formateur principal'),
    isActive: boolean('is_active').notNull().default(true),
    assignedBy: integer('assigned_by').references(() => profiles.id, { onDelete: 'set null' }),
    notes: text('notes').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_teacher_assignments_teacher_course').on(table.teacherId, table.courseId),
    index('idx_teacher_assignments_teacher').on(table.teacherId),
    index('idx_teacher_assignments_course').on(table.courseId),
  ]
);

export const liveRooms = pgTable(
  'live_rooms',
  {
    id: serial('id').primaryKey(),
    courseId: integer('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    roomCode: text('room_code').notNull().unique(),
    name: text('name').notNull(),
    description: text('description').default(''),
    provider: text('provider').notNull().default('webrtc_mesh'), // webrtc_mesh | livekit
    externalRoomName: text('external_room_name').default(''),
    maxParticipants: integer('max_participants').notNull().default(50),
    isPrivate: boolean('is_private').notNull().default(true),
    isRecordingAllowed: boolean('is_recording_allowed').notNull().default(true),
    allowLearnerWhiteboard: boolean('allow_learner_whiteboard').notNull().default(false),
    allowLearnerScreenShare: boolean('allow_learner_screen_share').notNull().default(false),
    earlyJoinMinutes: integer('early_join_minutes').notNull().default(15),
    status: text('status').notNull().default('active'), // active | locked | archived
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_live_rooms_course').on(table.courseId),
    index('idx_live_rooms_status').on(table.status),
  ]
);

export const liveSessions = pgTable(
  'live_sessions',
  {
    id: serial('id').primaryKey(),
    sessionCode: text('session_code').notNull().unique(),
    roomId: integer('room_id')
      .notNull()
      .references(() => liveRooms.id, { onDelete: 'cascade' }),
    courseId: integer('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    teacherId: integer('teacher_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'restrict' }),
    title: text('title').notNull(),
    description: text('description').default(''),
    scheduledStartAt: timestamp('scheduled_start_at').notNull(),
    durationMinutes: integer('duration_minutes').notNull().default(90),
    scheduledEndAt: timestamp('scheduled_end_at').notNull(),
    actualStartedAt: timestamp('actual_started_at'),
    actualEndedAt: timestamp('actual_ended_at'),
    status: text('status').notNull().default('scheduled'), // scheduled | live | ended | cancelled
    isRecording: boolean('is_recording').notNull().default(false),
    recordingConsentNotice: text('recording_consent_notice')
      .notNull()
      .default(
        'Cette session peut être enregistrée à des fins pédagogiques uniquement avec le consentement des participants.'
      ),
    muteOnEntry: boolean('mute_on_entry').notNull().default(true),
    allowMic: boolean('allow_mic').notNull().default(true),
    allowCamera: boolean('allow_camera').notNull().default(true),
    allowLearnerScreenShare: boolean('allow_learner_screen_share').notNull().default(false),
    chatEnabled: boolean('chat_enabled').notNull().default(true),
    qaEnabled: boolean('qa_enabled').notNull().default(true),
    whiteboardEnabled: boolean('whiteboard_enabled').notNull().default(true),
    allowLearnerWhiteboard: boolean('allow_learner_whiteboard').notNull().default(false),
    invitedUserIds: jsonb('invited_user_ids').$type<number[] | null>().default(null),
    activeDocumentId: integer('active_document_id'),
    earlyJoinMinutes: integer('early_join_minutes').notNull().default(15),
    maxParticipants: integer('max_participants').notNull().default(50),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_live_sessions_course').on(table.courseId),
    index('idx_live_sessions_room').on(table.roomId),
    index('idx_live_sessions_teacher').on(table.teacherId),
    index('idx_live_sessions_status').on(table.status),
    index('idx_live_sessions_start').on(table.scheduledStartAt),
  ]
);

export const liveInvitations = pgTable(
  'live_invitations',
  {
    id: serial('id').primaryKey(),
    inviteCode: text('invite_code').notNull().unique(),
    courseId: integer('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    sessionId: integer('session_id').references(() => liveSessions.id, { onDelete: 'cascade' }),
    userId: integer('user_id').references(() => profiles.id, { onDelete: 'cascade' }),
    invitedEmail: text('invited_email').notNull(),
    roleGranted: text('role_granted').notNull().default('guest'), // guest | student | instructor
    reason: text('reason').notNull().default('Invitation exceptionnelle administrateur'),
    expiresAt: timestamp('expires_at').notNull(),
    isRevoked: boolean('is_revoked').notNull().default(false),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    revokedBy: integer('revoked_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_live_invitations_course').on(table.courseId),
    index('idx_live_invitations_email').on(table.invitedEmail),
    index('idx_live_invitations_user').on(table.userId),
  ]
);

export const liveParticipants = pgTable(
  'live_participants',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .notNull()
      .references(() => liveSessions.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    roomRole: text('room_role').notNull().default('student'), // admin | teacher | student | guest
    connectionStatus: text('connection_status').notNull().default('disconnected'), // connected | reconnecting | disconnected
    micEnabled: boolean('mic_enabled').notNull().default(false),
    cameraEnabled: boolean('camera_enabled').notNull().default(false),
    screenSharing: boolean('screen_sharing').notNull().default(false),
    handRaised: boolean('hand_raised').notNull().default(false),
    handRaisedAt: timestamp('hand_raised_at'),
    forceMuted: boolean('force_muted').notNull().default(false),
    isKicked: boolean('is_kicked').notNull().default(false),
    kickedUntil: timestamp('kicked_until'),
    kickReason: text('kick_reason').default(''),
    kickedBy: integer('kicked_by').references(() => profiles.id, { onDelete: 'set null' }),
    isBanned: boolean('is_banned').notNull().default(false),
    recordingConsentGiven: boolean('recording_consent_given').notNull().default(false),
    reconnectCount: integer('reconnect_count').notNull().default(0),
    firstJoinedAt: timestamp('first_joined_at').defaultNow().notNull(),
    lastJoinedAt: timestamp('last_joined_at').defaultNow().notNull(),
    lastLeftAt: timestamp('last_left_at'),
    lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_live_participants_session_user').on(table.sessionId, table.userId),
    index('idx_live_participants_session').on(table.sessionId),
    index('idx_live_participants_user').on(table.userId),
    index('idx_live_participants_status').on(table.connectionStatus),
  ]
);

export const liveAttendance = pgTable(
  'live_attendance',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .notNull()
      .references(() => liveSessions.id, { onDelete: 'cascade' }),
    courseId: integer('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    roomRole: text('room_role').notNull().default('student'),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
    leftAt: timestamp('left_at'),
    durationSeconds: integer('duration_seconds').notNull().default(0),
    disconnectReason: text('disconnect_reason').default(''),
    ipAddress: text('ip_address').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_live_attendance_session').on(table.sessionId),
    index('idx_live_attendance_user').on(table.userId),
    index('idx_live_attendance_course').on(table.courseId),
  ]
);

export const liveMessages = pgTable(
  'live_messages',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .notNull()
      .references(() => liveSessions.id, { onDelete: 'cascade' }),
    courseId: integer('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    userId: integer('user_id').references(() => profiles.id, { onDelete: 'set null' }),
    senderName: text('sender_name').notNull(),
    senderRole: text('sender_role').notNull().default('student'),
    messageType: text('message_type').notNull().default('chat'), // chat | system | announcement | ai_guard
    content: text('content').notNull(),
    isPinned: boolean('is_pinned').notNull().default(false),
    isDeleted: boolean('is_deleted').notNull().default(false),
    deletedBy: integer('deleted_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_live_messages_session').on(table.sessionId),
    index('idx_live_messages_created').on(table.createdAt),
  ]
);

export const liveQuestions = pgTable(
  'live_questions',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .notNull()
      .references(() => liveSessions.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    authorName: text('author_name').notNull(),
    question: text('question').notNull(),
    answer: text('answer').default(''),
    answeredBy: integer('answered_by').references(() => profiles.id, { onDelete: 'set null' }),
    answeredByName: text('answered_by_name').default(''),
    answeredAt: timestamp('answered_at'),
    upvoterIds: jsonb('upvoter_ids').$type<number[]>().notNull().default([]),
    status: text('status').notNull().default('open'), // open | answered | dismissed
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_live_questions_session').on(table.sessionId)]
);

export interface LivePollOption {
  id: string;
  label: string;
}

export const livePolls = pgTable(
  'live_polls',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .notNull()
      .references(() => liveSessions.id, { onDelete: 'cascade' }),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    question: text('question').notNull(),
    options: jsonb('options').$type<LivePollOption[]>().notNull().default([]),
    votes: jsonb('votes').$type<Record<string, string>>().notNull().default({}),
    isAnonymous: boolean('is_anonymous').notNull().default(false),
    status: text('status').notNull().default('active'), // active | closed
    createdAt: timestamp('created_at').defaultNow().notNull(),
    closedAt: timestamp('closed_at'),
  },
  (table) => [index('idx_live_polls_session').on(table.sessionId)]
);

export const liveDocuments = pgTable(
  'live_documents',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .notNull()
      .references(() => liveSessions.id, { onDelete: 'cascade' }),
    courseId: integer('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    uploadedBy: integer('uploaded_by').references(() => profiles.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    originalFileName: text('original_file_name').notNull(),
    storageFileName: text('storage_file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull().default(0),
    sha256Hash: text('sha256_hash').default(''),
    isPresented: boolean('is_presented').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_live_documents_session').on(table.sessionId),
    index('idx_live_documents_course').on(table.courseId),
  ]
);

export const liveRecordings = pgTable(
  'live_recordings',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .notNull()
      .references(() => liveSessions.id, { onDelete: 'cascade' }),
    courseId: integer('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    startedBy: integer('started_by').references(() => profiles.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    storageFileName: text('storage_file_name').notNull().default(''),
    mimeType: text('mime_type').notNull().default('video/webm'),
    sizeBytes: integer('size_bytes').notNull().default(0),
    durationSeconds: integer('duration_seconds').notNull().default(0),
    sha256Hash: text('sha256_hash').default(''),
    status: text('status').notNull().default('recording'), // recording | ready | deleted | failed
    consentConfirmed: boolean('consent_confirmed').notNull().default(false),
    retentionDays: integer('retention_days').notNull().default(90),
    expiresAt: timestamp('expires_at'),
    deletedAt: timestamp('deleted_at'),
    deletedBy: integer('deleted_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_live_recordings_session').on(table.sessionId),
    index('idx_live_recordings_course').on(table.courseId),
    index('idx_live_recordings_status').on(table.status),
  ]
);

export const liveIncidents = pgTable(
  'live_incidents',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id').references(() => liveSessions.id, { onDelete: 'set null' }),
    courseId: integer('course_id').references(() => courses.id, { onDelete: 'set null' }),
    targetUserId: integer('target_user_id').references(() => profiles.id, { onDelete: 'set null' }),
    targetUserEmail: text('target_user_email').default(''),
    actorUserId: integer('actor_user_id').references(() => profiles.id, { onDelete: 'set null' }),
    actorUserEmail: text('actor_user_email').default('system'),
    incidentType: text('incident_type').notNull(), // force_mute | temp_kick | expulsion | ban | repeated_denied_access | url_tampering | suspicious_behavior | message_deleted | ai_flag
    severity: text('severity').notNull().default('medium'), // low | medium | high | critical
    reason: text('reason').notNull(),
    details: text('details').default(''),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    status: text('status').notNull().default('open'), // open | reviewed | resolved
    resolvedBy: integer('resolved_by').references(() => profiles.id, { onDelete: 'set null' }),
    resolvedAt: timestamp('resolved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_live_incidents_session').on(table.sessionId),
    index('idx_live_incidents_course').on(table.courseId),
    index('idx_live_incidents_status').on(table.status),
    index('idx_live_incidents_severity').on(table.severity),
    index('idx_live_incidents_created').on(table.createdAt),
  ]
);

export const liveAccessLogs = pgTable(
  'live_access_logs',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id').references(() => liveSessions.id, { onDelete: 'set null' }),
    roomId: integer('room_id').references(() => liveRooms.id, { onDelete: 'set null' }),
    courseId: integer('course_id').references(() => courses.id, { onDelete: 'set null' }),
    requestedCode: text('requested_code').default(''),
    userId: integer('user_id').references(() => profiles.id, { onDelete: 'set null' }),
    userEmail: text('user_email').default('anonymous'),
    roleAtAttempt: text('role_at_attempt').default('visitor'),
    decision: text('decision').notNull(), // granted | denied
    reasonCode: text('reason_code').notNull(),
    isAdminSupervision: boolean('is_admin_supervision').notNull().default(false),
    aiGuidanceShown: text('ai_guidance_shown').default(''),
    ipAddress: text('ip_address').default(''),
    userAgent: text('user_agent').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_live_access_logs_session').on(table.sessionId),
    index('idx_live_access_logs_user').on(table.userId),
    index('idx_live_access_logs_decision').on(table.decision),
    index('idx_live_access_logs_created').on(table.createdAt),
  ]
);

// =========================================================================
// OMNICHANNEL CRM, PERSISTENT PRIVATE FILES, PAYMENTS/REFUNDS, MARKETING
// (Added strictly additively in Lot 1 — zero destructive changes)
// =========================================================================

export const customers = pgTable(
  'customers',
  {
    id: serial('id').primaryKey(),
    customerCode: text('customer_code').notNull().unique(), // e.g. LUDO-CLI-2026-0001
    profileId: integer('profile_id')
      .unique()
      .references(() => profiles.id, { onDelete: 'set null' }),
    firstName: text('first_name').notNull().default(''),
    lastName: text('last_name').notNull().default(''),
    fullName: text('full_name').notNull().default(''),
    phoneRaw: text('phone_raw').default(''),
    phoneNormalized: text('phone_normalized').default(''), // E.164 e.g. +24106654235
    whatsappRaw: text('whatsapp_raw').default(''),
    whatsappNormalized: text('whatsapp_normalized').default(''),
    email: text('email').default(''), // lowercase trimmed
    company: text('company').default(''),
    address: text('address').default(''),
    city: text('city').default('Libreville'),
    country: text('country').default('Gabon'),
    acquisitionChannel: text('acquisition_channel').notNull().default('web'), // web | whatsapp | phone | physical | social | email | agent
    status: text('status').notNull().default('active'), // lead | active | vip | inactive | merged
    mergedIntoCustomerId: integer('merged_into_customer_id').references(
      (): AnyPgColumn => customers.id,
      { onDelete: 'set null' }
    ),
    marketingConsentWhatsapp: boolean('marketing_consent_whatsapp').notNull().default(false),
    marketingConsentEmail: boolean('marketing_consent_email').notNull().default(false),
    consentUpdatedAt: timestamp('consent_updated_at'),
    notes: text('notes').default(''),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_customers_email').on(table.email),
    index('idx_customers_phone_norm').on(table.phoneNormalized),
    index('idx_customers_whatsapp_norm').on(table.whatsappNormalized),
    index('idx_customers_status').on(table.status),
    index('idx_customers_channel').on(table.acquisitionChannel),
  ]
);

export const customerInteractions = pgTable(
  'customer_interactions',
  {
    id: serial('id').primaryKey(),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    channel: text('channel').notNull().default('web'), // web | whatsapp | phone | physical | social | email | system
    direction: text('direction').notNull().default('internal'), // inbound | outbound | internal
    kind: text('kind').notNull().default('note'), // note | call | visit | message | quote | order | payment | support | update
    subject: text('subject').default(''),
    summary: text('summary').notNull(),
    relatedEntityType: text('related_entity_type').default(''),
    relatedEntityId: text('related_entity_id').default(''),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_customer_interactions_cid').on(table.customerId),
    index('idx_customer_interactions_created').on(table.createdAt),
  ]
);

export const customerMergeLogs = pgTable(
  'customer_merge_logs',
  {
    id: serial('id').primaryKey(),
    sourceCustomerId: integer('source_customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    targetCustomerId: integer('target_customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    mergedBy: integer('merged_by').references(() => profiles.id, { onDelete: 'set null' }),
    mergedByEmail: text('merged_by_email').notNull().default('system'),
    reason: text('reason').notNull().default(''),
    sourceSnapshot: jsonb('source_snapshot').$type<Record<string, unknown>>().notNull().default({}),
    reassignedCounts: jsonb('reassigned_counts').$type<Record<string, number>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_customer_merge_source').on(table.sourceCustomerId),
    index('idx_customer_merge_target').on(table.targetCustomerId),
  ]
);

// Persistent private file storage (metadata separated from binary payload so listing stays fast)
export const storedFiles = pgTable(
  'stored_files',
  {
    id: serial('id').primaryKey(),
    storageKey: text('storage_key').notNull().unique(),
    storageBackend: text('storage_backend').notNull().default('postgres_blob'), // postgres_blob | gcs | s3 | local_legacy
    originalName: text('original_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256: text('sha256').notNull(),
    category: text('category').notNull().default('attachment'), // payment_proof | refund_proof | form_attachment | invoice_pdf | receipt_pdf | review_photo | catalog_asset
    entityType: text('entity_type').default(''),
    entityId: text('entity_id').default(''),
    ownerProfileId: integer('owner_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    ownerCustomerId: integer('owner_customer_id').references(() => customers.id, {
      onDelete: 'set null',
    }),
    uploadedBy: integer('uploaded_by').references(() => profiles.id, { onDelete: 'set null' }),
    isPrivate: boolean('is_private').notNull().default(true),
    externalBucket: text('external_bucket').default(''),
    externalObjectPath: text('external_object_path').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_stored_files_sha256').on(table.sha256),
    index('idx_stored_files_owner').on(table.ownerProfileId),
    index('idx_stored_files_entity').on(table.entityType, table.entityId),
    index('idx_stored_files_category').on(table.category),
  ]
);

export const storedFileBlobs = pgTable('stored_file_blobs', {
  fileId: integer('file_id')
    .primaryKey()
    .references(() => storedFiles.id, { onDelete: 'cascade' }),
  contentBase64: text('content_base64').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Smart multi-step form drafts (5 public + 5 admin modules)
export const formDrafts = pgTable(
  'form_drafts',
  {
    id: serial('id').primaryKey(),
    draftToken: text('draft_token').notNull().unique(),
    formKey: text('form_key').notNull(), // enrollment | service_request | order | payment_proof | contact | admin_course | admin_product | admin_service | admin_beneficiary | admin_fee_rule
    userId: integer('user_id').references(() => profiles.id, { onDelete: 'cascade' }),
    customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    currentStep: integer('current_step').notNull().default(1),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    attachments: jsonb('attachments').$type<StoredAttachmentRef[]>().notNull().default([]),
    status: text('status').notNull().default('draft'), // draft | submitted | expired
    expiresAt: timestamp('expires_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_form_drafts_user_form').on(table.userId, table.formKey),
    index('idx_form_drafts_status').on(table.status),
  ]
);

// Payment webhook idempotency & audit log
export const paymentWebhookEvents = pgTable(
  'payment_webhook_events',
  {
    id: serial('id').primaryKey(),
    provider: text('provider').notNull().default('saspay'), // saspay | generic | manual
    eventKey: text('event_key').notNull(),
    eventType: text('event_type').notNull().default('unknown'),
    providerReference: text('provider_reference').default(''),
    signatureValid: boolean('signature_valid').notNull().default(false),
    webhookTimestamp: integer('webhook_timestamp'),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    processingStatus: text('processing_status').notNull().default('received'), // received | processed | deduplicated | rejected | error
    errorMessage: text('error_message').default(''),
    paymentId: integer('payment_id').references(() => payments.id, { onDelete: 'set null' }),
    receivedAt: timestamp('received_at').defaultNow().notNull(),
    processedAt: timestamp('processed_at'),
  },
  (table) => [
    uniqueIndex('uq_payment_webhook_provider_event').on(table.provider, table.eventKey),
    index('idx_payment_webhook_payment').on(table.paymentId),
    index('idx_payment_webhook_status').on(table.processingStatus),
  ]
);

// Payment reconciliation runs (SasPay vs PostgreSQL — read-only discrepancy detection)
export const paymentReconciliations = pgTable(
  'payment_reconciliations',
  {
    id: serial('id').primaryKey(),
    runReference: text('run_reference').notNull().unique(),
    provider: text('provider').notNull().default('saspay'),
    periodStart: timestamp('period_start'),
    periodEnd: timestamp('period_end'),
    checkedCount: integer('checked_count').notNull().default(0),
    matchedCount: integer('matched_count').notNull().default(0),
    discrepancyCount: integer('discrepancy_count').notNull().default(0),
    discrepancies: jsonb('discrepancies')
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default([]),
    status: text('status').notNull().default('open'), // open | reviewed | resolved
    runBy: integer('run_by').references(() => profiles.id, { onDelete: 'set null' }),
    resolutionNote: text('resolution_note').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_payment_reconciliations_status').on(table.status)]
);

// Strict 4-step refund workflow: requested -> approved -> executing -> confirmed (proof required!)
export const refundRequests = pgTable(
  'refund_requests',
  {
    id: serial('id').primaryKey(),
    refundReference: text('refund_reference').notNull().unique(), // LUDO-REF-YYYYMMDD-XXXXXX
    paymentId: integer('payment_id')
      .notNull()
      .references(() => payments.id, { onDelete: 'restrict' }),
    orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
    enrollmentId: integer('enrollment_id').references(() => enrollments.id, {
      onDelete: 'set null',
    }),
    customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    amount: integer('amount').notNull(), // XAF integer
    currency: text('currency').notNull().default('XAF'),
    refundMethod: text('refund_method').notNull().default('manual_transfer'), // saspay_dashboard | airtel_money | moov_money | bank_transfer | cash | manual_transfer
    reason: text('reason').notNull(),
    status: text('status').notNull().default('requested'), // requested | approved | rejected | executing | confirmed | failed
    // Step 1: Request
    requestedBy: integer('requested_by').references(() => profiles.id, { onDelete: 'set null' }),
    requestedAt: timestamp('requested_at').defaultNow().notNull(),
    // Step 2: Approval / Rejection
    approvedBy: integer('approved_by').references(() => profiles.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at'),
    approvalNote: text('approval_note').default(''),
    rejectedBy: integer('rejected_by').references(() => profiles.id, { onDelete: 'set null' }),
    rejectedAt: timestamp('rejected_at'),
    rejectionReason: text('rejection_reason').default(''),
    // Step 3: Execution initiated
    executedBy: integer('executed_by').references(() => profiles.id, { onDelete: 'set null' }),
    executedAt: timestamp('executed_at'),
    executionNote: text('execution_note').default(''),
    // Step 4: Effective confirmation (requires providerRefundReference or proofFileId!)
    confirmedBy: integer('confirmed_by').references(() => profiles.id, { onDelete: 'set null' }),
    confirmedAt: timestamp('confirmed_at'),
    providerRefundReference: text('provider_refund_reference').default(''),
    proofFileId: integer('proof_file_id').references(() => storedFiles.id, {
      onDelete: 'set null',
    }),
    confirmationNote: text('confirmation_note').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_refund_requests_payment').on(table.paymentId),
    index('idx_refund_requests_status').on(table.status),
  ]
);

// Numbered invoices, payment receipts & credit notes (idempotent via idempotencyKey)
export const invoices = pgTable(
  'invoices',
  {
    id: serial('id').primaryKey(),
    invoiceNumber: text('invoice_number').notNull().unique(),
    idempotencyKey: text('idempotency_key').unique(),
    documentType: text('document_type').notNull().default('invoice'), // invoice | receipt | credit_note
    orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
    enrollmentId: integer('enrollment_id').references(() => enrollments.id, {
      onDelete: 'set null',
    }),
    paymentId: integer('payment_id').references(() => payments.id, { onDelete: 'set null' }),
    refundRequestId: integer('refund_request_id').references(() => refundRequests.id, {
      onDelete: 'set null',
    }),
    customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    pdfFileId: integer('pdf_file_id').references(() => storedFiles.id, { onDelete: 'set null' }),
    subtotalAmount: integer('subtotal_amount').notNull().default(0),
    discountAmount: integer('discount_amount').notNull().default(0),
    feeAmount: integer('fee_amount').notNull().default(0),
    taxAmount: integer('tax_amount').notNull().default(0),
    totalAmount: integer('total_amount').notNull().default(0),
    paidAmount: integer('paid_amount').notNull().default(0),
    balanceDue: integer('balance_due').notNull().default(0),
    currency: text('currency').notNull().default('XAF'),
    snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull().default({}),
    issuedBy: integer('issued_by').references(() => profiles.id, { onDelete: 'set null' }),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_invoices_order').on(table.orderId),
    index('idx_invoices_payment').on(table.paymentId),
    index('idx_invoices_customer').on(table.customerId),
  ]
);

// WhatsApp Business Cloud API & transactional email dispatch log (idempotent, zero simulation)
export const notificationDispatches = pgTable(
  'notification_dispatches',
  {
    id: serial('id').primaryKey(),
    idempotencyKey: text('idempotency_key').unique(),
    channel: text('channel').notNull(), // whatsapp | email
    eventType: text('event_type').notNull(), // order_created | payment_confirmed | admin_new_order | invoice_sent | receipt_sent | status_changed | payment_reminder | enrollment_confirmed | cancellation | refund_confirmed | promo
    recipient: text('recipient').notNull(),
    customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
    paymentId: integer('payment_id').references(() => payments.id, { onDelete: 'set null' }),
    templateName: text('template_name').default(''),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    provider: text('provider').notNull().default('unconfigured'), // meta_whatsapp_cloud | resend | brevo | smtp | unconfigured
    providerMessageId: text('provider_message_id').default(''),
    status: text('status').notNull().default('queued'), // queued | sent | delivered | failed | skipped_unconfigured | skipped_no_consent
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error').default(''),
    sentAt: timestamp('sent_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_notif_dispatches_channel_status').on(table.channel, table.status),
    index('idx_notif_dispatches_customer').on(table.customerId),
    index('idx_notif_dispatches_order').on(table.orderId),
  ]
);

// Marketing: Coupons, redemptions, bundles & anti-fake-promo price history
export const coupons = pgTable(
  'coupons',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    description: text('description').default(''),
    discountType: text('discount_type').notNull().default('percent'), // percent | fixed
    discountValue: integer('discount_value').notNull(), // percent (1..90) or XAF integer
    startsAt: timestamp('starts_at'),
    endsAt: timestamp('ends_at'),
    maxUses: integer('max_uses'),
    usedCount: integer('used_count').notNull().default(0),
    maxUsesPerCustomer: integer('max_uses_per_customer').notNull().default(1),
    minOrderAmount: integer('min_order_amount').notNull().default(0),
    scopeType: text('scope_type').notNull().default('all'), // all | products | courses | services | bundles | specific
    applicableIds: jsonb('applicable_ids').$type<number[]>().notNull().default([]),
    isActive: boolean('is_active').notNull().default(true),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_coupons_active').on(table.isActive)]
);

export const couponRedemptions = pgTable(
  'coupon_redemptions',
  {
    id: serial('id').primaryKey(),
    couponId: integer('coupon_id')
      .notNull()
      .references(() => coupons.id, { onDelete: 'cascade' }),
    orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
    enrollmentId: integer('enrollment_id').references(() => enrollments.id, {
      onDelete: 'set null',
    }),
    customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    userId: integer('user_id').references(() => profiles.id, { onDelete: 'set null' }),
    discountApplied: integer('discount_applied').notNull().default(0),
    status: text('status').notNull().default('reserved'), // reserved | applied | released
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_coupon_redemptions_coupon').on(table.couponId),
    index('idx_coupon_redemptions_customer').on(table.customerId),
    index('idx_coupon_redemptions_order').on(table.orderId),
  ]
);

export const bundles = pgTable(
  'bundles',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    titleEn: text('title_en').default(''),
    description: text('description').notNull().default(''),
    regularTotalAmount: integer('regular_total_amount').notNull().default(0),
    bundlePrice: integer('bundle_price').notNull().default(0),
    currency: text('currency').notNull().default('XAF'),
    imageUrl: text('image_url').default(''),
    isLimited: boolean('is_limited').notNull().default(false),
    startsAt: timestamp('starts_at'),
    endsAt: timestamp('ends_at'),
    isActive: boolean('is_active').notNull().default(true),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_bundles_active').on(table.isActive)]
);

export const bundleItems = pgTable(
  'bundle_items',
  {
    id: serial('id').primaryKey(),
    bundleId: integer('bundle_id')
      .notNull()
      .references(() => bundles.id, { onDelete: 'cascade' }),
    itemType: text('item_type').notNull(), // product | service | course
    itemId: integer('item_id').notNull(),
    quantity: integer('quantity').notNull().default(1),
    unitPriceSnapshot: integer('unit_price_snapshot').notNull().default(0),
    titleSnapshot: text('title_snapshot').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_bundle_items_bundle').on(table.bundleId)]
);

export const priceHistory = pgTable(
  'price_history',
  {
    id: serial('id').primaryKey(),
    entityType: text('entity_type').notNull(), // product | course | service | bundle
    entityId: integer('entity_id').notNull(),
    previousPrice: integer('previous_price'),
    newPrice: integer('new_price'),
    previousPromoPrice: integer('previous_promo_price'),
    newPromoPrice: integer('new_promo_price'),
    promoStartsAt: timestamp('promo_starts_at'),
    promoEndsAt: timestamp('promo_ends_at'),
    changedBy: integer('changed_by').references(() => profiles.id, { onDelete: 'set null' }),
    reason: text('reason').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_price_history_entity').on(table.entityType, table.entityId)]
);

// Verified customer reviews, loyalty & referrals
export const reviews = pgTable(
  'reviews',
  {
    id: serial('id').primaryKey(),
    entityType: text('entity_type').notNull(), // product | course | service | bundle
    entityId: integer('entity_id').notNull(),
    customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    userId: integer('user_id').references(() => profiles.id, { onDelete: 'set null' }),
    orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
    enrollmentId: integer('enrollment_id').references(() => enrollments.id, {
      onDelete: 'set null',
    }),
    rating: integer('rating').notNull(), // 1..5 validated server-side
    comment: text('comment').notNull(),
    photoFileIds: jsonb('photo_file_ids').$type<number[]>().notNull().default([]),
    isVerifiedPurchase: boolean('is_verified_purchase').notNull().default(false),
    moderationStatus: text('moderation_status').notNull().default('pending'), // pending | approved | rejected
    adminReply: text('admin_reply').default(''),
    repliedBy: integer('replied_by').references(() => profiles.id, { onDelete: 'set null' }),
    repliedAt: timestamp('replied_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_reviews_entity').on(table.entityType, table.entityId),
    index('idx_reviews_moderation').on(table.moderationStatus),
  ]
);

export const loyaltySettings = pgTable('loyalty_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique().default('main'),
  pointsPer1000Xaf: integer('points_per_1000_xaf').notNull().default(10),
  xafPerPoint: integer('xaf_per_point').notNull().default(10),
  minRedeemPoints: integer('min_redeem_points').notNull().default(100),
  referralBonusReferrer: integer('referral_bonus_referrer').notNull().default(100),
  referralBonusReferee: integer('referral_bonus_referee').notNull().default(50),
  isActive: boolean('is_active').notNull().default(false),
  updatedBy: integer('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const loyaltyAccounts = pgTable(
  'loyalty_accounts',
  {
    id: serial('id').primaryKey(),
    customerId: integer('customer_id')
      .notNull()
      .unique()
      .references(() => customers.id, { onDelete: 'cascade' }),
    referralCode: text('referral_code').notNull().unique(),
    pointsBalance: integer('points_balance').notNull().default(0),
    lifetimeEarned: integer('lifetime_earned').notNull().default(0),
    lifetimeRedeemed: integer('lifetime_redeemed').notNull().default(0),
    tier: text('tier').notNull().default('standard'), // standard | silver | gold | vip
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_loyalty_accounts_tier').on(table.tier)]
);

export const loyaltyTransactions = pgTable(
  'loyalty_transactions',
  {
    id: serial('id').primaryKey(),
    idempotencyKey: text('idempotency_key').unique(),
    accountId: integer('account_id')
      .notNull()
      .references(() => loyaltyAccounts.id, { onDelete: 'cascade' }),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(), // earn_order | earn_enrollment | earn_referral | redeem_order | manual_adjust | expire | reverse
    pointsDelta: integer('points_delta').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
    enrollmentId: integer('enrollment_id').references(() => enrollments.id, {
      onDelete: 'set null',
    }),
    paymentId: integer('payment_id').references(() => payments.id, { onDelete: 'set null' }),
    note: text('note').default(''),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_loyalty_tx_account').on(table.accountId),
    index('idx_loyalty_tx_customer').on(table.customerId),
  ]
);

export const referrals = pgTable(
  'referrals',
  {
    id: serial('id').primaryKey(),
    referrerCustomerId: integer('referrer_customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    refereeCustomerId: integer('referee_customer_id')
      .notNull()
      .unique()
      .references(() => customers.id, { onDelete: 'cascade' }),
    referralCodeUsed: text('referral_code_used').notNull(),
    qualifyingOrderId: integer('qualifying_order_id').references(() => orders.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('registered'), // registered | qualified | rewarded | rejected
    rewardPointsReferrer: integer('reward_points_referrer').notNull().default(0),
    rewardPointsReferee: integer('reward_points_referee').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    rewardedAt: timestamp('rewarded_at'),
  },
  (table) => [index('idx_referrals_referrer').on(table.referrerCustomerId)]
);

// Relations
export const profilesRelations = relations(profiles, ({ many }) => ({
  enrollments: many(enrollments),
  orders: many(orders),
  payments: many(payments),
  serviceRequests: many(serviceRequests),
  notifications: many(notifications),
}));

export const coursesRelations = relations(courses, ({ many }) => ({
  sessions: many(courseSessions),
  lessons: many(lessons),
  resources: many(resources),
  enrollments: many(enrollments),
}));

export const courseSessionsRelations = relations(courseSessions, ({ one, many }) => ({
  course: one(courses, { fields: [courseSessions.courseId], references: [courses.id] }),
  enrollments: many(enrollments),
}));

export const lessonsRelations = relations(lessons, ({ one }) => ({
  course: one(courses, { fields: [lessons.courseId], references: [courses.id] }),
}));

export const resourcesRelations = relations(resources, ({ one }) => ({
  course: one(courses, { fields: [resources.courseId], references: [courses.id] }),
}));

export const enrollmentsRelations = relations(enrollments, ({ one, many }) => ({
  user: one(profiles, { fields: [enrollments.userId], references: [profiles.id] }),
  course: one(courses, { fields: [enrollments.courseId], references: [courses.id] }),
  session: one(courseSessions, {
    fields: [enrollments.sessionId],
    references: [courseSessions.id],
  }),
  payments: many(payments),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  user: one(profiles, { fields: [orders.userId], references: [profiles.id] }),
  items: many(orderItems),
  payments: many(payments),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  product: one(products, { fields: [orderItems.productId], references: [products.id] }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  user: one(profiles, { fields: [payments.userId], references: [profiles.id] }),
  order: one(orders, { fields: [payments.orderId], references: [orders.id] }),
  enrollment: one(enrollments, {
    fields: [payments.enrollmentId],
    references: [enrollments.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(profiles, { fields: [notifications.userId], references: [profiles.id] }),
}));
