import { z } from 'zod';

const safeUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (val) => {
      if (!val) return true;
      if (val.startsWith('/')) return !val.startsWith('//');
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'URL invalide (utilisez https://, http:// ou un chemin relatif /...)' }
  );

export const contactMessageSchema = z.object({
  fullName: z.string().trim().min(2, 'Nom complet requis').max(120),
  email: z.string().trim().email('Adresse e-mail invalide').max(160),
  phone: z.string().trim().max(40).optional().default(''),
  subject: z.string().trim().min(3, 'Objet requis').max(160),
  message: z.string().trim().min(10, 'Message trop court (10 caractères min.)').max(4000),
});

export const serviceRequestSchema = z.object({
  fullName: z.string().trim().min(2, 'Nom et prénom requis').max(120),
  email: z.string().trim().email('Adresse e-mail invalide').max(160),
  phone: z.string().trim().min(6, 'Numéro de téléphone requis').max(40),
  company: z.string().trim().max(140).optional().default(''),
  serviceType: z.string().trim().min(2, 'Type de service requis').max(160),
  description: z.string().trim().min(15, 'Décrivez votre besoin (15 caractères min.)').max(5000),
  estimatedBudget: z.string().trim().max(100).optional().default(''),
  requestedDeadline: z.string().trim().min(2, 'Délai souhaité requis').max(120),
});

export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2, 'Nom requis').max(120),
  phone: z.string().trim().max(40).optional().default(''),
});

export const paymentMethodEnum = z.enum([
  'airtel_money',
  'moov_money',
  'bank_card',
  'bank_transfer',
  'saspay',
  'cash',
  'other',
]);

export const paymentStatusEnum = z.enum([
  'pending',
  'initiated',
  'processing',
  'paid',
  'failed',
  'expired',
  'cancelled',
  'refunded',
]);

export const roleEnum = z.enum([
  'admin',
  'sales_manager',
  'sales_agent',
  'cashier',
  'finance_manager',
  'instructor',
  'student',
  'customer',
]);

export const createEnrollmentSchema = z.object({
  courseId: z.number().int().positive(),
  sessionId: z.number().int().positive().nullable().optional(),
  paymentMethod: paymentMethodEnum.default('airtel_money'),
  beneficiaryId: z.number().int().positive().nullable().optional(),
});

export const createOrderSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        quantity: z.number().int().min(1).max(20).default(1),
      })
    )
    .min(1, 'Panier vide')
    .max(30),
  paymentMethod: paymentMethodEnum.default('airtel_money'),
  beneficiaryId: z.number().int().positive().nullable().optional(),
  notes: z.string().trim().max(500).optional().default(''),
});

export const checkoutPreviewSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        quantity: z.number().int().min(1).max(20).default(1),
      })
    )
    .max(30)
    .optional(),
  courseId: z.number().int().positive().optional(),
  paymentMethod: paymentMethodEnum.default('airtel_money'),
  beneficiaryId: z.number().int().positive().nullable().optional(),
});

export const initiatePaymentSchema = z.object({
  paymentMethod: paymentMethodEnum.optional(),
  beneficiaryId: z.number().int().positive().nullable().optional(),
  payerNote: z.string().trim().max(400).optional(),
  markInitiated: z.boolean().optional().default(true),
});

export const submitPaymentProofSchema = z.object({
  clientProofReference: z.string().trim().min(3, 'Référence de transaction requise').max(120),
  clientProofNote: z.string().trim().max(600).optional().default(''),
  paymentMethod: paymentMethodEnum.optional(),
  beneficiaryId: z.number().int().positive().nullable().optional(),
  proofFile: z
    .object({
      fileName: z.string().trim().min(1).max(180),
      mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']),
      dataBase64: z.string().min(16).max(7_200_000), // ~5 MB binary cap in base64
    })
    .optional(),
});

