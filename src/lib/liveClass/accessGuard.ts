import { and, asc, desc, eq, gt, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  courses,
  enrollments,
  liveAccessLogs,
  liveIncidents,
  liveInvitations,
  liveParticipants,
  liveRooms,
  liveSessions,
  profiles,
  teacherAssignments,
} from '../../db/schema.ts';
import { createUserNotification } from '../../db/repository.ts';
import { notifyAllAdmins } from '../fintech.ts';
import { callAiGateway } from '../aiManager/gateway.ts';
import { generateLiveCode, isLiveKitConfigured } from './security.ts';
import type {
  LiveAccessDenialPayload,
  LiveAccessReasonCode,
  LiveAuthorizedCourseHint,
  LiveRoomRole,
  LiveSessionStatus,
} from './types.ts';

export const STANDARD_UNAUTHORIZED_MESSAGE =
  "Accès refusé : vous n'êtes pas inscrit à cette formation ou votre inscription n'est plus active. Consultez vos formations pour découvrir les cours auxquels vous avez accès.";

export interface LiveActor {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: string;
  accountStatus?: string;
}

export interface EvaluatedLiveAccessGrant {
  allowed: true;
  reasonCode:
    | 'GRANTED_ENROLLED_STUDENT'
    | 'GRANTED_ASSIGNED_TEACHER'
    | 'GRANTED_ADMIN_SUPERVISION'
    | 'GRANTED_INVITATION';
  roomRole: LiveRoomRole;
  isModerator: boolean;
  isAdminSupervision: boolean;
  session: typeof liveSessions.$inferSelect;
  room: typeof liveRooms.$inferSelect;
  course: { id: number; title: string; slug: string; category: string };
  existingParticipant: typeof liveParticipants.$inferSelect | null;
}

export type EvaluatedLiveAccess = EvaluatedLiveAccessGrant | LiveAccessDenialPayload;

/**
 * Ensures every existing course has a dedicated private live room container.
 * Does NOT seed fake sessions, fake participants, or fake statistics.
 */
export async function ensureCourseLiveRooms(actorId?: number | null): Promise<void> {
  const allCourses = await db
    .select({ id: courses.id, title: courses.title, slug: courses.slug })
    .from(courses)
    .orderBy(asc(courses.id));

  if (allCourses.length === 0) return;

  const existingRooms = await db
    .select({ courseId: liveRooms.courseId })
    .from(liveRooms);
  const existingSet = new Set(existingRooms.map((r) => r.courseId));

  const provider = isLiveKitConfigured() ? 'livekit' : 'webrtc_mesh';

  for (const c of allCourses) {
    if (existingSet.has(c.id)) continue;
    const shortSlug = c.slug
      .replace(/[^a-z0-9]/gi, '')
      .toUpperCase()
      .slice(0, 8);
    const roomCode = `ROOM-${shortSlug || 'ACAD'}-${String(c.id).padStart(2, '0')}`;
    await db
      .insert(liveRooms)
      .values({
        courseId: c.id,
        roomCode,
        name: `Salle virtuelle — ${c.title}`,
        description: `Salle privée réservée exclusivement aux apprenants inscrits et enseignants attribués à la formation « ${c.title} ».`,
        provider,
        externalRoomName: `ludo-course-${c.id}-${c.slug.slice(0, 32)}`,
        maxParticipants: 50,
        isPrivate: true,
        isRecordingAllowed: true,
        allowLearnerWhiteboard: false,
        allowLearnerScreenShare: false,
        earlyJoinMinutes: 15,
        status: 'active',
        createdBy: actorId ?? null,
      })
      .onConflictDoNothing();
  }
}

export async function getOrCreateRoomForCourse(
  courseId: number,
  actorId?: number | null
): Promise<typeof liveRooms.$inferSelect | null> {
  const [existing] = await db
    .select()
    .from(liveRooms)
    .where(and(eq(liveRooms.courseId, courseId), eq(liveRooms.status, 'active')))
    .orderBy(asc(liveRooms.id))
    .limit(1);
  if (existing) return existing;

  const [course] = await db
    .select({ id: courses.id, title: courses.title, slug: courses.slug })
    .from(courses)
    .where(eq(courses.id, courseId))
    .limit(1);
  if (!course) return null;

  const [created] = await db
    .insert(liveRooms)
    .values({
      courseId: course.id,
      roomCode: generateLiveCode('ROOM'),
      name: `Salle virtuelle — ${course.title}`,
      description: `Salle privée réservée à la formation « ${course.title} ».`,
      provider: isLiveKitConfigured() ? 'livekit' : 'webrtc_mesh',
      externalRoomName: `ludo-course-${course.id}-${course.slug.slice(0, 32)}`,
      maxParticipants: 50,
      isPrivate: true,
      isRecordingAllowed: true,
      earlyJoinMinutes: 15,
      status: 'active',
      createdBy: actorId ?? null,
    })
    .returning();
  return created ?? null;
}

/**
 * Returns ONLY the courses the given user is legitimately allowed to access.
 * Never leaks other courses' private data.
 */
