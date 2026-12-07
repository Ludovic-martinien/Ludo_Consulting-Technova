import crypto from 'node:crypto';
import fs from 'node:fs';
import express, { type Express, type Request, type Response } from 'express';
import { z } from 'zod';
import { and, asc, desc, eq, gt, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  courses,
  enrollments,
  liveAccessLogs,
  liveAttendance,
  liveDocuments,
  liveIncidents,
  liveInvitations,
  liveMessages,
  liveParticipants,
  livePolls,
  liveQuestions,
  liveRecordings,
  liveRooms,
  liveSessions,
  notifications,
  profiles,
  storedFiles,
  teacherAssignments,
} from '../db/schema.ts';
import {
  createDirectGcsVideoUploadUrl,
  deletePrivateFile,
  formatStoredFileRef,
  getPrivateStorageStatus,
  getStoredFileMeta,
  inspectGcsObject,
  MAX_GCS_DIRECT_VIDEO_BYTES,
  openGcsObjectStream,
  parseStoredFileRef,
  readPrivateFile,
  savePrivateFile,
  tryCreateGcsSignedReadUrl,
  verifyMagicBytesForMime,
} from '../lib/storage/privateFileStore.ts';
import { createUserNotification } from '../db/repository.ts';
import { optionalAuth, requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { writeAuditLog } from '../lib/fintech.ts';
import {
  askLudoAiClassGuard,
  canAccessCourseLiveAssets,
  computeSessionJoinState,
  ensureCourseLiveRooms,
  evaluateLiveSessionAccess,
  getAuthorizedCoursesForUser,
  getOrCreateRoomForCourse,
  isTeacherAssignedToCourse,
  notifyCourseLiveRecipients,
  STANDARD_UNAUTHORIZED_MESSAGE,
  type LiveActor,
} from '../lib/liveClass/accessGuard.ts';
import { liveHub } from '../lib/liveClass/hub.ts';
import {
  detectSafeDocumentFormat,
  detectSafeRecordingFormat,
  ensureLiveStorageDirs,
  generateLiveCode,
  generateLiveKitAccessToken,
  getLiveProviderConfigSummary,
  getWebRtcIceServers,
  isLiveKitConfigured,
  MAX_LIVE_DOC_BYTES,
  MAX_LIVE_RECORDING_BYTES,
  resolveLiveDocPath,
  resolveLiveRecordingPath,
  sanitizeDownloadFilename,
  signLiveAssetToken,
  signLiveRoomToken,
  verifyLiveAssetToken,
  verifyLiveKitWebhookAuth,
  verifyLiveRoomToken,
  type LiveRoomTokenPayload,
} from '../lib/liveClass/security.ts';
import { registerLiveCourseRosterRoutes } from './liveCourseRosterRoutes.ts';
import type {
  LiveDocumentItem,
  LiveMessageItem,
  LivePollItem,
  LiveProviderType,
  LiveQuestionItem,
  LiveRecordingItem,
  LiveRoomRole,
  LiveSessionStatus,
  LiveSessionSummary,
  WhiteboardStroke,
} from '../lib/liveClass/types.ts';

function parsePositiveInt(raw: string): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function getParam(req: Request, name: string): string {
  const val = req.params[name];
  return Array.isArray(val) ? val[0] || '' : val || '';
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string') return fwd.split(',')[0].trim();
  return req.ip || req.socket?.remoteAddress || '';
}

function toActor(req: AuthRequest): LiveActor | null {
  if (!req.profile) return null;
  return {
    id: req.profile.id,
    uid: req.profile.uid,
    email: req.profile.email,
    fullName: req.profile.fullName,
    role: req.profile.role,
  };
}

function formatZodError(err: { issues?: Array<{ message: string }> }): string {
  return err.issues?.[0]?.message || 'Données invalides.';
}

function extractRoomToken(req: Request): string {
  const headerToken = req.headers['x-live-room-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) return headerToken.trim();
  const qToken = req.query.token;
  if (typeof qToken === 'string' && qToken.trim()) return qToken.trim();
  return '';
}

async function resolveVerifiedRoomContext(
  req: AuthRequest,
  sessionId: number
): Promise<{ claims: LiveRoomTokenPayload; error?: never } | { claims?: never; error: { status: number; body: Record<string, unknown> } }> {
  const rawToken = extractRoomToken(req);
  if (rawToken) {
    const claims = verifyLiveRoomToken(rawToken);
    if (!claims) {
      return {
        error: {
          status: 401,
          body: { error: 'Jeton de salle expiré ou invalide. Rejoignez à nouveau la session.' },
        },
      };
    }
    // Critical URL / ID tampering check (Scenario G)
    if (claims.sessionId !== sessionId) {
      await db
        .insert(liveAccessLogs)
        .values({
          sessionId,
          requestedCode: String(sessionId),
          userId: claims.userId,
          userEmail: claims.email,
          roleAtAttempt: claims.roomRole,
          decision: 'denied',
          reasonCode: 'TOKEN_SCOPE_MISMATCH',
          ipAddress: getClientIp(req),
          userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
        })
        .catch(() => {});
      await db
        .insert(liveIncidents)
        .values({
          sessionId,
          targetUserId: claims.userId,
          targetUserEmail: claims.email,
          actorUserEmail: 'LUDO AI CLASS GUARD',
          incidentType: 'url_tampering',
          severity: 'high',
          reason: 'Tentative d’utilisation d’un jeton sur une autre salle',
          details: `Jeton émis pour la session #${claims.sessionId} présenté sur la session #${sessionId}.`,
          status: 'open',
        })
        .catch(() => {});
      return {
        error: {
          status: 403,
          body: {
            error: STANDARD_UNAUTHORIZED_MESSAGE,
            reasonCode: 'TOKEN_SCOPE_MISMATCH',
          },
        },
      };
    }
    if (req.profile && req.profile.id !== claims.userId) {
      return {
        error: { status: 403, body: { error: 'Jeton non concordant avec le compte connecté.' } },
      };
    }
    return { claims };
  }

  // Fallback: verify directly via Firebase auth + authoritative DB evaluation (no bypass!)
  const actor = toActor(req);
  if (!actor) {
    return { error: { status: 401, body: { error: 'Authentification requise.' } } };
  }
  const decision = await evaluateLiveSessionAccess({
    user: actor,
    sessionIdOrCode: String(sessionId),
    ipAddress: getClientIp(req),
    userAgent: String(req.headers['user-agent'] || ''),
    skipLog: true,
    checkScheduleWindow: false,
  });
  if (!decision.allowed) {
    return {
      error: {
        status: 403,
        body: { error: decision.standardMessage, denial: decision },
      },
    };
  }
  return {
    claims: {
      userId: actor.id,
      email: actor.email,
      fullName: actor.fullName || actor.email,
      sessionId: decision.session.id,
      roomId: decision.room.id,
      courseId: decision.course.id,
      roomRole: decision.roomRole,
      isAdminSupervision: decision.isAdminSupervision,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 60,
      jti: 'inline',
    },
  };
}

function decodeBase64File(raw: string): Buffer | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const commaIdx = trimmed.indexOf(',');
  const b64 = trimmed.startsWith('data:') && commaIdx > 0 ? trimmed.slice(commaIdx + 1) : trimmed;
  if (!b64 || b64.length % 4 === 1) return null;
  try {
    return Buffer.from(b64, 'base64');
  } catch {
    return null;
  }
}

async function buildSessionSummaries(
  sessionRows: Array<{
    session: typeof liveSessions.$inferSelect;
    room: typeof liveRooms.$inferSelect;
    course: { id: number; title: string; slug: string; category: string };
    teacher: { id: number; fullName: string; email: string };
  }>,
  userRoleMap?: Map<number, LiveRoomRole>,
  excludedSessionIds?: Set<number>,
  includeTeacherEmail = false
): Promise<LiveSessionSummary[]> {
  if (sessionRows.length === 0) return [];
  const ids = sessionRows.map((r) => r.session.id);

  const [docCounts, recCounts, dbConnCounts] = await Promise.all([
    db
      .select({ sessionId: liveDocuments.sessionId, cnt: sql<number>`count(*)::int` })
      .from(liveDocuments)
      .where(inArray(liveDocuments.sessionId, ids))
      .groupBy(liveDocuments.sessionId),
    db
      .select({ sessionId: liveRecordings.sessionId, cnt: sql<number>`count(*)::int` })
      .from(liveRecordings)
      .where(and(inArray(liveRecordings.sessionId, ids), eq(liveRecordings.status, 'ready')))
      .groupBy(liveRecordings.sessionId),
    db
      .select({ sessionId: liveParticipants.sessionId, cnt: sql<number>`count(*)::int` })
      .from(liveParticipants)
      .where(
        and(
          inArray(liveParticipants.sessionId, ids),
          eq(liveParticipants.connectionStatus, 'connected')
        )
      )
      .groupBy(liveParticipants.sessionId),
  ]);

  const docMap = new Map(docCounts.map((d) => [d.sessionId, Number(d.cnt)]));
  const recMap = new Map(recCounts.map((r) => [r.sessionId, Number(r.cnt)]));
  const connMap = new Map(dbConnCounts.map((c) => [c.sessionId, Number(c.cnt)]));

  return sessionRows.map(({ session, room, course, teacher }) => {
    const myRoomRole = userRoleMap?.get(session.id) || 'student';
    const isExcluded = excludedSessionIds?.has(session.id) || false;
    const joinState = computeSessionJoinState({
      session,
      roomRole: myRoomRole,
      roomLocked: room.status === 'locked',
      isExcluded,
    });
    const hubCount = liveHub.getConnectedCount(session.id);
    const connectedCount = Math.max(hubCount, connMap.get(session.id) || 0);

    return {
      id: session.id,
      sessionCode: session.sessionCode,
      roomId: room.id,
      roomCode: room.roomCode,
      roomName: room.name,
      provider: (room.provider === 'livekit' && isLiveKitConfigured()
        ? 'livekit'
        : 'webrtc_mesh') as LiveProviderType,
      courseId: course.id,
      courseTitle: course.title,
      courseSlug: course.slug,
      courseCategory: course.category,
      teacherId: teacher.id,
      teacherName: teacher.fullName || teacher.email.split('@')[0],
      ...(includeTeacherEmail ? { teacherEmail: teacher.email } : {}),
      title: session.title,
      description: session.description || '',
      scheduledStartAt: session.scheduledStartAt.toISOString(),
      durationMinutes: session.durationMinutes,
      scheduledEndAt: session.scheduledEndAt.toISOString(),
      actualStartedAt: session.actualStartedAt ? session.actualStartedAt.toISOString() : null,
      actualEndedAt: session.actualEndedAt ? session.actualEndedAt.toISOString() : null,
      status: session.status as LiveSessionStatus,
      isRecording: session.isRecording,
      recordingConsentNotice: session.recordingConsentNotice,
      muteOnEntry: session.muteOnEntry,
      allowMic: session.allowMic,
      allowCamera: session.allowCamera,
      allowLearnerScreenShare: session.allowLearnerScreenShare,
      chatEnabled: session.chatEnabled,
      qaEnabled: session.qaEnabled,
      whiteboardEnabled: session.whiteboardEnabled,
      allowLearnerWhiteboard: session.allowLearnerWhiteboard,
      invitedUserIds: Array.isArray(session.invitedUserIds) ? session.invitedUserIds : null,
      activeDocumentId: session.activeDocumentId ?? null,
      earlyJoinMinutes: session.earlyJoinMinutes,
      maxParticipants: session.maxParticipants,
      connectedCount,
      documentsCount: docMap.get(session.id) || 0,
      recordingsCount: recMap.get(session.id) || 0,
      canJoinNow: joinState.canJoinNow,
      joinBlockedReason: joinState.reason,
      joinBlockedLabel: joinState.label,
      myRoomRole,
      isAssignedTeacher: myRoomRole === 'teacher',
      isAdmin: myRoomRole === 'admin',
    };
  });
}

async function fetchSessionPolls(sessionId: number, viewerUserId: number): Promise<LivePollItem[]> {
  const rows = await db
    .select()
    .from(livePolls)
    .where(eq(livePolls.sessionId, sessionId))
    .orderBy(desc(livePolls.createdAt));

  return rows.map((p) => {
    const votes = p.votes || {};
    const voteEntries = Object.values(votes);
    const totalVotes = voteEntries.length;
    const counts = new Map<string, number>();
    for (const optId of voteEntries) {
      counts.set(optId, (counts.get(optId) || 0) + 1);
    }
    return {
      id: p.id,
      sessionId: p.sessionId,
      question: p.question,
      options: (p.options || []).map((o) => {
        const count = counts.get(o.id) || 0;
        return {
          id: o.id,
          label: o.label,
          count,
          percentage: totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0,
        };
      }),
      totalVotes,
      myVoteOptionId: votes[String(viewerUserId)] || null,
      isAnonymous: p.isAnonymous,
      status: p.status as 'active' | 'closed',
      createdAt: p.createdAt.toISOString(),
      closedAt: p.closedAt ? p.closedAt.toISOString() : null,
    };
  });
}

async function fetchSessionQuestions(
  sessionId: number,
  viewerUserId: number
): Promise<LiveQuestionItem[]> {
  const rows = await db
    .select()
    .from(liveQuestions)
    .where(and(eq(liveQuestions.sessionId, sessionId), ne(liveQuestions.status, 'dismissed')))
    .orderBy(desc(liveQuestions.createdAt));

  return rows.map((q) => {
    const upvoters = Array.isArray(q.upvoterIds) ? q.upvoterIds : [];
    return {
      id: q.id,
      sessionId: q.sessionId,
      userId: q.userId,
      authorName: q.authorName,
      question: q.question,
      answer: q.answer || '',
      answeredByName: q.answeredByName || '',
      answeredAt: q.answeredAt ? q.answeredAt.toISOString() : null,
      upvotesCount: upvoters.length,
      hasUpvoted: upvoters.includes(viewerUserId),
      status: q.status as 'open' | 'answered' | 'dismissed',
      createdAt: q.createdAt.toISOString(),
    };
  });
}

async function fetchSessionDocuments(sessionId: number): Promise<LiveDocumentItem[]> {
  const rows = await db
    .select({
      doc: liveDocuments,
      uploaderName: profiles.fullName,
    })
    .from(liveDocuments)
    .leftJoin(profiles, eq(liveDocuments.uploadedBy, profiles.id))
    .where(eq(liveDocuments.sessionId, sessionId))
    .orderBy(desc(liveDocuments.isPresented), desc(liveDocuments.createdAt));

  return rows.map((r) => ({
    id: r.doc.id,
    sessionId: r.doc.sessionId,
    courseId: r.doc.courseId,
    title: r.doc.title,
    originalFileName: r.doc.originalFileName,
    mimeType: r.doc.mimeType,
    sizeBytes: r.doc.sizeBytes,
    isPresented: r.doc.isPresented,
    createdAt: r.doc.createdAt.toISOString(),
    uploadedByName: r.uploaderName || 'Enseignant',
  }));
}

async function fetchSessionMessages(sessionId: number): Promise<LiveMessageItem[]> {
  const rows = await db
    .select()
    .from(liveMessages)
    .where(and(eq(liveMessages.sessionId, sessionId), eq(liveMessages.isDeleted, false)))
    .orderBy(asc(liveMessages.createdAt))
    .limit(250);

  return rows.map((m) => ({
    id: m.id,
    sessionId: m.sessionId,
    userId: m.userId,
    senderName: m.senderName,
    senderRole: m.senderRole,
    messageType: m.messageType as LiveMessageItem['messageType'],
    content: m.content,
    isPinned: m.isPinned,
    isDeleted: m.isDeleted,
    createdAt: m.createdAt.toISOString(),
  }));
}

async function fetchSessionRecordings(sessionId: number): Promise<LiveRecordingItem[]> {
  const rows = await db
    .select()
    .from(liveRecordings)
    .where(and(eq(liveRecordings.sessionId, sessionId), ne(liveRecordings.status, 'deleted')))
    .orderBy(desc(liveRecordings.createdAt));

  return rows.map((r) => ({
    id: r.id,
    sessionId: r.sessionId,
    courseId: r.courseId,
    title: r.title,
    mimeType: r.mimeType,
    sizeBytes: r.sizeBytes,
    durationSeconds: r.durationSeconds,
    status: r.status as LiveRecordingItem['status'],
    consentConfirmed: r.consentConfirmed,
    retentionDays: r.retentionDays,
    expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  }));
}

// Zod validation schemas
const createSessionSchema = z.object({
  courseId: z.number().int().positive(),
  teacherId: z.number().int().positive().optional(),
  title: z.string().trim().min(3, 'Le titre doit contenir au moins 3 caractères.').max(180),
  description: z.string().trim().max(2000).optional().default(''),
  scheduledStartAt: z.string().optional(),
  durationMinutes: z.number().int().min(15).max(480).optional().default(90),
  earlyJoinMinutes: z.number().int().min(0).max(120).optional().default(15),
  maxParticipants: z.number().int().min(2).max(500).optional().default(50),
  startImmediately: z.boolean().optional().default(false),
  restrictToSelected: z.boolean().optional().default(false),
  selectedUserIds: z.array(z.number().int().positive()).max(500).optional(),
  muteOnEntry: z.boolean().optional().default(true),
  allowMic: z.boolean().optional().default(true),
  allowCamera: z.boolean().optional().default(true),
  allowLearnerScreenShare: z.boolean().optional().default(false),
  chatEnabled: z.boolean().optional().default(true),
  qaEnabled: z.boolean().optional().default(true),
  whiteboardEnabled: z.boolean().optional().default(true),
  allowLearnerWhiteboard: z.boolean().optional().default(false),
  recordingConsentNotice: z.string().trim().max(500).optional(),
});

const updateSessionSchema = z.object({
  title: z.string().trim().min(3).max(180).optional(),
  description: z.string().trim().max(2000).optional(),
  scheduledStartAt: z.string().min(10).optional(),
  durationMinutes: z.number().int().min(15).max(480).optional(),
  earlyJoinMinutes: z.number().int().min(0).max(120).optional(),
  maxParticipants: z.number().int().min(2).max(500).optional(),
  muteOnEntry: z.boolean().optional(),
  chatEnabled: z.boolean().optional(),
  qaEnabled: z.boolean().optional(),
  whiteboardEnabled: z.boolean().optional(),
  allowLearnerWhiteboard: z.boolean().optional(),
});

const chatMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message vide.').max(1500),
  messageType: z.enum(['chat', 'announcement']).optional().default('chat'),
});