export const reviewPaymentSchema = z.object({
  decision: z.enum(['paid', 'failed', 'cancelled', 'refunded', 'expired', 'note_only']),
  adminNote: z.string().trim().max(600).optional().default(''),
  verifiedByBankCheck: z.boolean().optional().default(false),
  beneficiaryId: z.number().int().positive().nullable().optional(),
  refundProofReference: z.string().trim().max(160).optional().default(''),
  refundProofFileId: z.number().int().positive().nullable().optional(),
});

export const createRefundRequestSchema = z.object({
  paymentId: z.number().int().positive(),
  amount: z.number().int().positive().optional(),
  refundMethod: z
    .enum([
      'saspay_dashboard',
      'airtel_money',
      'moov_money',
      'bank_transfer',
      'cash',
      'manual_transfer',
    ])
    .default('manual_transfer'),
  reason: z.string().trim().min(5, 'Motif du remboursement requis (5 caractères min.)').max(1000),
});

export const refundNoteSchema = z.object({
  note: z.string().trim().max(1000).optional().default(''),
});

export const confirmRefundSchema = z
  .object({
    providerRefundReference: z.string().trim().max(160).optional().default(''),
    proofFileId: z.number().int().positive().nullable().optional(),
    note: z.string().trim().max(1000).optional().default(''),
  })
  .refine(
    (data) =>
      (data.providerRefundReference && data.providerRefundReference.trim().length >= 3) ||
      Boolean(data.proofFileId && data.proofFileId > 0),
    {
      message:
        'Une référence de remboursement vérifiée (3 car. min.) ou une pièce justificative (proofFileId) est obligatoire pour confirmer un remboursement.',
    }
  );

export const courseInputSchema = z.object({
  title: z.string().trim().min(3).max(200),
  titleEn: z.string().trim().max(200).optional().default(''),
  slug: z.string().trim().max(120).optional(),
  category: z.string().trim().min(2).max(100).default('Intelligence Artificielle'),
  description: z.string().trim().min(10).max(4000),
  descriptionEn: z.string().trim().max(4000).optional().default(''),
  objectives: z.array(z.string().trim().min(1).max(300)).default([]),
  program: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        duration: z.string().trim().max(50).default(''),
        topics: z.array(z.string().trim().min(1).max(250)).default([]),
      })
    )
    .default([]),
  level: z.string().trim().min(2).max(100).default('Débutant à intermédiaire'),
  duration: z.string().trim().min(2).max(120).default('Durée configurable'),
  price: z.number().int().min(0).max(50000000).nullable().optional(),
  coverImage: safeUrlSchema.optional().default(''),
  featured: z.boolean().optional().default(false),
  isDemo: z.boolean().optional().default(false),
  status: z.enum(['published', 'coming_soon', 'draft', 'archived']).default('published'),
});

export const sessionInputSchema = z.object({
  courseId: z.number().int().positive(),
  title: z.string().trim().min(3).max(180),
  startDate: z.string().trim().max(40).nullable().optional(),
  endDate: z.string().trim().max(40).nullable().optional(),
  scheduleNote: z.string().trim().max(300).optional().default(''),
  capacity: z.number().int().min(1).max(1000).default(20),
  status: z.enum(['planned', 'open', 'full', 'completed', 'cancelled']).default('open'),
});

export const lessonInputSchema = z.object({
  courseId: z.number().int().positive(),
  title: z.string().trim().min(3).max(200),
  content: z.string().trim().max(12000).default(''),
  videoUrl: safeUrlSchema.optional().default(''),
  durationMinutes: z.number().int().min(1).max(600).default(30),
  position: z.number().int().min(1).max(500).default(1),
  isPreview: z.boolean().default(false),
});