export async function getAuthorizedCoursesForUser(
  user: LiveActor
): Promise<LiveAuthorizedCourseHint[]> {
  const map = new Map<number, LiveAuthorizedCourseHint>();

  if (user.role === 'admin') {
    const all = await db
      .select({ id: courses.id, title: courses.title, slug: courses.slug })
      .from(courses)
      .orderBy(asc(courses.id));
    for (const c of all) {
      map.set(c.id, { courseId: c.id, title: c.title, slug: c.slug, accessType: 'admin' });
    }
  } else {
    // 1. Active teacher assignments
    const assigned = await db
      .select({
        courseId: courses.id,
        title: courses.title,
        slug: courses.slug,
      })
      .from(teacherAssignments)
      .innerJoin(courses, eq(teacherAssignments.courseId, courses.id))
      .where(and(eq(teacherAssignments.teacherId, user.id), eq(teacherAssignments.isActive, true)));

    for (const row of assigned) {
      map.set(row.courseId, {
        courseId: row.courseId,
        title: row.title,
        slug: row.slug,
        accessType: 'teacher_assignment',
      });
    }

    // 2. Active paid enrollments
    const enrolled = await db
      .select({
        courseId: courses.id,
        title: courses.title,
        slug: courses.slug,
      })
      .from(enrollments)
      .innerJoin(courses, eq(enrollments.courseId, courses.id))
      .where(
        and(
          eq(enrollments.userId, user.id),
          inArray(enrollments.enrollmentStatus, ['active', 'completed']),
          eq(enrollments.paymentStatus, 'paid')
        )
      );

    for (const row of enrolled) {
      if (!map.has(row.courseId)) {
        map.set(row.courseId, {
          courseId: row.courseId,
          title: row.title,
          slug: row.slug,
          accessType: 'enrollment',
        });
      }
    }

    // 3. Valid exceptional invitations
    const now = new Date();
    const invited = await db
      .select({
        courseId: courses.id,
        title: courses.title,
        slug: courses.slug,
      })
      .from(liveInvitations)
      .innerJoin(courses, eq(liveInvitations.courseId, courses.id))
      .where(
        and(
          eq(liveInvitations.isRevoked, false),
          gt(liveInvitations.expiresAt, now),
          or(
            eq(liveInvitations.userId, user.id),
            sql`lower(${liveInvitations.invitedEmail}) = lower(${user.email})`
          )
        )
      );

    for (const row of invited) {
      if (!map.has(row.courseId)) {
        map.set(row.courseId, {
          courseId: row.courseId,
          title: row.title,
          slug: row.slug,
          accessType: 'invitation',
        });
      }
    }
  }

  const courseIds = Array.from(map.keys());
  if (courseIds.length > 0) {
    const upcoming = await db
      .select({
        courseId: liveSessions.courseId,
        sessionCode: liveSessions.sessionCode,
        title: liveSessions.title,
        status: liveSessions.status,
        scheduledStartAt: liveSessions.scheduledStartAt,
      })
      .from(liveSessions)
      .where(
        and(
          inArray(liveSessions.courseId, courseIds),
          inArray(liveSessions.status, ['live', 'scheduled'])
        )
      )
      .orderBy(
        sql`CASE WHEN ${liveSessions.status} = 'live' THEN 0 ELSE 1 END`,
        asc(liveSessions.scheduledStartAt)
      );

    for (const s of upcoming) {
      const hint = map.get(s.courseId);
      if (hint && !hint.nextSessionCode) {
        hint.nextSessionCode = s.sessionCode;
        hint.nextSessionTitle = s.title;
        hint.nextSessionStatus = s.status as LiveSessionStatus;
      }
    }
  }

  return Array.from(map.values());
}

/**
 * Check if a user is a teacher assigned to a specific course (or admin).
 */