const createQuestionSchema = z.object({
  question: z.string().trim().min(3, 'Question trop courte.').max(800),
});

const answerQuestionSchema = z.object({
  answer: z.string().trim().min(1, 'Réponse requise.').max(1500),
  status: z.enum(['answered', 'dismissed']).optional().default('answered'),
});

const createPollSchema = z.object({
  question: z.string().trim().min(3, 'Question requise.').max(300),
  options: z.array(z.string().trim().min(1).max(140)).min(2, 'Au moins 2 choix requis.').max(8),
  isAnonymous: z.boolean().optional().default(false),
});

const votePollSchema = z.object({
  optionId: z.string().trim().min(1).max(40),
});

const moderateSchema = z.object({
  targetUserId: z.number().int().positive(),
  action: z.enum([
    'force_mute',
    'unmute_allow',
    'lower_hand',
    'temp_kick',
    'expel',
    'ban',
    'unban',
  ]),
  reason: z.string().trim().max(500).optional().default(''),
  durationMinutes: z.number().int().min(1).max(1440).optional().default(15),
});

const assignmentSchema = z.object({
  teacherId: z.number().int().positive(),
  courseId: z.number().int().positive(),
  roleLabel: z.string().trim().min(2).max(80).optional().default('Formateur principal'),
  notes: z.string().trim().max(400).optional().default(''),
  promoteToInstructor: z.boolean().optional().default(true),
});

const invitationSchema = z.object({
  courseId: z.number().int().positive(),
  sessionId: z.number().int().positive().nullable().optional(),
  invitedEmail: z.string().trim().email('Adresse e-mail invalide.').max(180),
  roleGranted: z.enum(['guest', 'student', 'instructor']).optional().default('guest'),
  reason: z.string().trim().min(3, 'Motif requis.').max(400),
  expiresInHours: z.number().int().min(1).max(720).optional().default(48),
});

const uploadDocSchema = z.object({
  title: z.string().trim().min(2, 'Titre du document requis.').max(160),
  fileName: z.string().trim().min(1).max(180),
  mimeType: z.string().trim().max(120).optional().default('application/octet-stream'),
  fileBase64: z.string().min(8, 'Fichier requis.'),
  presentNow: z.boolean().optional().default(false),
});

const stopRecordingSchema = z.object({
  recordingId: z.number().int().positive().optional(),
  title: z.string().trim().max(180).optional(),
  mimeType: z.string().trim().max(100).optional().default('video/webm'),
  durationSeconds: z.number().int().min(0).max(43200).optional().default(0),
  retentionDays: z.number().int().min(7).max(365).optional().default(90),
  fileBase64: z.string().optional(),
  storedFileId: z.number().int().positive().optional(),
});

const requestRecordingUploadUrlSchema = z.object({
  recordingId: z.number().int().positive().optional(),
  fileName: z.string().trim().min(1).max(160).optional().default('enregistrement.webm'),
  mimeType: z.string().trim().min(3).max(100).default('video/webm'),
  sizeBytes: z.number().int().positive().max(MAX_GCS_DIRECT_VIDEO_BYTES),
});

const aiGuardAskSchema = z.object({
  question: z.string().trim().min(2, 'Question trop courte.').max(1200),
  sessionId: z.number().int().positive().optional(),
});

