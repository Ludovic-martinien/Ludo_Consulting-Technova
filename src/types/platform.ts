export type Lang = 'fr' | 'en';
export type UserRole = 'admin' | 'instructor' | 'student' | 'customer';
export type PaymentMethod =
  | 'saspay'
  | 'airtel_money'
  | 'moov_money'
  | 'bank_card'
  | 'bank_transfer'
  | 'other';
export type PaymentStatus =
  | 'pending'
  | 'initiated'
  | 'processing'
  | 'paid'
  | 'failed'
  | 'expired'
  | 'cancelled'
  | 'refunded';
export type EnrollmentStatus = 'pending' | 'active' | 'completed' | 'cancelled';

export interface Profile {
  id: number;
  uid: string;
  fullName: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  role: UserRole;
  accountStatus?: 'active' | 'suspended' | 'restricted';
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SiteSettings {
  id: number;
  key: string;
  brandName: string;
  sloganFr: string;
  sloganEn: string;
  logoUrl: string | null;
  heroTitleFr: string;
  heroTitleEn: string;
  heroSubtitleFr: string;
  heroSubtitleEn: string;
  contactEmail: string | null;
  contactPhone: string | null;
  whatsappNumber: string | null;
  address: string | null;
  cityCountry: string | null;
  linkedinUrl: string | null;
  facebookUrl: string | null;
  instagramUrl: string | null;
  xUrl: string | null;
  youtubeUrl: string | null;
  airtelMoneyInstructions: string | null;
  moovMoneyInstructions: string | null;
  bankTransferInstructions: string | null;
  manualPaymentNoticeFr: string | null;
  manualPaymentNoticeEn: string | null;
}

export interface CourseModule {
  title: string;
  duration: string;
  topics: string[];
}

export interface CourseSession {
  id: number;
  courseId: number;
  title: string;
  startDate: string | null;
  endDate: string | null;
  scheduleNote: string | null;
  capacity: number;
  enrolledCount?: number;
  seatsRemaining?: number;
  status: 'planned' | 'open' | 'full' | 'completed' | 'cancelled';
}

export interface LessonItem {
  id: number;
  courseId?: number;
  title: string;
  content: string | null;
  videoUrl: string | null;
  durationMinutes: number | null;
  position: number;
  isPreview: boolean;
  locked?: boolean;
}

export interface CourseResource {
  id: number;
  courseId: number;
  title: string;
  description: string | null;
  filePath?: string;
  fileType: string;
  visibility: 'enrolled' | 'public' | 'admin';
  unlocked?: boolean;
}

export interface Course {
  id: number;
  title: string;
  titleEn: string;
  slug: string;
  category: string;
  description: string;
  descriptionEn: string;
  objectives: string[];
  program: CourseModule[];
  level: string;
  duration: string;
  price: number | null;
  coverImage: string | null;
  featured: boolean;
  isDemo: boolean;
  status: 'published' | 'coming_soon' | 'draft' | 'archived';
  sessions?: CourseSession[];
  lessons?: LessonItem[];
  resources?: CourseResource[];
  hasAccess?: boolean;
  myEnrollment?: {
    id: number;
    enrollmentNumber: string;
    paymentStatus: PaymentStatus;
    enrollmentStatus: EnrollmentStatus;
    progress: number;
    completedLessonIds: number[];
  } | null;
}

export interface PortfolioExample {
  title: string;
  clientType: string;
  summary: string;
  outcome: string;
}

export interface ServiceItem {
  id: number;
  title: string;
  titleEn: string;
  slug: string;
  category: string;
  shortPresentation: string;
  shortPresentationEn: string;
  description: string;
  descriptionEn: string;
  benefits: string[];
  portfolioExamples: PortfolioExample[];
  imageUrl: string | null;
  position: number;
  isActive: boolean;
  isDemo: boolean;
}

export interface Product {
  id: number;
  title: string;
  titleEn: string;
  slug: string;
  description: string;
  descriptionEn: string;
  category: string;
  price: number;
  currency: string;
  imageUrl: string | null;
  previewSummary: string | null;
  fileFormat: string;
  storagePath?: string;
  featured: boolean;
  isDemo: boolean;
  status: 'published' | 'draft' | 'archived';
  canDownload?: boolean;
}

export interface Testimonial {
  id: number;
  authorName: string;
  authorRole: string;
  organization: string;
  quoteFr: string;
  quoteEn: string;
  context: string;
  isVisible: boolean;
  isDemo: boolean;
  position: number;
}

export interface PaymentRecord {
  id: number;
  userId: number;
  orderId: number | null;
  enrollmentId: number | null;
  beneficiaryId?: number | null;
  beneficiaryLabel?: string | null;
  provider: string;
  providerEnvironment?: 'manual' | 'sandbox' | 'live';
  providerReference?: string | null;
  providerCheckoutId?: string | null;
  providerCheckoutUrl?: string | null;
  providerStatusRaw?: string | null;
  transactionReference: string;
  clientProofReference: string | null;
  clientProofNote: string | null;
  proofFileUrl?: string | null;
  proofOriginalName?: string | null;
  proofMimeType?: string | null;
  proofSizeBytes?: number | null;
  proofSubmittedAt?: string | null;
  baseAmount?: number;
  feeRateBps?: number;
  serviceFeeAmount?: number;
  amount: number;
  currency: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  verifiedByBankCheck?: boolean;
  adminNote: string | null;
  initiatedAt?: string | null;
  expiresAt?: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt?: string;
  userName?: string;
  userEmail?: string;
  userPhone?: string | null;
}

export interface OrderRecord {
  id: number;
  orderNumber: string;
  baseAmount?: number;
  serviceFeeAmount?: number;
  feeRateBps?: number;
  totalAmount: number;
  currency: string;
  orderStatus: PaymentStatus;
  notes: string | null;
  createdAt: string;
  userName?: string;
  userEmail?: string;
  items: Array<{
    id?: number;
    productId?: number;
    productTitle: string;
    productSlug?: string;
    productCategory?: string;
    fileFormat?: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }>;
  payment?: PaymentRecord | null;
}

export interface EnrollmentRecord {
  id: number;
  enrollmentNumber: string;
  userId: number;
  courseId: number;
  sessionId: number | null;
  paymentStatus: PaymentStatus;
  enrollmentStatus: EnrollmentStatus;
  progress: number;
  completedLessonIds: number[];
  baseAmount?: number;
  serviceFeeAmount?: number;
  feeRateBps?: number;
  amountDue: number;
  createdAt: string;
  isUnlocked?: boolean;
  course?: Course | null;
  session?: CourseSession | null;
  lessons?: LessonItem[];
  resources?: CourseResource[];
  payment?: PaymentRecord | null;
  userName?: string;
  userEmail?: string;
  courseTitle?: string;
}

export interface ServiceRequestRecord {
  id: number;
  referenceCode: string;
  userId: number | null;
  fullName: string;
  email: string;
  phone: string;
  company: string | null;
  serviceType: string;
  description: string;
  estimatedBudget: string | null;
  requestedDeadline: string;
  requestStatus: 'new' | 'reviewing' | 'quoted' | 'accepted' | 'completed' | 'declined';
  adminNotes: string | null;
  createdAt: string;
}

export interface ContactMessageRecord {
  id: number;
  fullName: string;
  email: string;
  phone: string | null;
  subject: string;
  message: string;
  status: 'unread' | 'read' | 'replied' | 'archived';
  createdAt: string;
}

export interface NotificationRecord {
  id: number;
  title: string;
  message: string;
  kind: 'enrollment' | 'order' | 'payment' | 'system';
  actionUrl?: string | null;
  actionLabel?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface PaymentBeneficiary {
  id: number;
  code: string;
  methodType: 'mobile_money' | 'bank_transfer' | 'bank_card' | 'other';
  operatorName: string;
  operatorVerified: boolean;
  accountKind: 'personal_provisional' | 'merchant_official';
  beneficiaryName: string;
  receptionNumber: string;
  bankName?: string | null;
  accountNumber?: string | null;
  iban?: string | null;
  swiftBic?: string | null;
  branchName?: string | null;
  isActive: boolean;
  instructions: string;
  apiProviderSlug?: string | null;
  apiIntegrationStatus: 'manual' | 'sandbox' | 'live';
  lastVerifiedAt: string | null;
  lastVerifiedBy: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CheckoutFeeBreakdown {
  baseAmount: number;
  feeRateBps: number;
  feeRatePercent: number;
  serviceFeeAmount: number;
  totalAmount: number;
  appliedRuleId: number | null;
  appliedRuleLabel: string;
  appliedScope: 'course' | 'product' | 'payment_method' | 'global' | 'none';
}

export interface CheckoutConfigResponse {
  beneficiaries: PaymentBeneficiary[];
  notices: {
    manualPaymentNoticeFr: string;
    manualPaymentNoticeEn: string;
    airtelMoneyInstructions: string;
    moovMoneyInstructions: string;
    bankTransferInstructions: string;
    contactPhone: string;
    contactEmail: string;
    whatsappNumber: string;
    brandName: string;
    address: string;
  };
  expiryHours: {
    bank_transfer: number;
    mobile_money: number;
    bank_card: number;
    saspay?: number;
    other: number;
  };
  saspay?: {
    configured: boolean;
    webhookConfigured: boolean;
    environment: 'sandbox' | 'live';
  };
}

export interface PaymentTrackingTimelineItem {
  key: string;
  labelFr: string;
  labelEn: string;
  descriptionFr: string;
  descriptionEn: string;
  state: 'done' | 'current' | 'upcoming' | 'error' | 'expired';
  timestamp: string | null;
}

export interface PaymentTrackingResponse {
  payment: PaymentRecord;
  kind: 'order' | 'enrollment' | 'other';
  documentNumber: string;
  orderValidated: boolean;
  customer: {
    fullName: string;
    email: string;
    phone: string;
  };
  beneficiary: PaymentBeneficiary | null;
  availableBeneficiaries: PaymentBeneficiary[];
  order: {
    id: number;
    orderNumber: string;
    orderStatus: PaymentStatus;
    notes: string;
    baseAmount: number;
    serviceFeeAmount: number;
    feeRateBps: number;
    totalAmount: number;
    createdAt: string;
    items: Array<{
      id: number;
      productId: number;
      productTitle: string;
      productTitleEn: string;
      productSlug: string;
      productCategory: string;
      fileFormat: string;
      imageUrl: string | null;
      quantity: number;
      unitPrice: number;
      subtotal: number;
    }>;
  } | null;
  enrollment: {
    id: number;
    enrollmentNumber: string;
    enrollmentStatus: EnrollmentStatus;
    paymentStatus: PaymentStatus;
    baseAmount: number;
    serviceFeeAmount: number;
    feeRateBps: number;
    amountDue: number;
    createdAt: string;
    course: {
      id: number;
      title: string;
      titleEn: string;
      slug: string;
      category: string;
      level: string;
      duration: string;
      coverImage: string | null;
    } | null;
    session: {
      id: number;
      title: string;
      startDate: string | null;
      scheduleNote: string | null;
    } | null;
  } | null;
  timeline: PaymentTrackingTimelineItem[];
  serverTime: string;
}

export interface BeneficiaryHistoryEntry {
  id: number;
  beneficiaryId: number;
  changedBy: number | null;
  changedByEmail: string;
  action: string;
  previousSnapshot: Record<string, unknown> | null;
  newSnapshot: Record<string, unknown> | null;
  note: string | null;
  createdAt: string;
}

export interface FeeRule {
  id: number;
  scopeType: 'global' | 'course' | 'product' | 'payment_method';
  scopeTargetId: number | null;
  scopeTargetKey: string | null;
  label: string;
  rateBps: number;
  isActive: boolean;
  updatedBy: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface FeeHistoryEntry {
  id: number;
  feeRuleId: number | null;
  scopeLabel: string;
  previousRateBps: number | null;
  newRateBps: number;
  previousActive: boolean | null;
  newActive: boolean;
  changedBy: number | null;
  changedByEmail: string;
  reason: string | null;
  createdAt: string;
}

export type FraudSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface FraudAlertRecord {
  id: number;
  paymentId: number | null;
  orderId: number | null;
  enrollmentId: number | null;
  userId: number | null;
  alertType: string;
  severity: FraudSeverity;
  title: string;
  details: string;
  evidence: Record<string, unknown>;
  status: 'open' | 'investigating' | 'resolved' | 'dismissed';
  resolvedBy: number | null;
  resolutionNote: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  transactionReference?: string | null;
  userName?: string | null;
  userEmail?: string | null;
}

export interface AuditLogRecord {
  id: number;
  actorId: number | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  userAgent: string | null;
  severity: 'info' | 'warning' | 'critical';
  createdAt: string;
}

export interface AdminTransactionRecord extends PaymentRecord {
  baseAmount: number;
  feeRateBps: number;
  serviceFeeAmount: number;
  beneficiaryId: number | null;
  beneficiaryLabel: string | null;
  proofFileUrl?: string | null;
  verifiedByBankCheck: boolean;
  refundRequested: boolean;
  orderNumber?: string | null;
  enrollmentNumber?: string | null;
  itemLabel: string;
  itemKind: 'course' | 'order' | 'other';
  userAvatarUrl?: string | null;
  fraudAlertCount: number;
  maxFraudSeverity?: FraudSeverity | null;
}

export interface AdminClientSummary extends Profile {
  ordersCount: number;
  enrollmentsCount: number;
  activeEnrollmentsCount: number;
  paymentsCount: number;
  totalSpentXaf: number;
  avgProgress: number;
}

export interface AdminClientDetail {
  profile: Profile;
  orders: OrderRecord[];
  payments: AdminTransactionRecord[];
  enrollments: EnrollmentRecord[];
  serviceRequests: ServiceRequestRecord[];
  notifications?: NotificationRecord[];
  activities?: AuditLogRecord[];
}

export type AnalyticsPeriod = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'custom';

export interface ConfiguredPaymentMethodStat {
  key: 'saspay' | 'airtel_money' | 'moov_money' | 'bank_transfer' | 'bank_card' | 'paypal';
  label: string;
  configured: boolean;
  verified: boolean;
  provisional: boolean;
  statusLabel: string;
  amountXaf: number;
  count: number;
  percent: number;
  color: string;
}

export interface PolePerformanceStat {
  key: 'academy' | 'tech' | 'shop';
  label: string;
  subtitle: string;
  revenueXaf: number;
  feesXaf: number;
  volumeCount: number;
  volumeLabel: string;
  activeCount: number;
  color: string;
  note?: string;
}

export interface AdminAnalyticsResponse {
  period: AnalyticsPeriod;
  rangeStart: string;
  rangeEnd: string;
  syncedAt?: string;
  kpis: {
    totalRevenueXaf: number;
    periodRevenueXaf: number;
    monthRevenueXaf: number;
    monthRevenueDeltaPct: number | null;
    pendingRevenueXaf: number;
    totalOrders: number;
    ordersDeltaPct: number | null;
    pendingOrders: number;
    confirmedOrders: number;
    cancelledOrders: number;
    confirmedPayments: number;
    processingPayments: number;
    pendingPayments: number;
    refusedPayments: number;
    refundedPayments: number;
    totalClients: number;
    clientsDeltaPct: number | null;
    totalLearners: number;
    activeLearners: number;
    availableCourses: number;
    totalCourses: number;
    availableProducts: number;
    totalServiceFeesXaf: number;
    periodServiceFeesXaf: number;
    feesDeltaPct: number | null;
    netCollectedXaf: number;
    openFraudAlerts: number;
    criticalFraudAlerts: number;
    unreadAdminNotifications: number;
    unreadMessages: number;
    newServiceRequests: number;
    totalServiceRequests: number;
    acceptedServiceRequests: number;
  };
  sparklines: {
    revenue: number[];
    monthRevenue: number[];
    pendingRevenue: number[];
    orders: number[];
    clients: number[];
    enrollments: number[];
    fees: number[];
  };
  timeSeries: Array<{
    key: string;
    label: string;
    revenueXaf: number;
    feesXaf: number;
    orders: number;
    ordersConfirmed: number;
    ordersPending: number;
    ordersCancelled: number;
    enrollments: number;
    newUsers: number;
    confirmedCount: number;
    refusedCount: number;
  }>;
  paymentBreakdown: Array<{
    key: string;
    label: string;
    amountXaf: number;
    count: number;
    percent: number;
    color: string;
  }>;
  configuredPaymentMethods: ConfiguredPaymentMethodStat[];
  polePerformance: PolePerformanceStat[];
  revenueByCourse: Array<{
    courseId: number;
    title: string;
    enrollmentsCount: number;
    activeCount: number;
    revenueXaf: number;
    feesXaf: number;
  }>;
  latestTransactions: AdminTransactionRecord[];
}

export interface AdminAiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  snapshotAt?: string;
}


