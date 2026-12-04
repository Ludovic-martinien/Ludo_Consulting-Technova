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
} from 'drizzle-orm/pg-core';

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
    role: text('role').notNull().default('customer'), // admin | instructor | student | customer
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
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_enrollments_user_id').on(table.userId),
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
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_service_requests_user_id').on(table.userId),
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
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    orderNumber: text('order_number').notNull().unique(),
    totalAmount: integer('total_amount').notNull(),
    baseAmount: integer('base_amount').notNull().default(0),
    serviceFeeAmount: integer('service_fee_amount').notNull().default(0),
    feeRateBps: integer('fee_rate_bps').notNull().default(0),
    currency: text('currency').notNull().default('XAF'),
    orderStatus: text('order_status').notNull().default('pending'), // pending | processing | paid | failed | cancelled | refunded
    notes: text('notes').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_orders_user_id').on(table.userId),
    index('idx_orders_status').on(table.orderStatus),
  ]
);

export const orderItems = pgTable(
  'order_items',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull().default(1),
    unitPrice: integer('unit_price').notNull(),
    subtotal: integer('subtotal').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_order_items_order_id').on(table.orderId),
    index('idx_order_items_product_id').on(table.productId),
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
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
    enrollmentId: integer('enrollment_id').references(() => enrollments.id, {
      onDelete: 'set null',
    }),
    beneficiaryId: integer('beneficiary_id').references(() => paymentBeneficiaries.id, {
      onDelete: 'set null',
    }),
    beneficiaryLabel: text('beneficiary_label').default(''),
    provider: text('provider').notNull().default('manual'), // manual | aggregator_pending | airtel_api | moov_api
    transactionReference: text('transaction_reference').notNull().unique(),
    clientProofReference: text('client_proof_reference').default(''),
    clientProofNote: text('client_proof_note').default(''),
    proofFileUrl: text('proof_file_url').default(''),
    proofHash: text('proof_hash').default(''),
    baseAmount: integer('base_amount').notNull().default(0),
    feeRateBps: integer('fee_rate_bps').notNull().default(0), // 500 = 5.0%, 1000 = 10.0%
    serviceFeeAmount: integer('service_fee_amount').notNull().default(0),
    amount: integer('amount').notNull(), // total = baseAmount + serviceFeeAmount
    currency: text('currency').notNull().default('XAF'),
    paymentMethod: text('payment_method').notNull().default('airtel_money'), // airtel_money | moov_money | bank_card | bank_transfer | other
    paymentStatus: text('payment_status').notNull().default('pending'), // pending | processing | paid | failed | cancelled | refunded
    verifiedByBankCheck: boolean('verified_by_bank_check').notNull().default(false),
    refundRequested: boolean('refund_requested').notNull().default(false),
    reviewedBy: integer('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    adminNote: text('admin_note').default(''),
    paidAt: timestamp('paid_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_payments_user_id').on(table.userId),
    index('idx_payments_order_id').on(table.orderId),
    index('idx_payments_enrollment_id').on(table.enrollmentId),
    index('idx_payments_status').on(table.paymentStatus),
  ]
);

export const contactMessages = pgTable(
  'contact_messages',
  {
    id: serial('id').primaryKey(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').default(''),
    subject: text('subject').notNull(),
    message: text('message').notNull(),
    status: text('status').notNull().default('unread'), // unread | read | replied | archived
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_contact_messages_status').on(table.status)]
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