export function registerLiveClassRoutes(app: Express): void {
  ensureLiveStorageDirs();
  registerLiveCourseRosterRoutes(app);

  const joinLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 30,
    keyPrefix: 'live-join',
  });
  const aiGuardLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 12,
    keyPrefix: 'live-ai-guard',
  });
  const docJsonParser = express.json({ limit: '15mb' });
  // Stay under Cloud Run HTTP/1.1 32 MiB request body cap (~22 MiB raw video in base64);
  // larger videos use direct GCS V4 signed PUT via /recordings/upload-url.
  const recJsonParser = express.json({ limit: '31mb' });

  const adminOnly = [requireAuth, requireRole(['admin'])];
  const teacherOrAdmin = [requireAuth, requireRole(['instructor', 'admin'])];

  // =========================================================================
  // 1. LEARNER SPACE — "MES COURS EN DIRECT" (strictly scoped to user's courses)
  // =========================================================================
  app.get('/api/live/my-courses', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const actor = toActor(req)!;
      await ensureCourseLiveRooms(actor.id);

      const authorizedCourses = await getAuthorizedCoursesForUser(actor);
      const authCourseIds = authorizedCourses.map((c) => c.courseId);

      // Pending enrollments (helpful guidance: explains why access is not active yet)
      const pendingEnrollments = await db
        .select({
          enrollmentId: enrollments.id,
          enrollmentNumber: enrollments.enrollmentNumber,
          courseId: courses.id,
          courseTitle: courses.title,
          courseSlug: courses.slug,
          paymentStatus: enrollments.paymentStatus,
          enrollmentStatus: enrollments.enrollmentStatus,
        })
        .from(enrollments)
        .innerJoin(courses, eq(enrollments.courseId, courses.id))
        .where(
          and(
            eq(enrollments.userId, actor.id),
            or(
              ne(enrollments.paymentStatus, 'paid'),
              notInArrayStatus(enrollments.enrollmentStatus, ['active', 'completed'])
            )
          )
        )
        .orderBy(desc(enrollments.updatedAt));

      let sessions: LiveSessionSummary[] = [];
      let recordings: LiveRecordingItem[] = [];

      if (authCourseIds.length > 0) {
        const rawSessions = await db
          .select({
            session: liveSessions,
            room: liveRooms,
            course: {
              id: courses.id,
              title: courses.title,
              slug: courses.slug,
              category: courses.category,
            },
            teacher: {
              id: profiles.id,
              fullName: profiles.fullName,
              email: profiles.email,
            },
          })
          .from(liveSessions)
          .innerJoin(liveRooms, eq(liveSessions.roomId, liveRooms.id))
          .innerJoin(courses, eq(liveSessions.courseId, courses.id))
          .innerJoin(profiles, eq(liveSessions.teacherId, profiles.id))
          .where(inArray(liveSessions.courseId, authCourseIds))
          .orderBy(
            sql`CASE WHEN ${liveSessions.status} = 'live' THEN 0 WHEN ${liveSessions.status} = 'scheduled' THEN 1 ELSE 2 END`,
            asc(liveSessions.scheduledStartAt)
          );

        const accessTypeMap = new Map(authorizedCourses.map((c) => [c.courseId, c.accessType]));
        const roleMap = new Map<number, LiveRoomRole>();
        for (const r of rawSessions) {
          if (actor.role === 'admin') {
            roleMap.set(r.session.id, 'admin');
          } else if (
            r.session.teacherId === actor.id ||
            accessTypeMap.get(r.course.id) === 'teacher_assignment'
          ) {
            roleMap.set(r.session.id, 'teacher');
          } else if (accessTypeMap.get(r.course.id) === 'invitation') {
            roleMap.set(r.session.id, 'guest');
          } else {
            roleMap.set(r.session.id, 'student');
          }
        }

        // Check if learner is excluded in any session
        const myPartRows = rawSessions.length
          ? await db
              .select({
                sessionId: liveParticipants.sessionId,
                isBanned: liveParticipants.isBanned,
                isKicked: liveParticipants.isKicked,
                kickedUntil: liveParticipants.kickedUntil,
              })
              .from(liveParticipants)
              .where(
                and(
                  eq(liveParticipants.userId, actor.id),
                  inArray(
                    liveParticipants.sessionId,
                    rawSessions.map((s) => s.session.id)
                  )
                )
              )
          : [];

        const now = new Date();
        const excludedSet = new Set<number>();
        for (const p of myPartRows) {
          if (p.isBanned) excludedSet.add(p.sessionId);
          else if (p.kickedUntil && p.kickedUntil > now) excludedSet.add(p.sessionId);
          else if (p.isKicked && !p.kickedUntil) excludedSet.add(p.sessionId);
        }

        const visibleRawSessions = rawSessions.filter((r) => {
          const role = roleMap.get(r.session.id) || 'student';
          if (role === 'admin' || role === 'teacher' || role === 'guest') return true;
          const invited = Array.isArray(r.session.invitedUserIds) ? r.session.invitedUserIds : null;
          if (invited && invited.length > 0 && !invited.includes(actor.id)) return false;
          return true;
        });

        sessions = await buildSessionSummaries(
          visibleRawSessions,
          roleMap,
          excludedSet,
          actor.role === 'admin'
        );

        const recRows = await db
          .select({
            rec: liveRecordings,
            sessionTitle: liveSessions.title,
            courseTitle: courses.title,
          })
          .from(liveRecordings)
          .innerJoin(liveSessions, eq(liveRecordings.sessionId, liveSessions.id))
          .innerJoin(courses, eq(liveRecordings.courseId, courses.id))
          .where(
            and(
              inArray(liveRecordings.courseId, authCourseIds),
              eq(liveRecordings.status, 'ready')
            )
          )
          .orderBy(desc(liveRecordings.createdAt))
          .limit(60);

        recordings = recRows.map((r) => ({
          id: r.rec.id,
          sessionId: r.rec.sessionId,
          sessionTitle: r.sessionTitle,
          courseId: r.rec.courseId,
          courseTitle: r.courseTitle,
          title: r.rec.title,
          mimeType: r.rec.mimeType,
          sizeBytes: r.rec.sizeBytes,
          durationSeconds: r.rec.durationSeconds,
          status: 'ready',
          consentConfirmed: r.rec.consentConfirmed,
          retentionDays: r.rec.retentionDays,
          expiresAt: r.rec.expiresAt ? r.rec.expiresAt.toISOString() : null,
          createdAt: r.rec.createdAt.toISOString(),
        }));
      }

      const [unreadRow, liveNotifRows] = await Promise.all([
        db
          .select({ cnt: sql<number>`count(*)::int` })
          .from(notifications)
          .where(and(eq(notifications.userId, actor.id), eq(notifications.isRead, false))),
        db
          .select()
          .from(notifications)
          .where(
            and(
              eq(notifications.userId, actor.id),
              sql`${notifications.actionUrl} LIKE '/live/salle/%'`
            )
          )
          .orderBy(desc(notifications.createdAt))
          .limit(6),
      ]);

      return res.json({
        authorizedCourses,
        pendingEnrollments,
        sessions,
        liveNow: sessions.filter((s) => s.status === 'live'),
        upcoming: sessions.filter((s) => s.status === 'scheduled'),
        ended: sessions.filter((s) => s.status === 'ended' || s.status === 'cancelled'),
        recordings,
        unreadNotifications: Number(unreadRow[0]?.cnt || 0),
        liveNotifications: liveNotifRows.map((n) => ({
          id: n.id,
          title: n.title,
          message: n.message,
          actionUrl: n.actionUrl || '',
          actionLabel: n.actionLabel || 'Rejoindre le direct',
          isRead: n.isRead,
          createdAt: n.createdAt.toISOString(),
        })),
        canTeach:
          actor.role === 'admin' ||
          actor.role === 'instructor' ||
          authorizedCourses.some((c) => c.accessType === 'teacher_assignment'),
      });
    } catch (error) {
      console.error('GET /api/live/my-courses error:', error);
      return res.status(500).json({ error: 'Impossible de charger vos cours en direct.' });
    }
  });

  // Short-lived SSE stream token for live session-start alerts (never puts Firebase token in query string)
  app.post('/api/live/notifications/stream-token', requireAuth, async (req: AuthRequest, res: Response) => {
    const actor = toActor(req)!;
    const token = signLiveAssetToken(
      { userId: actor.id, kind: 'document', itemId: 0, sessionId: 0, courseId: 0 },
      1800
    );
    return res.json({ token });
  });

  app.get('/api/live/notifications/stream', (req: Request, res: Response) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const claims = verifyLiveAssetToken(token);
    if (!claims || claims.itemId !== 0 || claims.sessionId !== 0) {
      return res.status(401).json({ error: 'Jeton de flux invalide ou expiré.' });
    }
    liveHub.attachUserNotificationStream(claims.userId, res);
    return undefined;
  });

  // =========================================================================
  // 2. AUTHORITATIVE JOIN & ACCESS VERIFICATION (Scenarios A–H)
  // =========================================================================
  app.post(
    '/api/live/sessions/:code/join',
    joinLimiter,
    optionalAuth,
    async (req: AuthRequest, res: Response) => {
      const code = getParam(req, 'code').trim();
      const actor = toActor(req);
      const ipAddress = getClientIp(req);
      const userAgent = String(req.headers['user-agent'] || '');

      try {
        const decision = await evaluateLiveSessionAccess({
          user: actor,
          sessionIdOrCode: code,
          ipAddress,
          userAgent,
          checkScheduleWindow: true,
        });

        if (!decision.allowed) {
          const status =
            decision.reasonCode === 'UNAUTHENTICATED'
              ? 401
              : decision.reasonCode === 'RATE_LIMITED'
                ? 429
                : decision.reasonCode === 'SESSION_NOT_FOUND'
                  ? 404
                  : 403;
          return res.status(status).json(decision);
        }

        const { session, room, course, roomRole, isModerator, isAdminSupervision, existingParticipant } =
          decision;
        const now = new Date();
        const isReconnect = Boolean(existingParticipant);
        const defaultMic = isModerator ? false : !session.muteOnEntry;

        // Atomic UPSERT on unique (session_id, user_id) — guarantees ZERO duplicates on reconnect (Scenario H)
        const [participantRow] = await db
          .insert(liveParticipants)
          .values({
            sessionId: session.id,
            userId: actor!.id,
            roomRole,
            connectionStatus: 'connected',
            micEnabled: defaultMic,
            cameraEnabled: false,
            screenSharing: false,
            handRaised: false,
            forceMuted: false,
            isKicked: false,
            kickedUntil: null,
            isBanned: false,
            recordingConsentGiven: false,
            reconnectCount: 0,
            firstJoinedAt: now,
            lastJoinedAt: now,
            lastSeenAt: now,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [liveParticipants.sessionId, liveParticipants.userId],
            set: {
              roomRole,
              connectionStatus: 'connected',
              isKicked: false,
              kickedUntil: null,
              micEnabled: sql`CASE WHEN ${liveParticipants.forceMuted} THEN false ELSE ${defaultMic} END`,
              reconnectCount: sql`${liveParticipants.reconnectCount} + 1`,
              lastJoinedAt: now,
              lastSeenAt: now,
              updatedAt: now,
            },
          })
          .returning();

        // Open attendance span ONLY if user doesn't already have an open span (prevents reconnect spam)
        const [openAtt] = await db
          .select({ id: liveAttendance.id })
          .from(liveAttendance)
          .where(
            and(
              eq(liveAttendance.sessionId, session.id),
              eq(liveAttendance.userId, actor!.id),
              isNull(liveAttendance.leftAt)
            )
          )
          .limit(1);

        if (!openAtt) {
          await db.insert(liveAttendance).values({
            sessionId: session.id,
            courseId: course.id,
            userId: actor!.id,
            roomRole,
            joinedAt: now,
            ipAddress: ipAddress.slice(0, 80),
          });
        }

        // Scenario F: explicitly log admin supervision in global audit_logs
        if (isAdminSupervision) {
          await writeAuditLog({
            req,
            action: 'live.admin_supervision_joined',
            entityType: 'live_session',
            entityId: session.id,
            summary: `Supervision administrateur dans la salle « ${session.title} » (${course.title})`,
            metadata: { sessionCode: session.sessionCode, courseId: course.id, roomCode: room.roomCode },
            severity: 'info',
          });
        }

        // Issue short-lived signed temporary room token (30 min TTL)
        const { token: roomToken, expiresAt: roomTokenExpiresAt } = signLiveRoomToken(
          {
            userId: actor!.id,
            email: actor!.email,
            fullName: actor!.fullName || actor!.email.split('@')[0],
            sessionId: session.id,
            roomId: room.id,
            courseId: course.id,
            roomRole,
            isAdminSupervision,
          },
          1800
        );

        // Optional LiveKit JWT (only when configured on server)
        const useLiveKit = room.provider === 'livekit' && isLiveKitConfigured();
        const livekit = useLiveKit
          ? generateLiveKitAccessToken({
              roomName: room.externalRoomName || `ludo-session-${session.sessionCode}`,
              identity: `user-${actor!.id}`,
              name: actor!.fullName || actor!.email.split('@')[0],
              roomRole,
              ttlSeconds: 1800,
            })
          : null;

        // Notify room if teacher joins an active session for the first time
        if (roomRole === 'teacher' && !isReconnect && session.status === 'live') {
          const recipientIds = await notifyCourseLiveRecipients({
            courseId: course.id,
            sessionId: session.id,
            title: `Enseignant connecté — ${course.title}`,
            message: `${actor!.fullName || 'Votre formateur'} vient de rejoindre la salle « ${session.title} ».`,
            excludeUserId: actor!.id,
          });
          liveHub.notifyUsersRealtime(recipientIds, 'live:teacher_connected', {
            sessionCode: session.sessionCode,
            title: session.title,
            courseTitle: course.title,
          });
        }

        const [teacherRow] = await db
          .select({ id: profiles.id, fullName: profiles.fullName, email: profiles.email })
          .from(profiles)
          .where(eq(profiles.id, session.teacherId))
          .limit(1);

        const roleMap = new Map<number, LiveRoomRole>([[session.id, roomRole]]);
        const [sessionSummary] = await buildSessionSummaries(
          [
            {
              session,
              room,
              course,
              teacher: teacherRow || { id: session.teacherId, fullName: 'Enseignant', email: '' },
            },
          ],
          roleMap,
          undefined,
          isModerator
        );

        const [participants, messages, questions, polls, documents, recordings] = await Promise.all([
          liveHub.getSessionParticipants(session.id),
          fetchSessionMessages(session.id),
          fetchSessionQuestions(session.id, actor!.id),
          fetchSessionPolls(session.id, actor!.id),
          fetchSessionDocuments(session.id),
          fetchSessionRecordings(session.id),
        ]);

        return res.json({
          allowed: true,
          session: sessionSummary,
          roomToken,
          roomTokenExpiresAt: roomTokenExpiresAt.toISOString(),
          roomRole,
          isModerator,
          isAdminSupervision,
          provider: useLiveKit ? 'livekit' : 'webrtc_mesh',
          livekit,
          iceServers: getWebRtcIceServers(),
          me: {
            userId: actor!.id,
            fullName: actor!.fullName || actor!.email.split('@')[0],
            email: actor!.email,
            roomRole,
            forceMuted: participantRow.forceMuted,
            recordingConsentGiven: participantRow.recordingConsentGiven,
            reconnectCount: participantRow.reconnectCount,
          },
          participants,
          messages,
          questions,
          polls,
          documents,
          recordings,
          whiteboardStrokes: liveHub.getWhiteboardStrokes(session.id),
        });
      } catch (error) {
        console.error('POST /api/live/sessions/:code/join error:', error);
        return res.status(500).json({ error: 'Impossible de vérifier l’accès à cette salle.' });
      }
    }
  );

  app.post('/api/live/sessions/:id/refresh-token', requireAuth, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const decision = await evaluateLiveSessionAccess({
      user: toActor(req),
      sessionIdOrCode: String(id),
      ipAddress: getClientIp(req),
      userAgent: String(req.headers['user-agent'] || ''),
      skipLog: true,
    });
    if (!decision.allowed) {
      return res.status(403).json(decision);
    }
    const actor = toActor(req)!;
    const { token, expiresAt } = signLiveRoomToken(
      {
        userId: actor.id,
        email: actor.email,
        fullName: actor.fullName || actor.email.split('@')[0],
        sessionId: decision.session.id,
        roomId: decision.room.id,
        courseId: decision.course.id,
        roomRole: decision.roomRole,
        isAdminSupervision: decision.isAdminSupervision,
      },
      1800
    );
    return res.json({ roomToken: token, roomTokenExpiresAt: expiresAt.toISOString() });
  });

  app.post('/api/live/sessions/:id/leave', optionalAuth, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const ctx = await resolveVerifiedRoomContext(req, id);
    if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);

    const now = new Date();
    await db
      .update(liveParticipants)
      .set({
        connectionStatus: 'disconnected',
        screenSharing: false,
        lastLeftAt: now,
        lastSeenAt: now,
        updatedAt: now,
      })
      .where(
        and(eq(liveParticipants.sessionId, id), eq(liveParticipants.userId, ctx.claims.userId))
      );
    await liveHub.closeOpenAttendance(id, ctx.claims.userId, 'user_left');

    const participants = await liveHub.getSessionParticipants(id);
    liveHub.broadcastToSession(id, {
      type: 'participant:left',
      sessionId: id,
      payload: {
        userId: ctx.claims.userId,
        participants,
        activePeerIds: liveHub.getActivePeerIds(id),
      },
      ts: Date.now(),
    });
    return res.json({ ok: true });
  });

  // =========================================================================
  // 3. REAL-TIME SSE FALLBACK & REST WEBRTC SIGNALING
  // =========================================================================
  app.get('/api/live/sessions/:id/events', async (req: Request, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const token = extractRoomToken(req);
    const claims = verifyLiveRoomToken(token);
    if (!claims) return res.status(401).json({ error: 'Jeton de salle invalide ou expiré.' });
    if (claims.sessionId !== id) {
      return res.status(403).json({ error: STANDARD_UNAUTHORIZED_MESSAGE });
    }
    await liveHub.attachSsePeer(res, claims, getClientIp(req));
    return undefined;
  });

  app.post('/api/live/sessions/:id/signal', optionalAuth, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const ctx = await resolveVerifiedRoomContext(req, id);
    if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);

    const targetUserId = Number(req.body?.targetUserId);
    const signalType = req.body?.signalType;
    if (
      !Number.isInteger(targetUserId) ||
      targetUserId <= 0 ||
      !['offer', 'answer', 'ice-candidate', 'renegotiate'].includes(signalType)
    ) {
      return res.status(400).json({ error: 'Signal WebRTC invalide.' });
    }
    const delivered = liveHub.relaySignal(
      id,
      ctx.claims.userId,
      targetUserId,
      signalType,
      req.body?.data
    );
    return res.json({ delivered });
  });

  app.post('/api/live/sessions/:id/media-state', optionalAuth, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const ctx = await resolveVerifiedRoomContext(req, id);
    if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);

    const patch = {
      micEnabled: typeof req.body?.micEnabled === 'boolean' ? req.body.micEnabled : undefined,
      cameraEnabled: typeof req.body?.cameraEnabled === 'boolean' ? req.body.cameraEnabled : undefined,
      screenSharing: typeof req.body?.screenSharing === 'boolean' ? req.body.screenSharing : undefined,
      handRaised: typeof req.body?.handRaised === 'boolean' ? req.body.handRaised : undefined,
    };
    const participants = await liveHub.updateParticipantMediaState(id, ctx.claims.userId, patch);
    return res.json({ participants });
  });

  app.post('/api/live/sessions/:id/consent', optionalAuth, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const ctx = await resolveVerifiedRoomContext(req, id);
    if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);

    const consented = Boolean(req.body?.consented);
    await db
      .update(liveParticipants)
      .set({ recordingConsentGiven: consented, updatedAt: new Date() })
      .where(
        and(eq(liveParticipants.sessionId, id), eq(liveParticipants.userId, ctx.claims.userId))
      );
    const participants = await liveHub.getSessionParticipants(id);
    liveHub.broadcastToSession(id, {
      type: 'participant:updated',
      sessionId: id,
      payload: { userId: ctx.claims.userId, participants },
      ts: Date.now(),
    });
    return res.json({ ok: true, recordingConsentGiven: consented });
  });

  // =========================================================================
  // 4. CHAT, Q&A, POLLS & COLLABORATIVE WHITEBOARD (Room-isolated)
  // =========================================================================
  app.post('/api/live/sessions/:id/messages', requireAuth, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const ctx = await resolveVerifiedRoomContext(req, id);
    if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);

    const parsed = chatMessageSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

    const isMod = ctx.claims.roomRole === 'admin' || ctx.claims.roomRole === 'teacher';
    const [sess] = await db
      .select({ chatEnabled: liveSessions.chatEnabled, courseId: liveSessions.courseId })
      .from(liveSessions)
      .where(eq(liveSessions.id, id))
      .limit(1);
    if (!sess) return res.status(404).json({ error: 'Session introuvable.' });
    if (!sess.chatEnabled && !isMod) {
      return res.status(403).json({ error: 'Le chat est actuellement désactivé par l’enseignant.' });
    }

    const messageType = parsed.data.messageType === 'announcement' && isMod ? 'announcement' : 'chat';
    const [created] = await db
      .insert(liveMessages)
      .values({
        sessionId: id,
        courseId: sess.courseId,
        userId: ctx.claims.userId,
        senderName: ctx.claims.fullName,
        senderRole: ctx.claims.roomRole,
        messageType,
        content: parsed.data.content,
      })
      .returning();

    const item: LiveMessageItem = {
      id: created.id,
      sessionId: created.sessionId,
      userId: created.userId,
      senderName: created.senderName,
      senderRole: created.senderRole,
      messageType: created.messageType as LiveMessageItem['messageType'],
      content: created.content,
      isPinned: created.isPinned,
      isDeleted: created.isDeleted,
      createdAt: created.createdAt.toISOString(),
    };

    liveHub.broadcastToSession(id, {
      type: 'chat:message',
      sessionId: id,
      payload: item,
      ts: Date.now(),
    });
    return res.status(201).json(item);
  });

  app.delete(
    '/api/live/sessions/:id/messages/:msgId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(getParam(req, 'id'));
      const msgId = parsePositiveInt(getParam(req, 'msgId'));
      if (!id || !msgId) return res.status(400).json({ error: 'Identifiant invalide.' });
      const ctx = await resolveVerifiedRoomContext(req, id);
      if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);

      const [existing] = await db
        .select()
        .from(liveMessages)
        .where(and(eq(liveMessages.id, msgId), eq(liveMessages.sessionId, id)))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'Message introuvable.' });

      const isMod = ctx.claims.roomRole === 'admin' || ctx.claims.roomRole === 'teacher';
      if (!isMod && existing.userId !== ctx.claims.userId) {
        return res.status(403).json({ error: 'Action réservée à l’auteur ou au modérateur.' });
      }

      await db
        .update(liveMessages)
        .set({ isDeleted: true, deletedBy: ctx.claims.userId })
        .where(eq(liveMessages.id, msgId));

      if (isMod && existing.userId && existing.userId !== ctx.claims.userId) {
        await db.insert(liveIncidents).values({
          sessionId: id,
          courseId: ctx.claims.courseId,
          targetUserId: existing.userId,
          actorUserId: ctx.claims.userId,
          actorUserEmail: ctx.claims.email,
          incidentType: 'message_deleted',
          severity: 'low',
          reason: 'Message modéré et supprimé dans le chat de la session',
          details: `Contenu retiré : "${existing.content.slice(0, 120)}"`,
          status: 'reviewed',
        });
      }

      liveHub.broadcastToSession(id, {
        type: 'chat:deleted',
        sessionId: id,
        payload: { messageId: msgId },
        ts: Date.now(),
      });
      return res.json({ ok: true });
    }
  );

  // Q&A
  app.post('/api/live/sessions/:id/questions', requireAuth, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const ctx = await resolveVerifiedRoomContext(req, id);
    if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);

    const parsed = createQuestionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

    await db.insert(liveQuestions).values({
      sessionId: id,
      userId: ctx.claims.userId,
      authorName: ctx.claims.fullName,
      question: parsed.data.question,
      upvoterIds: [ctx.claims.userId],
    });

    const questions = await fetchSessionQuestions(id, ctx.claims.userId);
    liveHub.broadcastToSession(id, {
      type: 'question:updated',
      sessionId: id,
      payload: { refresh: true },
      ts: Date.now(),
    });
    return res.status(201).json({ questions });
  });

  app.get('/api/live/sessions/:id/questions', requireAuth, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const ctx = await resolveVerifiedRoomContext(req, id);
    if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);
    return res.json({ questions: await fetchSessionQuestions(id, ctx.claims.userId) });
  });

  app.post(
    '/api/live/sessions/:id/questions/:qId/upvote',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(getParam(req, 'id'));
      const qId = parsePositiveInt(getParam(req, 'qId'));
      if (!id || !qId) return res.status(400).json({ error: 'Identifiant invalide.' });
      const ctx = await resolveVerifiedRoomContext(req, id);
      if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);

      const [q] = await db
        .select()
        .from(liveQuestions)
        .where(and(eq(liveQuestions.id, qId), eq(liveQuestions.sessionId, id)))
        .limit(1);
      if (!q) return res.status(404).json({ error: 'Question introuvable.' });

      const current = new Set<number>(Array.isArray(q.upvoterIds) ? q.upvoterIds : []);
      if (current.has(ctx.claims.userId)) current.delete(ctx.claims.userId);
      else current.add(ctx.claims.userId);

      await db
        .update(liveQuestions)
        .set({ upvoterIds: Array.from(current) })
        .where(eq(liveQuestions.id, qId));

      liveHub.broadcastToSession(id, {
        type: 'question:updated',
        sessionId: id,
        payload: { refresh: true },
        ts: Date.now(),
      });
      return res.json({ questions: await fetchSessionQuestions(id, ctx.claims.userId) });
    }
  );

  app.patch(
    '/api/live/sessions/:id/questions/:qId/answer',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(getParam(req, 'id'));
      const qId = parsePositiveInt(getParam(req, 'qId'));
      if (!id || !qId) return res.status(400).json({ error: 'Identifiant invalide.' });
      const ctx = await resolveVerifiedRoomContext(req, id);
      if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);
      if (ctx.claims.roomRole !== 'admin' && ctx.claims.roomRole !== 'teacher') {
        return res.status(403).json({ error: 'Réservé à l’enseignant ou à l’administrateur.' });
      }
      const parsed = answerQuestionSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

      await db
        .update(liveQuestions)
        .set({
          answer: parsed.data.answer,
          answeredBy: ctx.claims.userId,
          answeredByName: ctx.claims.fullName,
          answeredAt: new Date(),
          status: parsed.data.status,
        })
        .where(and(eq(liveQuestions.id, qId), eq(liveQuestions.sessionId, id)));

      liveHub.broadcastToSession(id, {
        type: 'question:updated',
        sessionId: id,
        payload: { refresh: true },
        ts: Date.now(),
      });
      return res.json({ questions: await fetchSessionQuestions(id, ctx.claims.userId) });
    }
  );

  // Live Polls
  app.get('/api/live/sessions/:id/polls', requireAuth, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const ctx = await resolveVerifiedRoomContext(req, id);
    if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);
    return res.json({ polls: await fetchSessionPolls(id, ctx.claims.userId) });
  });

  app.post('/api/live/sessions/:id/polls', requireAuth, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const ctx = await resolveVerifiedRoomContext(req, id);
    if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);
    if (ctx.claims.roomRole !== 'admin' && ctx.claims.roomRole !== 'teacher') {
      return res.status(403).json({ error: 'Seul l’enseignant peut créer un sondage.' });
    }
    const parsed = createPollSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

    const options = parsed.data.options.map((label, idx) => ({ id: `opt_${idx + 1}`, label }));
    await db.insert(livePolls).values({
      sessionId: id,
      createdBy: ctx.claims.userId,
      question: parsed.data.question,
      options,
      votes: {},
      isAnonymous: parsed.data.isAnonymous,
      status: 'active',
    });

    liveHub.broadcastToSession(id, {
      type: 'poll:updated',
      sessionId: id,
      payload: { refresh: true },
      ts: Date.now(),
    });
    return res.status(201).json({ polls: await fetchSessionPolls(id, ctx.claims.userId) });
  });

  app.post(
    '/api/live/sessions/:id/polls/:pollId/vote',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(getParam(req, 'id'));
      const pollId = parsePositiveInt(getParam(req, 'pollId'));
      if (!id || !pollId) return res.status(400).json({ error: 'Identifiant invalide.' });
      const ctx = await resolveVerifiedRoomContext(req, id);
      if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);

      const parsed = votePollSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

      const [poll] = await db
        .select()
        .from(livePolls)
        .where(and(eq(livePolls.id, pollId), eq(livePolls.sessionId, id)))
        .limit(1);
      if (!poll) return res.status(404).json({ error: 'Sondage introuvable.' });
      if (poll.status !== 'active') return res.status(400).json({ error: 'Ce sondage est clôturé.' });
      if (!(poll.options || []).some((o) => o.id === parsed.data.optionId)) {
        return res.status(400).json({ error: 'Option invalide.' });
      }

      const nextVotes = { ...(poll.votes || {}), [String(ctx.claims.userId)]: parsed.data.optionId };
      await db.update(livePolls).set({ votes: nextVotes }).where(eq(livePolls.id, pollId));

      liveHub.broadcastToSession(id, {
        type: 'poll:updated',
        sessionId: id,
        payload: { refresh: true },
        ts: Date.now(),
      });
      return res.json({ polls: await fetchSessionPolls(id, ctx.claims.userId) });
    }
  );

  app.patch(
    '/api/live/sessions/:id/polls/:pollId/close',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(getParam(req, 'id'));
      const pollId = parsePositiveInt(getParam(req, 'pollId'));
      if (!id || !pollId) return res.status(400).json({ error: 'Identifiant invalide.' });
      const ctx = await resolveVerifiedRoomContext(req, id);
      if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);
      if (ctx.claims.roomRole !== 'admin' && ctx.claims.roomRole !== 'teacher') {
        return res.status(403).json({ error: 'Action réservée au modérateur.' });
      }

      await db
        .update(livePolls)
        .set({ status: 'closed', closedAt: new Date() })
        .where(and(eq(livePolls.id, pollId), eq(livePolls.sessionId, id)));

      liveHub.broadcastToSession(id, {
        type: 'poll:updated',
        sessionId: id,
        payload: { refresh: true },
        ts: Date.now(),
      });
      return res.json({ polls: await fetchSessionPolls(id, ctx.claims.userId) });
    }
  );

  // Collaborative Whiteboard REST fallback
  app.post('/api/live/sessions/:id/whiteboard', optionalAuth, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const ctx = await resolveVerifiedRoomContext(req, id);
    if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);

    const action = req.body?.action;
    if (action === 'stroke') {
      const ok = await liveHub.addWhiteboardStroke(
        id,
        ctx.claims.userId,
        ctx.claims.fullName,
        ctx.claims.roomRole,
        req.body?.stroke as WhiteboardStroke
      );
      if (!ok) {
        return res.status(403).json({ error: 'Le tableau blanc est en lecture seule pour les apprenants.' });
      }
      return res.json({ ok: true });
    }
    if (action === 'undo') {
      await liveHub.undoWhiteboardStroke(id, ctx.claims.userId, ctx.claims.roomRole);
      return res.json({ ok: true });
    }
    if (action === 'clear') {
      if (ctx.claims.roomRole !== 'admin' && ctx.claims.roomRole !== 'teacher') {
        return res.status(403).json({ error: 'Seul l’enseignant peut effacer tout le tableau.' });
      }
      liveHub.clearWhiteboard(id);
      return res.json({ ok: true });
    }
    return res.status(400).json({ error: 'Action tableau blanc invalide.' });
  });

  // =========================================================================
  // 5. DOCUMENTS & PDF PRESENTATION (Confined private storage)
  // =========================================================================
  app.post(
    '/api/live/sessions/:id/documents',
    requireAuth,
    docJsonParser,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(getParam(req, 'id'));
      if (!id) return res.status(400).json({ error: 'Session invalide.' });
      const ctx = await resolveVerifiedRoomContext(req, id);
      if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);
      if (ctx.claims.roomRole !== 'admin' && ctx.claims.roomRole !== 'teacher') {
        return res.status(403).json({ error: 'Seul l’enseignant peut partager des documents.' });
      }

      const parsed = uploadDocSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

      const buf = decodeBase64File(parsed.data.fileBase64);
      if (!buf || buf.length === 0) {
        return res.status(400).json({ error: 'Fichier illisible ou vide.' });
      }
      if (buf.length > MAX_LIVE_DOC_BYTES) {
        return res.status(413).json({ error: 'Taille maximale dépassée (10 Mo max).' });
      }

      const safeFmt = detectSafeDocumentFormat(buf, parsed.data.mimeType, parsed.data.fileName);
      if (!safeFmt) {
        return res.status(400).json({
          error: 'Format non autorisé. Formats acceptés : PDF, PNG, JPG, DOCX, PPTX, XLSX, TXT, MD.',
        });
      }

      const safeOriginalName = sanitizeDownloadFilename(
        parsed.data.fileName,
        `document.${safeFmt.ext}`
      );
      const savedMeta = await savePrivateFile({
        buffer: buf,
        originalName: safeOriginalName,
        mimeType: safeFmt.mime,
        category: 'live_document',
        entityType: 'live_session',
        entityId: id,
        ownerProfileId: ctx.claims.userId,
        uploadedBy: ctx.claims.userId,
        isPrivate: true,
        maxBytes: MAX_LIVE_DOC_BYTES,
      });
      const storageFileName = formatStoredFileRef(savedMeta.id);

      if (parsed.data.presentNow) {
        await db
          .update(liveDocuments)
          .set({ isPresented: false })
          .where(eq(liveDocuments.sessionId, id));
      }

      const [created] = await db
        .insert(liveDocuments)
        .values({
          sessionId: id,
          courseId: ctx.claims.courseId,
          uploadedBy: ctx.claims.userId,
          title: parsed.data.title,
          originalFileName: safeOriginalName,
          storageFileName,
          mimeType: safeFmt.mime,
          sizeBytes: savedMeta.sizeBytes,
          sha256Hash: savedMeta.sha256,
          isPresented: parsed.data.presentNow,
        })
        .returning();

      if (parsed.data.presentNow) {
        await db
          .update(liveSessions)
          .set({ activeDocumentId: created.id, updatedAt: new Date() })
          .where(eq(liveSessions.id, id));
      }

      const documents = await fetchSessionDocuments(id);
      liveHub.broadcastToSession(id, {
        type: 'document:updated',
        sessionId: id,
        payload: { documents, activeDocumentId: parsed.data.presentNow ? created.id : undefined },
        ts: Date.now(),
      });

      await notifyCourseLiveRecipients({
        courseId: ctx.claims.courseId,
        sessionId: id,
        title: 'Nouveau support pédagogique disponible',
        message: `Le document « ${created.title} » a été ajouté à votre cours en direct.`,
        excludeUserId: ctx.claims.userId,
      });

      return res.status(201).json({ document: created, documents });
    }
  );

  app.patch(
    '/api/live/sessions/:id/documents/:docId/present',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(getParam(req, 'id'));
      const docId = parsePositiveInt(getParam(req, 'docId'));
      if (!id || !docId) return res.status(400).json({ error: 'Identifiant invalide.' });
      const ctx = await resolveVerifiedRoomContext(req, id);
      if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);
      if (ctx.claims.roomRole !== 'admin' && ctx.claims.roomRole !== 'teacher') {
        return res.status(403).json({ error: 'Action réservée à l’enseignant.' });
      }

      const present = Boolean(req.body?.present);
      await db.update(liveDocuments).set({ isPresented: false }).where(eq(liveDocuments.sessionId, id));
      if (present) {
        await db
          .update(liveDocuments)
          .set({ isPresented: true })
          .where(and(eq(liveDocuments.id, docId), eq(liveDocuments.sessionId, id)));
      }
      await db
        .update(liveSessions)
        .set({ activeDocumentId: present ? docId : null, updatedAt: new Date() })
        .where(eq(liveSessions.id, id));

      const documents = await fetchSessionDocuments(id);
      liveHub.broadcastToSession(id, {
        type: 'document:updated',
        sessionId: id,
        payload: { documents, activeDocumentId: present ? docId : null },
        ts: Date.now(),
      });
      return res.json({ documents, activeDocumentId: present ? docId : null });
    }
  );

  app.delete(
    '/api/live/sessions/:id/documents/:docId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(getParam(req, 'id'));
      const docId = parsePositiveInt(getParam(req, 'docId'));
      if (!id || !docId) return res.status(400).json({ error: 'Identifiant invalide.' });
      const ctx = await resolveVerifiedRoomContext(req, id);
      if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);
      if (ctx.claims.roomRole !== 'admin' && ctx.claims.roomRole !== 'teacher') {
        return res.status(403).json({ error: 'Action réservée à l’enseignant.' });
      }

      const [doc] = await db
        .select()
        .from(liveDocuments)
        .where(and(eq(liveDocuments.id, docId), eq(liveDocuments.sessionId, id)))
        .limit(1);
      if (!doc) return res.status(404).json({ error: 'Document introuvable.' });

      const storedDocId = parseStoredFileRef(doc.storageFileName);
      if (storedDocId) {
        await deletePrivateFile(storedDocId);
      } else {
        const filePath = resolveLiveDocPath(doc.storageFileName);
        if (filePath && fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }
      await db.delete(liveDocuments).where(eq(liveDocuments.id, docId));

      const documents = await fetchSessionDocuments(id);
      liveHub.broadcastToSession(id, {
        type: 'document:updated',
        sessionId: id,
        payload: { documents, activeDocumentId: null },
        ts: Date.now(),
      });
      return res.json({ documents });
    }
  );

  app.post('/api/live/documents/:docId/token', requireAuth, async (req: AuthRequest, res: Response) => {
    const docId = parsePositiveInt(getParam(req, 'docId'));
    if (!docId) return res.status(400).json({ error: 'Document invalide.' });
    const [doc] = await db.select().from(liveDocuments).where(eq(liveDocuments.id, docId)).limit(1);
    if (!doc) return res.status(404).json({ error: 'Document introuvable.' });

    const allowed = await canAccessCourseLiveAssets(toActor(req)!, doc.courseId);
    if (!allowed) {
      return res.status(403).json({ error: STANDARD_UNAUTHORIZED_MESSAGE });
    }
    const token = signLiveAssetToken(
      {
        userId: req.profile!.id,
        kind: 'document',
        itemId: doc.id,
        sessionId: doc.sessionId,
        courseId: doc.courseId,
      },
      300
    );
    return res.json({
      url: `/api/live/documents/${doc.id}/file?token=${encodeURIComponent(token)}`,
      fileName: doc.originalFileName,
      mimeType: doc.mimeType,
    });
  });

  app.get('/api/live/documents/:docId/file', async (req: Request, res: Response) => {
    const docId = parsePositiveInt(getParam(req, 'docId'));
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const claims = verifyLiveAssetToken(token);
    if (!docId || !claims || claims.kind !== 'document' || claims.itemId !== docId) {
      return res.status(403).json({ error: 'Lien de document invalide ou expiré.' });
    }

    const [doc] = await db.select().from(liveDocuments).where(eq(liveDocuments.id, docId)).limit(1);
    if (!doc) return res.status(404).json({ error: 'Document introuvable.' });

    const isInline =
      req.query.download !== '1' &&
      (doc.mimeType === 'application/pdf' ||
        doc.mimeType.startsWith('image/') ||
        doc.mimeType.startsWith('text/plain'));
    const safeName = sanitizeDownloadFilename(doc.originalFileName, 'document');
    const disposition = `${isInline ? 'inline' : 'attachment'}; filename="${safeName}"`;

    // 1. Persistent private storage (GCS or PostgreSQL stored_file_blobs)
    const storedDocId = parseStoredFileRef(doc.storageFileName);
    if (storedDocId) {
      const persistent = await readPrivateFile(storedDocId);
      if (!persistent) {
        return res.status(404).json({ error: 'Fichier introuvable dans le stockage persistant.' });
      }
      res.setHeader('Content-Type', doc.mimeType || persistent.meta.mimeType);
      res.setHeader('Content-Length', String(persistent.buffer.length));
      res.setHeader('Content-Disposition', disposition);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      return res.send(persistent.buffer);
    }

    // 2. Legacy local disk fallback (read-only compatibility for older dev records)
    const filePath = resolveLiveDocPath(doc.storageFileName);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Fichier physique introuvable.' });
    }

    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', disposition);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    return res.sendFile(filePath);
  });

  // =========================================================================
  // 6. RECORDINGS (Consent-based, private confined storage + Range streaming)
  // =========================================================================
  app.post(
    '/api/live/sessions/:id/recordings/start',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(getParam(req, 'id'));
      if (!id) return res.status(400).json({ error: 'Session invalide.' });
      const ctx = await resolveVerifiedRoomContext(req, id);
      if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);
      if (ctx.claims.roomRole !== 'admin' && ctx.claims.roomRole !== 'teacher') {
        return res.status(403).json({ error: 'Seul l’enseignant ou l’administrateur peut enregistrer.' });
      }
      if (!req.body?.consentConfirmed) {
        return res.status(400).json({
          error: 'Vous devez confirmer que l’établissement et les participants sont informés et consentants.',
        });
      }

      const [room] = await db
        .select({ isRecordingAllowed: liveRooms.isRecordingAllowed })
        .from(liveRooms)
        .where(eq(liveRooms.id, ctx.claims.roomId))
        .limit(1);
      if (room && !room.isRecordingAllowed) {
        return res.status(403).json({
          error: 'L’enregistrement est désactivé pour cette salle par l’administration.',
        });
      }

      const retentionDays = Math.max(7, Math.min(365, Number(req.body?.retentionDays) || 90));
      const title =
        typeof req.body?.title === 'string' && req.body.title.trim().length >= 2
          ? req.body.title.trim().slice(0, 180)
          : `Enregistrement du ${new Date().toLocaleDateString('fr-FR')} à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;

      const [rec] = await db
        .insert(liveRecordings)
        .values({
          sessionId: id,
          courseId: ctx.claims.courseId,
          startedBy: ctx.claims.userId,
          title,
          status: 'recording',
          consentConfirmed: true,
          retentionDays,
          expiresAt: new Date(Date.now() + retentionDays * 86_400_000),
        })
        .returning();

      await db
        .update(liveSessions)
        .set({ isRecording: true, updatedAt: new Date() })
        .where(eq(liveSessions.id, id));

      const [sysMsg] = await db
        .insert(liveMessages)
        .values({
          sessionId: id,
          courseId: ctx.claims.courseId,
          senderName: 'LUDO LIVE CLASS',
          senderRole: 'system',
          messageType: 'system',
          content: `Enregistrement démarré par ${ctx.claims.fullName} (conservation : ${retentionDays} jours). Une notification visible reste affichée pendant toute la durée.`,
        })
        .returning();

      liveHub.broadcastToSession(id, {
        type: 'recording:updated',
        sessionId: id,
        payload: { isRecording: true, activeRecordingId: rec.id, recordings: await fetchSessionRecordings(id) },
        ts: Date.now(),
      });
      liveHub.broadcastToSession(id, {
        type: 'chat:message',
        sessionId: id,
        payload: {
          ...sysMsg,
          createdAt: sysMsg.createdAt.toISOString(),
        },
        ts: Date.now(),
      });

      await writeAuditLog({
        req,
        action: 'live.recording_started',
        entityType: 'live_recording',
        entityId: rec.id,
        summary: `Démarrage d’enregistrement session #${id} (conservation ${retentionDays}j)`,
        severity: 'warning',
      });

      return res.status(201).json({ recording: rec });
    }
  );

  // Direct GCS V4 signed PUT upload URL for large Live Class video recordings (up to 500 MiB)
  app.post(
    '/api/live/sessions/:id/recordings/upload-url',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(getParam(req, 'id'));
      if (!id) return res.status(400).json({ error: 'Session invalide.' });
      const ctx = await resolveVerifiedRoomContext(req, id);
      if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);
      if (ctx.claims.roomRole !== 'admin' && ctx.claims.roomRole !== 'teacher') {
        return res.status(403).json({ error: 'Action réservée au modérateur.' });
      }

      const parsed = requestRecordingUploadUrlSchema.safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

      const storageStatus = getPrivateStorageStatus();
      if (storageStatus.backend !== 'gcs' || !storageStatus.bucketConfigured) {
        return res.json({
          mode: 'inline_base64',
          maxInlineBytes: 22 * 1024 * 1024,
          reason: 'gcs_not_enabled',
        });
      }

      const [existingRec] = parsed.data.recordingId
        ? await db
            .select()
            .from(liveRecordings)
            .where(and(eq(liveRecordings.id, parsed.data.recordingId), eq(liveRecordings.sessionId, id)))
            .limit(1)
        : await db
            .select()
            .from(liveRecordings)
            .where(and(eq(liveRecordings.sessionId, id), eq(liveRecordings.status, 'recording')))
            .orderBy(desc(liveRecordings.createdAt))
            .limit(1);

      if (!existingRec) {
        return res.status(404).json({ error: 'Aucun enregistrement actif trouvé pour cette session.' });
      }

      try {
        const direct = await createDirectGcsVideoUploadUrl({
          originalName: parsed.data.fileName,
          mimeType: parsed.data.mimeType,
          declaredSizeBytes: parsed.data.sizeBytes,
          entityType: 'live_recording',
          entityId: existingRec.id,
          uploadedBy: ctx.claims.userId,
          ownerProfileId: ctx.claims.userId,
          ttlSeconds: 600,
        });
        return res.json({
          mode: 'gcs_signed_url',
          recordingId: existingRec.id,
          storedFileId: direct.storedFileId,
          uploadUrl: direct.uploadUrl,
          method: 'PUT',
          requiredHeaders: direct.requiredHeaders,
          expiresAt: direct.expiresAt,
          maxBytes: MAX_GCS_DIRECT_VIDEO_BYTES,
        });
      } catch (err) {
        console.warn(
          '[live-recording] Signed GCS upload URL unavailable, falling back to inline mode:',
          err instanceof Error ? err.message : err
        );
        return res.json({
          mode: 'inline_base64',
          maxInlineBytes: 22 * 1024 * 1024,
          reason: 'gcs_signer_unavailable',
        });
      }
    }
  );

  app.post(
    '/api/live/sessions/:id/recordings/stop',
    requireAuth,
    recJsonParser,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(getParam(req, 'id'));
      if (!id) return res.status(400).json({ error: 'Session invalide.' });
      const ctx = await resolveVerifiedRoomContext(req, id);
      if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);
      if (ctx.claims.roomRole !== 'admin' && ctx.claims.roomRole !== 'teacher') {
        return res.status(403).json({ error: 'Action réservée au modérateur.' });
      }

      const parsed = stopRecordingSchema.safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

      await db
        .update(liveSessions)
        .set({ isRecording: false, updatedAt: new Date() })
        .where(eq(liveSessions.id, id));

      const [existingRec] = parsed.data.recordingId
        ? await db
            .select()
            .from(liveRecordings)
            .where(and(eq(liveRecordings.id, parsed.data.recordingId), eq(liveRecordings.sessionId, id)))
            .limit(1)
        : await db
            .select()
            .from(liveRecordings)
            .where(and(eq(liveRecordings.sessionId, id), eq(liveRecordings.status, 'recording')))
            .orderBy(desc(liveRecordings.createdAt))
            .limit(1);

      let savedReady = false;
      if (existingRec && parsed.data.storedFileId) {
        // Finalize a direct browser-to-GCS V4 signed PUT upload after authoritative server verification
        const meta = await getStoredFileMeta(parsed.data.storedFileId);
        const ownerOk =
          meta &&
          (meta.uploadedBy === ctx.claims.userId || ctx.claims.roomRole === 'admin');
        if (
          !meta ||
          !ownerOk ||
          meta.category !== 'live_recording' ||
          meta.entityType !== 'live_recording' ||
          meta.entityId !== String(existingRec.id) ||
          meta.storageBackend !== 'gcs' ||
          !meta.externalBucket ||
          !meta.externalObjectPath
        ) {
          return res.status(400).json({ error: 'Référence d’enregistrement GCS invalide.' });
        }

        const inspected = await inspectGcsObject({
          bucket: meta.externalBucket,
          objectPath: meta.externalObjectPath,
        });
        if (
          !inspected.exists ||
          inspected.sizeBytes <= 0 ||
          inspected.sizeBytes > MAX_GCS_DIRECT_VIDEO_BYTES
        ) {
          await deletePrivateFile(meta.id).catch(() => undefined);
          await db
            .update(liveRecordings)
            .set({ status: 'failed', updatedAt: new Date() })
            .where(eq(liveRecordings.id, existingRec.id));
          return res.status(400).json({
            error: 'Fichier vidéo introuvable ou hors limite dans Google Cloud Storage.',
          });
        }
        if (!verifyMagicBytesForMime(inspected.headerBytes, meta.mimeType)) {
          await deletePrivateFile(meta.id).catch(() => undefined);
          await db
            .update(liveRecordings)
            .set({ status: 'failed', updatedAt: new Date() })
            .where(eq(liveRecordings.id, existingRec.id));
          return res.status(400).json({
            error: 'Signature vidéo invalide dans Google Cloud Storage (WebM / MP4 / OGG requis).',
          });
        }

        await db
          .update(storedFiles)
          .set({
            sizeBytes: inspected.sizeBytes,
            sha256: inspected.md5Hash ? `gcs-md5:${inspected.md5Hash}` : 'gcs-verified',
          })
          .where(eq(storedFiles.id, meta.id));

        const retentionDays = parsed.data.retentionDays || existingRec.retentionDays || 90;
        await db
          .update(liveRecordings)
          .set({
            title: parsed.data.title?.trim() || existingRec.title,
            storageFileName: formatStoredFileRef(meta.id),
            mimeType: meta.mimeType,
            sizeBytes: inspected.sizeBytes,
            durationSeconds: parsed.data.durationSeconds,
            sha256Hash: inspected.md5Hash ? `gcs-md5:${inspected.md5Hash}` : '',
            status: 'ready',
            retentionDays,
            expiresAt: new Date(Date.now() + retentionDays * 86_400_000),
            updatedAt: new Date(),
          })
          .where(eq(liveRecordings.id, existingRec.id));
        savedReady = true;

        await notifyCourseLiveRecipients({
          courseId: ctx.claims.courseId,
          sessionId: id,
          title: 'Enregistrement de cours publié',
          message: `L’enregistrement « ${parsed.data.title?.trim() || existingRec.title} » est disponible dans votre espace Mes cours en direct.`,
          excludeUserId: ctx.claims.userId,
        });
      } else if (existingRec && parsed.data.fileBase64) {
        const buf = decodeBase64File(parsed.data.fileBase64);
        if (!buf || buf.length > MAX_LIVE_RECORDING_BYTES) {
          await db
            .update(liveRecordings)
            .set({ status: 'failed', updatedAt: new Date() })
            .where(eq(liveRecordings.id, existingRec.id));
          return res.status(413).json({
            error: 'Fichier d’enregistrement vide ou supérieur à 25 Mo. Activez Google Cloud Storage (URL signée) pour les vidéos volumineuses.',
          });
        }
        const safeFmt = detectSafeRecordingFormat(buf, parsed.data.mimeType);
        if (!safeFmt) {
          await db
            .update(liveRecordings)
            .set({ status: 'failed', updatedAt: new Date() })
            .where(eq(liveRecordings.id, existingRec.id));
          return res.status(400).json({ error: 'Format vidéo invalide (WebM / MP4 / OGG requis).' });
        }

        const savedMeta = await savePrivateFile({
          buffer: buf,
          originalName: `rec-s${id}-${Date.now()}.${safeFmt.ext}`,
          mimeType: safeFmt.mime,
          category: 'live_recording',
          entityType: 'live_recording',
          entityId: existingRec.id,
          ownerProfileId: ctx.claims.userId,
          uploadedBy: ctx.claims.userId,
          isPrivate: true,
          maxBytes: MAX_LIVE_RECORDING_BYTES,
        });

        const retentionDays = parsed.data.retentionDays || existingRec.retentionDays || 90;
        await db
          .update(liveRecordings)
          .set({
            title: parsed.data.title?.trim() || existingRec.title,
            storageFileName: formatStoredFileRef(savedMeta.id),
            mimeType: safeFmt.mime,
            sizeBytes: savedMeta.sizeBytes,
            durationSeconds: parsed.data.durationSeconds,
            sha256Hash: savedMeta.sha256,
            status: 'ready',
            retentionDays,
            expiresAt: new Date(Date.now() + retentionDays * 86_400_000),
            updatedAt: new Date(),
          })
          .where(eq(liveRecordings.id, existingRec.id));
        savedReady = true;

        await notifyCourseLiveRecipients({
          courseId: ctx.claims.courseId,
          sessionId: id,
          title: 'Enregistrement de cours publié',
          message: `L’enregistrement « ${parsed.data.title?.trim() || existingRec.title} » est disponible dans votre espace Mes cours en direct.`,
          excludeUserId: ctx.claims.userId,
        });
      } else if (existingRec) {
        await db
          .update(liveRecordings)
          .set({ status: 'deleted', deletedAt: new Date(), deletedBy: ctx.claims.userId, updatedAt: new Date() })
          .where(eq(liveRecordings.id, existingRec.id));
      }

      const [sysMsg] = await db
        .insert(liveMessages)
        .values({
          sessionId: id,
          courseId: ctx.claims.courseId,
          senderName: 'LUDO LIVE CLASS',
          senderRole: 'system',
          messageType: 'system',
          content: savedReady
            ? 'Enregistrement arrêté et sauvegardé de manière sécurisée pour les apprenants autorisés.'
            : 'Enregistrement arrêté.',
        })
        .returning();

      const recordings = await fetchSessionRecordings(id);
      liveHub.broadcastToSession(id, {
        type: 'recording:updated',
        sessionId: id,
        payload: { isRecording: false, activeRecordingId: null, recordings },
        ts: Date.now(),
      });
      liveHub.broadcastToSession(id, {
        type: 'chat:message',
        sessionId: id,
        payload: { ...sysMsg, createdAt: sysMsg.createdAt.toISOString() },
        ts: Date.now(),
      });

      return res.json({ ok: true, savedReady, recordings });
    }
  );

  app.post('/api/live/recordings/:recId/token', requireAuth, async (req: AuthRequest, res: Response) => {
    const recId = parsePositiveInt(getParam(req, 'recId'));
    if (!recId) return res.status(400).json({ error: 'Enregistrement invalide.' });
    const [rec] = await db
      .select()
      .from(liveRecordings)
      .where(and(eq(liveRecordings.id, recId), eq(liveRecordings.status, 'ready')))
      .limit(1);
    if (!rec) return res.status(404).json({ error: 'Enregistrement introuvable ou supprimé.' });

    const allowed = await canAccessCourseLiveAssets(toActor(req)!, rec.courseId);
    if (!allowed) {
      return res.status(403).json({ error: STANDARD_UNAUTHORIZED_MESSAGE });
    }
    const token = signLiveAssetToken(
      {
        userId: req.profile!.id,
        kind: 'recording',
        itemId: rec.id,
        sessionId: rec.sessionId,
        courseId: rec.courseId,
      },
      600
    );
    return res.json({
      url: `/api/live/recordings/${rec.id}/file?token=${encodeURIComponent(token)}`,
      title: rec.title,
      mimeType: rec.mimeType,
    });
  });

  app.get('/api/live/recordings/:recId/file', async (req: Request, res: Response) => {
    const recId = parsePositiveInt(getParam(req, 'recId'));
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const claims = verifyLiveAssetToken(token);
    if (!recId || !claims || claims.kind !== 'recording' || claims.itemId !== recId) {
      return res.status(403).json({ error: 'Lien d’enregistrement invalide ou expiré.' });
    }

    const [rec] = await db
      .select()
      .from(liveRecordings)
      .where(and(eq(liveRecordings.id, recId), eq(liveRecordings.status, 'ready')))
      .limit(1);
    if (!rec) return res.status(404).json({ error: 'Enregistrement introuvable.' });

    // 1. Persistent private storage (GCS signed URL / streamed Range, or PostgreSQL stored_file_blobs)
    const storedRecId = parseStoredFileRef(rec.storageFileName);
    if (storedRecId) {
      const meta = await getStoredFileMeta(storedRecId);
      if (!meta) {
        return res.status(404).json({ error: 'Fichier vidéo introuvable dans le stockage persistant.' });
      }

      if (meta.storageBackend === 'gcs') {
        const signedGetUrl = await tryCreateGcsSignedReadUrl({
          meta,
          ttlSeconds: 600,
          disposition: 'inline',
        });
        if (signedGetUrl) {
          res.setHeader('Cache-Control', 'private, no-store');
          return res.redirect(302, signedGetUrl);
        }
        const bucket = meta.externalBucket || (process.env.PRIVATE_STORAGE_BUCKET || '').trim();
        const objectPath = meta.externalObjectPath || `private/${meta.storageKey}`;
        const streamed = await openGcsObjectStream({
          bucket,
          objectPath,
          rangeHeader: typeof req.headers.range === 'string' ? req.headers.range : undefined,
        });
        if (!streamed) {
          return res.status(404).json({ error: 'Fichier vidéo introuvable dans Google Cloud Storage.' });
        }
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (streamed.status === 416) {
          if (streamed.contentRange) res.setHeader('Content-Range', streamed.contentRange);
          return res.status(416).end();
        }
        res.status(streamed.status);
        res.setHeader('Content-Type', rec.mimeType || streamed.contentType || 'video/webm');
        if (streamed.contentRange) res.setHeader('Content-Range', streamed.contentRange);
        if (streamed.contentLength) res.setHeader('Content-Length', streamed.contentLength);
        streamed.stream.pipe(res);
        return undefined;
      }

      const persistent = await readPrivateFile(storedRecId);
      if (!persistent) {
        return res.status(404).json({ error: 'Fichier vidéo introuvable.' });
      }
      const total = persistent.buffer.length;
      const range = req.headers.range;
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (range) {
        const match = /bytes=(\d*)-(\d*)/.exec(range);
        const start = match && match[1] ? Number(match[1]) : 0;
        const end = match && match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
        if (start >= total || start > end) {
          return res.status(416).end();
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        res.setHeader('Content-Type', rec.mimeType || persistent.meta.mimeType || 'video/webm');
        return res.send(persistent.buffer.subarray(start, end + 1));
      }
      res.setHeader('Content-Length', String(total));
      res.setHeader('Content-Type', rec.mimeType || persistent.meta.mimeType || 'video/webm');
      return res.send(persistent.buffer);
    }

    // 2. Legacy local disk fallback (read-only compatibility for older dev records)
    const filePath = resolveLiveRecordingPath(rec.storageFileName);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Fichier vidéo introuvable.' });
    }

    const stat = fs.statSync(filePath);
    const total = stat.size;
    const range = req.headers.range;
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Accept-Ranges', 'bytes');

    if (range) {
      const match = /bytes=(\d*)-(\d*)/.exec(range);
      const start = match && match[1] ? Number(match[1]) : 0;
      const end = match && match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
      if (start >= total || start > end) {
        return res.status(416).end();
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(end - start + 1));
      res.setHeader('Content-Type', rec.mimeType || 'video/webm');
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return undefined;
    }

    res.setHeader('Content-Length', String(total));
    res.setHeader('Content-Type', rec.mimeType || 'video/webm');
    fs.createReadStream(filePath).pipe(res);
    return undefined;
  });

  app.delete('/api/live/recordings/:recId', ...teacherOrAdmin, async (req: AuthRequest, res: Response) => {
    const recId = parsePositiveInt(getParam(req, 'recId'));
    if (!recId) return res.status(400).json({ error: 'Enregistrement invalide.' });
    const [rec] = await db.select().from(liveRecordings).where(eq(liveRecordings.id, recId)).limit(1);
    if (!rec) return res.status(404).json({ error: 'Enregistrement introuvable.' });

    const actor = toActor(req)!;
    if (!(await isTeacherAssignedToCourse(actor, rec.courseId))) {
      return res.status(403).json({ error: 'Accès refusé pour cette formation.' });
    }

    if (rec.storageFileName) {
      const storedRecId = parseStoredFileRef(rec.storageFileName);
      if (storedRecId) {
        await deletePrivateFile(storedRecId);
      } else {
        const filePath = resolveLiveRecordingPath(rec.storageFileName);
        if (filePath && fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }
    }
    await db
      .update(liveRecordings)
      .set({
        status: 'deleted',
        deletedAt: new Date(),
        deletedBy: actor.id,
        updatedAt: new Date(),
      })
      .where(eq(liveRecordings.id, recId));

    await writeAuditLog({
      req,
      action: 'live.recording_deleted',
      entityType: 'live_recording',
      entityId: recId,
      summary: `Suppression contrôlée de l’enregistrement « ${rec.title} »`,
      severity: 'warning',
    });

    return res.json({ ok: true });
  });

  // =========================================================================
  // 7. MODERATION (Force mute, lower hand, temp kick, expel, ban — ALL logged!)
  // =========================================================================
  app.post('/api/live/sessions/:id/moderate', requireAuth, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const ctx = await resolveVerifiedRoomContext(req, id);
    if (ctx.error) return res.status(ctx.error.status).json(ctx.error.body);
    if (ctx.claims.roomRole !== 'admin' && ctx.claims.roomRole !== 'teacher') {
      return res.status(403).json({ error: 'Outils de modération réservés à l’enseignant ou à l’administrateur.' });
    }

    const parsed = moderateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

    const { targetUserId, action, reason, durationMinutes } = parsed.data;
    if (
      ['temp_kick', 'expel', 'ban'].includes(action) &&
      reason.trim().length < 3
    ) {
      return res.status(400).json({
        error: 'Un motif clair (au moins 3 caractères) est obligatoire pour journaliser toute exclusion.',
      });
    }

    const [targetProfile] = await db
      .select({ id: profiles.id, fullName: profiles.fullName, email: profiles.email, role: profiles.role })
      .from(profiles)
      .where(eq(profiles.id, targetUserId))
      .limit(1);
    if (!targetProfile) return res.status(404).json({ error: 'Participant introuvable.' });

    // Prevent moderating an admin
    if (targetProfile.role === 'admin' && ctx.claims.roomRole !== 'admin') {
      return res.status(403).json({ error: 'Impossible de modérer un administrateur superviseur.' });
    }

    const now = new Date();
    let incidentType: string | null = null;
    let severity: 'low' | 'medium' | 'high' | 'critical' = 'medium';
    let sysText = '';

    if (action === 'force_mute') {
      await db
        .update(liveParticipants)
        .set({ micEnabled: false, forceMuted: true, updatedAt: now })
        .where(and(eq(liveParticipants.sessionId, id), eq(liveParticipants.userId, targetUserId)));
      liveHub.sendToUserInSession(id, targetUserId, {
        type: 'moderation:force_mute',
        sessionId: id,
        payload: { forceMuted: true, by: ctx.claims.fullName, reason: reason || 'Micro coupé par le formateur.' },
        ts: Date.now(),
      });
      incidentType = 'force_mute';
      severity = 'low';
    } else if (action === 'unmute_allow') {
      await db
        .update(liveParticipants)
        .set({ forceMuted: false, updatedAt: now })
        .where(and(eq(liveParticipants.sessionId, id), eq(liveParticipants.userId, targetUserId)));
      liveHub.sendToUserInSession(id, targetUserId, {
        type: 'moderation:force_mute',
        sessionId: id,
        payload: { forceMuted: false, by: ctx.claims.fullName },
        ts: Date.now(),
      });
    } else if (action === 'lower_hand') {
      await db
        .update(liveParticipants)
        .set({ handRaised: false, handRaisedAt: null, updatedAt: now })
        .where(and(eq(liveParticipants.sessionId, id), eq(liveParticipants.userId, targetUserId)));
    } else if (action === 'temp_kick') {
      const kickedUntil = new Date(now.getTime() + durationMinutes * 60_000);
      await db
        .update(liveParticipants)
        .set({
          connectionStatus: 'disconnected',
          micEnabled: false,
          cameraEnabled: false,
          screenSharing: false,
          isKicked: true,
          kickedUntil,
          kickReason: reason,
          kickedBy: ctx.claims.userId,
          lastLeftAt: now,
          updatedAt: now,
        })
        .where(and(eq(liveParticipants.sessionId, id), eq(liveParticipants.userId, targetUserId)));
      await liveHub.closeOpenAttendance(id, targetUserId, `temp_kick:${durationMinutes}m`);
      liveHub.forceDisconnectUser(id, targetUserId, 'moderation:kicked', {
        reason,
        kickedUntil: kickedUntil.toISOString(),
        durationMinutes,
        by: ctx.claims.fullName,
      });
      incidentType = 'temp_kick';
      severity = 'medium';
      sysText = `${targetProfile.fullName || targetProfile.email} a été exclu(e) temporairement (${durationMinutes} min).`;
    } else if (action === 'expel') {
      await db
        .update(liveParticipants)
        .set({
          connectionStatus: 'disconnected',
          micEnabled: false,
          cameraEnabled: false,
          screenSharing: false,
          isKicked: true,
          kickedUntil: null,
          kickReason: reason,
          kickedBy: ctx.claims.userId,
          lastLeftAt: now,
          updatedAt: now,
        })
        .where(and(eq(liveParticipants.sessionId, id), eq(liveParticipants.userId, targetUserId)));
      await liveHub.closeOpenAttendance(id, targetUserId, 'expelled');
      liveHub.forceDisconnectUser(id, targetUserId, 'moderation:kicked', {
        reason,
        kickedUntil: null,
        by: ctx.claims.fullName,
      });
      incidentType = 'expulsion';
      severity = 'high';
      sysText = `${targetProfile.fullName || targetProfile.email} a été expulsé(e) de cette session.`;
    } else if (action === 'ban') {
      await db
        .update(liveParticipants)
        .set({
          connectionStatus: 'disconnected',
          micEnabled: false,
          cameraEnabled: false,
          screenSharing: false,
          isKicked: true,
          isBanned: true,
          kickReason: reason,
          kickedBy: ctx.claims.userId,
          lastLeftAt: now,
          updatedAt: now,
        })
        .where(and(eq(liveParticipants.sessionId, id), eq(liveParticipants.userId, targetUserId)));
      await liveHub.closeOpenAttendance(id, targetUserId, 'banned');
      liveHub.forceDisconnectUser(id, targetUserId, 'moderation:banned', {
        reason,
        by: ctx.claims.fullName,
      });
      incidentType = 'ban';
      severity = 'critical';
      sysText = `${targetProfile.fullName || targetProfile.email} a été bloqué(e) sur cette session.`;
    } else if (action === 'unban') {
      await db
        .update(liveParticipants)
        .set({ isKicked: false, kickedUntil: null, isBanned: false, kickReason: '', updatedAt: now })
        .where(and(eq(liveParticipants.sessionId, id), eq(liveParticipants.userId, targetUserId)));
    }

    if (incidentType) {
      await db.insert(liveIncidents).values({
        sessionId: id,
        courseId: ctx.claims.courseId,
        targetUserId,
        targetUserEmail: targetProfile.email,
        actorUserId: ctx.claims.userId,
        actorUserEmail: ctx.claims.email,
        incidentType,
        severity,
        reason: reason || `Action modération : ${action}`,
        details: `Modérateur : ${ctx.claims.fullName} (${ctx.claims.roomRole})`,
        metadata: { action, durationMinutes },
        status: incidentType === 'force_mute' ? 'reviewed' : 'open',
      });

      await writeAuditLog({
        req,
        action: `live.moderation.${action}`,
        entityType: 'live_session',
        entityId: id,
        summary: `${ctx.claims.email} -> ${action} sur ${targetProfile.email} (${reason || 'modération'})`,
        severity: severity === 'critical' ? 'critical' : severity === 'high' ? 'warning' : 'info',
      });
    }

    if (sysText) {
      const [sysMsg] = await db
        .insert(liveMessages)
        .values({
          sessionId: id,
          courseId: ctx.claims.courseId,
          senderName: 'Modération',
          senderRole: 'system',
          messageType: 'system',
          content: sysText,
        })
        .returning();
      liveHub.broadcastToSession(id, {
        type: 'chat:message',
        sessionId: id,
        payload: { ...sysMsg, createdAt: sysMsg.createdAt.toISOString() },
        ts: Date.now(),
      });
    }

    const participants = await liveHub.getSessionParticipants(id);
    liveHub.broadcastToSession(id, {
      type: 'participant:updated',
      sessionId: id,
      payload: { userId: targetUserId, participants },
      ts: Date.now(),
    });

    return res.json({ ok: true, participants });
  });

  // =========================================================================
  // 8. LUDO AI CLASS GUARD — Advisory Assistant (Gemini server-side)
  // =========================================================================
  app.post('/api/live/ai-guard/ask', requireAuth, aiGuardLimiter, async (req: AuthRequest, res: Response) => {
    const parsed = aiGuardAskSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

    const actor = toActor(req)!;
    try {
      const authorizedCourses = await getAuthorizedCoursesForUser(actor);
      let sessionContext: {
        title: string;
        courseTitle: string;
        roomRole: LiveRoomRole;
        status: string;
        isRecording: boolean;
        connectedCount: number;
      } | null = null;

      if (parsed.data.sessionId) {
        const dec = await evaluateLiveSessionAccess({
          user: actor,
          sessionIdOrCode: String(parsed.data.sessionId),
          skipLog: true,
          checkScheduleWindow: false,
        });
        if (dec.allowed) {
          sessionContext = {
            title: dec.session.title,
            courseTitle: dec.course.title,
            roomRole: dec.roomRole,
            status: dec.session.status,
            isRecording: dec.session.isRecording,
            connectedCount: liveHub.getConnectedCount(dec.session.id),
          };
        }
      }

      const reply = await askLudoAiClassGuard({
        user: actor,
        question: parsed.data.question,
        sessionContext,
        authorizedCourses,
      });

      return res.json(reply);
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
      console.error('POST /api/live/ai-guard/ask error:', error);
      return res.status(status).json({
        error:
          err.message ||
          'LUDO AI CLASS GUARD est momentanément indisponible. Vérifiez la configuration de la clé Gemini côté serveur.',
      });
    }
  });

  // =========================================================================
  // 9. TEACHER DASHBOARD & SESSION LIFECYCLE
  // =========================================================================
  app.get('/api/live/teacher/dashboard', ...teacherOrAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const actor = toActor(req)!;
      await ensureCourseLiveRooms(actor.id);

      const assignedCourses =
        actor.role === 'admin'
          ? await db
              .select({
                courseId: courses.id,
                title: courses.title,
                slug: courses.slug,
                category: courses.category,
                roleLabel: sql<string>`'Superviseur Administrateur'`,
              })
              .from(courses)
              .orderBy(asc(courses.id))
          : await db
              .select({
                courseId: courses.id,
                title: courses.title,
                slug: courses.slug,
                category: courses.category,
                roleLabel: teacherAssignments.roleLabel,
              })
              .from(teacherAssignments)
              .innerJoin(courses, eq(teacherAssignments.courseId, courses.id))
              .where(
                and(eq(teacherAssignments.teacherId, actor.id), eq(teacherAssignments.isActive, true))
              )
              .orderBy(asc(courses.title));

      const courseIds = assignedCourses.map((c) => c.courseId);
      let sessions: LiveSessionSummary[] = [];
      let incidents: Array<Record<string, unknown>> = [];
      let recordings: LiveRecordingItem[] = [];

      if (courseIds.length > 0) {
        const rawSessions = await db
          .select({
            session: liveSessions,
            room: liveRooms,
            course: {
              id: courses.id,
              title: courses.title,
              slug: courses.slug,
              category: courses.category,
            },
            teacher: {
              id: profiles.id,
              fullName: profiles.fullName,
              email: profiles.email,
            },
          })
          .from(liveSessions)
          .innerJoin(liveRooms, eq(liveSessions.roomId, liveRooms.id))
          .innerJoin(courses, eq(liveSessions.courseId, courses.id))
          .innerJoin(profiles, eq(liveSessions.teacherId, profiles.id))
          .where(inArray(liveSessions.courseId, courseIds))
          .orderBy(
            sql`CASE WHEN ${liveSessions.status} = 'live' THEN 0 WHEN ${liveSessions.status} = 'scheduled' THEN 1 ELSE 2 END`,
            desc(liveSessions.scheduledStartAt)
          );

        const roleMap = new Map<number, LiveRoomRole>(
          rawSessions.map((r) => [r.session.id, actor.role === 'admin' ? 'admin' : 'teacher'])
        );
        sessions = await buildSessionSummaries(rawSessions, roleMap, undefined, true);

        const incRows = await db
          .select({
            inc: liveIncidents,
            courseTitle: courses.title,
            sessionTitle: liveSessions.title,
          })
          .from(liveIncidents)
          .leftJoin(courses, eq(liveIncidents.courseId, courses.id))
          .leftJoin(liveSessions, eq(liveIncidents.sessionId, liveSessions.id))
          .where(inArray(liveIncidents.courseId, courseIds))
          .orderBy(desc(liveIncidents.createdAt))
          .limit(50);

        incidents = incRows.map((r) => ({
          id: r.inc.id,
          sessionId: r.inc.sessionId,
          sessionTitle: r.sessionTitle || null,
          courseId: r.inc.courseId,
          courseTitle: r.courseTitle || null,
          targetUserId: r.inc.targetUserId,
          targetUserEmail: r.inc.targetUserEmail || '',
          actorUserEmail: r.inc.actorUserEmail || 'system',
          incidentType: r.inc.incidentType,
          severity: r.inc.severity,
          reason: r.inc.reason,
          details: r.inc.details || '',
          status: r.inc.status,
          createdAt: r.inc.createdAt.toISOString(),
        }));

        const recRows = await db
          .select({
            rec: liveRecordings,
            sessionTitle: liveSessions.title,
            courseTitle: courses.title,
          })
          .from(liveRecordings)
          .innerJoin(liveSessions, eq(liveRecordings.sessionId, liveSessions.id))
          .innerJoin(courses, eq(liveRecordings.courseId, courses.id))
          .where(and(inArray(liveRecordings.courseId, courseIds), ne(liveRecordings.status, 'deleted')))
          .orderBy(desc(liveRecordings.createdAt))
          .limit(60);

        recordings = recRows.map((r) => ({
          id: r.rec.id,
          sessionId: r.rec.sessionId,
          sessionTitle: r.sessionTitle,
          courseId: r.rec.courseId,
          courseTitle: r.courseTitle,
          title: r.rec.title,
          mimeType: r.rec.mimeType,
          sizeBytes: r.rec.sizeBytes,
          durationSeconds: r.rec.durationSeconds,
          status: r.rec.status as LiveRecordingItem['status'],
          consentConfirmed: r.rec.consentConfirmed,
          retentionDays: r.rec.retentionDays,
          expiresAt: r.rec.expiresAt ? r.rec.expiresAt.toISOString() : null,
          createdAt: r.rec.createdAt.toISOString(),
        }));
      }

      // Enrolled learner counts per assigned course (real counts only)
      const enrCounts = courseIds.length
        ? await db
            .select({ courseId: enrollments.courseId, cnt: sql<number>`count(*)::int` })
            .from(enrollments)
            .where(
              and(
                inArray(enrollments.courseId, courseIds),
                inArray(enrollments.enrollmentStatus, ['active', 'completed']),
                eq(enrollments.paymentStatus, 'paid')
              )
            )
            .groupBy(enrollments.courseId)
        : [];
      const enrMap = new Map(enrCounts.map((e) => [e.courseId, Number(e.cnt)]));

      return res.json({
        assignedCourses: assignedCourses.map((c) => ({
          ...c,
          enrolledCount: enrMap.get(c.courseId) || 0,
        })),
        sessions,
        incidents,
        recordings,
        providerSummary: {
          activeDefaultProvider: isLiveKitConfigured() ? 'livekit' : 'webrtc_mesh',
          livekitConfigured: isLiveKitConfigured(),
        },
      });
    } catch (error) {
      console.error('GET /api/live/teacher/dashboard error:', error);
      return res.status(500).json({ error: 'Impossible de charger le tableau de bord enseignant.' });
    }
  });

  app.post('/api/live/sessions', ...teacherOrAdmin, async (req: AuthRequest, res: Response) => {
    const parsed = createSessionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

    const actor = toActor(req)!;
    const d = parsed.data;

    try {
      // Strict server-side authorization: teachers can ONLY schedule sessions for assigned courses!
      const canCreate = await isTeacherAssignedToCourse(actor, d.courseId);
      if (!canCreate) {
        await db.insert(liveAccessLogs).values({
          courseId: d.courseId,
          requestedCode: `CREATE-COURSE-${d.courseId}`,
          userId: actor.id,
          userEmail: actor.email,
          roleAtAttempt: actor.role,
          decision: 'denied',
          reasonCode: 'TEACHER_NOT_ASSIGNED',
          ipAddress: getClientIp(req),
        });
        return res.status(403).json({
          error:
            'Accès refusé : vous ne pouvez programmer des visioconférences que pour les formations qui vous sont attribuées.',
        });
      }

      const now = new Date();
      const startDate = d.startImmediately
        ? now
        : d.scheduledStartAt
          ? new Date(d.scheduledStartAt)
          : new Date(NaN);
      if (Number.isNaN(startDate.getTime())) {
        return res.status(400).json({ error: 'Date et heure de début valides requises.' });
      }
      const endDate = new Date(startDate.getTime() + d.durationMinutes * 60_000);

      // Strict server-side participant validation: NEVER allow adding a user without valid paid enrollment!
      let validatedSelectedIds: number[] | null = null;
      if (Array.isArray(d.selectedUserIds)) {
        const uniqueRequested = Array.from(new Set(d.selectedUserIds));
        if (uniqueRequested.length > 0) {
          const validEnrolledRows = await db
            .select({ userId: enrollments.userId })
            .from(enrollments)
            .where(
              and(
                eq(enrollments.courseId, d.courseId),
                inArray(enrollments.userId, uniqueRequested),
                eq(enrollments.paymentStatus, 'paid'),
                inArray(enrollments.enrollmentStatus, ['active', 'completed'])
              )
            );
          const validSet = new Set(validEnrolledRows.map((r) => r.userId));
          const unauthorizedIds = uniqueRequested.filter((uid) => !validSet.has(uid));
          if (unauthorizedIds.length > 0) {
            await db
              .insert(liveAccessLogs)
              .values({
                courseId: d.courseId,
                requestedCode: `INVITE-CHECK-${d.courseId}`,
                userId: actor.id,
                userEmail: actor.email,
                roleAtAttempt: actor.role,
                decision: 'denied',
                reasonCode: 'NOT_ENROLLED',
                ipAddress: getClientIp(req),
                userAgent: `unauthorized_ids:${unauthorizedIds.slice(0, 10).join(',')}`,
              })
              .catch(() => {});
            return res.status(403).json({
              error:
                "Ajout interdit : un ou plusieurs utilisateurs sélectionnés ne disposent pas d'une inscription active et validée à cette formation.",
            });
          }
          validatedSelectedIds = uniqueRequested;
        } else if (d.restrictToSelected) {
          return res.status(400).json({
            error:
              'Sélectionnez au moins un apprenant inscrit ou désactivez la restriction aux participants sélectionnés.',
          });
        } else {
          validatedSelectedIds = [];
        }
      }

      const room = await getOrCreateRoomForCourse(d.courseId, actor.id);
      if (!room) return res.status(404).json({ error: 'Formation introuvable.' });

      const teacherId = actor.role === 'admin' && d.teacherId ? d.teacherId : actor.id;
      const [teacherProfile] = await db
        .select({ fullName: profiles.fullName, email: profiles.email })
        .from(profiles)
        .where(eq(profiles.id, teacherId))
        .limit(1);
      const teacherDisplayName =
        teacherProfile?.fullName || teacherProfile?.email || actor.fullName || actor.email;

      const invitedSubsetToPersist =
        d.restrictToSelected && validatedSelectedIds && validatedSelectedIds.length > 0
          ? validatedSelectedIds
          : null;

      const effectiveMuteOnEntry = !d.allowMic ? true : d.muteOnEntry;

      const [created] = await db
        .insert(liveSessions)
        .values({
          sessionCode: generateLiveCode('LIVE'),
          roomId: room.id,
          courseId: d.courseId,
          teacherId,
          title: d.title,
          description: d.description || '',
          scheduledStartAt: startDate,
          durationMinutes: d.durationMinutes,
          scheduledEndAt: endDate,
          actualStartedAt: d.startImmediately ? now : null,
          status: d.startImmediately ? 'live' : 'scheduled',
          earlyJoinMinutes: d.earlyJoinMinutes,
          maxParticipants: d.maxParticipants,
          muteOnEntry: effectiveMuteOnEntry,
          allowMic: d.allowMic,
          allowCamera: d.allowCamera,
          allowLearnerScreenShare: d.allowLearnerScreenShare,
          chatEnabled: d.chatEnabled,
          qaEnabled: d.qaEnabled,
          whiteboardEnabled: d.whiteboardEnabled,
          allowLearnerWhiteboard: d.allowLearnerWhiteboard,
          invitedUserIds: invitedSubsetToPersist,
          recordingConsentNotice:
            d.recordingConsentNotice ||
            'Cette session peut être enregistrée à des fins pédagogiques uniquement avec le consentement des participants.',
          createdBy: actor.id,
        })
        .returning();

      const [courseRow] = await db
        .select({ title: courses.title })
        .from(courses)
        .where(eq(courses.id, d.courseId))
        .limit(1);
      const courseTitle = courseRow?.title || 'LUDO ACADEMY';
      const joinPath = `/live/salle/${encodeURIComponent(created.sessionCode)}`;

      const startLabel = startDate.toLocaleString('fr-FR', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });

      const recipientIds = await notifyCourseLiveRecipients({
        courseId: d.courseId,
        sessionId: created.id,
        title: d.startImmediately
          ? `Cours en direct démarré — ${courseTitle}`
          : `Nouveau cours en direct programmé — ${courseTitle}`,
        message: d.startImmediately
          ? `Formation : ${courseTitle} · Cours : « ${created.title} » · Enseignant : ${teacherDisplayName}. La salle virtuelle est ouverte maintenant.`
          : `Formation : ${courseTitle} · Cours : « ${created.title} » · Enseignant : ${teacherDisplayName} · Prévu le ${startLabel} (${d.durationMinutes} min).`,
        excludeUserId: actor.id,
        onlyUserIds: validatedSelectedIds !== null ? validatedSelectedIds : null,
        actionUrl: joinPath,
        actionLabel: d.startImmediately ? 'Rejoindre le direct' : 'Voir la salle',
      });

      liveHub.notifyUsersRealtime(
        recipientIds,
        d.startImmediately ? 'live:session_started' : 'live:session_scheduled',
        {
          sessionId: created.id,
          sessionCode: created.sessionCode,
          title: created.title,
          courseTitle,
          teacherName: teacherDisplayName,
          scheduledStartAt: created.scheduledStartAt.toISOString(),
          actionUrl: joinPath,
        }
      );

      await writeAuditLog({
        req,
        action: d.startImmediately ? 'live.session_started_immediate' : 'live.session_created',
        entityType: 'live_session',
        entityId: created.id,
        summary: `${d.startImmediately ? 'Lancement immédiat' : 'Programmation'} session « ${created.title} » (${created.sessionCode}) pour ${courseTitle} — ${recipientIds.length} notification(s) envoyée(s)`,
        metadata: {
          courseId: d.courseId,
          restrictedSubset: Boolean(invitedSubsetToPersist),
          notifiedCount: recipientIds.length,
        },
        severity: 'info',
      });

      return res.status(201).json({
        ...created,
        notifiedCount: recipientIds.length,
        joinUrl: joinPath,
      });
    } catch (error) {
      console.error('POST /api/live/sessions error:', error);
      return res.status(500).json({ error: 'Impossible de programmer cette visioconférence.' });
    }
  });

  app.patch('/api/live/sessions/:id', ...teacherOrAdmin, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const parsed = updateSessionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });

    const [existing] = await db.select().from(liveSessions).where(eq(liveSessions.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Session introuvable.' });

    const actor = toActor(req)!;
    if (existing.teacherId !== actor.id && !(await isTeacherAssignedToCourse(actor, existing.courseId))) {
      return res.status(403).json({ error: 'Accès refusé pour modifier cette session.' });
    }

    const d = parsed.data;
    const nextStart = d.scheduledStartAt ? new Date(d.scheduledStartAt) : existing.scheduledStartAt;
    if (Number.isNaN(nextStart.getTime())) {
      return res.status(400).json({ error: 'Date invalide.' });
    }
    const nextDuration = d.durationMinutes ?? existing.durationMinutes;
    const nextEnd = new Date(nextStart.getTime() + nextDuration * 60_000);

    const [updated] = await db
      .update(liveSessions)
      .set({
        ...(d.title !== undefined ? { title: d.title } : {}),
        ...(d.description !== undefined ? { description: d.description } : {}),
        scheduledStartAt: nextStart,
        durationMinutes: nextDuration,
        scheduledEndAt: nextEnd,
        ...(d.earlyJoinMinutes !== undefined ? { earlyJoinMinutes: d.earlyJoinMinutes } : {}),
        ...(d.maxParticipants !== undefined ? { maxParticipants: d.maxParticipants } : {}),
        ...(d.muteOnEntry !== undefined ? { muteOnEntry: d.muteOnEntry } : {}),
        ...(d.chatEnabled !== undefined ? { chatEnabled: d.chatEnabled } : {}),
        ...(d.qaEnabled !== undefined ? { qaEnabled: d.qaEnabled } : {}),
        ...(d.whiteboardEnabled !== undefined ? { whiteboardEnabled: d.whiteboardEnabled } : {}),
        ...(d.allowLearnerWhiteboard !== undefined
          ? { allowLearnerWhiteboard: d.allowLearnerWhiteboard }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(liveSessions.id, id))
      .returning();

    liveHub.broadcastToSession(id, {
      type: 'session:updated',
      sessionId: id,
      payload: {
        chatEnabled: updated.chatEnabled,
        qaEnabled: updated.qaEnabled,
        whiteboardEnabled: updated.whiteboardEnabled,
        allowLearnerWhiteboard: updated.allowLearnerWhiteboard,
        muteOnEntry: updated.muteOnEntry,
        status: updated.status,
      },
      ts: Date.now(),
    });

    return res.json(updated);
  });

  app.post('/api/live/sessions/:id/start', ...teacherOrAdmin, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const [existing] = await db.select().from(liveSessions).where(eq(liveSessions.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Session introuvable.' });

    const actor = toActor(req)!;
    if (existing.teacherId !== actor.id && !(await isTeacherAssignedToCourse(actor, existing.courseId))) {
      return res.status(403).json({ error: 'Accès refusé pour démarrer cette session.' });
    }
    if (existing.status === 'cancelled') {
      return res.status(400).json({ error: 'Une session annulée ne peut pas être démarrée.' });
    }

    const now = new Date();
    const [updated] = await db
      .update(liveSessions)
      .set({
        status: 'live',
        actualStartedAt: existing.actualStartedAt || now,
        actualEndedAt: null,
        updatedAt: now,
      })
      .where(eq(liveSessions.id, id))
      .returning();

    const [courseRow] = await db
      .select({ title: courses.title })
      .from(courses)
      .where(eq(courses.id, existing.courseId))
      .limit(1);

    const joinPath = `/live/salle/${encodeURIComponent(updated.sessionCode)}`;
    const courseTitle = courseRow?.title || 'LUDO ACADEMY';
    const teacherName = actor.fullName || actor.email;
    const restrictedList =
      Array.isArray(existing.invitedUserIds) && existing.invitedUserIds.length > 0
        ? existing.invitedUserIds
        : null;

    const recipientIds = await notifyCourseLiveRecipients({
      courseId: existing.courseId,
      sessionId: id,
      title: `Cours en direct démarré — ${courseTitle}`,
      message: `Formation : ${courseTitle} · Cours : « ${existing.title} » · Enseignant : ${teacherName}. La salle virtuelle est ouverte maintenant.`,
      excludeUserId: actor.id,
      onlyUserIds: restrictedList,
      actionUrl: joinPath,
      actionLabel: 'Rejoindre le direct',
    });
    liveHub.notifyUsersRealtime(recipientIds, 'live:session_started', {
      sessionId: id,
      sessionCode: updated.sessionCode,
      title: updated.title,
      courseTitle,
      teacherName,
      actionUrl: joinPath,
    });

    liveHub.broadcastToSession(id, {
      type: 'session:updated',
      sessionId: id,
      payload: { status: 'live', actualStartedAt: updated.actualStartedAt?.toISOString() || now.toISOString() },
      ts: Date.now(),
    });

    await writeAuditLog({
      req,
      action: 'live.session_started',
      entityType: 'live_session',
      entityId: id,
      summary: `Démarrage du cours en direct « ${existing.title} » (${existing.sessionCode})`,
      severity: 'info',
    });

    return res.json(updated);
  });

  app.post('/api/live/sessions/:id/end', ...teacherOrAdmin, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const [existing] = await db.select().from(liveSessions).where(eq(liveSessions.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Session introuvable.' });

    const actor = toActor(req)!;
    if (existing.teacherId !== actor.id && !(await isTeacherAssignedToCourse(actor, existing.courseId))) {
      return res.status(403).json({ error: 'Accès refusé pour terminer cette session.' });
    }

    const now = new Date();
    const [updated] = await db
      .update(liveSessions)
      .set({
        status: 'ended',
        isRecording: false,
        actualEndedAt: now,
        updatedAt: now,
      })
      .where(eq(liveSessions.id, id))
      .returning();

    // Mark all connected participants as disconnected and close open attendance spans
    const openSpans = await db
      .select()
      .from(liveAttendance)
      .where(and(eq(liveAttendance.sessionId, id), isNull(liveAttendance.leftAt)));

    for (const span of openSpans) {
      const dur = Math.max(0, Math.round((now.getTime() - span.joinedAt.getTime()) / 1000));
      await db
        .update(liveAttendance)
        .set({ leftAt: now, durationSeconds: dur, disconnectReason: 'session_ended' })
        .where(eq(liveAttendance.id, span.id));
    }

    await db
      .update(liveParticipants)
      .set({
        connectionStatus: 'disconnected',
        micEnabled: false,
        cameraEnabled: false,
        screenSharing: false,
        lastLeftAt: now,
        updatedAt: now,
      })
      .where(and(eq(liveParticipants.sessionId, id), eq(liveParticipants.connectionStatus, 'connected')));

    liveHub.disconnectAllInSession(id, {
      sessionId: id,
      endedBy: actor.fullName || actor.email,
      endedAt: now.toISOString(),
    });

    const [courseRow] = await db
      .select({ title: courses.title })
      .from(courses)
      .where(eq(courses.id, existing.courseId))
      .limit(1);

    await notifyCourseLiveRecipients({
      courseId: existing.courseId,
      sessionId: id,
      title: `Cours terminé — ${courseRow?.title || 'Academy'}`,
      message: `La session « ${existing.title} » est terminée. Merci pour votre participation.`,
      excludeUserId: actor.id,
    });

    await writeAuditLog({
      req,
      action: 'live.session_ended',
      entityType: 'live_session',
      entityId: id,
      summary: `Clôture du cours en direct « ${existing.title} » (${existing.sessionCode})`,
      severity: 'info',
    });

    return res.json(updated);
  });

  app.post('/api/live/sessions/:id/cancel', ...teacherOrAdmin, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const [existing] = await db.select().from(liveSessions).where(eq(liveSessions.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Session introuvable.' });

    const actor = toActor(req)!;
    if (existing.teacherId !== actor.id && !(await isTeacherAssignedToCourse(actor, existing.courseId))) {
      return res.status(403).json({ error: 'Accès refusé.' });
    }

    const [updated] = await db
      .update(liveSessions)
      .set({ status: 'cancelled', isRecording: false, updatedAt: new Date() })
      .where(eq(liveSessions.id, id))
      .returning();

    liveHub.disconnectAllInSession(id, { sessionId: id, cancelled: true });
    return res.json(updated);
  });

  app.get('/api/live/sessions/:id/attendance', ...teacherOrAdmin, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Session invalide.' });
    const [existing] = await db.select().from(liveSessions).where(eq(liveSessions.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Session introuvable.' });

    const actor = toActor(req)!;
    if (existing.teacherId !== actor.id && !(await isTeacherAssignedToCourse(actor, existing.courseId))) {
      return res.status(403).json({ error: 'Accès refusé.' });
    }

    const rows = await db
      .select({
        att: liveAttendance,
        fullName: profiles.fullName,
        email: profiles.email,
      })
      .from(liveAttendance)
      .innerJoin(profiles, eq(liveAttendance.userId, profiles.id))
      .where(eq(liveAttendance.sessionId, id))
      .orderBy(desc(liveAttendance.joinedAt));

    return res.json({
      attendance: rows.map((r) => ({
        id: r.att.id,
        userId: r.att.userId,
        fullName: r.fullName || r.email,
        email: r.email,
        roomRole: r.att.roomRole,
        joinedAt: r.att.joinedAt.toISOString(),
        leftAt: r.att.leftAt ? r.att.leftAt.toISOString() : null,
        durationSeconds: r.att.durationSeconds,
        disconnectReason: r.att.disconnectReason || '',
      })),
    });
  });

  // =========================================================================
  // 10. ADMIN SUPERVISION, ASSIGNMENTS, INVITATIONS, INCIDENTS & LOGS
  // =========================================================================
  app.get('/api/live/admin/overview', ...adminOnly, async (req: AuthRequest, res: Response) => {
    try {
      await ensureCourseLiveRooms(req.profile!.id);

      const [
        roomRows,
        rawSessions,
        assignmentRows,
        invitationRows,
        incidentRows,
        accessLogRows,
        recordingRows,
        allCourses,
        allUsers,
      ] = await Promise.all([
        db
          .select({
            room: liveRooms,
            courseTitle: courses.title,
            courseSlug: courses.slug,
          })
          .from(liveRooms)
          .innerJoin(courses, eq(liveRooms.courseId, courses.id))
          .orderBy(asc(courses.id)),
        db
          .select({
            session: liveSessions,
            room: liveRooms,
            course: {
              id: courses.id,
              title: courses.title,
              slug: courses.slug,
              category: courses.category,
            },
            teacher: {
              id: profiles.id,
              fullName: profiles.fullName,
              email: profiles.email,
            },
          })
          .from(liveSessions)
          .innerJoin(liveRooms, eq(liveSessions.roomId, liveRooms.id))
          .innerJoin(courses, eq(liveSessions.courseId, courses.id))
          .innerJoin(profiles, eq(liveSessions.teacherId, profiles.id))
          .orderBy(
            sql`CASE WHEN ${liveSessions.status} = 'live' THEN 0 WHEN ${liveSessions.status} = 'scheduled' THEN 1 ELSE 2 END`,
            desc(liveSessions.scheduledStartAt)
          )
          .limit(100),
        db
          .select({
            ta: teacherAssignments,
            teacherName: profiles.fullName,
            teacherEmail: profiles.email,
            teacherRole: profiles.role,
            courseTitle: courses.title,
            courseSlug: courses.slug,
          })
          .from(teacherAssignments)
          .innerJoin(profiles, eq(teacherAssignments.teacherId, profiles.id))
          .innerJoin(courses, eq(teacherAssignments.courseId, courses.id))
          .where(eq(teacherAssignments.isActive, true))
          .orderBy(desc(teacherAssignments.createdAt)),
        db
          .select({
            inv: liveInvitations,
            courseTitle: courses.title,
            sessionTitle: liveSessions.title,
          })
          .from(liveInvitations)
          .innerJoin(courses, eq(liveInvitations.courseId, courses.id))
          .leftJoin(liveSessions, eq(liveInvitations.sessionId, liveSessions.id))
          .orderBy(desc(liveInvitations.createdAt))
          .limit(80),
        db
          .select({
            inc: liveIncidents,
            courseTitle: courses.title,
            sessionTitle: liveSessions.title,
          })
          .from(liveIncidents)
          .leftJoin(courses, eq(liveIncidents.courseId, courses.id))
          .leftJoin(liveSessions, eq(liveIncidents.sessionId, liveSessions.id))
          .orderBy(desc(liveIncidents.createdAt))
          .limit(100),
        db
          .select({
            log: liveAccessLogs,
            courseTitle: courses.title,
          })
          .from(liveAccessLogs)
          .leftJoin(courses, eq(liveAccessLogs.courseId, courses.id))
          .orderBy(desc(liveAccessLogs.createdAt))
          .limit(150),
        db
          .select({
            rec: liveRecordings,
            sessionTitle: liveSessions.title,
            courseTitle: courses.title,
          })
          .from(liveRecordings)
          .innerJoin(liveSessions, eq(liveRecordings.sessionId, liveSessions.id))
          .innerJoin(courses, eq(liveRecordings.courseId, courses.id))
          .orderBy(desc(liveRecordings.createdAt))
          .limit(80),
        db
          .select({ id: courses.id, title: courses.title, slug: courses.slug, status: courses.status })
          .from(courses)
          .orderBy(asc(courses.id)),
        db
          .select({
            id: profiles.id,
            fullName: profiles.fullName,
            email: profiles.email,
            role: profiles.role,
            accountStatus: profiles.accountStatus,
          })
          .from(profiles)
          .orderBy(asc(profiles.fullName)),
      ]);

      const roleMap = new Map<number, LiveRoomRole>(rawSessions.map((r) => [r.session.id, 'admin']));
      const sessions = await buildSessionSummaries(rawSessions, roleMap, undefined, true);

      const sessionCountByRoom = new Map<number, { active: number; total: number }>();
      for (const s of sessions) {
        const curr = sessionCountByRoom.get(s.roomId) || { active: 0, total: 0 };
        curr.total += 1;
        if (s.status === 'live') curr.active += 1;
        sessionCountByRoom.set(s.roomId, curr);
      }

      const rooms = roomRows.map((r) => ({
        id: r.room.id,
        courseId: r.room.courseId,
        courseTitle: r.courseTitle,
        courseSlug: r.courseSlug,
        roomCode: r.room.roomCode,
        name: r.room.name,
        description: r.room.description || '',
        provider: r.room.provider,
        maxParticipants: r.room.maxParticipants,
        isPrivate: r.room.isPrivate,
        isRecordingAllowed: r.room.isRecordingAllowed,
        allowLearnerWhiteboard: r.room.allowLearnerWhiteboard,
        allowLearnerScreenShare: r.room.allowLearnerScreenShare,
        earlyJoinMinutes: r.room.earlyJoinMinutes,
        status: r.room.status,
        activeSessionsCount: sessionCountByRoom.get(r.room.id)?.active || 0,
        totalSessionsCount: sessionCountByRoom.get(r.room.id)?.total || 0,
      }));

      const [deniedCountRow] = await db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(liveAccessLogs)
        .where(eq(liveAccessLogs.decision, 'denied'));
      const [openIncRow] = await db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(liveIncidents)
        .where(eq(liveIncidents.status, 'open'));

      return res.json({
        stats: {
          totalRooms: rooms.length,
          liveSessionsNow: sessions.filter((s) => s.status === 'live').length,
          scheduledSessions: sessions.filter((s) => s.status === 'scheduled').length,
          connectedParticipantsNow: sessions.reduce((acc, s) => acc + s.connectedCount, 0),
          assignedTeachersCount: assignmentRows.length,
          deniedAccessAttempts: Number(deniedCountRow?.cnt || 0),
          openIncidents: Number(openIncRow?.cnt || 0),
          readyRecordings: recordingRows.filter((r) => r.rec.status === 'ready').length,
        },
        providerConfig: getLiveProviderConfigSummary(),
        rooms,
        sessions,
        assignments: assignmentRows.map((r) => ({
          id: r.ta.id,
          teacherId: r.ta.teacherId,
          teacherName: r.teacherName || r.teacherEmail,
          teacherEmail: r.teacherEmail,
          teacherRole: r.teacherRole,
          courseId: r.ta.courseId,
          courseTitle: r.courseTitle,
          courseSlug: r.courseSlug,
          roleLabel: r.ta.roleLabel,
          isActive: r.ta.isActive,
          notes: r.ta.notes || '',
          createdAt: r.ta.createdAt.toISOString(),
        })),
        invitations: invitationRows.map((r) => ({
          id: r.inv.id,
          inviteCode: r.inv.inviteCode,
          courseId: r.inv.courseId,
          courseTitle: r.courseTitle,
          sessionId: r.inv.sessionId,
          sessionTitle: r.sessionTitle || null,
          userId: r.inv.userId,
          invitedEmail: r.inv.invitedEmail,
          roleGranted: r.inv.roleGranted,
          reason: r.inv.reason,
          expiresAt: r.inv.expiresAt.toISOString(),
          isRevoked: r.inv.isRevoked,
          createdAt: r.inv.createdAt.toISOString(),
        })),
        incidents: incidentRows.map((r) => ({
          id: r.inc.id,
          sessionId: r.inc.sessionId,
          sessionTitle: r.sessionTitle || null,
          courseId: r.inc.courseId,
          courseTitle: r.courseTitle || null,
          targetUserId: r.inc.targetUserId,
          targetUserEmail: r.inc.targetUserEmail || '',
          actorUserEmail: r.inc.actorUserEmail || 'system',
          incidentType: r.inc.incidentType,
          severity: r.inc.severity,
          reason: r.inc.reason,
          details: r.inc.details || '',
          status: r.inc.status,
          createdAt: r.inc.createdAt.toISOString(),
        })),
        accessLogs: accessLogRows.map((r) => ({
          id: r.log.id,
          sessionId: r.log.sessionId,
          courseId: r.log.courseId,
          courseTitle: r.courseTitle || null,
          requestedCode: r.log.requestedCode || '',
          userId: r.log.userId,
          userEmail: r.log.userEmail || 'anonymous',
          roleAtAttempt: r.log.roleAtAttempt || 'visitor',
          decision: r.log.decision,
          reasonCode: r.log.reasonCode,
          isAdminSupervision: r.log.isAdminSupervision,
          ipAddress: r.log.ipAddress || '',
          createdAt: r.log.createdAt.toISOString(),
        })),
        recordings: recordingRows.map((r) => ({
          id: r.rec.id,
          sessionId: r.rec.sessionId,
          sessionTitle: r.sessionTitle,
          courseId: r.rec.courseId,
          courseTitle: r.courseTitle,
          title: r.rec.title,
          mimeType: r.rec.mimeType,
          sizeBytes: r.rec.sizeBytes,
          durationSeconds: r.rec.durationSeconds,
          status: r.rec.status,
          consentConfirmed: r.rec.consentConfirmed,
          retentionDays: r.rec.retentionDays,
          expiresAt: r.rec.expiresAt ? r.rec.expiresAt.toISOString() : null,
          createdAt: r.rec.createdAt.toISOString(),
        })),
        courses: allCourses,
        users: allUsers,
      });
    } catch (error) {
      console.error('GET /api/live/admin/overview error:', error);
      return res.status(500).json({ error: 'Impossible de charger la supervision Live Class.' });
    }
  });

  app.post('/api/live/admin/assignments', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const parsed = assignmentSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
    const d = parsed.data;

    const [userRow] = await db.select().from(profiles).where(eq(profiles.id, d.teacherId)).limit(1);
    const [courseRow] = await db.select().from(courses).where(eq(courses.id, d.courseId)).limit(1);
    if (!userRow || !courseRow) {
      return res.status(404).json({ error: 'Utilisateur ou formation introuvable.' });
    }

    if (d.promoteToInstructor && userRow.role !== 'admin' && userRow.role !== 'instructor') {
      await db
        .update(profiles)
        .set({ role: 'instructor', updatedAt: new Date() })
        .where(eq(profiles.id, userRow.id));
    }

    const [created] = await db
      .insert(teacherAssignments)
      .values({
        teacherId: d.teacherId,
        courseId: d.courseId,
        roleLabel: d.roleLabel,
        notes: d.notes || '',
        isActive: true,
        assignedBy: req.profile!.id,
      })
      .onConflictDoUpdate({
        target: [teacherAssignments.teacherId, teacherAssignments.courseId],
        set: {
          roleLabel: d.roleLabel,
          notes: d.notes || '',
          isActive: true,
          assignedBy: req.profile!.id,
          updatedAt: new Date(),
        },
      })
      .returning();

    await createUserNotification({
      userId: userRow.id,
      title: 'Nouvelle formation attribuée (Enseignant)',
      message: `Vous avez été attribué(e) comme ${d.roleLabel} sur la formation « ${courseRow.title} » dans LUDO LIVE CLASS.`,
      kind: 'system',
    }).catch(() => {});

    await writeAuditLog({
      req,
      action: 'live.teacher_assigned',
      entityType: 'teacher_assignment',
      entityId: created.id,
      summary: `Attribution de ${userRow.email} sur « ${courseRow.title} »`,
      severity: 'info',
    });

    return res.status(201).json(created);
  });

  app.delete('/api/live/admin/assignments/:id', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const [removed] = await db
      .delete(teacherAssignments)
      .where(eq(teacherAssignments.id, id))
      .returning();
    if (!removed) return res.status(404).json({ error: 'Attribution introuvable.' });

    await writeAuditLog({
      req,
      action: 'live.teacher_unassigned',
      entityType: 'teacher_assignment',
      entityId: id,
      summary: `Retrait d’attribution enseignant #${removed.teacherId} sur cours #${removed.courseId}`,
      severity: 'warning',
    });
    return res.json({ ok: true });
  });

  app.patch('/api/live/admin/rooms/:id', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    if (!id) return res.status(400).json({ error: 'Salle invalide.' });

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (['active', 'locked', 'archived'].includes(req.body?.status)) updates.status = req.body.status;
    if (typeof req.body?.isRecordingAllowed === 'boolean') {
      updates.isRecordingAllowed = req.body.isRecordingAllowed;
    }
    if (typeof req.body?.allowLearnerWhiteboard === 'boolean') {
      updates.allowLearnerWhiteboard = req.body.allowLearnerWhiteboard;
    }
    if (typeof req.body?.maxParticipants === 'number') {
      updates.maxParticipants = Math.max(2, Math.min(500, Math.round(req.body.maxParticipants)));
    }
    if (typeof req.body?.earlyJoinMinutes === 'number') {
      updates.earlyJoinMinutes = Math.max(0, Math.min(120, Math.round(req.body.earlyJoinMinutes)));
    }
    if (['webrtc_mesh', 'livekit'].includes(req.body?.provider)) {
      updates.provider = req.body.provider;
    }

    const [updated] = await db
      .update(liveRooms)
      .set(updates)
      .where(eq(liveRooms.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Salle introuvable.' });
    return res.json(updated);
  });

  app.post('/api/live/admin/invitations', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const parsed = invitationSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
    const d = parsed.data;

    const [courseRow] = await db.select().from(courses).where(eq(courses.id, d.courseId)).limit(1);
    if (!courseRow) return res.status(404).json({ error: 'Formation introuvable.' });

    const [matchedUser] = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(sql`lower(${profiles.email}) = lower(${d.invitedEmail})`)
      .limit(1);

    const expiresAt = new Date(Date.now() + d.expiresInHours * 3_600_000);
    const [created] = await db
      .insert(liveInvitations)
      .values({
        inviteCode: generateLiveCode('INV'),
        courseId: d.courseId,
        sessionId: d.sessionId ?? null,
        userId: matchedUser?.id ?? null,
        invitedEmail: d.invitedEmail.toLowerCase(),
        roleGranted: d.roleGranted,
        reason: d.reason,
        expiresAt,
        createdBy: req.profile!.id,
      })
      .returning();

    if (matchedUser) {
      await createUserNotification({
        userId: matchedUser.id,
        title: 'Invitation exceptionnelle — LUDO LIVE CLASS',
        message: `Un administrateur vous a accordé un accès temporaire à « ${courseRow.title} » jusqu’au ${expiresAt.toLocaleString('fr-FR')}.`,
        kind: 'system',
      }).catch(() => {});
    }

    await writeAuditLog({
      req,
      action: 'live.invitation_created',
      entityType: 'live_invitation',
      entityId: created.id,
      summary: `Invitation exceptionnelle pour ${created.invitedEmail} sur « ${courseRow.title} » (${d.reason})`,
      severity: 'warning',
    });

    return res.status(201).json(created);
  });

  app.patch(
    '/api/live/admin/invitations/:id/revoke',
    ...adminOnly,
    async (req: AuthRequest, res: Response) => {
      const id = parsePositiveInt(getParam(req, 'id'));
      if (!id) return res.status(400).json({ error: 'Invitation invalide.' });
      const [updated] = await db
        .update(liveInvitations)
        .set({ isRevoked: true, revokedBy: req.profile!.id })
        .where(eq(liveInvitations.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Invitation introuvable.' });

      await writeAuditLog({
        req,
        action: 'live.invitation_revoked',
        entityType: 'live_invitation',
        entityId: id,
        summary: `Révocation de l’invitation ${updated.inviteCode} (${updated.invitedEmail})`,
        severity: 'info',
      });
      return res.json(updated);
    }
  );

  app.patch('/api/live/admin/incidents/:id', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const id = parsePositiveInt(getParam(req, 'id'));
    const status = req.body?.status;
    if (!id || !['open', 'reviewed', 'resolved'].includes(status)) {
      return res.status(400).json({ error: 'Statut d’incident invalide.' });
    }
    const [updated] = await db
      .update(liveIncidents)
      .set({
        status,
        resolvedBy: status === 'resolved' ? req.profile!.id : null,
        resolvedAt: status === 'resolved' ? new Date() : null,
      })
      .where(eq(liveIncidents.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Incident introuvable.' });
    return res.json(updated);
  });

  // =========================================================================
  // 11. OPTIONAL LIVEKIT WEBHOOK (strictly verified via server secret)
  // =========================================================================
  app.post(
    '/api/live/webhooks/livekit',
    express.text({ type: ['application/webhook+json', 'application/json'], limit: '1mb' }),
    async (req: Request, res: Response) => {
      if (!isLiveKitConfigured()) {
        return res.status(501).json({ error: 'LiveKit non configuré sur cet environnement.' });
      }
      const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
      const valid = verifyLiveKitWebhookAuth(rawBody, req.headers.authorization);
      if (!valid) {
        return res.status(401).json({ error: 'Signature webhook LiveKit invalide.' });
      }
      try {
        const evt = JSON.parse(rawBody) as {
          event?: string;
          room?: { name?: string };
          participant?: { identity?: string };
        };
        await db.insert(liveAccessLogs).values({
          requestedCode: evt.room?.name || 'livekit-webhook',
          userEmail: evt.participant?.identity || 'livekit',
          roleAtAttempt: 'webhook',
          decision: 'granted',
          reasonCode: `LIVEKIT_${String(evt.event || 'EVENT').toUpperCase().slice(0, 40)}`,
          ipAddress: getClientIp(req),
        });
        return res.json({ received: true });
      } catch {
        return res.status(400).json({ error: 'Payload webhook invalide.' });
      }
    }
  );
}

// Helper for Drizzle NOT IN exclusion
function notInArrayStatus(col: typeof enrollments.enrollmentStatus, values: string[]) {
  return sql`${col} NOT IN (${sql.join(
    values.map((v) => sql`${v}`),
    sql`, `
  )})`;
}