export const resourceInputSchema = z.object({
  courseId: z.number().int().positive(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(500).optional().default(''),
  filePath: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .refine((v) => !v.includes('/') && !v.includes('\\') && !v.includes('..'), {
      message: 'Nom de fichier uniquement (sans chemin)',
    }),
  fileType: z.string().trim().min(1).max(20).default('MD'),
  visibility: z.enum(['enrolled', 'public', 'admin']).default('enrolled'),
});

export const productInputSchema = z.object({
  title: z.string().trim().min(3).max(200),
  titleEn: z.string().trim().max(200).optional().default(''),
  slug: z.string().trim().max(120).optional(),
  description: z.string().trim().min(10).max(4000),
  descriptionEn: z.string().trim().max(4000).optional().default(''),
  category: z.string().trim().min(2).max(120),
  price: z.number().int().min(0).max(50000000),
  imageUrl: safeUrlSchema.optional().default(''),
  previewSummary: z.string().trim().max(600).optional().default(''),
  fileFormat: z.string().trim().max(60).default('PDF / MD'),
  storagePath: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .refine((v) => !v.includes('/') && !v.includes('\\') && !v.includes('..'), {
      message: 'Nom de fichier privé invalide',
    }),
  featured: z.boolean().optional().default(false),
  isDemo: z.boolean().optional().default(false),
  status: z.enum(['published', 'draft', 'archived']).default('published'),
});

export const serviceInputSchema = z.object({
  title: z.string().trim().min(3).max(200),
  titleEn: z.string().trim().max(200).optional().default(''),
  category: z.string().trim().min(2).max(140),
  shortPresentation: z.string().trim().min(10).max(600),
  shortPresentationEn: z.string().trim().max(600).optional().default(''),
  description: z.string().trim().min(10).max(4000),
  descriptionEn: z.string().trim().max(4000).optional().default(''),
  benefits: z.array(z.string().trim().min(1).max(250)).default([]),
  imageUrl: safeUrlSchema.optional().default(''),
  position: z.number().int().min(1).max(200).default(1),
  isActive: z.boolean().default(true),
  isDemo: z.boolean().default(false),
});

export const testimonialInputSchema = z.object({
  authorName: z.string().trim().min(2).max(120),
  authorRole: z.string().trim().min(2).max(140),
  organization: z.string().trim().max(140).optional().default(''),
  quoteFr: z.string().trim().min(10).max(1000),
  quoteEn: z.string().trim().max(1000).optional().default(''),
  context: z.string().trim().max(100).default('Ludo Academy'),
  isVisible: z.boolean().default(true),
  isDemo: z.boolean().default(false),
  position: z.number().int().min(1).max(100).default(1),
});

export const siteSettingsInputSchema = z.object({
  brandName: z.string().trim().min(2).max(120),
  sloganFr: z.string().trim().min(2).max(180),
  sloganEn: z.string().trim().min(2).max(180),
  logoUrl: safeUrlSchema.optional().default(''),
  heroTitleFr: z.string().trim().min(5).max(220),
  heroTitleEn: z.string().trim().min(5).max(220),
  heroSubtitleFr: z.string().trim().min(10).max(600),
  heroSubtitleEn: z.string().trim().min(10).max(600),
  contactEmail: z.string().trim().max(160).optional().default(''),
  contactPhone: z.string().trim().max(80).optional().default(''),
  whatsappNumber: z.string().trim().max(40).optional().default(''),
  address: z.string().trim().max(240).optional().default(''),
  cityCountry: z.string().trim().max(120).optional().default(''),
  linkedinUrl: safeUrlSchema.optional().default(''),
  facebookUrl: safeUrlSchema.optional().default(''),
  instagramUrl: safeUrlSchema.optional().default(''),
  xUrl: safeUrlSchema.optional().default(''),
  youtubeUrl: safeUrlSchema.optional().default(''),
  airtelMoneyInstructions: z.string().trim().max(1000).optional().default(''),
  moovMoneyInstructions: z.string().trim().max(1000).optional().default(''),
  bankTransferInstructions: z.string().trim().max(1000).optional().default(''),
  manualPaymentNoticeFr: z.string().trim().max(1000).optional().default(''),
  manualPaymentNoticeEn: z.string().trim().max(1000).optional().default(''),
});

export const downloadTokenRequestSchema = z.object({
  kind: z.enum(['product', 'resource']),
  itemId: z.number().int().positive(),
});

export const beneficiaryInputSchema = z.object({
  code: z.string().trim().min(2).max(40).optional(),
  methodType: z.enum(['mobile_money', 'bank_transfer', 'bank_card', 'other']).default('mobile_money'),
  operatorName: z.string().trim().min(2, 'Opérateur ou banque requis').max(120),
  operatorVerified: z.boolean().default(false),
  accountKind: z.enum(['personal_provisional', 'merchant_official']).default('personal_provisional'),
  beneficiaryName: z.string().trim().min(2, 'Nom du bénéficiaire requis').max(160),
  receptionNumber: z.string().trim().max(120).default(''),
  bankName: z.string().trim().max(140).optional().default(''),
  accountNumber: z.string().trim().max(120).optional().default(''),
  iban: z.string().trim().max(80).optional().default(''),
  swiftBic: z.string().trim().max(40).optional().default(''),
  branchName: z.string().trim().max(140).optional().default(''),
  isActive: z.boolean().default(true),
  instructions: z.string().trim().max(1500).default(''),
  apiProviderSlug: z.string().trim().max(60).optional().default(''),
  apiIntegrationStatus: z.enum(['manual', 'sandbox', 'live']).optional().default('manual'),
  note: z.string().trim().max(400).optional().default(''),
});

export const beneficiaryUpdateSchema = beneficiaryInputSchema.partial().extend({
  markVerified: z.boolean().optional(),
  migrateToMerchant: z.boolean().optional(),
  note: z.string().trim().max(400).optional().default(''),
});

export const feeRuleInputSchema = z.object({
  scopeType: z.enum(['global', 'course', 'product', 'payment_method']),
  scopeTargetId: z.number().int().positive().nullable().optional(),
  scopeTargetKey: z.string().trim().max(60).nullable().optional(),
  label: z.string().trim().min(2, 'Libellé requis').max(180),
  ratePercent: z
    .number()
    .min(5, 'Les frais de service doivent être compris entre 5 % et 10 %.')
    .max(10, 'Les frais de service doivent être compris entre 5 % et 10 %.'),
  isActive: z.boolean().default(true),
  reason: z.string().trim().max(400).optional().default(''),
});

export const feeRuleUpdateSchema = z.object({
  label: z.string().trim().min(2).max(180).optional(),
  ratePercent: z
    .number()
    .min(5, 'Les frais de service doivent être compris entre 5 % et 10 %.')
    .max(10, 'Les frais de service doivent être compris entre 5 % et 10 %.')
    .optional(),
  isActive: z.boolean().optional(),
  reason: z.string().trim().max(400).optional().default(''),
});

export const fraudAlertUpdateSchema = z.object({
  status: z.enum(['open', 'investigating', 'resolved', 'dismissed']),
  resolutionNote: z.string().trim().max(600).optional().default(''),
});

export const accountStatusUpdateSchema = z.object({
  accountStatus: z.enum(['active', 'suspended', 'restricted']),
  reason: z.string().trim().max(400).optional().default(''),
});

export const feeSimulateSchema = z.object({
  baseAmount: z.number().min(0).max(500000000),
  courseId: z.number().int().positive().nullable().optional(),
  productId: z.number().int().positive().nullable().optional(),
  paymentMethod: paymentMethodEnum.optional().default('airtel_money'),
});

export const adminUserProfileUpdateSchema = z.object({
  fullName: z.string().trim().min(2, 'Nom complet requis (min. 2 caractères)').max(140),
  phone: z.string().trim().max(40).optional().default(''),
});

export const adminAiChatSchema = z.object({
  message: z.string().trim().min(1, 'Veuillez saisir une question.').max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(4000),
      })
    )
    .max(12)
    .optional()
    .default([]),
});


