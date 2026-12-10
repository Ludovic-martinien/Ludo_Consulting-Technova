import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, asc, desc, eq, inArray, ne, or, sql } from 'drizzle-orm';
import { checkDatabaseHealth, db, pool } from './src/db/index.ts';
import {
  contactMessages,
  courses,
  courseSessions,
  customers,
  enrollments,
  lessons,
  notifications,
  orderItems,
  orders,
  payments,
  paymentWebhookEvents,
  products,
  profiles,
  resources,
  serviceRequests,
  services,
  siteSettings,
  storedFiles,
  testimonials,
} from './src/db/schema.ts';
import { createUserNotification, getMainSiteSettings } from './src/db/repository.ts';
import {
  optionalAuth,
  requireAuth,
  requirePermission,
  requireRole,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { createRateLimiter } from './src/middleware/rateLimit.ts';
import { getRolePermissions } from './src/lib/rbac.ts';
import {
  applyPaymentStatusTransition,
  PaymentEngineError,
  recordAmountOrCurrencyMismatchAlert,
  verifySignedWebhook,
} from './src/lib/payments/paymentEngine.ts';
import {
  mapProviderStatusToDb,
  parseExactXafAmount,
} from './src/lib/payments/paymentStateMachine.ts';
import { getSasPayConfig } from './src/lib/payments/saspayClient.ts';
import {
  generateReference,
  PRIVATE_STORAGE_DIR,
  resolvePrivateFilePath,
  signDownloadToken,
  slugify,
  verifyDownloadToken,
} from './src/lib/security.ts';
import {
  contactMessageSchema,
  courseInputSchema,
  createEnrollmentSchema,
  createOrderSchema,
  downloadTokenRequestSchema,
  lessonInputSchema,
  productInputSchema,
  profileUpdateSchema,
  resourceInputSchema,
  reviewPaymentSchema,
  roleEnum,
  serviceInputSchema,
  serviceRequestSchema,
  sessionInputSchema,
  siteSettingsInputSchema,
  submitPaymentProofSchema,
  testimonialInputSchema,
} from './src/lib/validators.ts';
import {
  calculateServerFee,
  notifyAllAdmins,
  resolveDefaultBeneficiary,
  runFraudDetectionScan,
  writeAuditLog,
} from './src/lib/fintech.ts';
import { registerAdminFintechRoutes } from './src/server/adminFintechRoutes.ts';
import { registerAiManagerRoutes } from './src/server/aiManagerRoutes.ts';
import { registerLiveClassRoutes } from './src/server/liveClassRoutes.ts';
import { registerRefundAndSecurityRoutes } from './src/server/refundAndSecurityRoutes.ts';
import { liveHub } from './src/lib/liveClass/hub.ts';
import {
  computePaymentExpiry,
  formatBeneficiaryLabel,
  registerCheckoutPaymentRoutes,
  resolveBeneficiaryForCheckout,
} from './src/server/checkoutPaymentRoutes.ts';
import {
  dispatchAiEvent,
  getAiWorkerMode,
  startAiBackgroundWorker,
  stopAiBackgroundWorker,
} from './src/lib/aiManager/engine.ts';
import { getPrivateStorageStatus } from './src/lib/storage/privateFileStore.ts';
import {
  activeFirebaseAdminProjectId,
  allowedFirebaseAdminProjectIds,
  firebaseAdminProjectSource,
} from './src/lib/firebase-admin.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function parsePositiveInt(raw: string): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function getParam(req: Request, name: string): string {
  const val = req.params[name];
  return Array.isArray(val) ? val[0] || '' : val || '';
}

function formatZodError(err: { issues?: Array<{ path: PropertyKey[]; message: string }> }): string {
  const first = err.issues?.[0];
  if (!first) return 'Données invalides.';
  return first.message || 'Données invalides.';
}

async function checkProductEntitlement(userId: number, userRole: string, productId: number): Promise<boolean> {
  if (userRole === 'admin') return true;
  const rows = await db
    .select({ id: orderItems.id })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(
      and(
        eq(orders.userId, userId),
        eq(orders.orderStatus, 'paid'),
        eq(orderItems.productId, productId)
      )
    )
    .limit(1);
  return rows.length > 0;
}

