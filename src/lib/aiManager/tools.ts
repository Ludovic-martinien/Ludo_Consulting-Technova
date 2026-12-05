import { and, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  aiMemory,
  aiUsage,
  contactMessages,
  courses,
  enrollments,
  fraudAlerts,
  lessons,
  orders,
  paymentBeneficiaries,
  payments,
  products,
  profiles,
  serviceRequests,
  services,
} from '../../db/schema.ts';
import { getMainSiteSettings } from '../../db/repository.ts';
import { buildAuthorizedAdminSnapshot } from '../geminiAdmin.ts';

/**
 * HARD-LOCKED ACTIONS: No agent, regardless of autonomy level (1, 2, or 3),
 * can ever execute these operations autonomously.
 */
export const FORBIDDEN_AUTONOMOUS_ACTIONS = new Set([
  'confirm_payment',
  'refund_payment',
  'delete_payment',
  'modify_beneficiary',
  'change_user_role',
  'suspend_admin',
  'modify_fee_bounds',
  'delete_user',
  'delete_course',
  'delete_product',
  'delete_order',
  'raw_sql',
]);

/** Wrap untrusted user / visitor / prospect text to mitigate prompt injection */
export function wrapUntrustedText(label: string, raw: string, maxLen = 2000): string {
  const cleaned = String(raw || '')
    .replace(/<\/?untrusted_[^>]*>/gi, '')
    .slice(0, maxLen)
    .trim();
  return `<untrusted_${label}>\n${cleaned}\n</untrusted_${label}>`;
}

/** Load active operational memory strictly labeled by trust level */
export async function loadScopedMemory(agentId: number | null) {
  const now = new Date();
  const rows = await db
    .select({
      id: aiMemory.id,
      title: aiMemory.title,
      content: aiMemory.content,
      category: aiMemory.category,
      trustLevel: aiMemory.trustLevel,
      agentId: aiMemory.agentId,
    })
    .from(aiMemory)
    .where(
      and(
        eq(aiMemory.isActive, true),
        agentId
          ? or(isNull(aiMemory.agentId), eq(aiMemory.agentId, agentId))
          : isNull(aiMemory.agentId),
        or(isNull(aiMemory.expiresAt), gte(aiMemory.expiresAt, now))
      )
    )
    .orderBy(desc(aiMemory.updatedAt))
    .limit(20);

  return {
    official: rows.filter((r) => r.trustLevel === 'official'),
    validated: rows.filter((r) => r.trustLevel === 'validated'),
    temporary: rows.filter((r) => r.trustLevel === 'temporary'),
    proposals: rows.filter((r) => r.trustLevel === 'ai_proposal'),
  };
}