export async function isTeacherAssignedToCourse(user: LiveActor, courseId: number): Promise<boolean> {
  if (user.role === 'admin') return true;
  if (user.role !== 'instructor') return false;
  const rows = await db
    .select({ id: teacherAssignments.id })
    .from(teacherAssignments)
    .where(
      and(
        eq(teacherAssignments.teacherId, user.id),
        eq(teacherAssignments.courseId, courseId),
        eq(teacherAssignments.isActive, true)
      )
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * Checks whether a user can access private recordings/documents of a given course.
 * Strictly deterministic server-side rule.
 */
export async function canAccessCourseLiveAssets(user: LiveActor, courseId: number): Promise<boolean> {
  if (user.accountStatus && user.accountStatus !== 'active') return false;
  if (user.role === 'admin') return true;
  if (await isTeacherAssignedToCourse(user, courseId)) return true;

  const [enr] = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(
        eq(enrollments.userId, user.id),
        eq(enrollments.courseId, courseId),
        inArray(enrollments.enrollmentStatus, ['active', 'completed']),
        eq(enrollments.paymentStatus, 'paid')
      )
    )
    .limit(1);
  if (enr) return true;

  const [inv] = await db
    .select({ id: liveInvitations.id })
    .from(liveInvitations)
    .where(
      and(
        eq(liveInvitations.courseId, courseId),
        eq(liveInvitations.isRevoked, false),
        gt(liveInvitations.expiresAt, new Date()),
        or(
          eq(liveInvitations.userId, user.id),
          sql`lower(${liveInvitations.invitedEmail}) = lower(${user.email})`
        )
      )
    )
    .limit(1);
  return Boolean(inv);
}

/**
 * Instant, deterministic LUDO AI CLASS GUARD explanation message.
 * Never slows down room access and never exposes private data of unauthorized courses.
 */
export function buildInstantAiGuardMessage(params: {
  reasonCode: LiveAccessReasonCode;
  userName?: string;
  targetCourseTitle?: string | null;
  authorizedCourses: LiveAuthorizedCourseHint[];
  scheduledStartAt?: Date | null;
  earlyJoinMinutes?: number;
  kickedUntil?: Date | null;
}): string {
  const firstName = (params.userName || '').trim().split(/\s+/)[0];
  const greeting = firstName ? `Bonjour ${firstName} !` : 'Bonjour !';
  const myCoursesList = params.authorizedCourses.map((c) => `« ${c.title} »`).join(', ');

  switch (params.reasonCode) {
    case 'NOT_ENROLLED': {
      const targetPart = params.targetCourseTitle
        ? `Cette salle est réservée aux apprenants de la formation ${params.targetCourseTitle}.`
        : 'Cette salle est réservée aux apprenants inscrits à la formation concernée.';
      const orientPart =
        params.authorizedCourses.length > 0
          ? `Vous pouvez retrouver vos cours de ${myCoursesList} dans votre espace personnel.`
          : 'Aucune inscription active n’est encore rattachée à votre compte. Découvrez nos formations sur LUDO ACADEMY ou contactez notre équipe pour vous inscrire.';
      return `${greeting} ${targetPart}\n\nVotre inscription actuelle ne vous permet pas d'accéder à cette session.\n\n${orientPart}`;
    }
    case 'TEACHER_NOT_ASSIGNED': {
      const orientPart =
        params.authorizedCourses.length > 0
          ? `Vos salles attribuées sont : ${myCoursesList}.`
          : 'Aucune formation ne vous est encore attribuée. Contactez un administrateur LUDO_CONSULTING.';
      return `${greeting} Votre compte enseignant n’est pas attribué à la formation de cette salle.\n\nPar mesure d’isolation pédagogique, chaque formateur n’accède qu’aux salles qui lui sont confiées.\n\n${orientPart}`;
    }
    case 'ENROLLMENT_PAYMENT_PENDING':
      return `${greeting} Votre demande d’inscription est bien enregistrée, mais votre paiement est encore en attente de validation administrative.\n\nDès confirmation de votre paiement dans votre espace client, l’accès à cette visioconférence sera débloqué automatiquement.`;
    case 'ENROLLMENT_INACTIVE':
      return `${greeting} Votre inscription à cette formation est actuellement suspendue, annulée ou expirée.\n\nPour réactiver votre accès aux cours en direct, veuillez contacter notre équipe LUDO_CONSULTING.`;
    case 'ACCOUNT_SUSPENDED':
      return `${greeting} Votre compte est temporairement restreint ou suspendu. L’accès aux salles en direct est bloqué. Contactez le support LUDO_CONSULTING.`;
    case 'USER_TEMP_KICKED': {
      const untilStr = params.kickedUntil
        ? params.kickedUntil.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
        : 'bientôt';
      return `${greeting} Vous avez été temporairement exclu(e) de cette session par l’équipe pédagogique (retour possible vers ${untilStr}). Merci de respecter la charte de bonne conduite de la salle.`;
    }
    case 'NOT_INVITED':
      return `${greeting} Vous êtes bien inscrit(e) à cette formation, mais cette séance en petit groupe est actuellement limitée aux apprenants sélectionnés par l’enseignant. Contactez votre formateur pour y être ajouté(e).`;
    case 'USER_EXPELLED':
    case 'USER_BANNED':
      return `${greeting} L’accès à cette salle vous a été retiré par un modérateur suite à un incident journalisé. Si vous pensez qu’il s’agit d’une erreur, contactez l’administration LUDO_CONSULTING.`;
    case 'TOO_EARLY': {
      const mins = params.earlyJoinMinutes ?? 15;
      const startStr = params.scheduledStartAt
        ? params.scheduledStartAt.toLocaleString('fr-FR', {
            dateStyle: 'medium',
            timeStyle: 'short',
          })
        : '';
      return `${greeting} Vous êtes bien autorisé(e) à suivre ce cours ! La salle ouvrira ${mins} minutes avant le début prévu (${startStr}). Revenez dès la fin du compte à rebours.`;
    }
    case 'SESSION_ENDED':
      return `${greeting} Cette visioconférence est désormais terminée. Si un enregistrement autorisé a été publié, vous pouvez le retrouver dans « Mes cours en direct » sous l’onglet Terminés.`;
    case 'SESSION_CANCELLED':
      return `${greeting} Cette session a été annulée par l’enseignant ou l’administration. Consultez « Mes cours en direct » pour connaître la prochaine date programmée.`;
    case 'ROOM_LOCKED':
      return `${greeting} Cette salle virtuelle est actuellement verrouillée par l’administration ou l’enseignant.`;
    case 'ROOM_FULL':
      return `${greeting} La capacité maximale de cette salle est atteinte pour le moment. Contactez votre formateur ou l’équipe LUDO_CONSULTING.`;
    case 'RATE_LIMITED':
      return `${greeting} Plusieurs tentatives d’accès non autorisées ont été détectées sur votre compte. Par sécurité, l’accès est temporairement ralenti et l’incident a été signalé à l’équipe de supervision.`;
    case 'UNAUTHENTICATED':
      return 'Veuillez vous connecter à votre compte LUDO_CONSULTING-ACADEMY pour vérifier vos inscriptions et accéder à vos cours en direct.';
    default:
      return `${greeting} Cette salle est introuvable ou vous ne disposez pas des droits nécessaires pour y accéder.`;
  }
}

async function resolveSessionRow(idOrCode: string) {
  const trimmed = (idOrCode || '').trim();
  if (!trimmed) return null;
  const numeric = /^\d+$/.test(trimmed) ? Number(trimmed) : null;

  const whereClause = numeric
    ? eq(liveSessions.id, numeric)
    : sql`upper(${liveSessions.sessionCode}) = upper(${trimmed})`;

  const [row] = await db
    .select({
      session: liveSessions,
      room: liveRooms,
      course: {
        id: courses.id,
        title: courses.title,
        slug: courses.slug,
        category: courses.category,
      },
    })
    .from(liveSessions)
    .innerJoin(liveRooms, eq(liveSessions.roomId, liveRooms.id))
    .innerJoin(courses, eq(liveSessions.courseId, courses.id))
    .where(whereClause)
    .limit(1);

  if (row) return row;

  // Also allow resolving by roomCode only to return the active/next session (still checked strictly!)
  const [byRoom] = await db
    .select({
      session: liveSessions,
      room: liveRooms,
      course: {
        id: courses.id,
        title: courses.title,
        slug: courses.slug,
        category: courses.category,
      },
    })
    .from(liveSessions)
    .innerJoin(liveRooms, eq(liveSessions.roomId, liveRooms.id))
    .innerJoin(courses, eq(liveSessions.courseId, courses.id))
    .where(sql`upper(${liveRooms.roomCode}) = upper(${trimmed})`)
    .orderBy(
      sql`CASE WHEN ${liveSessions.status} = 'live' THEN 0 WHEN ${liveSessions.status} = 'scheduled' THEN 1 ELSE 2 END`,
      desc(liveSessions.scheduledStartAt)
    )
    .limit(1);

  return byRoom ?? null;
}

async function logAccessAndDetectAbuse(params: {
  sessionId?: number | null;
  roomId?: number | null;
  courseId?: number | null;
  requestedCode: string;
  user?: LiveActor | null;
  decision: 'granted' | 'denied';
  reasonCode: LiveAccessReasonCode;
  isAdminSupervision?: boolean;
  aiGuidanceShown?: string;
  ipAddress?: string;
  userAgent?: string;
  skipLog?: boolean;
}): Promise<{ recentDeniedCount: number; anomalyFlagged: boolean }> {
  if (params.skipLog) {
    return { recentDeniedCount: 0, anomalyFlagged: false };
  }

  await db
    .insert(liveAccessLogs)
    .values({
      sessionId: params.sessionId ?? null,
      roomId: params.roomId ?? null,
      courseId: params.courseId ?? null,
      requestedCode: params.requestedCode.slice(0, 120),
      userId: params.user?.id ?? null,
      userEmail: params.user?.email ?? 'anonymous',
      roleAtAttempt: params.user?.role ?? 'visitor',
      decision: params.decision,
      reasonCode: params.reasonCode,
      isAdminSupervision: Boolean(params.isAdminSupervision),
      aiGuidanceShown: (params.aiGuidanceShown || '').slice(0, 800),
      ipAddress: (params.ipAddress || '').slice(0, 80),
      userAgent: (params.userAgent || '').slice(0, 240),
    })
    .catch((err) => console.error('liveAccessLogs insert error:', err));

  if (
    params.decision === 'denied' &&
    params.user &&
    ['NOT_ENROLLED', 'TEACHER_NOT_ASSIGNED', 'USER_EXPELLED', 'USER_BANNED', 'TOKEN_SCOPE_MISMATCH', 'SESSION_NOT_FOUND'].includes(
      params.reasonCode
    )
  ) {
    const windowStart = new Date(Date.now() - 10 * 60_000);
    const [countRow] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(liveAccessLogs)
      .where(
        and(
          eq(liveAccessLogs.userId, params.user.id),
          eq(liveAccessLogs.decision, 'denied'),
          gte(liveAccessLogs.createdAt, windowStart)
        )
      );
    const recentDeniedCount = Number(countRow?.cnt || 0);

    // Flag repeated unauthorized attempts as a real security incident for LUDO AI CLASS GUARD
    if (recentDeniedCount === 3 || recentDeniedCount === 6 || recentDeniedCount === 10) {
      const severity = recentDeniedCount >= 6 ? 'high' : 'medium';
      const incidentType =
        params.reasonCode === 'TOKEN_SCOPE_MISMATCH' ? 'url_tampering' : 'repeated_denied_access';

      await db
        .insert(liveIncidents)
        .values({
          sessionId: params.sessionId ?? null,
          courseId: params.courseId ?? null,
          targetUserId: params.user.id,
          targetUserEmail: params.user.email,
          actorUserEmail: 'LUDO AI CLASS GUARD',
          incidentType,
          severity,
          reason: `Tentatives répétées d’accès non autorisé (${recentDeniedCount} en 10 min)`,
          details: `Motif : ${params.reasonCode} — Salle/code demandé : ${params.requestedCode}`,
          metadata: {
            recentDeniedCount,
            reasonCode: params.reasonCode,
            requestedCode: params.requestedCode,
            ipAddress: params.ipAddress || '',
          },
          status: 'open',
        })
        .catch(() => {});

      await notifyAllAdmins({
        title: 'Alerte LUDO AI CLASS GUARD — Accès refusés répétés',
        message: `${params.user.email} a effectué ${recentDeniedCount} tentatives d’accès refusées (${params.reasonCode}) en 10 minutes sur ${params.requestedCode}.`,
        kind: 'system',
      }).catch(() => {});

      return { recentDeniedCount, anomalyFlagged: true };
    }
    return { recentDeniedCount, anomalyFlagged: recentDeniedCount >= 3 };
  }

  return { recentDeniedCount: 0, anomalyFlagged: false };
}

/**
 * Authoritative, deterministic server-side access gate for LUDO LIVE CLASS.
 * Implements all 7 verification steps + Scenario A through G.
 */
export async function evaluateLiveSessionAccess(params: {
  user: LiveActor | null;
  sessionIdOrCode: string;
  ipAddress?: string;
  userAgent?: string;
  checkScheduleWindow?: boolean; // default true for joining room; false for viewing recordings/past summary
  skipLog?: boolean;
}): Promise<EvaluatedLiveAccess> {
  const { user, sessionIdOrCode, ipAddress = '', userAgent = '', skipLog = false } = params;
  const checkScheduleWindow = params.checkScheduleWindow ?? true;

  // Step 1: Identify authenticated account (visitors can NEVER join private rooms)
  if (!user) {
    const aiGuardMessage = buildInstantAiGuardMessage({
      reasonCode: 'UNAUTHENTICATED',
      authorizedCourses: [],
    });
    await logAccessAndDetectAbuse({
      requestedCode: sessionIdOrCode,
      user: null,
      decision: 'denied',
      reasonCode: 'UNAUTHENTICATED',
      aiGuidanceShown: aiGuardMessage,
      ipAddress,
      userAgent,
      skipLog,
    });
    return {
      allowed: false,
      reasonCode: 'UNAUTHENTICATED',
      standardMessage: STANDARD_UNAUTHORIZED_MESSAGE,
      aiGuardMessage,
      authorizedCourses: [],
    };
  }

  // Reload authoritative accountStatus from profiles to avoid stale tokens
  const [freshProfile] = await db
    .select({
      id: profiles.id,
      role: profiles.role,
      accountStatus: profiles.accountStatus,
      fullName: profiles.fullName,
      email: profiles.email,
    })
    .from(profiles)
    .where(eq(profiles.id, user.id))
    .limit(1);

  const effectiveRole = freshProfile?.role || user.role;
  const effectiveStatus = freshProfile?.accountStatus || user.accountStatus || 'active';
  const effectiveUser: LiveActor = {
    ...user,
    role: effectiveRole,
    accountStatus: effectiveStatus,
    fullName: freshProfile?.fullName || user.fullName,
    email: freshProfile?.email || user.email,
  };

  if (effectiveStatus !== 'active') {
    const aiGuardMessage = buildInstantAiGuardMessage({
      reasonCode: 'ACCOUNT_SUSPENDED',
      userName: effectiveUser.fullName,
      authorizedCourses: [],
    });
    await logAccessAndDetectAbuse({
      requestedCode: sessionIdOrCode,
      user: effectiveUser,
      decision: 'denied',
      reasonCode: 'ACCOUNT_SUSPENDED',
      aiGuidanceShown: aiGuardMessage,
      ipAddress,
      userAgent,
      skipLog,
    });
    return {
      allowed: false,
      reasonCode: 'ACCOUNT_SUSPENDED',
      standardMessage: STANDARD_UNAUTHORIZED_MESSAGE,
      aiGuardMessage,
      authorizedCourses: [],
    };
  }

  // Abuse rate-limit check (non-admin): ≥ 10 denied attempts in last 10 minutes
  if (effectiveRole !== 'admin' && !skipLog) {
    const windowStart = new Date(Date.now() - 10 * 60_000);
    const [denials] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(liveAccessLogs)
      .where(
        and(
          eq(liveAccessLogs.userId, effectiveUser.id),
          eq(liveAccessLogs.decision, 'denied'),
          inArray(liveAccessLogs.reasonCode, [
            'NOT_ENROLLED',
            'TEACHER_NOT_ASSIGNED',
            'TOKEN_SCOPE_MISMATCH',
            'SESSION_NOT_FOUND',
          ]),
          gte(liveAccessLogs.createdAt, windowStart)
        )
      );
    if (Number(denials?.cnt || 0) >= 12) {
      const authorizedCourses = await getAuthorizedCoursesForUser(effectiveUser);
      const aiGuardMessage = buildInstantAiGuardMessage({
        reasonCode: 'RATE_LIMITED',
        userName: effectiveUser.fullName,
        authorizedCourses,
      });
      return {
        allowed: false,
        reasonCode: 'RATE_LIMITED',
        standardMessage: STANDARD_UNAUTHORIZED_MESSAGE,
        aiGuardMessage,
        retryAfterSeconds: 300,
        authorizedCourses,
        anomalyFlagged: true,
      };
    }
  }

  // Step 2 & 3: Locate session, room, and associated course
  const resolved = await resolveSessionRow(sessionIdOrCode);
  if (!resolved) {
    const authorizedCourses = await getAuthorizedCoursesForUser(effectiveUser);
    const aiGuardMessage = buildInstantAiGuardMessage({
      reasonCode: 'SESSION_NOT_FOUND',
      userName: effectiveUser.fullName,
      authorizedCourses,
    });
    const abuse = await logAccessAndDetectAbuse({
      requestedCode: sessionIdOrCode,
      user: effectiveUser,
      decision: 'denied',
      reasonCode: 'SESSION_NOT_FOUND',
      aiGuidanceShown: aiGuardMessage,
      ipAddress,
      userAgent,
      skipLog,
    });
    return {
      allowed: false,
      reasonCode: 'SESSION_NOT_FOUND',
      standardMessage: STANDARD_UNAUTHORIZED_MESSAGE,
      aiGuardMessage,
      authorizedCourses,
      anomalyFlagged: abuse.anomalyFlagged,
    };
  }

  const { session, room, course } = resolved;

  // Fetch existing participant state (for kicks/bans/reconnection)
  const [existingParticipant] = await db
    .select()
    .from(liveParticipants)
    .where(and(eq(liveParticipants.sessionId, session.id), eq(liveParticipants.userId, effectiveUser.id)))
    .limit(1);

  // Step 4: Determine entitlement (role, assignment, active paid enrollment, or valid invitation)
  let grantReason: EvaluatedLiveAccessGrant['reasonCode'] | null = null;
  let roomRole: LiveRoomRole = 'student';
  let denyReason: LiveAccessReasonCode | null = null;
  let isAdminSupervision = false;

  if (effectiveRole === 'admin') {
    grantReason = 'GRANTED_ADMIN_SUPERVISION';
    roomRole = 'admin';
    isAdminSupervision = true;
  } else {
    // Check active exceptional invitation first as fallback candidate
    const now = new Date();
    const [invitation] = await db
      .select()
      .from(liveInvitations)
      .where(
        and(
          eq(liveInvitations.courseId, course.id),
          eq(liveInvitations.isRevoked, false),
          gt(liveInvitations.expiresAt, now),
          or(isNull(liveInvitations.sessionId), eq(liveInvitations.sessionId, session.id)),
          or(
            eq(liveInvitations.userId, effectiveUser.id),
            sql`lower(${liveInvitations.invitedEmail}) = lower(${effectiveUser.email})`
          )
        )
      )
      .orderBy(desc(liveInvitations.expiresAt))
      .limit(1);

    if (effectiveRole === 'instructor') {
      const assigned =
        session.teacherId === effectiveUser.id ||
        (await isTeacherAssignedToCourse(effectiveUser, course.id));
      if (assigned) {
        grantReason = 'GRANTED_ASSIGNED_TEACHER';
        roomRole = 'teacher';
      } else if (invitation) {
        grantReason = 'GRANTED_INVITATION';
        roomRole = invitation.roleGranted === 'instructor' ? 'teacher' : 'guest';
      } else {
        denyReason = 'TEACHER_NOT_ASSIGNED';
      }
    } else {
      // Student or Customer — verify enrollment status & payment status
      const userEnrollments = await db
        .select()
        .from(enrollments)
        .where(and(eq(enrollments.userId, effectiveUser.id), eq(enrollments.courseId, course.id)))
        .orderBy(desc(enrollments.updatedAt));

      const activePaid = userEnrollments.find(
        (e) =>
          (e.enrollmentStatus === 'active' || e.enrollmentStatus === 'completed') &&
          e.paymentStatus === 'paid'
      );

      if (activePaid) {
        const invitedSubset = Array.isArray(session.invitedUserIds) ? session.invitedUserIds : null;
        const restrictedAndNotInvited =
          invitedSubset !== null &&
          invitedSubset.length > 0 &&
          !invitedSubset.includes(effectiveUser.id) &&
          !invitation;

        if (restrictedAndNotInvited) {
          denyReason = 'NOT_INVITED';
        } else {
          grantReason = 'GRANTED_ENROLLED_STUDENT';
          roomRole = 'student';
        }
      } else if (invitation) {
        grantReason = 'GRANTED_INVITATION';
        roomRole =
          invitation.roleGranted === 'instructor'
            ? 'teacher'
            : invitation.roleGranted === 'student'
              ? 'student'
              : 'guest';
      } else if (
        userEnrollments.some(
          (e) =>
            e.enrollmentStatus === 'pending' &&
            (e.paymentStatus === 'pending' || e.paymentStatus === 'processing')
        )
      ) {
        denyReason = 'ENROLLMENT_PAYMENT_PENDING';
      } else if (userEnrollments.length > 0) {
        denyReason = 'ENROLLMENT_INACTIVE';
      } else {
        denyReason = 'NOT_ENROLLED';
      }
    }
  }

  // If NOT entitled to the course, refuse IMMEDIATELY without leaking private session details!
  if (denyReason || !grantReason) {
    const finalReason: LiveAccessReasonCode = denyReason || 'NOT_ENROLLED';
    const authorizedCourses = await getAuthorizedCoursesForUser(effectiveUser);
    const aiGuardMessage = buildInstantAiGuardMessage({
      reasonCode: finalReason,
      userName: effectiveUser.fullName,
      targetCourseTitle: course.title, // Public catalog name only (never private description/docs/participants)
      authorizedCourses,
    });
    const abuse = await logAccessAndDetectAbuse({
      sessionId: session.id,
      roomId: room.id,
      courseId: course.id,
      requestedCode: sessionIdOrCode,
      user: effectiveUser,
      decision: 'denied',
      reasonCode: finalReason,
      aiGuidanceShown: aiGuardMessage,
      ipAddress,
      userAgent,
      skipLog,
    });
    if (!skipLog) {
      await createUserNotification({
        userId: effectiveUser.id,
        title: 'Accès refusé à une salle en direct',
        message: `Tentative d’accès refusée pour « ${course.title} ». Retrouvez vos formations autorisées dans Mes cours en direct.`,
        kind: 'system',
      }).catch(() => {});
    }
    return {
      allowed: false,
      reasonCode: finalReason,
      standardMessage:
        finalReason === 'NOT_INVITED'
          ? "Accès refusé : cette séance est limitée aux apprenants sélectionnés par l'enseignant."
          : STANDARD_UNAUTHORIZED_MESSAGE,
      aiGuardMessage,
      courseTitlePublic: course.title,
      authorizedCourses,
      anomalyFlagged: abuse.anomalyFlagged,
    };
  }

  const isModerator = roomRole === 'admin' || roomRole === 'teacher';

  // Step 5: Check active moderation exclusions (non-admin)
  if (!isModerator && existingParticipant) {
    const now = new Date();
    if (existingParticipant.isBanned) {
      const authorizedCourses = await getAuthorizedCoursesForUser(effectiveUser);
      const aiGuardMessage = buildInstantAiGuardMessage({
        reasonCode: 'USER_BANNED',
        userName: effectiveUser.fullName,
        authorizedCourses,
      });
      await logAccessAndDetectAbuse({
        sessionId: session.id,
        roomId: room.id,
        courseId: course.id,
        requestedCode: sessionIdOrCode,
        user: effectiveUser,
        decision: 'denied',
        reasonCode: 'USER_BANNED',
        aiGuidanceShown: aiGuardMessage,
        ipAddress,
        userAgent,
        skipLog,
      });
      return {
        allowed: false,
        reasonCode: 'USER_BANNED',
        standardMessage: STANDARD_UNAUTHORIZED_MESSAGE,
        aiGuardMessage,
        authorizedCourses,
      };
    }
    if (existingParticipant.kickedUntil && existingParticipant.kickedUntil > now) {
      const authorizedCourses = await getAuthorizedCoursesForUser(effectiveUser);
      const aiGuardMessage = buildInstantAiGuardMessage({
        reasonCode: 'USER_TEMP_KICKED',
        userName: effectiveUser.fullName,
        kickedUntil: existingParticipant.kickedUntil,
        authorizedCourses,
      });
      await logAccessAndDetectAbuse({
        sessionId: session.id,
        roomId: room.id,
        courseId: course.id,
        requestedCode: sessionIdOrCode,
        user: effectiveUser,
        decision: 'denied',
        reasonCode: 'USER_TEMP_KICKED',
        aiGuidanceShown: aiGuardMessage,
        ipAddress,
        userAgent,
        skipLog,
      });
      return {
        allowed: false,
        reasonCode: 'USER_TEMP_KICKED',
        standardMessage: STANDARD_UNAUTHORIZED_MESSAGE,
        aiGuardMessage,
        kickedUntil: existingParticipant.kickedUntil.toISOString(),
        authorizedCourses,
      };
    }
    if (existingParticipant.isKicked && !existingParticipant.kickedUntil) {
      const authorizedCourses = await getAuthorizedCoursesForUser(effectiveUser);
      const aiGuardMessage = buildInstantAiGuardMessage({
        reasonCode: 'USER_EXPELLED',
        userName: effectiveUser.fullName,
        authorizedCourses,
      });
      await logAccessAndDetectAbuse({
        sessionId: session.id,
        roomId: room.id,
        courseId: course.id,
        requestedCode: sessionIdOrCode,
        user: effectiveUser,
        decision: 'denied',
        reasonCode: 'USER_EXPELLED',
        aiGuidanceShown: aiGuardMessage,
        ipAddress,
        userAgent,
        skipLog,
      });
      return {
        allowed: false,
        reasonCode: 'USER_EXPELLED',
        standardMessage: STANDARD_UNAUTHORIZED_MESSAGE,
        aiGuardMessage,
        authorizedCourses,
      };
    }
  }

  // Step 6: Check room lock, schedule window & capacity (when actively joining)
  if (checkScheduleWindow) {
    if (room.status === 'locked' && !isModerator) {
      const authorizedCourses = await getAuthorizedCoursesForUser(effectiveUser);
      const aiGuardMessage = buildInstantAiGuardMessage({
        reasonCode: 'ROOM_LOCKED',
        userName: effectiveUser.fullName,
        authorizedCourses,
      });
      return {
        allowed: false,
        reasonCode: 'ROOM_LOCKED',
        standardMessage: 'Cette salle virtuelle est temporairement verrouillée par l’équipe pédagogique.',
        aiGuardMessage,
        authorizedCourses,
      };
    }

    if (session.status === 'cancelled' && !isModerator) {
      const authorizedCourses = await getAuthorizedCoursesForUser(effectiveUser);
      const aiGuardMessage = buildInstantAiGuardMessage({
        reasonCode: 'SESSION_CANCELLED',
        userName: effectiveUser.fullName,
        authorizedCourses,
      });
      return {
        allowed: false,
        reasonCode: 'SESSION_CANCELLED',
        standardMessage: 'Cette session de visioconférence a été annulée.',
        aiGuardMessage,
        authorizedCourses,
      };
    }

    if (session.status === 'ended' && !isModerator) {
      const authorizedCourses = await getAuthorizedCoursesForUser(effectiveUser);
      const aiGuardMessage = buildInstantAiGuardMessage({
        reasonCode: 'SESSION_ENDED',
        userName: effectiveUser.fullName,
        authorizedCourses,
      });
      return {
        allowed: false,
        reasonCode: 'SESSION_ENDED',
        standardMessage: 'Cette session de visioconférence est terminée.',
        aiGuardMessage,
        authorizedCourses,
      };
    }

    if (session.status === 'scheduled' && !isModerator) {
      const earlyMs = Math.max(0, session.earlyJoinMinutes ?? room.earlyJoinMinutes ?? 15) * 60_000;
      const openAt = new Date(session.scheduledStartAt.getTime() - earlyMs);
      if (Date.now() < openAt.getTime()) {
        const authorizedCourses = await getAuthorizedCoursesForUser(effectiveUser);
        const aiGuardMessage = buildInstantAiGuardMessage({
          reasonCode: 'TOO_EARLY',
          userName: effectiveUser.fullName,
          scheduledStartAt: session.scheduledStartAt,
          earlyJoinMinutes: session.earlyJoinMinutes ?? 15,
          authorizedCourses,
        });
        return {
          allowed: false,
          reasonCode: 'TOO_EARLY',
          standardMessage: `La salle ouvrira ${session.earlyJoinMinutes ?? 15} minutes avant le début du cours.`,
          aiGuardMessage,
          scheduledStartAt: session.scheduledStartAt.toISOString(),
          earlyJoinMinutes: session.earlyJoinMinutes ?? 15,
          authorizedCourses,
        };
      }
    }

    // Room capacity check (skip if user is already connected/reconnecting or moderator)
    if (!isModerator && existingParticipant?.connectionStatus !== 'connected') {
      const [activeRow] = await db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(liveParticipants)
        .where(
          and(
            eq(liveParticipants.sessionId, session.id),
            eq(liveParticipants.connectionStatus, 'connected')
          )
        );
      const activeCount = Number(activeRow?.cnt || 0);
      const maxCap = Math.min(session.maxParticipants || 50, room.maxParticipants || 50);
      if (activeCount >= maxCap) {
        const authorizedCourses = await getAuthorizedCoursesForUser(effectiveUser);
        const aiGuardMessage = buildInstantAiGuardMessage({
          reasonCode: 'ROOM_FULL',
          userName: effectiveUser.fullName,
          authorizedCourses,
        });
        return {
          allowed: false,
          reasonCode: 'ROOM_FULL',
          standardMessage: 'Cette salle a atteint sa capacité maximale de participants.',
          aiGuardMessage,
          authorizedCourses,
        };
      }
    }
  }

  // Step 7: Grant access & record audit log (especially admin supervision — Scenario F!)
  await logAccessAndDetectAbuse({
    sessionId: session.id,
    roomId: room.id,
    courseId: course.id,
    requestedCode: sessionIdOrCode,
    user: effectiveUser,
    decision: 'granted',
    reasonCode: grantReason,
    isAdminSupervision,
    ipAddress,
    userAgent,
    skipLog,
  });

  return {
    allowed: true,
    reasonCode: grantReason,
    roomRole,
    isModerator,
    isAdminSupervision,
    session,
    room,
    course,
    existingParticipant: existingParticipant ?? null,
  };
}

/**
 * Computes non-logging quick UI eligibility hint for a session card.
 */
export function computeSessionJoinState(params: {
  session: {
    status: string;
    scheduledStartAt: Date;
    earlyJoinMinutes: number;
  };
  roomRole: LiveRoomRole;
  roomLocked?: boolean;
  isExcluded?: boolean;
}): { canJoinNow: boolean; reason: LiveAccessReasonCode | null; label: string | null } {
  const isMod = params.roomRole === 'admin' || params.roomRole === 'teacher';
  if (params.isExcluded && !isMod) {
    return { canJoinNow: false, reason: 'USER_EXPELLED', label: 'Accès restreint' };
  }
  if (params.roomLocked && !isMod) {
    return { canJoinNow: false, reason: 'ROOM_LOCKED', label: 'Salle verrouillée' };
  }
  if (params.session.status === 'cancelled') {
    return { canJoinNow: false, reason: 'SESSION_CANCELLED', label: 'Session annulée' };
  }
  if (params.session.status === 'ended') {
    return isMod
      ? { canJoinNow: true, reason: null, label: null }
      : { canJoinNow: false, reason: 'SESSION_ENDED', label: 'Cours terminé' };
  }
  if (params.session.status === 'live') {
    return { canJoinNow: true, reason: null, label: null };
  }
  // scheduled
  if (isMod) {
    return { canJoinNow: true, reason: null, label: null };
  }
  const earlyMs = Math.max(0, params.session.earlyJoinMinutes || 15) * 60_000;
  if (Date.now() >= params.session.scheduledStartAt.getTime() - earlyMs) {
    return { canJoinNow: true, reason: null, label: null };
  }
  return {
    canJoinNow: false,
    reason: 'TOO_EARLY',
    label: `Ouvre ${params.session.earlyJoinMinutes || 15} min avant`,
  };
}

/**
 * Notify ONLY authorized recipients of a course (active paid learners + assigned teachers + active invitees).
 */
export async function notifyCourseLiveRecipients(params: {
  courseId: number;
  sessionId?: number | null;
  title: string;
  message: string;
  excludeUserId?: number;
  onlyUserIds?: number[] | null;
  actionUrl?: string;
  actionLabel?: string;
}): Promise<number[]> {
  const recipientIds = new Set<number>();

  const enrolled = await db
    .select({ userId: enrollments.userId })
    .from(enrollments)
    .where(
      and(
        eq(enrollments.courseId, params.courseId),
        inArray(enrollments.enrollmentStatus, ['active', 'completed']),
        eq(enrollments.paymentStatus, 'paid')
      )
    );

  const validEnrolledSet = new Set(enrolled.map((r) => r.userId));

  if (Array.isArray(params.onlyUserIds)) {
    // Strictly intersect with REAL validated paid enrollments so non-enrolled users NEVER receive an invitation!
    for (const uid of params.onlyUserIds) {
      if (validEnrolledSet.has(uid)) {
        recipientIds.add(uid);
      }
    }
  } else {
    for (const uid of validEnrolledSet) recipientIds.add(uid);
  }

  const teachers = await db
    .select({ teacherId: teacherAssignments.teacherId })
    .from(teacherAssignments)
    .where(and(eq(teacherAssignments.courseId, params.courseId), eq(teacherAssignments.isActive, true)));
  for (const t of teachers) recipientIds.add(t.teacherId);

  if (!Array.isArray(params.onlyUserIds)) {
    const invitees = await db
      .select({ userId: liveInvitations.userId })
      .from(liveInvitations)
      .where(
        and(
          eq(liveInvitations.courseId, params.courseId),
          eq(liveInvitations.isRevoked, false),
          gt(liveInvitations.expiresAt, new Date()),
          params.sessionId
            ? or(isNull(liveInvitations.sessionId), eq(liveInvitations.sessionId, params.sessionId))
            : sql`true`
        )
      );
    for (const inv of invitees) {
      if (inv.userId) recipientIds.add(inv.userId);
    }
  }

  if (params.excludeUserId) {
    recipientIds.delete(params.excludeUserId);
  }

  const ids = Array.from(recipientIds);
  await Promise.all(
    ids.map((uid) =>
      createUserNotification({
        userId: uid,
        title: params.title,
        message: params.message,
        kind: 'enrollment',
        actionUrl: params.actionUrl,
        actionLabel: params.actionLabel,
      }).catch(() => {})
    )
  );
  return ids;
}

/**
 * LUDO AI CLASS GUARD — Conversational assistant (server-side Gemini via callAiGateway).
 * Strictly advisory: explains rules, technical troubleshooting, access denials, and moderation best practices.
 * NEVER grants or alters permissions.
 */
export async function askLudoAiClassGuard(params: {
  user: LiveActor;
  question: string;
  sessionContext?: {
    title: string;
    courseTitle: string;
    roomRole: LiveRoomRole;
    status: string;
    isRecording: boolean;
    connectedCount: number;
  } | null;
  authorizedCourses: LiveAuthorizedCourseHint[];
}): Promise<{ answer: string; modelUsed: string; poweredByAi: boolean }> {
  const coursesSummary =
    params.authorizedCourses.length > 0
      ? params.authorizedCourses.map((c) => `- ${c.title} (${c.accessType})`).join('\n')
      : 'Aucune formation active rattachée à ce compte.';

  const systemInstruction = `Tu es LUDO AI CLASS GUARD, l'assistant intelligent de sécurité, de règles de salle et de support technique de LUDO LIVE CLASS (Ludo_Consulting-Academy).
RÈGLES STRICTES :
1. Tu ne décides JAMAIS d'autoriser ou de débloquer un accès. Seules les règles déterministes serveur contrôlent les permissions. Ne prétends jamais avoir accordé un accès.
2. Réponds en français clair, chaleureux, concis et professionnel (maximum 6 phrases ou une courte liste pratique).
3. Ne divulgue aucune information privée sur d'autres formations ou d'autres utilisateurs.
4. Tu peux aider sur :
   - Les problèmes audio/micro/caméra/partage d'écran WebRTC (permissions navigateur, casque, bande passante, reconnexion).
   - Les règles de bonne conduite en salle virtuelle (micro coupé hors prise de parole, lever la main, respect, consentement d'enregistrement).
   - L'explication d'un refus d'accès et l'orientation vers les formations autorisées de l'utilisateur.
   - Des conseils de modération pour les enseignants et administrateurs (couper un micro, répondre aux Q&R, lancer un sondage, exclure avec motif journalisé).
   - Le support humain LUDO_CONSULTING : ludo.consulting3@gmail.com / +241 06 65 42 35.

Contexte de l'utilisateur connecté :
- Nom : ${params.user.fullName || params.user.email}
- Rôle plateforme : ${params.user.role}
- Formations autorisées pour cet utilisateur :
${coursesSummary}
${
  params.sessionContext
    ? `Contexte salle actuelle :
- Cours : ${params.sessionContext.title} (${params.sessionContext.courseTitle})
- Rôle en salle : ${params.sessionContext.roomRole}
- Statut : ${params.sessionContext.status}
- Enregistrement actif : ${params.sessionContext.isRecording ? 'Oui' : 'Non'}
- Participants connectés : ${params.sessionContext.connectedCount}`
    : 'Utilisateur hors salle.'
}`;

  const result = await callAiGateway({
    provider: 'gemini',
    model: 'gemini-4-hydrogen',
    thinkingLevel: 'LOW',
    systemInstruction,
    contents: params.question.slice(0, 1200),
    operationType: 'guardian',
  });

  return {
    answer: result.text.trim(),
    modelUsed: result.model,
    poweredByAi: true,
  };
}