async function checkResourceEntitlement(
  userId: number,
  userRole: string,
  resourceRow: { courseId: number; visibility: string }
): Promise<boolean> {
  if (userRole === 'admin' || userRole === 'instructor') return true;
  if (resourceRow.visibility === 'public') return true;
  if (resourceRow.visibility === 'admin') return false;

  const rows = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(
        eq(enrollments.userId, userId),
        eq(enrollments.courseId, resourceRow.courseId),
        inArray(enrollments.enrollmentStatus, ['active', 'completed']),
        eq(enrollments.paymentStatus, 'paid')
      )
    )
    .limit(1);
  return rows.length > 0;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Optional strict allowlist CORS for split frontend/backend deployments (e.g. Vercel -> Cloud Run)
  const allowedOrigins = new Set(
    (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((item) => item.trim().replace(/\/+$/, ''))
      .filter(Boolean)
  );

  // Security headers (never set X-Frame-Options to keep iframe preview functional)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader(
      'Permissions-Policy',
      'camera=(self), microphone=(self), display-capture=(self), geolocation=()'
    );

    const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.replace(/\/+$/, '') : '';
    if (reqOrigin && allowedOrigins.has(reqOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Authorization, Content-Type, X-Live-Room-Token, X-Cron-Secret, Cache-Control, Pragma, X-Requested-With'
      );
      res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Length');
      res.setHeader('Access-Control-Max-Age', '86400');
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
    } else if (req.method === 'OPTIONS' && reqOrigin) {
      res.setHeader('Vary', 'Origin');
      return res.status(204).end();
    }
    return next();
  });

  // Strictly block direct HTTP access to private files, SQL migrations, and hidden dotfiles (dev & prod)
  app.use((req, res, next) => {
    const p = req.path.toLowerCase();
    if (
      p === '/private_storage' ||
      p.startsWith('/private_storage/') ||
      p === '/supabase' ||
      p.startsWith('/supabase/') ||
      p === '/drizzle' ||
      p.startsWith('/drizzle/') ||
      p.includes('/.env')
    ) {
      return res.status(403).json({ error: 'Accès direct interdit aux ressources privées.' });
    }
    return next();
  });

  // Preserve rawBody for payment webhook HMAC verification while skipping routes
  // that mount their own larger JSON parser or raw text webhook parser.
  const defaultJsonParser = express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
    },
  });
  app.use((req, res, next) => {
    if (
      req.method === 'POST' &&
      (/^\/api\/payments\/\d+\/submit-proof\/?$/.test(req.path) ||
        /^\/api\/files\/private\/?$/.test(req.path) ||
        /^\/api\/live\/sessions\/\d+\/documents\/?$/.test(req.path) ||
        /^\/api\/live\/sessions\/\d+\/recordings\/stop\/?$/.test(req.path) ||
        /^\/api\/live\/webhooks\/livekit\/?$/.test(req.path))
    ) {
      return next();
    }
    return defaultJsonParser(req, res, next);
  });

  // Rate limiters on sensitive endpoints
  const publicFormLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20, keyPrefix: 'form' });
  const transactionLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 30, keyPrefix: 'tx' });
  const downloadLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, max: 40, keyPrefix: 'dl' });
  const webhookLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 60, keyPrefix: 'wh' });

  // =========================================================================
  // SEO: robots.txt & dynamic sitemap.xml
  // =========================================================================
  app.get('/robots.txt', (req, res) => {
    const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /espace',
        'Disallow: /api/',
        `Sitemap: ${baseUrl}/sitemap.xml`,
      ].join('\n')
    );
  });

  app.get('/sitemap.xml', async (req, res) => {
    const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    const staticPaths = [
      '/',
      '/a-propos',
      '/academy',
      '/solutions',
      '/market',
      '/contact',
      '/faq',
      '/confidentialite',
      '/cgu',
      '/mentions-legales',
    ];
    let dynamicPaths: string[] = [];
    try {
      const [courseRows, productRows] = await Promise.all([
        db
          .select({ slug: courses.slug })
          .from(courses)
          .where(inArray(courses.status, ['published', 'coming_soon'])),
        db
          .select({ slug: products.slug })
          .from(products)
          .where(eq(products.status, 'published')),
      ]);
      dynamicPaths = [
        ...courseRows.map((c) => `/academy/${encodeURIComponent(c.slug)}`),
        ...productRows.map((p) => `/market/${encodeURIComponent(p.slug)}`),
      ];
    } catch (error) {
      console.error('Sitemap dynamic query fallback:', error);
    }

    const urls = [...staticPaths, ...dynamicPaths]
      .map(
        (p) =>
          `  <url><loc>${baseUrl}${p}</loc><changefreq>${p === '/' ? 'weekly' : 'monthly'}</changefreq></url>`
      )
      .join('\n');

    res
      .type('application/xml')
      .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`);
  });

  // =========================================================================
  // PWA CACHE-CONTROL HEADERS & CENTRALIZED VERSION ENDPOINT
  // =========================================================================
  app.use((req, res, next) => {
    const p = req.path;
    if (p === '/sw.js' || p === '/dev-sw.js' || p === '/registerSW.js') {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Service-Worker-Allowed', '/');
      res.setHeader('X-Content-Type-Options', 'nosniff');
    } else if (p === '/version.json' || p === '/api/app-version') {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    } else if (p === '/manifest.webmanifest') {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    }
    return next();
  });

  app.get('/manifest.json', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    return res.redirect(302, '/manifest.webmanifest');
  });

  // =========================================================================
  // API ROOT & CLOUD RUN HEALTH / READINESS PROBES
  // =========================================================================
  app.get('/api', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      service: 'Ludo_Consulting-TechNova API',
      status: 'ok',
      environment: IS_PROD ? 'production' : 'development',
      endpoints: {
        health: '/api/health',
        ready: '/api/health/ready',
        version: '/api/app-version',
        courses: '/api/public/courses',
        services: '/api/public/services',
        products: '/api/public/products',
      },
      timestamp: new Date().toISOString(),
    });
  });

  // Fast liveness probes for Docker & Google Cloud Run startup/liveness checks
  const healthHandler = (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      status: 'ok',
      service: 'ludo-consulting-technova-api',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  };
  app.get('/api/health', healthHandler);
  app.get('/health', healthHandler);

  // Readiness probe verifying live PostgreSQL Cloud SQL connectivity & runtime mode
  app.get('/api/health/ready', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const dbStatus = await checkDatabaseHealth();
    const storageStatus = getPrivateStorageStatus();
    const ready =
      dbStatus.ok &&
      (storageStatus.backend === 'postgres_blob' || storageStatus.bucketConfigured);

    return res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'degraded',
      database: dbStatus,
      storage: storageStatus,
      aiWorkerMode: getAiWorkerMode(),
      firebaseProjectConfigured: Boolean(activeFirebaseAdminProjectId),
      firebaseProjectId: activeFirebaseAdminProjectId,
      firebaseAllowedProjectIds: allowedFirebaseAdminProjectIds,
      firebaseProjectSource: firebaseAdminProjectSource,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/app-version', (_req, res) => {
    const candidates = IS_PROD
      ? [path.resolve(__dirname, 'dist/version.json'), path.resolve(__dirname, 'public/version.json')]
      : [path.resolve(__dirname, 'public/version.json'), path.resolve(__dirname, 'dist/version.json')];

    for (const filePath of candidates) {
      try {
        if (fs.existsSync(filePath)) {
          const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, unknown>;
          return res.json({
            ...parsed,
            serverTime: new Date().toISOString(),
          });
        }
      } catch {
        // try next candidate
      }
    }

    const pkgVersion = (() => {
      try {
        const pkg = JSON.parse(
          fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8')
        ) as { version?: string };
        return pkg.version || '1.0.0';
      } catch {
        return '1.0.0';
      }
    })();

    const commitSha = (process.env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 8);
    return res.json({
      name: 'Ludo_Consulting-Academy',
      shortName: 'Ludo Academy',
      version: pkgVersion,
      buildId: `${pkgVersion}-${commitSha}`,
      commitSha,
      publishedAt: new Date().toISOString(),
      environment: process.env.VERCEL_ENV || (IS_PROD ? 'production' : 'development'),
      releaseNotes: 'Version active synchronisée avec le serveur.',
      serverTime: new Date().toISOString(),
    });
  });

  // =========================================================================
  // PUBLIC API ROUTES
  // =========================================================================
  app.get('/api/public/settings', async (_req, res) => {
    try {
      const settings = await getMainSiteSettings();
      return res.json(settings);
    } catch (error) {
      console.error('GET /api/public/settings error:', error);
      return res.status(500).json({ error: 'Impossible de charger les paramètres du site.' });
    }
  });

  app.get('/api/public/home', async (_req, res) => {
    try {
      const [settings, courseRows, sessionRows, serviceRows, productRows, testimonialRows] =
        await Promise.all([
          getMainSiteSettings(),
          db
            .select()
            .from(courses)
            .where(inArray(courses.status, ['published', 'coming_soon']))
            .orderBy(desc(courses.featured), asc(courses.id)),
          db.select().from(courseSessions).orderBy(asc(courseSessions.id)),
          db
            .select()
            .from(services)
            .where(eq(services.isActive, true))
            .orderBy(asc(services.position)),
          db
            .select({
              id: products.id,
              title: products.title,
              titleEn: products.titleEn,
              slug: products.slug,
              description: products.description,
              descriptionEn: products.descriptionEn,
              category: products.category,
              price: products.price,
              currency: products.currency,
              imageUrl: products.imageUrl,
              previewSummary: products.previewSummary,
              fileFormat: products.fileFormat,
              featured: products.featured,
              isDemo: products.isDemo,
              status: products.status,
            })
            .from(products)
            .where(eq(products.status, 'published'))
            .orderBy(desc(products.featured), asc(products.id)),
          db
            .select()
            .from(testimonials)
            .where(eq(testimonials.isVisible, true))
            .orderBy(asc(testimonials.position)),
        ]);

      const activeEnrollments = await db
        .select({
          sessionId: enrollments.sessionId,
          count: sql<number>`count(*)::int`,
        })
        .from(enrollments)
        .where(ne(enrollments.enrollmentStatus, 'cancelled'))
        .groupBy(enrollments.sessionId);

      const sessionCountMap = new Map<number, number>();
      for (const row of activeEnrollments) {
        if (row.sessionId !== null) sessionCountMap.set(row.sessionId, row.count);
      }

      const featuredCourse = courseRows[0] || null;
      const featuredSessions = featuredCourse
        ? sessionRows
            .filter((s) => s.courseId === featuredCourse.id)
            .map((s) => ({
              ...s,
              enrolledCount: sessionCountMap.get(s.id) || 0,
              seatsRemaining: Math.max(0, s.capacity - (sessionCountMap.get(s.id) || 0)),
            }))
        : [];

      return res.json({
        settings,
        featuredCourse: featuredCourse ? { ...featuredCourse, sessions: featuredSessions } : null,
        coursesCount: courseRows.length,
        upcomingCourses: courseRows.slice(1, 5),
        services: serviceRows.slice(0, 6),
        totalServicesCount: serviceRows.length,
        featuredProducts: productRows.slice(0, 4),
        totalProductsCount: productRows.length,
        testimonials: testimonialRows,
      });
    } catch (error) {
      console.error('GET /api/public/home error:', error);
      return res.status(500).json({ error: 'Impossible de charger la page d’accueil.' });
    }
  });

  app.get('/api/public/courses', async (_req, res) => {
    try {
      const [courseRows, sessionRows, counts] = await Promise.all([
        db
          .select()
          .from(courses)
          .where(inArray(courses.status, ['published', 'coming_soon']))
          .orderBy(desc(courses.featured), asc(courses.id)),
        db.select().from(courseSessions).orderBy(asc(courseSessions.id)),
        db
          .select({
            sessionId: enrollments.sessionId,
            count: sql<number>`count(*)::int`,
          })
          .from(enrollments)
          .where(ne(enrollments.enrollmentStatus, 'cancelled'))
          .groupBy(enrollments.sessionId),
      ]);

      const countMap = new Map<number, number>();
      for (const r of counts) {
        if (r.sessionId !== null) countMap.set(r.sessionId, r.count);
      }

      const payload = courseRows.map((c) => ({
        ...c,
        sessions: sessionRows
          .filter((s) => s.courseId === c.id)
          .map((s) => ({
            ...s,
            enrolledCount: countMap.get(s.id) || 0,
            seatsRemaining: Math.max(0, s.capacity - (countMap.get(s.id) || 0)),
          })),
      }));

      return res.json(payload);
    } catch (error) {
      console.error('GET /api/public/courses error:', error);
      return res.status(500).json({ error: 'Impossible de charger le catalogue des formations.' });
    }
  });

  app.get('/api/public/courses/:slug', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const slug = getParam(req, 'slug').trim();
      const found = await db.select().from(courses).where(eq(courses.slug, slug)).limit(1);
      const course = found[0];
      if (!course || (course.status === 'draft' && req.profile?.role !== 'admin')) {
        return res.status(404).json({ error: 'Formation introuvable.' });
      }

      const [sessionRows, lessonRows, resourceRows, counts] = await Promise.all([
        db
          .select()
          .from(courseSessions)
          .where(eq(courseSessions.courseId, course.id))
          .orderBy(asc(courseSessions.id)),
        db
          .select()
          .from(lessons)
          .where(eq(lessons.courseId, course.id))
          .orderBy(asc(lessons.position)),
        db
          .select({
            id: resources.id,
            courseId: resources.courseId,
            title: resources.title,
            description: resources.description,
            fileType: resources.fileType,
            visibility: resources.visibility,
          })
          .from(resources)
          .where(eq(resources.courseId, course.id))
          .orderBy(asc(resources.id)),
        db
          .select({
            sessionId: enrollments.sessionId,
            count: sql<number>`count(*)::int`,
          })
          .from(enrollments)
          .where(
            and(
              eq(enrollments.courseId, course.id),
              ne(enrollments.enrollmentStatus, 'cancelled')
            )
          )
          .groupBy(enrollments.sessionId),
      ]);

      let hasAccess = req.profile?.role === 'admin' || req.profile?.role === 'instructor';
      let myEnrollment = null;
      if (req.profile) {
        const enr = await db
          .select()
          .from(enrollments)
          .where(
            and(
              eq(enrollments.userId, req.profile.id),
              eq(enrollments.courseId, course.id),
              ne(enrollments.enrollmentStatus, 'cancelled')
            )
          )
          .orderBy(desc(enrollments.createdAt))
          .limit(1);
        myEnrollment = enr[0] || null;
        if (
          myEnrollment &&
          myEnrollment.paymentStatus === 'paid' &&
          (myEnrollment.enrollmentStatus === 'active' || myEnrollment.enrollmentStatus === 'completed')
        ) {
          hasAccess = true;
        }
      }

      const countMap = new Map<number, number>();
      for (const r of counts) {
        if (r.sessionId !== null) countMap.set(r.sessionId, r.count);
      }

      return res.json({
        ...course,
        hasAccess,
        myEnrollment,
        sessions: sessionRows.map((s) => ({
          ...s,
          enrolledCount: countMap.get(s.id) || 0,
          seatsRemaining: Math.max(0, s.capacity - (countMap.get(s.id) || 0)),
        })),
        lessons: lessonRows.map((l) => ({
          id: l.id,
          title: l.title,
          durationMinutes: l.durationMinutes,
          position: l.position,
          isPreview: l.isPreview,
          content: hasAccess || l.isPreview ? l.content : null,
          videoUrl: hasAccess || l.isPreview ? l.videoUrl : null,
          locked: !hasAccess && !l.isPreview,
        })),
        resources: resourceRows.filter((r) => r.visibility !== 'admin' || hasAccess),
      });
    } catch (error) {
      console.error('GET /api/public/courses/:slug error:', error);
      return res.status(500).json({ error: 'Impossible de charger cette formation.' });
    }
  });

  app.get('/api/public/services', async (_req, res) => {
    try {
      const rows = await db
        .select()
        .from(services)
        .where(eq(services.isActive, true))
        .orderBy(asc(services.position));
      return res.json(rows);
    } catch (error) {
      console.error('GET /api/public/services error:', error);
      return res.status(500).json({ error: 'Impossible de charger les services.' });
    }
  });

  app.get('/api/public/products', async (_req, res) => {
    try {
      const rows = await db
        .select({
          id: products.id,
          title: products.title,
          titleEn: products.titleEn,
          slug: products.slug,
          description: products.description,
          descriptionEn: products.descriptionEn,
          category: products.category,
          price: products.price,
          currency: products.currency,
          imageUrl: products.imageUrl,
          previewSummary: products.previewSummary,
          fileFormat: products.fileFormat,
          featured: products.featured,
          isDemo: products.isDemo,
          status: products.status,
          createdAt: products.createdAt,
        })
        .from(products)
        .where(eq(products.status, 'published'))
        .orderBy(desc(products.featured), asc(products.id));
      return res.json(rows);
    } catch (error) {
      console.error('GET /api/public/products error:', error);
      return res.status(500).json({ error: 'Impossible de charger la boutique numérique.' });
    }
  });

  app.get('/api/public/products/:slug', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const slug = getParam(req, 'slug').trim();
      const rows = await db
        .select({
          id: products.id,
          title: products.title,
          titleEn: products.titleEn,
          slug: products.slug,
          description: products.description,
          descriptionEn: products.descriptionEn,
          category: products.category,
          price: products.price,
          currency: products.currency,
          imageUrl: products.imageUrl,
          previewSummary: products.previewSummary,
          fileFormat: products.fileFormat,
          featured: products.featured,
          isDemo: products.isDemo,
          status: products.status,
          createdAt: products.createdAt,
        })
        .from(products)
        .where(eq(products.slug, slug))
        .limit(1);

      const product = rows[0];
      if (!product || (product.status !== 'published' && req.profile?.role !== 'admin')) {
        return res.status(404).json({ error: 'Produit introuvable.' });
      }

      const canDownload = req.profile
        ? await checkProductEntitlement(req.profile.id, req.profile.role, product.id)
        : false;

      return res.json({ ...product, canDownload });
    } catch (error) {
      console.error('GET /api/public/products/:slug error:', error);
      return res.status(500).json({ error: 'Impossible de charger ce produit.' });
    }
  });

  app.post('/api/contact', publicFormLimiter, async (req, res) => {
    const parsed = contactMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }
    try {
      const [inserted] = await db
        .insert(contactMessages)
        .values({
          fullName: parsed.data.fullName,
          email: parsed.data.email,
          phone: parsed.data.phone || '',
          subject: parsed.data.subject,
          message: parsed.data.message,
          status: 'unread',
        })
        .returning({ id: contactMessages.id, createdAt: contactMessages.createdAt });
      dispatchAiEvent(
        'new_contact_message',
        inserted.id,
        `Nouveau message de contact : ${parsed.data.fullName} — ${parsed.data.subject}`,
        { subject: parsed.data.subject, fullName: parsed.data.fullName }
      );
      return res.status(201).json({
        id: inserted.id,
        message: 'Votre message a bien été enregistré. Notre équipe vous répondra prochainement.',
      });
    } catch (error) {
      console.error('POST /api/contact error:', error);
      return res.status(500).json({ error: 'Impossible d’enregistrer votre message.' });
    }
  });

  app.post('/api/service-requests', publicFormLimiter, optionalAuth, async (req: AuthRequest, res) => {
    const parsed = serviceRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }
    try {
      const referenceCode = generateReference('DEV');
      const [inserted] = await db
        .insert(serviceRequests)
        .values({
          referenceCode,
          userId: req.profile?.id ?? null,
          fullName: parsed.data.fullName,
          email: parsed.data.email,
          phone: parsed.data.phone,
          company: parsed.data.company || '',
          serviceType: parsed.data.serviceType,
          description: parsed.data.description,
          estimatedBudget: parsed.data.estimatedBudget || '',
          requestedDeadline: parsed.data.requestedDeadline,
          requestStatus: 'new',
        })
        .returning();

      if (req.profile) {
        await createUserNotification({
          userId: req.profile.id,
          title: `Demande de devis enregistrée (${referenceCode})`,
          message: `Votre demande pour « ${parsed.data.serviceType} » a été transmise à notre équipe.`,
          kind: 'system',
        });
      }

      dispatchAiEvent(
        'new_service_request',
        inserted.id,
        `Nouvelle demande de devis (${referenceCode}) : ${parsed.data.fullName} — ${parsed.data.serviceType}`,
        { referenceCode, serviceType: parsed.data.serviceType, company: parsed.data.company || '' }
      );

      return res.status(201).json({
        id: inserted.id,
        referenceCode: inserted.referenceCode,
        message: 'Votre demande de devis a bien été enregistrée.',
      });
    } catch (error) {
      console.error('POST /api/service-requests error:', error);
      return res.status(500).json({ error: 'Impossible d’enregistrer la demande de devis.' });
    }
  });

  // =========================================================================
  // AUTHENTICATED CLIENT & LEARNER ROUTES (STRICT OWNERSHIP ISOLATION)
  // =========================================================================
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    return res.json({
      ...req.profile!,
      permissions: getRolePermissions(req.profile!.role),
    });
  });

  app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }
    try {
      const [updated] = await db
        .update(profiles)
        .set({
          fullName: parsed.data.fullName,
          phone: parsed.data.phone || '',
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, req.profile!.id))
        .returning();
      return res.json(updated);
    } catch (error) {
      console.error('PATCH /api/me error:', error);
      return res.status(500).json({ error: 'Impossible de mettre à jour votre profil.' });
    }
  });

  app.get('/api/me/dashboard', requireAuth, async (req: AuthRequest, res) => {
    const userId = req.profile!.id;
    try {
      const [userOrders, userEnrollments, userPayments, userRequests, userNotifs, settings] =
        await Promise.all([
          db.select().from(orders).where(eq(orders.userId, userId)).orderBy(desc(orders.createdAt)),
          db
            .select()
            .from(enrollments)
            .where(eq(enrollments.userId, userId))
            .orderBy(desc(enrollments.createdAt)),
          db.select().from(payments).where(eq(payments.userId, userId)).orderBy(desc(payments.createdAt)),
          db
            .select()
            .from(serviceRequests)
            .where(eq(serviceRequests.userId, userId))
            .orderBy(desc(serviceRequests.createdAt)),
          db
            .select()
            .from(notifications)
            .where(eq(notifications.userId, userId))
            .orderBy(desc(notifications.createdAt))
            .limit(30),
          getMainSiteSettings(),
        ]);

      const orderIds = userOrders.map((o) => o.id);
      const rawItemsWithProducts =
        orderIds.length > 0
          ? await db
              .select({
                id: orderItems.id,
                orderId: orderItems.orderId,
                itemType: orderItems.itemType,
                productId: orderItems.productId,
                itemTitle: orderItems.itemTitle,
                quantity: orderItems.quantity,
                unitPrice: orderItems.unitPrice,
                subtotal: orderItems.subtotal,
                productTitle: products.title,
                productSlug: products.slug,
                productCategory: products.category,
                fileFormat: products.fileFormat,
              })
              .from(orderItems)
              .leftJoin(products, eq(orderItems.productId, products.id))
              .where(inArray(orderItems.orderId, orderIds))
          : [];
      const itemsWithProducts = rawItemsWithProducts.map((it) => ({
        ...it,
        productTitle: it.productTitle || it.itemTitle || 'Article',
        productSlug: it.productSlug || '',
        productCategory: it.productCategory || it.itemType || 'product',
        fileFormat: it.fileFormat || '',
      }));

      const courseIds = [...new Set(userEnrollments.map((e) => e.courseId))];
      const [courseRows, sessionRows, lessonRows, resourceRows] =
        courseIds.length > 0
          ? await Promise.all([
              db.select().from(courses).where(inArray(courses.id, courseIds)),
              db.select().from(courseSessions).where(inArray(courseSessions.courseId, courseIds)),
              db
                .select()
                .from(lessons)
                .where(inArray(lessons.courseId, courseIds))
                .orderBy(asc(lessons.position)),
              db
                .select({
                  id: resources.id,
                  courseId: resources.courseId,
                  title: resources.title,
                  description: resources.description,
                  fileType: resources.fileType,
                  visibility: resources.visibility,
                })
                .from(resources)
                .where(inArray(resources.courseId, courseIds)),
            ])
          : [[], [], [], []];

      const enrichedOrders = userOrders.map((o) => ({
        ...o,
        items: itemsWithProducts.filter((it) => it.orderId === o.id),
        payment: userPayments.find((p) => p.orderId === o.id) || null,
      }));

      const enrichedEnrollments = userEnrollments.map((e) => {
        const course = courseRows.find((c) => c.id === e.courseId) || null;
        const session = sessionRows.find((s) => s.id === e.sessionId) || null;
        const isUnlocked =
          e.paymentStatus === 'paid' &&
          (e.enrollmentStatus === 'active' || e.enrollmentStatus === 'completed');
        const cLessons = lessonRows
          .filter((l) => l.courseId === e.courseId)
          .map((l) => ({
            id: l.id,
            title: l.title,
            durationMinutes: l.durationMinutes,
            position: l.position,
            isPreview: l.isPreview,
            content: isUnlocked || l.isPreview ? l.content : null,
            videoUrl: isUnlocked || l.isPreview ? l.videoUrl : null,
            locked: !isUnlocked && !l.isPreview,
          }));
        const cResources = resourceRows
          .filter((r) => r.courseId === e.courseId && r.visibility !== 'admin')
          .map((r) => ({
            ...r,
            unlocked: isUnlocked || r.visibility === 'public',
          }));

        return {
          ...e,
          isUnlocked,
          course,
          session,
          lessons: cLessons,
          resources: cResources,
          payment: userPayments.find((p) => p.enrollmentId === e.id) || null,
        };
      });

      return res.json({
        profile: req.profile,
        orders: enrichedOrders,
        enrollments: enrichedEnrollments,
        payments: userPayments,
        serviceRequests: userRequests,
        notifications: userNotifs,
        paymentInstructions: {
          airtelMoney: settings.airtelMoneyInstructions,
          moovMoney: settings.moovMoneyInstructions,
          bankTransfer: settings.bankTransferInstructions,
          noticeFr: settings.manualPaymentNoticeFr,
          noticeEn: settings.manualPaymentNoticeEn,
        },
      });
    } catch (error) {
      console.error('GET /api/me/dashboard error:', error);
      return res.status(500).json({ error: 'Impossible de charger votre espace personnel.' });
    }
  });

  app.post('/api/enrollments', requireAuth, transactionLimiter, async (req: AuthRequest, res) => {
    const parsed = createEnrollmentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }
    const userId = req.profile!.id;

    try {
      const [course] = await db
        .select()
        .from(courses)
        .where(eq(courses.id, parsed.data.courseId))
        .limit(1);

      if (!course || !['published', 'coming_soon'].includes(course.status)) {
        return res.status(404).json({ error: 'Formation indisponible à l’inscription.' });
      }

      // Check existing non-cancelled enrollment for the same course
      const existing = await db
        .select()
        .from(enrollments)
        .where(
          and(
            eq(enrollments.userId, userId),
            eq(enrollments.courseId, course.id),
            ne(enrollments.enrollmentStatus, 'cancelled')
          )
        )
        .limit(1);

      if (existing[0]) {
        return res.status(409).json({
          error: 'Vous avez déjà une inscription active ou en attente pour cette formation.',
          enrollment: existing[0],
        });
      }

      let validSessionId: number | null = null;
      if (parsed.data.sessionId) {
        const [session] = await db
          .select()
          .from(courseSessions)
          .where(
            and(
              eq(courseSessions.id, parsed.data.sessionId),
              eq(courseSessions.courseId, course.id)
            )
          )
          .limit(1);
        if (!session) {
          return res.status(404).json({ error: 'Session de formation introuvable.' });
        }
        if (session.status === 'cancelled' || session.status === 'completed' || session.status === 'full') {
          return res.status(400).json({ error: 'Cette session n’accepte plus d’inscriptions.' });
        }
        const [cnt] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(enrollments)
          .where(
            and(
              eq(enrollments.sessionId, session.id),
              ne(enrollments.enrollmentStatus, 'cancelled')
            )
          );
        if ((cnt?.count || 0) >= session.capacity) {
          return res.status(400).json({ error: 'Cette session est complète.' });
        }
        validSessionId = session.id;
      }

      const baseAmount = course.price ?? 0;
      const feeCalc = await calculateServerFee({
        baseAmount,
        courseId: course.id,
        paymentMethod: parsed.data.paymentMethod,
      });
      const amountDue = feeCalc.totalAmount;
      const defaultBen = await resolveBeneficiaryForCheckout(
        parsed.data.paymentMethod,
        parsed.data.beneficiaryId
      );
      const enrollmentNumber = generateReference('ENR');
      const transactionReference = generateReference('PAY');
      const expiresAt = computePaymentExpiry(parsed.data.paymentMethod);

      const isSasPayMethod = parsed.data.paymentMethod === 'saspay';
      const saspayCfg = isSasPayMethod ? getSasPayConfig() : null;

      // ALWAYS created as pending until verified by SasPay or administrator
      const result = await db.transaction(async (tx) => {
        const [createdEnrollment] = await tx
          .insert(enrollments)
          .values({
            enrollmentNumber,
            userId,
            courseId: course.id,
            sessionId: validSessionId,
            paymentStatus: 'pending',
            enrollmentStatus: 'pending',
            progress: 0,
            completedLessonIds: [],
            baseAmount: feeCalc.baseAmount,
            serviceFeeAmount: feeCalc.serviceFeeAmount,
            feeRateBps: feeCalc.feeRateBps,
            amountDue,
          })
          .returning();

        const [createdPayment] = await tx
          .insert(payments)
          .values({
            userId,
            enrollmentId: createdEnrollment.id,
            beneficiaryId: isSasPayMethod ? null : defaultBen?.id ?? null,
            beneficiaryLabel: isSasPayMethod
              ? `SasPay (${saspayCfg!.environment === 'live' ? 'Production' : 'Sandbox'})`
              : formatBeneficiaryLabel(defaultBen),
            provider: isSasPayMethod ? 'saspay' : 'manual',
            providerEnvironment: isSasPayMethod ? saspayCfg!.environment : 'manual',
            transactionReference,
            baseAmount: feeCalc.baseAmount,
            serviceFeeAmount: feeCalc.serviceFeeAmount,
            feeRateBps: feeCalc.feeRateBps,
            amount: amountDue,
            currency: 'XAF',
            paymentMethod: parsed.data.paymentMethod,
            paymentStatus: 'pending',
            expiresAt,
          })
          .returning();

        return { enrollment: createdEnrollment, payment: createdPayment };
      });

      await createUserNotification({
        userId,
        title: `Inscription enregistrée (${enrollmentNumber})`,
        message: isSasPayMethod
          ? `Votre inscription à « ${course.title} » est prête pour le règlement sécurisé via SasPay (réf. ${transactionReference}).`
          : `Votre demande d’inscription à « ${course.title} » est en attente de validation du paiement manuel (réf. ${transactionReference}).`,
        kind: 'enrollment',
      });

      await notifyAllAdmins({
        title: `Nouvelle inscription (${enrollmentNumber})`,
        message: `${req.profile!.fullName || req.profile!.email} s’est inscrit(e) à « ${course.title} » — ${amountDue.toLocaleString('fr-FR')} FCFA (frais ${feeCalc.serviceFeeAmount.toLocaleString('fr-FR')} FCFA).`,
        kind: 'enrollment',
      });

      await writeAuditLog({
        req,
        action: 'enrollment.created',
        entityType: 'enrollment',
        entityId: result.enrollment.id,
        summary: `Inscription ${enrollmentNumber} à « ${course.title} » (${amountDue} FCFA dont ${feeCalc.serviceFeeAmount} FCFA de frais)`,
        metadata: {
          transactionReference,
          feeRateBps: feeCalc.feeRateBps,
          paymentMethod: parsed.data.paymentMethod,
          provider: result.payment.provider,
        },
      });

      dispatchAiEvent(
        'new_enrollment',
        result.enrollment.id,
        `Nouvelle inscription (${enrollmentNumber}) à « ${course.title} » (${amountDue.toLocaleString('fr-FR')} FCFA)`,
        { enrollmentNumber, courseId: course.id, courseTitle: course.title, amountDue, transactionReference }
      );

      return res.status(201).json({
        enrollment: result.enrollment,
        payment: result.payment,
        feeBreakdown: feeCalc,
        manualMode: !isSasPayMethod,
        message: isSasPayMethod
          ? 'Inscription enregistrée. Finalisez le paiement sécurisé via SasPay pour débloquer l’accès à votre formation.'
          : 'Inscription enregistrée en attente de paiement. Aucune validation automatique n’est effectuée : transmettez votre référence de paiement depuis votre espace apprenant.',
      });
    } catch (error) {
      console.error('POST /api/enrollments error:', error);
      return res.status(500).json({ error: 'Impossible de créer l’inscription.' });
    }
  });

  app.patch('/api/enrollments/:id/progress', requireAuth, async (req: AuthRequest, res) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    const lessonId = Number(req.body?.lessonId);
    const completed = Boolean(req.body?.completed);
    if (!id || !Number.isInteger(lessonId) || lessonId <= 0) {
      return res.status(400).json({ error: 'Paramètres invalides.' });
    }

    try {
      const [enr] = await db
        .select()
        .from(enrollments)
        .where(and(eq(enrollments.id, id), eq(enrollments.userId, req.profile!.id)))
        .limit(1);

      if (!enr) {
        return res.status(404).json({ error: 'Inscription introuvable.' });
      }
      if (enr.paymentStatus !== 'paid' || !['active', 'completed'].includes(enr.enrollmentStatus)) {
        return res.status(403).json({
          error: 'Votre inscription doit être confirmée par l’administration pour suivre la progression.',
        });
      }

      const courseLessons = await db
        .select({ id: lessons.id })
        .from(lessons)
        .where(eq(lessons.courseId, enr.courseId));

      const validIds = new Set(courseLessons.map((l) => l.id));
      if (!validIds.has(lessonId)) {
        return res.status(404).json({ error: 'Leçon introuvable dans cette formation.' });
      }

      const set = new Set<number>(Array.isArray(enr.completedLessonIds) ? enr.completedLessonIds : []);
      if (completed) set.add(lessonId);
      else set.delete(lessonId);

      const nextList = [...set].filter((lid) => validIds.has(lid));
      const progress =
        courseLessons.length > 0 ? Math.round((nextList.length / courseLessons.length) * 100) : 0;
      const enrollmentStatus = progress === 100 && courseLessons.length > 0 ? 'completed' : 'active';

      const [updated] = await db
        .update(enrollments)
        .set({
          completedLessonIds: nextList,
          progress,
          enrollmentStatus,
          updatedAt: new Date(),
        })
        .where(eq(enrollments.id, enr.id))
        .returning();

      return res.json(updated);
    } catch (error) {
      console.error('PATCH /api/enrollments/:id/progress error:', error);
      return res.status(500).json({ error: 'Impossible de mettre à jour votre progression.' });
    }
  });

  app.post('/api/orders', requireAuth, transactionLimiter, async (req: AuthRequest, res) => {
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }
    const userId = req.profile!.id;

    try {
      // Deduplicate and sum quantities safely
      const qtyMap = new Map<number, number>();
      for (const item of parsed.data.items) {
        qtyMap.set(item.productId, Math.min(20, (qtyMap.get(item.productId) || 0) + item.quantity));
      }
      const productIds = [...qtyMap.keys()];

      const dbProducts = await db
        .select()
        .from(products)
        .where(and(inArray(products.id, productIds), eq(products.status, 'published')));

      if (dbProducts.length !== productIds.length) {
        return res.status(400).json({
          error: 'Un ou plusieurs produits de votre panier ne sont plus disponibles.',
        });
      }

      // Compute authoritative server-side subtotal + server-side service fee (5%..10%)
      let baseTotal = 0;
      const lineItems = dbProducts.map((p) => {
        const qty = qtyMap.get(p.id) || 1;
        const subtotal = p.price * qty;
        baseTotal += subtotal;
        return {
          productId: p.id,
          quantity: qty,
          unitPrice: p.price,
          subtotal,
        };
      });

      const feeCalc = await calculateServerFee({
        baseAmount: baseTotal,
        productId: dbProducts.length === 1 ? dbProducts[0].id : null,
        paymentMethod: parsed.data.paymentMethod,
      });
      const totalAmount = feeCalc.totalAmount;
      const defaultBen = await resolveBeneficiaryForCheckout(
        parsed.data.paymentMethod,
        parsed.data.beneficiaryId
      );

      const orderNumber = generateReference('ORD');
      const transactionReference = generateReference('PAY');
      const expiresAt = computePaymentExpiry(parsed.data.paymentMethod);

      const isSasPayMethod = parsed.data.paymentMethod === 'saspay';
      const saspayCfg = isSasPayMethod ? getSasPayConfig() : null;

      // ALWAYS pending until verified by SasPay webhook/API or administrator
      const result = await db.transaction(async (tx) => {
        const [createdOrder] = await tx
          .insert(orders)
          .values({
            userId,
            orderNumber,
            baseAmount: feeCalc.baseAmount,
            serviceFeeAmount: feeCalc.serviceFeeAmount,
            feeRateBps: feeCalc.feeRateBps,
            totalAmount,
            currency: 'XAF',
            orderStatus: 'pending',
            notes: parsed.data.notes || '',
          })
          .returning();

        await tx.insert(orderItems).values(
          lineItems.map((li) => ({
            orderId: createdOrder.id,
            productId: li.productId,
            quantity: li.quantity,
            unitPrice: li.unitPrice,
            subtotal: li.subtotal,
          }))
        );

        const [createdPayment] = await tx
          .insert(payments)
          .values({
            userId,
            orderId: createdOrder.id,
            beneficiaryId: isSasPayMethod ? null : defaultBen?.id ?? null,
            beneficiaryLabel: isSasPayMethod
              ? `SasPay (${saspayCfg!.environment === 'live' ? 'Production' : 'Sandbox'})`
              : formatBeneficiaryLabel(defaultBen),
            provider: isSasPayMethod ? 'saspay' : 'manual',
            providerEnvironment: isSasPayMethod ? saspayCfg!.environment : 'manual',
            transactionReference,
            baseAmount: feeCalc.baseAmount,
            serviceFeeAmount: feeCalc.serviceFeeAmount,
            feeRateBps: feeCalc.feeRateBps,
            amount: totalAmount,
            currency: 'XAF',
            paymentMethod: parsed.data.paymentMethod,
            paymentStatus: 'pending',
            expiresAt,
          })
          .returning();

        return { order: createdOrder, payment: createdPayment };
      });

      await createUserNotification({
        userId,
        title: `Commande créée (${orderNumber})`,
        message: isSasPayMethod
          ? `Montant : ${totalAmount.toLocaleString('fr-FR')} FCFA (dont frais : ${feeCalc.serviceFeeAmount.toLocaleString('fr-FR')} FCFA). Statut : prête pour le règlement via SasPay (réf. ${transactionReference}).`
          : `Montant : ${totalAmount.toLocaleString('fr-FR')} FCFA (dont frais de service : ${feeCalc.serviceFeeAmount.toLocaleString('fr-FR')} FCFA). Statut : en attente de paiement manuel (réf. ${transactionReference}).`,
        kind: 'order',
      });

      await notifyAllAdmins({
        title: `Nouvelle commande (${orderNumber})`,
        message: `${req.profile!.fullName || req.profile!.email} — ${totalAmount.toLocaleString('fr-FR')} FCFA (${lineItems.length} article(s), réf. ${transactionReference}).`,
        kind: 'order',
      });

      await writeAuditLog({
        req,
        action: 'order.created',
        entityType: 'order',
        entityId: result.order.id,
        summary: `Commande ${orderNumber} créée (${totalAmount} FCFA dont ${feeCalc.serviceFeeAmount} FCFA de frais)`,
        metadata: {
          transactionReference,
          feeRateBps: feeCalc.feeRateBps,
          paymentMethod: parsed.data.paymentMethod,
          provider: result.payment.provider,
        },
      });

      dispatchAiEvent(
        'new_order',
        result.order.id,
        `Nouvelle commande (${orderNumber}) — ${totalAmount.toLocaleString('fr-FR')} FCFA (${lineItems.length} article(s))`,
        { orderNumber, totalAmount, itemCount: lineItems.length, transactionReference }
      );

      return res.status(201).json({
        order: result.order,
        payment: result.payment,
        feeBreakdown: feeCalc,
        manualMode: !isSasPayMethod,
        message: isSasPayMethod
          ? 'Commande enregistrée. Poursuivez vers la page sécurisée SasPay pour effectuer le règlement.'
          : 'Commande enregistrée au statut « En attente de paiement ». Effectuez votre règlement manuel et saisissez la référence de transaction pour validation.',
      });
    } catch (error) {
      console.error('POST /api/orders error:', error);
      return res.status(500).json({ error: 'Impossible d’enregistrer votre commande.' });
    }
  });

  // Modern checkout, real-time tracking, payment initiation & proof upload/download routes
  registerCheckoutPaymentRoutes(app);

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.userId, req.profile!.id));
      return res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/notifications/read-all error:', error);
      return res.status(500).json({ error: 'Impossible de marquer les notifications comme lues.' });
    }
  });

  // =========================================================================
  // SECURE PRIVATE DOWNLOADS (TEMPORARY SIGNED TOKENS + ENTITLEMENT RE-CHECK)
  // =========================================================================
  app.post('/api/downloads/token', requireAuth, downloadLimiter, async (req: AuthRequest, res) => {
    const parsed = downloadTokenRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Demande de téléchargement invalide.' });
    }

    const userId = req.profile!.id;
    const role = req.profile!.role;

    try {
      if (parsed.data.kind === 'product') {
        const [product] = await db
          .select()
          .from(products)
          .where(eq(products.id, parsed.data.itemId))
          .limit(1);

        if (!product) {
          return res.status(404).json({ error: 'Produit introuvable.' });
        }

        const entitled = await checkProductEntitlement(userId, role, product.id);
        if (!entitled) {
          return res.status(403).json({
            error:
              'Téléchargement verrouillé : votre commande doit être confirmée (statut payé) par l’administration.',
          });
        }

        const resolved = resolvePrivateFilePath(product.storagePath);
        if (!resolved || !fs.existsSync(resolved)) {
          return res.status(404).json({ error: 'Fichier privé non disponible sur le serveur.' });
        }

        const token = signDownloadToken({
          userId,
          kind: 'product',
          itemId: product.id,
          file: path.basename(resolved),
        });

        return res.json({
          downloadUrl: `/api/downloads/file?token=${encodeURIComponent(token)}`,
          expiresInSeconds: 120,
          fileName: path.basename(resolved),
        });
      }

      // Course resource
      const [resource] = await db
        .select()
        .from(resources)
        .where(eq(resources.id, parsed.data.itemId))
        .limit(1);

      if (!resource) {
        return res.status(404).json({ error: 'Ressource introuvable.' });
      }

      const entitled = await checkResourceEntitlement(userId, role, resource);
      if (!entitled) {
        return res.status(403).json({
          error: 'Accès réservé aux apprenants dont l’inscription est confirmée.',
        });
      }

      const resolved = resolvePrivateFilePath(resource.filePath);
      if (!resolved || !fs.existsSync(resolved)) {
        return res.status(404).json({ error: 'Fichier pédagogique non disponible sur le serveur.' });
      }

      const token = signDownloadToken({
        userId,
        kind: 'resource',
        itemId: resource.id,
        file: path.basename(resolved),
      });

      return res.json({
        downloadUrl: `/api/downloads/file?token=${encodeURIComponent(token)}`,
        expiresInSeconds: 120,
        fileName: path.basename(resolved),
      });
    } catch (error) {
      console.error('POST /api/downloads/token error:', error);
      return res.status(500).json({ error: 'Impossible de générer le lien de téléchargement.' });
    }
  });

  app.get('/api/downloads/file', downloadLimiter, async (req, res) => {
    const rawToken = typeof req.query.token === 'string' ? req.query.token : '';
    const payload = verifyDownloadToken(rawToken);
    if (!payload) {
      return res.status(401).json({ error: 'Lien de téléchargement expiré ou invalide.' });
    }

    try {
      const [user] = await db
        .select({ id: profiles.id, role: profiles.role })
        .from(profiles)
        .where(eq(profiles.id, payload.userId))
        .limit(1);

      if (!user) {
        return res.status(403).json({ error: 'Accès non autorisé.' });
      }

      let expectedFile = '';
      if (payload.kind === 'product') {
        const [product] = await db
          .select()
          .from(products)
          .where(eq(products.id, payload.itemId))
          .limit(1);
        if (!product) return res.status(404).json({ error: 'Fichier introuvable.' });
        const entitled = await checkProductEntitlement(user.id, user.role, product.id);
        if (!entitled) return res.status(403).json({ error: 'Autorisation révoquée ou manquante.' });
        expectedFile = product.storagePath;
      } else {
        const [resource] = await db
          .select()
          .from(resources)
          .where(eq(resources.id, payload.itemId))
          .limit(1);
        if (!resource) return res.status(404).json({ error: 'Ressource introuvable.' });
        const entitled = await checkResourceEntitlement(user.id, user.role, resource);
        if (!entitled) return res.status(403).json({ error: 'Autorisation révoquée ou manquante.' });
        expectedFile = resource.filePath;
      }

      const resolved = resolvePrivateFilePath(expectedFile);
      if (!resolved || path.basename(resolved) !== payload.file || !fs.existsSync(resolved)) {
        return res.status(404).json({ error: 'Fichier introuvable.' });
      }

      res.setHeader('Cache-Control', 'no-store, private, max-age=0');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      return res.download(resolved, path.basename(resolved));
    } catch (error) {
      console.error('GET /api/downloads/file error:', error);
      return res.status(500).json({ error: 'Erreur lors du téléchargement sécurisé.' });
    }
  });

  // =========================================================================
  // PAYMENT AGGREGATOR WEBHOOK ENDPOINT (HMAC-SHA256, REPLAY-GUARDED, IDEMPOTENT)
  // =========================================================================
  app.post('/api/webhooks/payment', webhookLimiter, async (req, res) => {
    const timestampHeader = req.header('x-webhook-timestamp');
    const saspayEventHeader = req.header('x-webhook-event');
    const rawProvider =
      typeof req.body?.provider === 'string' && req.body.provider.trim()
        ? req.body.provider.trim().toLowerCase()
        : timestampHeader || saspayEventHeader
          ? 'saspay'
          : 'aggregator';

    const isSasPay = rawProvider === 'saspay';
    const configuredSecret = isSasPay
      ? process.env.SASPAY_WEBHOOK_SECRET?.trim() || process.env.PAYMENT_WEBHOOK_SECRET?.trim() || ''
      : process.env.PAYMENT_WEBHOOK_SECRET?.trim() || '';

    if (!configuredSecret) {
      return res.status(503).json({
        error:
          'Agrégateur de paiement non encore configuré (secret webhook manquant). Utilisez la validation manuelle dans le tableau de bord administrateur.',
      });
    }

    const rawBody = (req as Request & { rawBody?: string }).rawBody || '';
    const signature = req.header('x-webhook-signature') || req.header('x-ludo-signature');
    const sigCheck = verifySignedWebhook({
      rawBody,
      signatureHeader: signature,
      timestampHeader,
      secret: configuredSecret,
      requireTimestamp: Boolean(isSasPay && process.env.SASPAY_WEBHOOK_SECRET?.trim()),
      maxAgeSeconds: 300,
    });

    if (!sigCheck.valid) {
      return res.status(401).json({
        error: 'Signature webhook invalide ou expirée.',
        reason: sigCheck.reason,
      });
    }

    const payloadObj =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const nestedData =
      payloadObj.data && typeof payloadObj.data === 'object'
        ? (payloadObj.data as Record<string, unknown>)
        : {};
    const checkoutSessionObj =
      nestedData.checkout_session && typeof nestedData.checkout_session === 'object'
        ? (nestedData.checkout_session as Record<string, unknown>)
        : null;
    const nestedMeta =
      nestedData.metadata && typeof nestedData.metadata === 'object'
        ? (nestedData.metadata as Record<string, unknown>)
        : checkoutSessionObj?.metadata && typeof checkoutSessionObj.metadata === 'object'
          ? (checkoutSessionObj.metadata as Record<string, unknown>)
          : {};

    const eventType = String(
      saspayEventHeader || payloadObj.event || payloadObj.event_type || 'payment.update'
    )
      .trim()
      .slice(0, 120);

    // Acknowledge signed SasPay test ping cleanly without requiring a payment row
    if (eventType.toLowerCase() === 'webhook.test') {
      return res.json({ received: true, test: true, provider: rawProvider });
    }

    const transactionReference = String(
      payloadObj.transaction_reference ||
        nestedMeta.transaction_reference ||
        nestedData.merchant_reference ||
        nestedData.external_reference ||
        ''
    ).trim();

    const providerReference = String(
      payloadObj.provider_reference ||
        nestedData.reference ||
        nestedData.transaction_id ||
        nestedData.id ||
        ''
    ).trim();

    const checkoutSessionId = String(
      payloadObj.checkout_session_id ||
        nestedData.checkout_session_id ||
        checkoutSessionObj?.id ||
        (typeof nestedData.checkout_session === 'string' ? nestedData.checkout_session : '') ||
        ''
    ).trim();

    const metaPaymentIdRaw = Number(nestedMeta.payment_id);
    const metaPaymentId =
      Number.isInteger(metaPaymentIdRaw) && metaPaymentIdRaw > 0 ? metaPaymentIdRaw : null;

    const rawStatus =
      payloadObj.status ??
      nestedData.status ??
      checkoutSessionObj?.status ??
      saspayEventHeader ??
      payloadObj.event ??
      '';
    const mappedStatus = mapProviderStatusToDb(rawStatus);

    if (
      (!transactionReference && !providerReference && !checkoutSessionId && !metaPaymentId) ||
      !mappedStatus
    ) {
      return res.status(400).json({
        error: 'Charge utile webhook incomplète ou statut non supporté.',
      });
    }

    const explicitEventId = String(
      req.header('x-webhook-id') || payloadObj.event_id || payloadObj.id || ''
    ).trim();
    const eventKey = explicitEventId
      ? explicitEventId.slice(0, 160)
      : crypto
          .createHash('sha256')
          .update(
            `${rawProvider}|${eventType}|${transactionReference}|${providerReference}|${checkoutSessionId}|${String(rawStatus)}|${sigCheck.parsedTimestamp ?? ''}`
          )
          .digest('hex');

    let webhookEventId: number | null = null;
    try {
      const insertedEvents = await db
        .insert(paymentWebhookEvents)
        .values({
          provider: rawProvider,
          eventKey,
          eventType,
          providerReference: providerReference || checkoutSessionId || transactionReference,
          signatureValid: true,
          webhookTimestamp: sigCheck.parsedTimestamp,
          payload: payloadObj,
          processingStatus: 'received',
        })
        .onConflictDoNothing({
          target: [paymentWebhookEvents.provider, paymentWebhookEvents.eventKey],
        })
        .returning({ id: paymentWebhookEvents.id });

      if (insertedEvents.length === 0) {
        return res.json({ received: true, deduplicated: true });
      }
      webhookEventId = insertedEvents[0].id;

      const lookupConditions = [];
      if (transactionReference) {
        lookupConditions.push(eq(payments.transactionReference, transactionReference));
      }
      if (providerReference) {
        lookupConditions.push(eq(payments.providerReference, providerReference));
      }
      if (checkoutSessionId) {
        lookupConditions.push(eq(payments.providerCheckoutId, checkoutSessionId));
      }
      if (metaPaymentId) {
        lookupConditions.push(eq(payments.id, metaPaymentId));
      }

      const [payment] = await db
        .select()
        .from(payments)
        .where(lookupConditions.length === 1 ? lookupConditions[0] : or(...lookupConditions))
        .limit(1);

      if (!payment) {
        await db
          .update(paymentWebhookEvents)
          .set({
            processingStatus: 'ignored',
            errorMessage: 'Transaction inconnue.',
            processedAt: new Date(),
          })
          .where(eq(paymentWebhookEvents.id, webhookEventId));
        return res.status(404).json({ error: 'Transaction inconnue.' });
      }

      // Strict exact integer XAF amount check (handles both 25000 and "25000.00"; rejects "25000.50")
      const reportedAmountRaw =
        payloadObj.amount !== undefined ? payloadObj.amount : nestedData.amount;
      const reportedCurrencyRaw =
        payloadObj.currency !== undefined ? payloadObj.currency : nestedData.currency;

      if (reportedAmountRaw !== undefined && reportedAmountRaw !== null && reportedAmountRaw !== '') {
        const parsedAmount = parseExactXafAmount(reportedAmountRaw);
        if (parsedAmount === null || parsedAmount !== payment.amount) {
          await recordAmountOrCurrencyMismatchAlert({
            payment,
            provider: rawProvider,
            reportedAmount: reportedAmountRaw,
            reportedCurrency: reportedCurrencyRaw ?? payment.currency,
            eventType,
          });
          await db
            .update(paymentWebhookEvents)
            .set({
              paymentId: payment.id,
              processingStatus: 'rejected',
              errorMessage: `Montant incohérent : reçu ${String(reportedAmountRaw)}, attendu ${payment.amount}.`,
              processedAt: new Date(),
            })
            .where(eq(paymentWebhookEvents.id, webhookEventId));
          return res.status(400).json({ error: 'Montant incohérent avec la transaction enregistrée.' });
        }
      }

      if (
        typeof reportedCurrencyRaw === 'string' &&
        reportedCurrencyRaw.trim() !== '' &&
        reportedCurrencyRaw.trim().toUpperCase() !== (payment.currency || 'XAF').toUpperCase()
      ) {
        await recordAmountOrCurrencyMismatchAlert({
          payment,
          provider: rawProvider,
          reportedAmount: reportedAmountRaw ?? payment.amount,
          reportedCurrency: reportedCurrencyRaw,
          eventType,
        });
        await db
          .update(paymentWebhookEvents)
          .set({
            paymentId: payment.id,
            processingStatus: 'rejected',
            errorMessage: `Devise incohérente : reçue ${reportedCurrencyRaw}, attendue ${payment.currency}.`,
            processedAt: new Date(),
          })
          .where(eq(paymentWebhookEvents.id, webhookEventId));
        return res.status(400).json({ error: 'Devise incohérente avec la transaction enregistrée.' });
      }

      const refundRef = String(
        payloadObj.refund_reference || nestedData.refund_reference || ''
      ).trim();

      const providerEnv: 'manual' | 'sandbox' | 'live' =
        process.env.SASPAY_ENV === 'live' && isSasPay
          ? 'live'
          : isSasPay
            ? 'sandbox'
            : 'manual';

      const transition = await applyPaymentStatusTransition({
        paymentId: payment.id,
        nextStatus: mappedStatus,
        source: 'webhook',
        provider: rawProvider,
        providerEnvironment: providerEnv,
        providerReference: providerReference || undefined,
        providerStatusRaw: String(rawStatus).slice(0, 120),
        verifiedByBankCheck: mappedStatus === 'paid',
        refundProofReference: mappedStatus === 'refunded' ? refundRef || undefined : undefined,
      });

      await db
        .update(paymentWebhookEvents)
        .set({
          paymentId: payment.id,
          processingStatus: 'processed',
          processedAt: new Date(),
        })
        .where(eq(paymentWebhookEvents.id, webhookEventId));

      // Idempotent user notification ONLY on genuine state transition
      if (transition.changed && transition.payment.userId) {
        const notifTitle =
          mappedStatus === 'paid'
            ? `Paiement confirmé (${transition.payment.transactionReference})`
            : mappedStatus === 'refunded'
              ? `Paiement remboursé (${transition.payment.transactionReference})`
              : `Mise à jour paiement (${transition.payment.transactionReference})`;
        const notifBody =
          mappedStatus === 'paid'
            ? transition.payment.orderId
              ? 'Votre paiement a été confirmé par le prestataire. Vos produits sont désormais accessibles dans votre espace client.'
              : 'Votre paiement a été confirmé par le prestataire. Votre accès à la formation est maintenant actif.'
            : `Le statut de votre paiement est désormais « ${mappedStatus} ».`;
        await createUserNotification({
          userId: transition.payment.userId,
          title: notifTitle,
          message: notifBody,
          kind: 'payment',
        });
      }

      await writeAuditLog({
        req,
        actorEmail: `webhook:${rawProvider}`,
        actorRole: 'system',
        action: `webhook.payment_${mappedStatus}`,
        entityType: 'payment',
        entityId: payment.id,
        summary: `Webhook ${rawProvider} (${eventType}) sur ${payment.transactionReference} : ${transition.previousStatus} → ${transition.nextStatus}${transition.changed ? '' : ' (idempotent)'}`,
        metadata: {
          webhookEventId,
          provider: rawProvider,
          eventType,
          eventKey,
          providerReference,
          changed: transition.changed,
          newlyConfirmed: transition.newlyConfirmed,
        },
        severity: transition.newlyConfirmed || mappedStatus === 'refunded' ? 'warning' : 'info',
      });

      return res.json({
        received: true,
        changed: transition.changed,
        status: transition.nextStatus,
      });
    } catch (error) {
      if (error instanceof PaymentEngineError) {
        if (webhookEventId) {
          await db
            .update(paymentWebhookEvents)
            .set({
              processingStatus: 'rejected',
              errorMessage: error.message,
              processedAt: new Date(),
            })
            .where(eq(paymentWebhookEvents.id, webhookEventId))
            .catch(() => {});
        }
        return res.status(error.statusCode).json({ code: error.code, error: error.message });
      }
      if (webhookEventId) {
        await db
          .update(paymentWebhookEvents)
          .set({
            processingStatus: 'failed',
            errorMessage: error instanceof Error ? error.message.slice(0, 400) : 'Erreur interne',
            processedAt: new Date(),
          })
          .where(eq(paymentWebhookEvents.id, webhookEventId))
          .catch(() => {});
      }
      console.error('POST /api/webhooks/payment error:', error);
      return res.status(500).json({ error: 'Erreur de traitement webhook.' });
    }
  });

  // =========================================================================
  // ADMIN & INSTRUCTOR PROTECTED ROUTES (STRICT RBAC)
  // =========================================================================
  const adminOnly = [requireAuth, requireRole(['admin'])];
  const staffOnly = [requireAuth, requireRole(['admin', 'instructor'])];

  app.get('/api/admin/overview', ...adminOnly, async (_req, res) => {
    try {
      const [
        allProfiles,
        allCourses,
        allProducts,
        allOrders,
        allPayments,
        allEnrollments,
        allRequests,
        allMessages,
      ] = await Promise.all([
        db.select().from(profiles).orderBy(desc(profiles.createdAt)),
        db.select().from(courses),
        db.select().from(products),
        db.select().from(orders).orderBy(desc(orders.createdAt)),
        db.select().from(payments).orderBy(desc(payments.createdAt)),
        db.select().from(enrollments).orderBy(desc(enrollments.createdAt)),
        db.select().from(serviceRequests).orderBy(desc(serviceRequests.createdAt)),
        db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt)),
      ]);

      const confirmedPayments = allPayments.filter((p) => p.paymentStatus === 'paid');
      const pendingManualPayments = allPayments.filter(
        (p) => p.paymentStatus === 'pending' || p.paymentStatus === 'processing'
      );
      const totalRevenueXaf = confirmedPayments.reduce((sum, p) => sum + p.amount, 0);

      // Build 6-month series (real counts/revenue from DB)
      const months: Array<{
        key: string;
        label: string;
        revenueXaf: number;
        orders: number;
        enrollments: number;
        quotes: number;
      }> = [];
      const now = new Date();
      const monthNames = [
        'Jan',
        'Fév',
        'Mar',
        'Avr',
        'Mai',
        'Juin',
        'Juil',
        'Août',
        'Sep',
        'Oct',
        'Nov',
        'Déc',
      ];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        months.push({
          key,
          label: `${monthNames[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`,
          revenueXaf: 0,
          orders: 0,
          enrollments: 0,
          quotes: 0,
        });
      }
      const monthMap = new Map(months.map((m) => [m.key, m]));
      const toMonthKey = (d: Date | string) => {
        const dt = new Date(d);
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      };

      for (const p of confirmedPayments) {
        const bucket = monthMap.get(toMonthKey(p.paidAt || p.createdAt));
        if (bucket) bucket.revenueXaf += p.amount;
      }
      for (const o of allOrders) {
        const bucket = monthMap.get(toMonthKey(o.createdAt));
        if (bucket) bucket.orders += 1;
      }
      for (const e of allEnrollments) {
        const bucket = monthMap.get(toMonthKey(e.createdAt));
        if (bucket) bucket.enrollments += 1;
      }
      for (const q of allRequests) {
        const bucket = monthMap.get(toMonthKey(q.createdAt));
        if (bucket) bucket.quotes += 1;
      }

      const recentActivities = [
        ...allPayments.slice(0, 5).map((p) => ({
          id: `pay-${p.id}`,
          type: 'payment',
          title: `Paiement ${p.transactionReference} (${p.paymentStatus})`,
          meta: `${p.amount.toLocaleString('fr-FR')} FCFA · ${p.paymentMethod}`,
          createdAt: p.createdAt,
        })),
        ...allRequests.slice(0, 5).map((r) => ({
          id: `req-${r.id}`,
          type: 'quote',
          title: `Devis ${r.referenceCode} — ${r.fullName}`,
          meta: r.serviceType,
          createdAt: r.createdAt,
        })),
        ...allEnrollments.slice(0, 5).map((e) => ({
          id: `enr-${e.id}`,
          type: 'enrollment',
          title: `Inscription ${e.enrollmentNumber} (${e.enrollmentStatus})`,
          meta: `${e.amountDue.toLocaleString('fr-FR')} FCFA`,
          createdAt: e.createdAt,
        })),
        ...allMessages.slice(0, 4).map((m) => ({
          id: `msg-${m.id}`,
          type: 'message',
          title: `Message de ${m.fullName}`,
          meta: m.subject,
          createdAt: m.createdAt,
        })),
      ]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 10);

      const distinctLearners = new Set(
        allEnrollments.filter((e) => e.enrollmentStatus !== 'cancelled').map((e) => e.userId)
      );

      return res.json({
        kpis: {
          totalClients: allProfiles.length,
          totalStudents: Math.max(
            distinctLearners.size,
            allProfiles.filter((u) => u.role === 'student').length
          ),
          activeCourses: allCourses.filter((c) => c.status === 'published').length,
          totalCourses: allCourses.length,
          totalProducts: allProducts.filter((p) => p.status === 'published').length,
          ordersReceived: allOrders.length,
          confirmedPayments: confirmedPayments.length,
          pendingManualPayments: pendingManualPayments.length,
          revenueXaf: totalRevenueXaf,
          serviceRequests: allRequests.length,
          newServiceRequests: allRequests.filter((r) => r.requestStatus === 'new').length,
          unreadMessages: allMessages.filter((m) => m.status === 'unread').length,
        },
        monthlySeries: months,
        recentActivities,
      });
    } catch (error) {
      console.error('GET /api/admin/overview error:', error);
      return res.status(500).json({ error: 'Impossible de charger les indicateurs.' });
    }
  });

  app.get('/api/admin/storage-files', ...staffOnly, (_req, res) => {
    try {
      if (!fs.existsSync(PRIVATE_STORAGE_DIR)) {
        return res.json([]);
      }
      const files = fs
        .readdirSync(PRIVATE_STORAGE_DIR)
        .filter((f) => !f.startsWith('.') && fs.statSync(path.join(PRIVATE_STORAGE_DIR, f)).isFile())
        .sort();
      return res.json(files);
    } catch (error) {
      console.error('GET /api/admin/storage-files error:', error);
      return res.status(500).json({ error: 'Impossible de lister les fichiers privés.' });
    }
  });

  // Users & Roles
  app.get('/api/admin/users', requireAuth, requirePermission('users.read'), async (_req, res) => {
    try {
      const rows = await db.select().from(profiles).orderBy(desc(profiles.createdAt));
      return res.json(rows);
    } catch (error) {
      console.error('GET /api/admin/users error:', error);
      return res.status(500).json({ error: 'Impossible de charger les utilisateurs.' });
    }
  });

  app.patch(
    '/api/admin/users/:id/role',
    requireAuth,
    requirePermission('users.manage_roles'),
    async (req: AuthRequest, res) => {
      const id = parsePositiveInt(getParam(req, 'id'));
      const roleParsed = roleEnum.safeParse(req.body?.role);
      if (!id || !roleParsed.success) {
        return res.status(400).json({ error: 'Identifiant ou rôle invalide.' });
      }

      try {
        const [before] = await db
          .select({ id: profiles.id, email: profiles.email, role: profiles.role })
          .from(profiles)
          .where(eq(profiles.id, id))
          .limit(1);
        if (!before) return res.status(404).json({ error: 'Utilisateur introuvable.' });

        if (id === req.profile!.id && roleParsed.data !== 'admin') {
          const admins = await db
            .select({ id: profiles.id })
            .from(profiles)
            .where(eq(profiles.role, 'admin'));
          if (admins.length <= 1) {
            return res.status(400).json({
              error: 'Action refusée : vous ne pouvez pas retirer le dernier rôle administrateur.',
            });
          }
        }
        const [updated] = await db
          .update(profiles)
          .set({ role: roleParsed.data, updatedAt: new Date() })
          .where(eq(profiles.id, id))
          .returning();

        await writeAuditLog({
          req,
          action: 'user.role_updated',
          entityType: 'profile',
          entityId: updated.id,
          summary: `Changement de rôle pour ${before.email} : ${before.role} → ${roleParsed.data}`,
          metadata: { previousRole: before.role, nextRole: roleParsed.data },
          severity: 'warning',
        });

        return res.json(updated);
      } catch (error) {
        console.error('PATCH /api/admin/users/:id/role error:', error);
        return res.status(500).json({ error: 'Impossible de modifier le rôle.' });
      }
    }
  );

  // Courses, Sessions, Lessons, Resources
  app.get('/api/admin/courses', ...staffOnly, async (_req, res) => {
    try {
      const [courseRows, sessionRows, lessonRows, resourceRows] = await Promise.all([
        db.select().from(courses).orderBy(desc(courses.featured), asc(courses.id)),
        db.select().from(courseSessions).orderBy(asc(courseSessions.id)),
        db.select().from(lessons).orderBy(asc(lessons.position)),
        db.select().from(resources).orderBy(asc(resources.id)),
      ]);
      return res.json(
        courseRows.map((c) => ({
          ...c,
          sessions: sessionRows.filter((s) => s.courseId === c.id),
          lessons: lessonRows.filter((l) => l.courseId === c.id),
          resources: resourceRows.filter((r) => r.courseId === c.id),
        }))
      );
    } catch (error) {
      console.error('GET /api/admin/courses error:', error);
      return res.status(500).json({ error: 'Impossible de charger les formations.' });
    }
  });

  app.post('/api/admin/courses', ...adminOnly, async (req, res) => {
    const parsed = courseInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
    try {
      const slug = slugify(parsed.data.slug || parsed.data.title) || `formation-${Date.now()}`;
      const [created] = await db
        .insert(courses)
        .values({
          ...parsed.data,
          slug,
          price: parsed.data.price === undefined ? null : parsed.data.price,
        })
        .returning();
      return res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/admin/courses error:', error);
      return res.status(500).json({ error: 'Impossible de créer la formation (vérifiez le slug unique).' });
    }
  });

  app.patch('/api/admin/courses/:id', ...adminOnly, async (req, res) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const parsed = courseInputSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
    try {
      const updateValues: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
      if (parsed.data.slug) updateValues.slug = slugify(parsed.data.slug);
      const [updated] = await db.update(courses).set(updateValues).where(eq(courses.id, id)).returning();
      if (!updated) return res.status(404).json({ error: 'Formation introuvable.' });
      return res.json(updated);
    } catch (error) {
      console.error('PATCH /api/admin/courses/:id error:', error);
      return res.status(500).json({ error: 'Impossible de modifier la formation.' });
    }
  });

  app.delete('/api/admin/courses/:id', ...adminOnly, async (req, res) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    try {
      const deleted = await db.delete(courses).where(eq(courses.id, id)).returning({ id: courses.id });
      if (!deleted[0]) return res.status(404).json({ error: 'Formation introuvable.' });
      return res.json({ deleted: true, id });
    } catch (error) {
      console.error('DELETE /api/admin/courses/:id error:', error);
      return res.status(500).json({ error: 'Impossible de supprimer cette formation.' });
    }
  });

  app.post('/api/admin/sessions', ...adminOnly, async (req, res) => {
    const parsed = sessionInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
    try {
      const [created] = await db
        .insert(courseSessions)
        .values({
          courseId: parsed.data.courseId,
          title: parsed.data.title,
          startDate: parsed.data.startDate || null,
          endDate: parsed.data.endDate || null,
          scheduleNote: parsed.data.scheduleNote || '',
          capacity: parsed.data.capacity,
          status: parsed.data.status,
        })
        .returning();
      return res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/admin/sessions error:', error);
      return res.status(500).json({ error: 'Impossible de créer la session.' });
    }
  });

  app.patch('/api/admin/sessions/:id', ...adminOnly, async (req, res) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const parsed = sessionInputSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
    try {
      const [updated] = await db
        .update(courseSessions)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(courseSessions.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Session introuvable.' });
      return res.json(updated);
    } catch (error) {
      console.error('PATCH /api/admin/sessions/:id error:', error);
      return res.status(500).json({ error: 'Impossible de modifier la session.' });
    }
  });

  app.delete('/api/admin/sessions/:id', ...adminOnly, async (req, res) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    try {
      await db.delete(courseSessions).where(eq(courseSessions.id, id));
      return res.json({ deleted: true, id });
    } catch (error) {
      console.error('DELETE /api/admin/sessions/:id error:', error);
      return res.status(500).json({ error: 'Impossible de supprimer la session.' });
    }
  });

  app.post('/api/admin/lessons', ...staffOnly, async (req, res) => {
    const parsed = lessonInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
    try {
      const [created] = await db.insert(lessons).values(parsed.data).returning();
      return res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/admin/lessons error:', error);
      return res.status(500).json({ error: 'Impossible d’ajouter la leçon.' });
    }
  });

  app.delete('/api/admin/lessons/:id', ...staffOnly, async (req, res) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    try {
      await db.delete(lessons).where(eq(lessons.id, id));
      return res.json({ deleted: true, id });
    } catch (error) {
      console.error('DELETE /api/admin/lessons/:id error:', error);
      return res.status(500).json({ error: 'Impossible de supprimer la leçon.' });
    }
  });

  app.post('/api/admin/resources', ...staffOnly, async (req, res) => {
    const parsed = resourceInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
    try {
      const resolved = resolvePrivateFilePath(parsed.data.filePath);
      if (!resolved) return res.status(400).json({ error: 'Nom de fichier privé invalide.' });
      const [created] = await db
        .insert(resources)
        .values({ ...parsed.data, filePath: path.basename(resolved) })
        .returning();
      return res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/admin/resources error:', error);
      return res.status(500).json({ error: 'Impossible d’ajouter la ressource.' });
    }
  });

  app.delete('/api/admin/resources/:id', ...staffOnly, async (req, res) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    try {
      await db.delete(resources).where(eq(resources.id, id));
      return res.json({ deleted: true, id });
    } catch (error) {
      console.error('DELETE /api/admin/resources/:id error:', error);
      return res.status(500).json({ error: 'Impossible de supprimer la ressource.' });
    }
  });

  // Enrollments
  app.get('/api/admin/enrollments', ...adminOnly, async (_req, res) => {
    try {
      const rows = await db
        .select({
          id: enrollments.id,
          enrollmentNumber: enrollments.enrollmentNumber,
          paymentStatus: enrollments.paymentStatus,
          enrollmentStatus: enrollments.enrollmentStatus,
          progress: enrollments.progress,
          amountDue: enrollments.amountDue,
          createdAt: enrollments.createdAt,
          userId: enrollments.userId,
          userName: profiles.fullName,
          userEmail: profiles.email,
          courseId: enrollments.courseId,
          courseTitle: courses.title,
          sessionId: enrollments.sessionId,
        })
        .from(enrollments)
        .innerJoin(profiles, eq(enrollments.userId, profiles.id))
        .innerJoin(courses, eq(enrollments.courseId, courses.id))
        .orderBy(desc(enrollments.createdAt));
      return res.json(rows);
    } catch (error) {
      console.error('GET /api/admin/enrollments error:', error);
      return res.status(500).json({ error: 'Impossible de charger les inscriptions.' });
    }
  });

  app.patch('/api/admin/enrollments/:id', ...adminOnly, async (req, res) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    const nextStatus = req.body?.enrollmentStatus;
    if (!id || !['pending', 'active', 'completed', 'cancelled'].includes(nextStatus)) {
      return res.status(400).json({ error: 'Paramètres invalides.' });
    }
    try {
      const [updated] = await db
        .update(enrollments)
        .set({ enrollmentStatus: nextStatus, updatedAt: new Date() })
        .where(eq(enrollments.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Inscription introuvable.' });
      return res.json(updated);
    } catch (error) {
      console.error('PATCH /api/admin/enrollments/:id error:', error);
      return res.status(500).json({ error: 'Impossible de modifier l’inscription.' });
    }
  });

  // Services & Service Requests (Quotes)
  app.get('/api/admin/services', ...adminOnly, async (_req, res) => {
    try {
      const rows = await db.select().from(services).orderBy(asc(services.position));
      return res.json(rows);
    } catch (error) {
      console.error('GET /api/admin/services error:', error);
      return res.status(500).json({ error: 'Impossible de charger les services.' });
    }
  });

  app.post('/api/admin/services', ...adminOnly, async (req, res) => {
    const parsed = serviceInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
    try {
      const slug = slugify(parsed.data.title) || `service-${Date.now()}`;
      const [created] = await db.insert(services).values({ ...parsed.data, slug }).returning();
      return res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/admin/services error:', error);
      return res.status(500).json({ error: 'Impossible de créer le service.' });
    }
  });

  app.patch('/api/admin/services/:id', ...adminOnly, async (req, res) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const parsed = serviceInputSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
    try {
      const [updated] = await db
        .update(services)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(services.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Service introuvable.' });
      return res.json(updated);
    } catch (error) {
      console.error('PATCH /api/admin/services/:id error:', error);
      return res.status(500).json({ error: 'Impossible de modifier le service.' });
    }
  });

  app.delete('/api/admin/services/:id', ...adminOnly, async (req, res) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    try {
      await db.delete(services).where(eq(services.id, id));
      return res.json({ deleted: true, id });
    } catch (error) {
      console.error('DELETE /api/admin/services/:id error:', error);
      return res.status(500).json({ error: 'Impossible de supprimer le service.' });
    }
  });

  app.get('/api/admin/service-requests', ...adminOnly, async (_req, res) => {
    try {
      const rows = await db.select().from(serviceRequests).orderBy(desc(serviceRequests.createdAt));
      return res.json(rows);
    } catch (error) {
      console.error('GET /api/admin/service-requests error:', error);
      return res.status(500).json({ error: 'Impossible de charger les demandes de devis.' });
    }
  });

  app.patch('/api/admin/service-requests/:id', ...adminOnly, async (req, res) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    const status = req.body?.requestStatus;
    const adminNotes = typeof req.body?.adminNotes === 'string' ? req.body.adminNotes.slice(0, 1000) : undefined;
    if (
      !id ||
      (status !== undefined &&
        !['new', 'reviewing', 'quoted', 'accepted', 'completed', 'declined'].includes(status))
    ) {
      return res.status(400).json({ error: 'Statut de demande invalide.' });
    }
    try {
      const updateData: Record<string, unknown> = { updatedAt: new Date() };
      if (status !== undefined) updateData.requestStatus = status;
      if (adminNotes !== undefined) updateData.adminNotes = adminNotes;
      const [updated] = await db
        .update(serviceRequests)
        .set(updateData)
        .where(eq(serviceRequests.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Demande introuvable.' });
      return res.json(updated);
    } catch (error) {
      console.error('PATCH /api/admin/service-requests/:id error:', error);
      return res.status(500).json({ error: 'Impossible de mettre à jour la demande.' });
    }
  });

  // Products
  app.get('/api/admin/products', ...adminOnly, async (_req, res) => {
    try {
      const rows = await db.select().from(products).orderBy(desc(products.featured), asc(products.id));
      return res.json(rows);
    } catch (error) {
      console.error('GET /api/admin/products error:', error);
      return res.status(500).json({ error: 'Impossible de charger les produits.' });
    }
  });

  app.post('/api/admin/products', ...adminOnly, async (req, res) => {
    const parsed = productInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
    try {
      const resolved = resolvePrivateFilePath(parsed.data.storagePath);
      if (!resolved) return res.status(400).json({ error: 'Nom de fichier privé invalide.' });
      const slug = slugify(parsed.data.slug || parsed.data.title) || `produit-${Date.now()}`;
      const [created] = await db
        .insert(products)
        .values({
          ...parsed.data,
          slug,
          currency: 'XAF',
          storagePath: path.basename(resolved),
        })
        .returning();
      return res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/admin/products error:', error);
      return res.status(500).json({ error: 'Impossible de créer le produit.' });
    }
  });

  app.patch('/api/admin/products/:id', ...adminOnly, async (req, res) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const parsed = productInputSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
    try {
      const updateData: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
      if (parsed.data.slug) updateData.slug = slugify(parsed.data.slug);
      if (parsed.data.storagePath) {
        const resolved = resolvePrivateFilePath(parsed.data.storagePath);
        if (!resolved) return res.status(400).json({ error: 'Nom de fichier privé invalide.' });
        updateData.storagePath = path.basename(resolved);
      }
      const [updated] = await db.update(products).set(updateData).where(eq(products.id, id)).returning();
      if (!updated) return res.status(404).json({ error: 'Produit introuvable.' });
      return res.json(updated);
    } catch (error) {
      console.error('PATCH /api/admin/products/:id error:', error);
      return res.status(500).json({ error: 'Impossible de modifier le produit.' });
    }
  });

  app.delete('/api/admin/products/:id', ...adminOnly, async (req, res) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    try {
      await db.delete(products).where(eq(products.id, id));
      return res.json({ deleted: true, id });
    } catch (error) {
      console.error('DELETE /api/admin/products/:id error:', error);
      return res.status(409).json({
        error: 'Impossible de supprimer un produit lié à une commande existante. Passez son statut en « archived ».',
      });
    }
  });

  // Orders & Manual Payments Review
  app.get('/api/admin/orders', requireAuth, requirePermission('orders.read'), async (_req, res) => {
    try {
      const [orderRows, itemRows] = await Promise.all([
        db
          .select({
            id: orders.id,
            orderNumber: orders.orderNumber,
            totalAmount: orders.totalAmount,
            paidAmount: orders.paidAmount,
            balanceDue: orders.balanceDue,
            currency: orders.currency,
            orderStatus: orders.orderStatus,
            channel: orders.channel,
            fulfillmentStatus: orders.fulfillmentStatus,
            notes: orders.notes,
            createdAt: orders.createdAt,
            userName: profiles.fullName,
            userEmail: profiles.email,
            customerName: customers.fullName,
            customerEmail: customers.email,
          })
          .from(orders)
          .leftJoin(profiles, eq(orders.userId, profiles.id))
          .leftJoin(customers, eq(orders.customerId, customers.id))
          .orderBy(desc(orders.createdAt)),
        db
          .select({
            orderId: orderItems.orderId,
            itemType: orderItems.itemType,
            itemTitle: orderItems.itemTitle,
            productTitle: products.title,
            quantity: orderItems.quantity,
            unitPrice: orderItems.unitPrice,
            subtotal: orderItems.subtotal,
          })
          .from(orderItems)
          .leftJoin(products, eq(orderItems.productId, products.id)),
      ]);
      return res.json(
        orderRows.map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          totalAmount: o.totalAmount,
          paidAmount: o.paidAmount,
          balanceDue: o.balanceDue,
          currency: o.currency,
          orderStatus: o.orderStatus,
          channel: o.channel,
          fulfillmentStatus: o.fulfillmentStatus,
          notes: o.notes,
          createdAt: o.createdAt,
          userName: o.userName || o.customerName || 'Client invité',
          userEmail: o.userEmail || o.customerEmail || '',
          items: itemRows
            .filter((i) => i.orderId === o.id)
            .map((i) => ({
              orderId: i.orderId,
              itemType: i.itemType,
              productTitle: i.productTitle || i.itemTitle || 'Article',
              quantity: i.quantity,
              unitPrice: i.unitPrice,
              subtotal: i.subtotal,
            })),
        }))
      );
    } catch (error) {
      console.error('GET /api/admin/orders error:', error);
      return res.status(500).json({ error: 'Impossible de charger les commandes.' });
    }
  });

  app.get(
    '/api/admin/payments',
    requireAuth,
    requirePermission('payments.read'),
    async (_req, res) => {
      try {
        const rows = await db
          .select({
            id: payments.id,
            userId: payments.userId,
            customerId: payments.customerId,
            orderId: payments.orderId,
            enrollmentId: payments.enrollmentId,
            provider: payments.provider,
            providerEnvironment: payments.providerEnvironment,
            providerReference: payments.providerReference,
            transactionReference: payments.transactionReference,
            clientProofReference: payments.clientProofReference,
            clientProofNote: payments.clientProofNote,
            proofFileId: payments.proofFileId,
            amount: payments.amount,
            currency: payments.currency,
            paymentMethod: payments.paymentMethod,
            paymentStatus: payments.paymentStatus,
            normalizedStatus: payments.normalizedStatus,
            adminNote: payments.adminNote,
            paidAt: payments.paidAt,
            verifiedAt: payments.verifiedAt,
            createdAt: payments.createdAt,
            userName: profiles.fullName,
            userEmail: profiles.email,
            userPhone: profiles.phone,
            customerName: customers.fullName,
            customerEmail: customers.email,
            customerPhone: customers.phoneNormalized,
          })
          .from(payments)
          .leftJoin(profiles, eq(payments.userId, profiles.id))
          .leftJoin(customers, eq(payments.customerId, customers.id))
          .orderBy(desc(payments.createdAt));

        return res.json(
          rows.map((r) => ({
            id: r.id,
            userId: r.userId,
            customerId: r.customerId,
            orderId: r.orderId,
            enrollmentId: r.enrollmentId,
            provider: r.provider,
            providerEnvironment: r.providerEnvironment,
            providerReference: r.providerReference,
            transactionReference: r.transactionReference,
            clientProofReference: r.clientProofReference,
            clientProofNote: r.clientProofNote,
            proofFileId: r.proofFileId,
            amount: r.amount,
            currency: r.currency,
            paymentMethod: r.paymentMethod,
            paymentStatus: r.paymentStatus,
            normalizedStatus: r.normalizedStatus,
            adminNote: r.adminNote,
            paidAt: r.paidAt,
            verifiedAt: r.verifiedAt,
            createdAt: r.createdAt,
            userName: r.userName || r.customerName || 'Client invité',
            userEmail: r.userEmail || r.customerEmail || '',
            userPhone: r.userPhone || r.customerPhone || '',
          }))
        );
      } catch (error) {
        console.error('GET /api/admin/payments error:', error);
        return res.status(500).json({ error: 'Impossible de charger les paiements.' });
      }
    }
  );

  app.post(
    '/api/admin/payments/:id/review',
    requireAuth,
    requirePermission('payments.review'),
    async (req: AuthRequest, res) => {
      const id = parsePositiveInt(getParam(req, 'id'));
      if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });

      const parsed = reviewPaymentSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

      try {
        const [payment] = await db.select().from(payments).where(eq(payments.id, id)).limit(1);
        if (!payment) return res.status(404).json({ error: 'Paiement introuvable.' });

        const decision = parsed.data.decision;

        // Security rule: never allow arbitrary manual confirmation (`paid`) on SasPay-managed transactions
        if (
          decision === 'paid' &&
          (payment.provider === 'saspay' || payment.paymentMethod === 'saspay')
        ) {
          return res.status(409).json({
            code: 'SASPAY_MANUAL_CONFIRM_FORBIDDEN',
            error:
              'Ce paiement est géré par SasPay : il ne peut pas être confirmé manuellement sans vérification auprès du prestataire. Utilisez le bouton « Synchroniser avec SasPay » pour vérifier le statut réel via l’API SasPay.',
          });
        }

        if (decision === 'note_only') {
          const [updatedNote] = await db
            .update(payments)
            .set({
              adminNote: parsed.data.adminNote || '',
              reviewedBy: req.profile!.id,
              ...(parsed.data.beneficiaryId !== undefined
                ? { beneficiaryId: parsed.data.beneficiaryId }
                : {}),
              updatedAt: new Date(),
            })
            .where(eq(payments.id, payment.id))
            .returning();

          await writeAuditLog({
            req,
            action: 'payment.note_updated',
            entityType: 'payment',
            entityId: payment.id,
            summary: `Commentaire administratif ajouté sur ${payment.transactionReference}`,
            metadata: { adminNote: parsed.data.adminNote || '' },
            severity: 'info',
          });

          return res.json({ payment: updatedNote, message: 'Commentaire administratif enregistré.' });
        }

        // Verify optional refundProofFileId exists in persistent private storage
        if (decision === 'refunded' && parsed.data.refundProofFileId) {
          const [fileRow] = await db
            .select({ id: storedFiles.id })
            .from(storedFiles)
            .where(eq(storedFiles.id, parsed.data.refundProofFileId))
            .limit(1);
          if (!fileRow) {
            return res.status(400).json({
              error: 'Pièce justificative de remboursement (refundProofFileId) introuvable.',
            });
          }
        }

        // Route all status changes through the locked, idempotent, anti-downgrade payment engine
        const transition = await applyPaymentStatusTransition({
          paymentId: payment.id,
          nextStatus: decision,
          source: 'admin_review',
          actorProfileId: req.profile!.id,
          adminNote: parsed.data.adminNote || '',
          verifiedByBankCheck:
            decision === 'paid' ? Boolean(parsed.data.verifiedByBankCheck ?? true) : false,
          beneficiaryId: parsed.data.beneficiaryId,
          refundProofReference: parsed.data.refundProofReference || undefined,
          refundProofFileId: parsed.data.refundProofFileId ?? null,
        });

        const decisionMessages: Record<string, { title: string; body: string }> = {
          paid: {
            title: `Paiement confirmé (${payment.transactionReference})`,
            body: payment.orderId
              ? 'Votre paiement manuel a été validé. Vos produits numériques sont désormais téléchargeables en toute sécurité dans votre espace client.'
              : 'Votre paiement manuel a été validé. Votre accès à la formation et aux ressources pédagogiques est maintenant actif.',
          },
          failed: {
            title: `Paiement non validé (${payment.transactionReference})`,
            body: `La vérification manuelle n’a pas abouti. ${parsed.data.adminNote ? `Note : ${parsed.data.adminNote}` : 'Veuillez vérifier votre référence et réessayer.'}`,
          },
          cancelled: {
            title: `Paiement annulé (${payment.transactionReference})`,
            body: `Cette opération a été annulée. ${parsed.data.adminNote || ''}`.trim(),
          },
          expired: {
            title: `Paiement expiré (${payment.transactionReference})`,
            body: `Le délai de règlement a expiré. ${parsed.data.adminNote || ''}`.trim(),
          },
          refunded: {
            title: `Paiement remboursé (${payment.transactionReference})`,
            body: `Un remboursement vérifié a été enregistré pour cette opération. ${parsed.data.adminNote || ''}`.trim(),
          },
        };

        // STRICT IDEMPOTENCY: notify user ONLY when the payment actually transitioned
        const msg = decisionMessages[decision];
        if (transition.changed && msg && transition.payment.userId) {
          await createUserNotification({
            userId: transition.payment.userId,
            title: msg.title,
            message: msg.body,
            kind: 'payment',
          });
        }

        await writeAuditLog({
          req,
          action: `payment.${decision}`,
          entityType: 'payment',
          entityId: payment.id,
          summary: `Transaction ${payment.transactionReference} (${payment.amount.toLocaleString('fr-FR')} FCFA) : ${transition.previousStatus} → ${decision}${transition.changed ? '' : ' (déjà dans cet état)'}`,
          metadata: {
            previousStatus: transition.previousStatus,
            nextStatus: decision,
            changed: transition.changed,
            verifiedByBankCheck: Boolean(parsed.data.verifiedByBankCheck),
            refundProofReference: parsed.data.refundProofReference || '',
            refundProofFileId: parsed.data.refundProofFileId ?? null,
            adminNote: parsed.data.adminNote || '',
          },
          severity: decision === 'paid' || decision === 'refunded' ? 'warning' : 'info',
        });

        return res.json({
          payment: transition.payment,
          changed: transition.changed,
          message: transition.changed
            ? `Statut du paiement mis à jour : ${decision}.`
            : `Paiement déjà au statut « ${decision} » (aucun doublon appliqué).`,
        });
      } catch (error) {
        if (error instanceof PaymentEngineError) {
          return res.status(error.statusCode).json({ code: error.code, error: error.message });
        }
        console.error('POST /api/admin/payments/:id/review error:', error);
        return res.status(500).json({ error: 'Impossible de valider ce paiement.' });
      }
    }
  );

  // Testimonials
  app.get('/api/admin/testimonials', ...adminOnly, async (_req, res) => {
    try {
      const rows = await db.select().from(testimonials).orderBy(asc(testimonials.position));
      return res.json(rows);
    } catch (error) {
      console.error('GET /api/admin/testimonials error:', error);
      return res.status(500).json({ error: 'Impossible de charger les témoignages.' });
    }
  });

  app.post('/api/admin/testimonials', ...adminOnly, async (req, res) => {
    const parsed = testimonialInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
    try {
      const [created] = await db.insert(testimonials).values(parsed.data).returning();
      return res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/admin/testimonials error:', error);
      return res.status(500).json({ error: 'Impossible de créer le témoignage.' });
    }
  });

  app.patch('/api/admin/testimonials/:id', ...adminOnly, async (req, res) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const parsed = testimonialInputSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
    try {
      const [updated] = await db
        .update(testimonials)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(testimonials.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Témoignage introuvable.' });
      return res.json(updated);
    } catch (error) {
      console.error('PATCH /api/admin/testimonials/:id error:', error);
      return res.status(500).json({ error: 'Impossible de modifier le témoignage.' });
    }
  });

  app.delete('/api/admin/testimonials/:id', ...adminOnly, async (req, res) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    try {
      await db.delete(testimonials).where(eq(testimonials.id, id));
      return res.json({ deleted: true, id });
    } catch (error) {
      console.error('DELETE /api/admin/testimonials/:id error:', error);
      return res.status(500).json({ error: 'Impossible de supprimer le témoignage.' });
    }
  });

  // Contact Messages
  app.get('/api/admin/messages', ...adminOnly, async (_req, res) => {
    try {
      const rows = await db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt));
      return res.json(rows);
    } catch (error) {
      console.error('GET /api/admin/messages error:', error);
      return res.status(500).json({ error: 'Impossible de charger les messages.' });
    }
  });

  app.patch('/api/admin/messages/:id', ...adminOnly, async (req, res) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    const status = req.body?.status;
    if (!id || !['unread', 'read', 'replied', 'archived'].includes(status)) {
      return res.status(400).json({ error: 'Statut invalide.' });
    }
    try {
      const [updated] = await db
        .update(contactMessages)
        .set({ status, updatedAt: new Date() })
        .where(eq(contactMessages.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Message introuvable.' });
      return res.json(updated);
    } catch (error) {
      console.error('PATCH /api/admin/messages/:id error:', error);
      return res.status(500).json({ error: 'Impossible de modifier le message.' });
    }
  });

  // Site Settings
  app.get('/api/admin/settings', ...adminOnly, async (_req, res) => {
    try {
      const settings = await getMainSiteSettings();
      return res.json(settings);
    } catch (error) {
      console.error('GET /api/admin/settings error:', error);
      return res.status(500).json({ error: 'Impossible de charger les paramètres.' });
    }
  });

  app.patch('/api/admin/settings', ...adminOnly, async (req, res) => {
    const parsed = siteSettingsInputSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
    try {
      const current = await getMainSiteSettings();
      const [updated] = await db
        .update(siteSettings)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(siteSettings.id, current.id))
        .returning();
      await writeAuditLog({
        req,
        action: 'settings.updated',
        entityType: 'site_settings',
        entityId: updated.id,
        summary: `Mise à jour des paramètres globaux du site (${updated.brandName})`,
        severity: 'warning',
      });
      return res.json(updated);
    } catch (error) {
      console.error('PATCH /api/admin/settings error:', error);
      return res.status(500).json({ error: 'Impossible d’enregistrer les paramètres.' });
    }
  });

  // Register modernized back-office fintech, fraud, fee, beneficiary, analytics & audit routes
  registerAdminFintechRoutes(app);

  // Register LUDO AI MANAGER routes (admin control center, public client agent, learner tutor, cron tick)
  registerAiManagerRoutes(app);

  // Register LUDO LIVE CLASS routes (server-guarded WebRTC/LiveKit rooms, signaling fallback, AI Class Guard)
  registerLiveClassRoutes(app);

  // Register Lot 1 RBAC matrix, persistent private file store & 4-step refund workflow routes
  registerRefundAndSecurityRoutes(app);

  // 404 for unknown API routes
  app.use('/api', (_req, res) => {
    return res.status(404).json({ error: 'Endpoint API introuvable.' });
  });

  // Centralized Express error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled server error:', err);
    return res.status(500).json({ error: 'Une erreur interne est survenue. Veuillez réessayer.' });
  });

  // =========================================================================
  // VITE DEV MIDDLEWARE / PRODUCTION STATIC SPA SERVING
  // =========================================================================
  if (!IS_PROD) {
    // HMR is disabled in this runtime: serve Vite's dev CSS/hot-context helpers without opening a failing WebSocket
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      return res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  if (typeof document === 'undefined') return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (!url.startsWith('.') && !url.startsWith('/'))) return url;
  const [pathname, search] = url.split('?');
  return pathname + '?' + queryToInject + (search ? '&' + search : '');
}
export class ErrorOverlay extends (typeof HTMLElement !== 'undefined' ? HTMLElement : Object) {}
`.trim());
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const apiOnlyMode =
      process.env.API_ONLY_MODE === 'true' ||
      !fs.existsSync(path.join(distDir, 'index.html'));

    if (apiOnlyMode) {
      app.get('/', (_req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        return res.json({
          service: 'Ludo_Consulting-TechNova API',
          mode: 'api_only',
          status: 'ok',
          health: '/api/health',
          ready: '/api/health/ready',
          version: '/api/app-version',
        });
      });
      app.use((_req, res) => {
        return res.status(404).json({ error: 'Ressource introuvable sur le serveur API.' });
      });
    } else {
      app.use(
        express.static(distDir, {
          index: false,
          setHeaders(res, filePath) {
            const rel = path.relative(distDir, filePath).replace(/\\/g, '/');
            if (rel === 'sw.js' || rel === 'registerSW.js' || rel === 'version.json') {
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            } else if (rel === 'manifest.webmanifest') {
              res.setHeader('Cache-Control', 'no-cache, must-revalidate');
              res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            } else if (rel === 'index.html') {
              res.setHeader('Cache-Control', 'no-cache, must-revalidate');
            } else if (rel.startsWith('assets/') || /^workbox-.*\.js$/.test(rel)) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            }
          },
        })
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const httpServer = http.createServer(app);
  // Keep sockets open slightly longer than Google Cloud Run / GFE idle timeout (60s)
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;

  liveHub.attach(httpServer, { allowedOrigins });

  httpServer.listen(PORT, '0.0.0.0', () => {
    if (IS_PROD) {
      if (!process.env.DOWNLOAD_TOKEN_SECRET?.trim()) {
        console.warn(
          '[security] DOWNLOAD_TOKEN_SECRET is not configured in production; signed file URLs use an ephemeral secret across restarts.'
        );
      }
      if (!process.env.LIVE_TOKEN_SECRET?.trim()) {
        console.warn(
          '[security] LIVE_TOKEN_SECRET is not configured in production; live session tokens use an ephemeral secret across restarts.'
        );
      }
      if (process.env.API_ONLY_MODE === 'true' && allowedOrigins.size === 0) {
        console.warn(
          '[security] ALLOWED_ORIGINS is empty while API_ONLY_MODE=true; set ALLOWED_ORIGINS=https://ludoconsulting-technova.vercel.app for browser requests.'
        );
      }
    }
    console.log(`Ludo_Consulting_Technolova server running on http://0.0.0.0:${PORT}`);
    startAiBackgroundWorker();
  });

  // Graceful shutdown for Google Cloud Run revision rollouts / container stops (SIGTERM)
  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[server] Received ${signal}, draining connections...`);
    stopAiBackgroundWorker();
    liveHub.closeAll();
    const forceExitTimer = setTimeout(() => {
      process.exit(0);
    }, 8_000);
    forceExitTimer.unref();
    httpServer.close(() => {
      void pool
        .end()
        .catch(() => {})
        .finally(() => process.exit(0));
    });
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