/** Controlled read-only tool for Admin & Business missions */
export async function toolReadDailyReportData(days = 1) {
  const now = new Date();
  const since = new Date(now.getTime() - Math.max(1, Math.min(90, days)) * 86_400_000);

  const [
    snapshot,
    recentEnrollments,
    recentOrders,
    recentPayments,
    pendingPayments,
    recentQuotes,
    recentMessages,
    openAlerts,
  ] = await Promise.all([
    buildAuthorizedAdminSnapshot(),
    db
      .select({
        id: enrollments.id,
        enrollmentNumber: enrollments.enrollmentNumber,
        enrollmentStatus: enrollments.enrollmentStatus,
        paymentStatus: enrollments.paymentStatus,
        amountDue: enrollments.amountDue,
        progress: enrollments.progress,
        courseTitle: courses.title,
        userName: profiles.fullName,
        createdAt: enrollments.createdAt,
      })
      .from(enrollments)
      .leftJoin(courses, eq(enrollments.courseId, courses.id))
      .leftJoin(profiles, eq(enrollments.userId, profiles.id))
      .where(gte(enrollments.createdAt, since))
      .orderBy(desc(enrollments.createdAt))
      .limit(25),
    db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        orderStatus: orders.orderStatus,
        totalAmount: orders.totalAmount,
        serviceFeeAmount: orders.serviceFeeAmount,
        userName: profiles.fullName,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .leftJoin(profiles, eq(orders.userId, profiles.id))
      .where(gte(orders.createdAt, since))
      .orderBy(desc(orders.createdAt))
      .limit(25),
    db
      .select({
        id: payments.id,
        transactionReference: payments.transactionReference,
        paymentMethod: payments.paymentMethod,
        paymentStatus: payments.paymentStatus,
        amount: payments.amount,
        serviceFeeAmount: payments.serviceFeeAmount,
        hasProof: sql<boolean>`coalesce(length(${payments.clientProofReference}), 0) > 0`,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .where(gte(payments.createdAt, since))
      .orderBy(desc(payments.createdAt))
      .limit(25),
    db
      .select({
        id: payments.id,
        transactionReference: payments.transactionReference,
        paymentMethod: payments.paymentMethod,
        paymentStatus: payments.paymentStatus,
        amount: payments.amount,
        hasProof: sql<boolean>`coalesce(length(${payments.clientProofReference}), 0) > 0`,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .where(inArray(payments.paymentStatus, ['pending', 'processing']))
      .orderBy(desc(payments.createdAt))
      .limit(25),
    db
      .select({
        id: serviceRequests.id,
        referenceCode: serviceRequests.referenceCode,
        fullName: serviceRequests.fullName,
        company: serviceRequests.company,
        serviceType: serviceRequests.serviceType,
        estimatedBudget: serviceRequests.estimatedBudget,
        requestedDeadline: serviceRequests.requestedDeadline,
        requestStatus: serviceRequests.requestStatus,
        description: serviceRequests.description,
        createdAt: serviceRequests.createdAt,
      })
      .from(serviceRequests)
      .orderBy(desc(serviceRequests.createdAt))
      .limit(15),
    db
      .select({
        id: contactMessages.id,
        fullName: contactMessages.fullName,
        email: contactMessages.email,
        subject: contactMessages.subject,
        status: contactMessages.status,
        message: contactMessages.message,
        createdAt: contactMessages.createdAt,
      })
      .from(contactMessages)
      .orderBy(desc(contactMessages.createdAt))
      .limit(15),
    db
      .select({
        id: fraudAlerts.id,
        alertType: fraudAlerts.alertType,
        severity: fraudAlerts.severity,
        title: fraudAlerts.title,
        status: fraudAlerts.status,
        createdAt: fraudAlerts.createdAt,
      })
      .from(fraudAlerts)
      .where(inArray(fraudAlerts.status, ['open', 'investigating']))
      .orderBy(desc(fraudAlerts.createdAt))
      .limit(15),
  ]);

  return {
    windowDays: days,
    sinceIso: since.toISOString(),
    generatedAt: now.toISOString(),
    kpis: snapshot.kpis,
    paymentMethodsConfig: snapshot.paymentMethodsConfig,
    coursesPerformance: snapshot.coursesPerformance.slice(0, 10),
    recentEnrollmentsInWindow: recentEnrollments,
    recentOrdersInWindow: recentOrders,
    recentPaymentsInWindow: recentPayments,
    allPendingOrProcessingPayments: pendingPayments,
    latestServiceRequests: recentQuotes.map((q) => ({
      ...q,
      description: q.description.slice(0, 320),
    })),
    latestContactMessages: recentMessages.map((m) => ({
      ...m,
      message: m.message.slice(0, 320),
    })),
    openFraudAlerts: openAlerts,
  };
}

/** Controlled tool: read incomplete enrollments across LUDO ACADEMY */
export async function toolReadIncompleteEnrollments() {
  const rows = await db
    .select({
      id: enrollments.id,
      enrollmentNumber: enrollments.enrollmentNumber,
      enrollmentStatus: enrollments.enrollmentStatus,
      paymentStatus: enrollments.paymentStatus,
      amountDue: enrollments.amountDue,
      progress: enrollments.progress,
      courseTitle: courses.title,
      userName: profiles.fullName,
      userEmail: profiles.email,
      userPhone: profiles.phone,
      createdAt: enrollments.createdAt,
    })
    .from(enrollments)
    .leftJoin(courses, eq(enrollments.courseId, courses.id))
    .leftJoin(profiles, eq(enrollments.userId, profiles.id))
    .where(
      or(
        eq(enrollments.enrollmentStatus, 'pending'),
        inArray(enrollments.paymentStatus, ['pending', 'processing', 'failed'])
      )
    )
    .orderBy(desc(enrollments.createdAt))
    .limit(40);

  return rows.map((r) => ({
    ...r,
    ageHours: Math.round((Date.now() - new Date(r.createdAt).getTime()) / 3_600_000),
    missingPhone: !r.userPhone || r.userPhone.trim().length < 6,
  }));
}

/** Controlled tool: strictly public official catalog for LUDO AI CLIENT (zero PII!) */
export async function toolReadPublicCatalog() {
  const [site, publishedCourses, publishedServices, publishedProducts, activeBeneficiaries] =
    await Promise.all([
      getMainSiteSettings(),
      db
        .select({
          title: courses.title,
          slug: courses.slug,
          category: courses.category,
          level: courses.level,
          duration: courses.duration,
          priceXaf: courses.price,
          status: courses.status,
          description: courses.description,
        })
        .from(courses)
        .where(inArray(courses.status, ['published', 'coming_soon']))
        .orderBy(desc(courses.createdAt))
        .limit(25),
      db
        .select({
          title: services.title,
          category: services.category,
          shortPresentation: services.shortPresentation,
          benefits: services.benefits,
        })
        .from(services)
        .where(eq(services.isActive, true))
        .limit(20),
      db
        .select({
          title: products.title,
          slug: products.slug,
          category: products.category,
          priceXaf: products.price,
          fileFormat: products.fileFormat,
          previewSummary: products.previewSummary,
        })
        .from(products)
        .where(eq(products.status, 'published'))
        .limit(25),
      db
        .select({
          code: paymentBeneficiaries.code,
          methodType: paymentBeneficiaries.methodType,
          operatorName: paymentBeneficiaries.operatorName,
          operatorVerified: paymentBeneficiaries.operatorVerified,
          accountKind: paymentBeneficiaries.accountKind,
          receptionNumber: paymentBeneficiaries.receptionNumber,
        })
        .from(paymentBeneficiaries)
        .where(eq(paymentBeneficiaries.isActive, true)),
    ]);

  return {
    company: {
      brandName: site.brandName,
      slogan: site.sloganFr,
      contactEmail: site.contactEmail || 'ludo.consulting3@gmail.com',
      contactPhone: site.contactPhone || '+241 06 65 42 35',
      whatsappNumber: site.whatsappNumber || '24106654235',
      cityCountry: site.cityCountry || 'Libreville, Gabon',
      address: site.address || '',
      currency: 'FCFA (XAF)',
      serviceFeesRule: 'Frais de service transparents entre 5 % et 10 %, calculés automatiquement lors de la commande.',
    },
    courses: publishedCourses,
    services: publishedServices,
    products: publishedProducts,
    paymentChannels: activeBeneficiaries.map((b) => ({
      code: b.code,
      methodType: b.methodType,
      operatorName: b.operatorVerified ? b.operatorName : 'Opérateur à vérifier',
      operatorVerified: b.operatorVerified,
      accountKind: b.accountKind,
      receptionNumber: b.receptionNumber,
    })),
  };
}

/** Controlled tool: strictly scoped learner curriculum (ONLY this user's own enrollments + published lessons!) */
export async function toolReadLearnerContext(userId: number, selectedCourseId?: number | null) {
  const myEnrollments = await db
    .select({
      enrollmentId: enrollments.id,
      courseId: enrollments.courseId,
      courseTitle: courses.title,
      courseLevel: courses.level,
      courseCategory: courses.category,
      courseObjectives: courses.objectives,
      courseProgram: courses.program,
      enrollmentStatus: enrollments.enrollmentStatus,
      paymentStatus: enrollments.paymentStatus,
      progress: enrollments.progress,
    })
    .from(enrollments)
    .innerJoin(courses, eq(enrollments.courseId, courses.id))
    .where(eq(enrollments.userId, userId))
    .orderBy(desc(enrollments.createdAt));

  const targetCourseIds =
    selectedCourseId && myEnrollments.some((e) => e.courseId === selectedCourseId)
      ? [selectedCourseId]
      : myEnrollments
          .filter((e) => e.enrollmentStatus === 'active' || e.enrollmentStatus === 'completed')
          .map((e) => e.courseId)
          .slice(0, 3);

  const courseLessons =
    targetCourseIds.length > 0
      ? await db
          .select({
            courseId: lessons.courseId,
            title: lessons.title,
            content: lessons.content,
            durationMinutes: lessons.durationMinutes,
            position: lessons.position,
          })
          .from(lessons)
          .where(inArray(lessons.courseId, targetCourseIds))
          .limit(35)
      : [];

  return {
    enrolledCoursesCount: myEnrollments.length,
    enrollments: myEnrollments.map((e) => ({
      courseId: e.courseId,
      title: e.courseTitle,
      level: e.courseLevel,
      category: e.courseCategory,
      status: e.enrollmentStatus,
      paymentStatus: e.paymentStatus,
      progressPct: e.progress,
      hasFullAccess:
        (e.enrollmentStatus === 'active' || e.enrollmentStatus === 'completed') &&
        e.paymentStatus === 'paid',
      objectives: e.courseObjectives,
      program: Array.isArray(e.courseProgram) ? e.courseProgram.slice(0, 10) : [],
    })),
    validatedLessons: courseLessons.map((l) => ({
      courseId: l.courseId,
      title: l.title,
      excerpt: (l.content || '').slice(0, 500),
      durationMinutes: l.durationMinutes,
      position: l.position,
    })),
  };
}

export interface GuardianFinding {
  dedupeKey: string;
  severity: 'info' | 'attention' | 'important' | 'critical';
  category: 'payment' | 'anomaly' | 'error' | 'lead' | 'system';
  title: string;
  details: string;
  count: number;
  samples: string[];
}

/** Deterministic operational & technical anomaly scan (zero hallucination, 100% real PostgreSQL data!) */
export async function toolRunGuardianAnomalyScan(): Promise<{
  scannedAt: string;
  findings: GuardianFinding[];
  metrics: {
    stalePendingPayments24h: number;
    staleProcessingProofs24h: number;
    blockedOrders48h: number;
    incompleteEnrollments48h: number;
    openFraudAlerts: number;
    criticalFraudAlerts: number;
    aiErrorsLast24h: number;
    unverifiedBeneficiaries: number;
    unreadUrgentMessages: number;
    pendingQuotes48h: number;
  };
}> {
  const now = Date.now();
  const h24 = new Date(now - 24 * 3_600_000);
  const h48 = new Date(now - 48 * 3_600_000);

  const [
    allPendingPayments,
    allPendingOrders,
    allPendingEnrollments,
    openFraud,
    recentAiErrors,
    unverifiedBens,
    unreadMsgs,
    newQuotes,
  ] = await Promise.all([
    db
      .select({
        ref: payments.transactionReference,
        status: payments.paymentStatus,
        amount: payments.amount,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .where(inArray(payments.paymentStatus, ['pending', 'processing'])),
    db
      .select({
        orderNumber: orders.orderNumber,
        status: orders.orderStatus,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(inArray(orders.orderStatus, ['pending', 'processing'])),
    db
      .select({
        ref: enrollments.enrollmentNumber,
        createdAt: enrollments.createdAt,
      })
      .from(enrollments)
      .where(eq(enrollments.enrollmentStatus, 'pending')),
    db
      .select({
        id: fraudAlerts.id,
        severity: fraudAlerts.severity,
        title: fraudAlerts.title,
      })
      .from(fraudAlerts)
      .where(inArray(fraudAlerts.status, ['open', 'investigating'])),
    db
      .select({
        id: aiUsage.id,
        errorCode: aiUsage.errorCode,
        model: aiUsage.model,
      })
      .from(aiUsage)
      .where(and(eq(aiUsage.success, false), gte(aiUsage.createdAt, h24))),
    db
      .select({
        code: paymentBeneficiaries.code,
        receptionNumber: paymentBeneficiaries.receptionNumber,
      })
      .from(paymentBeneficiaries)
      .where(
        and(eq(paymentBeneficiaries.isActive, true), eq(paymentBeneficiaries.operatorVerified, false))
      ),
    db
      .select({ id: contactMessages.id, subject: contactMessages.subject, createdAt: contactMessages.createdAt })
      .from(contactMessages)
      .where(eq(contactMessages.status, 'unread')),
    db
      .select({ ref: serviceRequests.referenceCode, createdAt: serviceRequests.createdAt })
      .from(serviceRequests)
      .where(eq(serviceRequests.requestStatus, 'new')),
  ]);

  const stalePending = allPendingPayments.filter(
    (p) => p.status === 'pending' && new Date(p.createdAt) < h24
  );
  const staleProcessing = allPendingPayments.filter(
    (p) => p.status === 'processing' && new Date(p.createdAt) < h24
  );
  const blockedOrders = allPendingOrders.filter((o) => new Date(o.createdAt) < h48);
  const incompleteEnrs = allPendingEnrollments.filter((e) => new Date(e.createdAt) < h48);
  const criticalFraud = openFraud.filter((f) => f.severity === 'critical' || f.severity === 'high');
  const staleQuotes = newQuotes.filter((q) => new Date(q.createdAt) < h48);

  const findings: GuardianFinding[] = [];

  if (criticalFraud.length > 0) {
    findings.push({
      dedupeKey: `guardian:fraud_critical:${criticalFraud.length}`,
      severity: 'critical',
      category: 'anomaly',
      title: `${criticalFraud.length} alerte(s) anti-fraude critique(s) ouverte(s)`,
      details:
        'Des alertes de sécurité prioritaires requièrent une inspection manuelle immédiate dans Sécurité & Audit.',
      count: criticalFraud.length,
      samples: criticalFraud.slice(0, 5).map((f) => `#${f.id} ${f.title}`),
    });
  } else if (openFraud.length > 0) {
    findings.push({
      dedupeKey: `guardian:fraud_open:${openFraud.length}`,
      severity: 'important',
      category: 'anomaly',
      title: `${openFraud.length} alerte(s) anti-fraude à examiner`,
      details: 'Des alertes de niveau faible ou moyen restent ouvertes dans le module Sécurité.',
      count: openFraud.length,
      samples: openFraud.slice(0, 5).map((f) => `#${f.id} ${f.title}`),
    });
  }

  if (staleProcessing.length > 0) {
    findings.push({
      dedupeKey: `guardian:stale_proofs:${staleProcessing.length}`,
      severity: 'important',
      category: 'payment',
      title: `${staleProcessing.length} justificatif(s) en vérification depuis plus de 24 h`,
      details:
        'Des clients ont transmis un justificatif de paiement sans décision humaine depuis plus de 24 heures.',
      count: staleProcessing.length,
      samples: staleProcessing.slice(0, 5).map((p) => p.ref),
    });
  }

  if (stalePending.length > 0) {
    findings.push({
      dedupeKey: `guardian:stale_pending_pay:${stalePending.length}`,
      severity: 'attention',
      category: 'payment',
      title: `${stalePending.length} paiement(s) en attente depuis plus de 24 h`,
      details: 'Transactions initiées sans justificatif confirmé au-delà de 24 h.',
      count: stalePending.length,
      samples: stalePending.slice(0, 5).map((p) => p.ref),
    });
  }

  if (blockedOrders.length > 0) {
    findings.push({
      dedupeKey: `guardian:blocked_orders:${blockedOrders.length}`,
      severity: 'attention',
      category: 'anomaly',
      title: `${blockedOrders.length} commande(s) LUDO SHOP bloquée(s) (> 48 h)`,
      details: 'Commandes restées en attente ou vérification depuis plus de 48 heures.',
      count: blockedOrders.length,
      samples: blockedOrders.slice(0, 5).map((o) => o.orderNumber),
    });
  }

  if (incompleteEnrs.length > 0) {
    findings.push({
      dedupeKey: `guardian:incomplete_enr:${incompleteEnrs.length}`,
      severity: 'attention',
      category: 'anomaly',
      title: `${incompleteEnrs.length} inscription(s) incomplète(s) (> 48 h)`,
      details: 'Inscriptions LUDO ACADEMY en attente d’activation depuis plus de 48 heures.',
      count: incompleteEnrs.length,
      samples: incompleteEnrs.slice(0, 5).map((e) => e.ref),
    });
  }

  if (recentAiErrors.length >= 3) {
    findings.push({
      dedupeKey: `guardian:ai_errors:${Math.floor(recentAiErrors.length / 3)}`,
      severity: recentAiErrors.length >= 10 ? 'critical' : 'important',
      category: 'error',
      title: `${recentAiErrors.length} erreur(s) API IA sur les dernières 24 h`,
      details: 'Vérifiez les quotas, la clé API serveur ou la disponibilité du fournisseur IA.',
      count: recentAiErrors.length,
      samples: recentAiErrors.slice(0, 5).map((e) => `${e.model}:${e.errorCode || 'ERR'}`),
    });
  }

  if (staleQuotes.length > 0) {
    findings.push({
      dedupeKey: `guardian:stale_quotes:${staleQuotes.length}`,
      severity: 'attention',
      category: 'lead',
      title: `${staleQuotes.length} demande(s) de devis non traitée(s) (> 48 h)`,
      details: 'Prospects LUDO TECH en attente d’étude depuis plus de 48 heures.',
      count: staleQuotes.length,
      samples: staleQuotes.slice(0, 5).map((q) => q.ref),
    });
  }

  if (unverifiedBens.length > 0) {
    findings.push({
      dedupeKey: `guardian:unverified_ben:${unverifiedBens.length}`,
      severity: 'info',
      category: 'system',
      title: `${unverifiedBens.length} numéro(s) Mobile Money provisoire(s) à opérateur non vérifié`,
      details:
        'Confirmez manuellement l’opérateur (Airtel / Moov) dans Gestion des paiements dès validation.',
      count: unverifiedBens.length,
      samples: unverifiedBens.map((b) => `${b.code} (${b.receptionNumber || 'n/a'})`),
    });
  }

  return {
    scannedAt: new Date().toISOString(),
    findings,
    metrics: {
      stalePendingPayments24h: stalePending.length,
      staleProcessingProofs24h: staleProcessing.length,
      blockedOrders48h: blockedOrders.length,
      incompleteEnrollments48h: incompleteEnrs.length,
      openFraudAlerts: openFraud.length,
      criticalFraudAlerts: criticalFraud.length,
      aiErrorsLast24h: recentAiErrors.length,
      unverifiedBeneficiaries: unverifiedBens.length,
      unreadUrgentMessages: unreadMsgs.length,
      pendingQuotes48h: staleQuotes.length,
    },
  };
}
