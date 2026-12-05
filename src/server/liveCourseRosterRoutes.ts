import type { Express, Request, Response } from 'express';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  courses,
  enrollments,
  lessons,
  liveAccessLogs,
  liveAttendance,
  liveParticipants,
  liveRooms,
  liveSessions,
  profiles,
  teacherAssignments,
} from '../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import {
  ensureCourseLiveRooms,
  isTeacherAssignedToCourse,
  type LiveActor,
} from '../lib/liveClass/accessGuard.ts';
import { liveHub } from '../lib/liveClass/hub.ts';
import type {
  LiveCourseLearnerItem,
  LiveCourseRosterResponse,
  LiveLearnerProfileDetail,
  LiveManageCourseOption,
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

function normalizeSearch(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function toActor(req: AuthRequest): LiveActor {
  return {
    id: req.profile!.id,
    uid: req.profile!.uid,
    email: req.profile!.email,
    fullName: req.profile!.fullName,
    role: req.profile!.role,
  };
}

/**
 * Builds authoritative LiveManageCourseOption entries for the given course IDs
 * using strictly real DB records (only active/completed + paid enrollments count as valid).
 */
async function buildManageCourseOptions(
  targetCourseIds: number[] | null
): Promise<LiveManageCourseOption[]> {
  const courseRows =
    targetCourseIds === null
      ? await db.select().from(courses).orderBy(asc(courses.title))
      : targetCourseIds.length === 0
        ? []
        : await db
            .select()
            .from(courses)
            .where(inArray(courses.id, targetCourseIds))
            .orderBy(asc(courses.title));

  if (courseRows.length === 0) return [];
  const ids = courseRows.map((c) => c.id);

  const [roomRows, assignmentRows, enrollmentRows, sessionRows] = await Promise.all([
    db.select().from(liveRooms).where(inArray(liveRooms.courseId, ids)),
    db
      .select({
        courseId: teacherAssignments.courseId,
        roleLabel: teacherAssignments.roleLabel,
        teacherId: profiles.id,
        fullName: profiles.fullName,
        email: profiles.email,
      })
      .from(teacherAssignments)
      .innerJoin(profiles, eq(teacherAssignments.teacherId, profiles.id))
      .where(and(inArray(teacherAssignments.courseId, ids), eq(teacherAssignments.isActive, true)))
      .orderBy(asc(profiles.fullName)),
    db
      .select({
        courseId: enrollments.courseId,
        userId: enrollments.userId,
        enrollmentStatus: enrollments.enrollmentStatus,
        paymentStatus: enrollments.paymentStatus,
      })
      .from(enrollments)
      .where(inArray(enrollments.courseId, ids)),
    db
      .select()
      .from(liveSessions)
      .where(
        and(inArray(liveSessions.courseId, ids), inArray(liveSessions.status, ['live', 'scheduled']))
      )
      .orderBy(desc(liveSessions.actualStartedAt), asc(liveSessions.scheduledStartAt)),
  ]);

  const liveSessionIds = sessionRows.filter((s) => s.status === 'live').map((s) => s.id);
  const connectedPartRows = liveSessionIds.length
    ? await db
        .select({
          sessionId: liveParticipants.sessionId,
          userId: liveParticipants.userId,
        })
        .from(liveParticipants)
        .where(
          and(
            inArray(liveParticipants.sessionId, liveSessionIds),
            eq(liveParticipants.connectionStatus, 'connected')
          )
        )
    : [];

  const connectedBySession = new Map<number, Set<number>>();
  for (const row of connectedPartRows) {
    const set = connectedBySession.get(row.sessionId) || new Set<number>();
    set.add(row.userId);
    connectedBySession.set(row.sessionId, set);
  }
  for (const sid of liveSessionIds) {
    const set = connectedBySession.get(sid) || new Set<number>();
    for (const uid of liveHub.getActivePeerIds(sid)) set.add(uid);
    connectedBySession.set(sid, set);
  }

  const roomByCourse = new Map<number, typeof liveRooms.$inferSelect>();
  for (const r of roomRows) {
    if (!roomByCourse.has(r.courseId) || r.status === 'active') {
      roomByCourse.set(r.courseId, r);
    }
  }

  const teachersByCourse = new Map<
    number,
    Array<{ id: number; fullName: string; email: string; roleLabel: string }>
  >();
  for (const a of assignmentRows) {
    const list = teachersByCourse.get(a.courseId) || [];
    list.push({
      id: a.teacherId,
      fullName: a.fullName || a.email.split('@')[0],
      email: a.email,
      roleLabel: a.roleLabel,
    });
    teachersByCourse.set(a.courseId, list);
  }

  // Deduplicate enrollments per (courseId, userId) so a learner with historical rows isn't double-counted
  const enrStatsByCourse = new Map<
    number,
    { activeUsers: Set<number>; completedUsers: Set<number>; unconfirmedUsers: Set<number> }
  >();
  for (const e of enrollmentRows) {
    const st = enrStatsByCourse.get(e.courseId) || {
      activeUsers: new Set<number>(),
      completedUsers: new Set<number>(),
      unconfirmedUsers: new Set<number>(),
    };
    if (e.paymentStatus === 'paid' && e.enrollmentStatus === 'active') {
      st.activeUsers.add(e.userId);
      st.completedUsers.delete(e.userId);
      st.unconfirmedUsers.delete(e.userId);
    } else if (e.paymentStatus === 'paid' && e.enrollmentStatus === 'completed') {
      if (!st.activeUsers.has(e.userId)) st.completedUsers.add(e.userId);
      st.unconfirmedUsers.delete(e.userId);
    } else if (!st.activeUsers.has(e.userId) && !st.completedUsers.has(e.userId)) {
      if (e.enrollmentStatus === 'pending' || e.paymentStatus === 'pending' || e.paymentStatus === 'processing') {
        st.unconfirmedUsers.add(e.userId);
      }
    }
    enrStatsByCourse.set(e.courseId, st);
  }

  return courseRows.map((c) => {
    const room = roomByCourse.get(c.id);
    const st = enrStatsByCourse.get(c.id);
    const activeCount = st?.activeUsers.size || 0;
    const completedCount = st?.completedUsers.size || 0;
    const excludedCount = st?.unconfirmedUsers.size || 0;

    const courseLiveSessions = sessionRows.filter((s) => s.courseId === c.id && s.status === 'live');
    const scheduledCount = sessionRows.filter(
      (s) => s.courseId === c.id && s.status === 'scheduled'
    ).length;

    const primaryLive = courseLiveSessions[0] || null;
    const connectedUnion = new Set<number>();
    for (const ls of courseLiveSessions) {
      const peers = connectedBySession.get(ls.id);
      if (peers) for (const uid of peers) connectedUnion.add(uid);
    }

    return {
      id: c.id,
      title: c.title,
      slug: c.slug,
      category: c.category || 'Formation',
      level: c.level || 'Tous niveaux',
      duration: c.duration || '',
      status: c.status,
      description: c.description || '',
      coverImage: c.coverImage || '',
      roomId: room?.id ?? null,
      roomCode: room?.roomCode ?? null,
      roomStatus: room?.status ?? 'active',
      teachers: teachersByCourse.get(c.id) || [],
      enrolledCount: activeCount + completedCount,
      activeEnrolledCount: activeCount,
      completedEnrolledCount: completedCount,
      excludedUnconfirmedCount: excludedCount,
      connectedNowCount: connectedUnion.size,
      scheduledSessionsCount: scheduledCount,
      activeLiveSession: primaryLive
        ? {
            id: primaryLive.id,
            sessionCode: primaryLive.sessionCode,
            title: primaryLive.title,
            connectedCount: connectedBySession.get(primaryLive.id)?.size || 0,
            startedAt: primaryLive.actualStartedAt ? primaryLive.actualStartedAt.toISOString() : null,
          }
        : null,
    };
  });
}

/**
 * Registers strict teacher/admin routes for:
 * - Searching authorized courses progressively by name, category, domain, or level
 * - Listing REAL validated (paid + active/completed) enrolled learners for a selected course
 * - Inspecting an enrolled learner's profile & live attendance history on that course
 */
export function registerLiveCourseRosterRoutes(app: Express): void {
  const teacherOrAdmin = [requireAuth, requireRole(['instructor', 'admin'])];

  // 1. Interactive Course Search (strictly scoped: admin=all, instructor=assigned ONLY)
  app.get('/api/live/manage/courses', ...teacherOrAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const actor = toActor(req);
      await ensureCourseLiveRooms(actor.id);

      let allowedCourseIds: number[] | null = null;
      if (actor.role !== 'admin') {
        const assigned = await db
          .select({ courseId: teacherAssignments.courseId })
          .from(teacherAssignments)
          .where(and(eq(teacherAssignments.teacherId, actor.id), eq(teacherAssignments.isActive, true)));
        allowedCourseIds = assigned.map((a) => a.courseId);
      }

      const allAuthorized = await buildManageCourseOptions(allowedCourseIds);
      const categories = Array.from(new Set(allAuthorized.map((c) => c.category).filter(Boolean))).sort(
        (a, b) => a.localeCompare(b, 'fr')
      );

      const q = normalizeSearch(typeof req.query.q === 'string' ? req.query.q : '');
      const categoryFilter = normalizeSearch(
        typeof req.query.category === 'string' ? req.query.category : ''
      );

      const filtered = allAuthorized.filter((c) => {
        if (categoryFilter && categoryFilter !== 'all') {
          if (normalizeSearch(c.category) !== categoryFilter) return false;
        }
        if (!q) return true;
        const haystack = normalizeSearch(
          `${c.title} ${c.category} ${c.level} ${c.slug} ${c.description} ${c.teachers.map((t) => t.fullName).join(' ')}`
        );
        return q.split(/\s+/).every((token) => haystack.includes(token));
      });

      return res.json({
        courses: filtered,
        totalAuthorized: allAuthorized.length,
        categories,
        scope: actor.role === 'admin' ? 'admin_all' : 'teacher_assigned',
      });
    } catch (error) {
      console.error('GET /api/live/manage/courses error:', error);
      return res.status(500).json({ error: 'Impossible de rechercher les formations.' });
    }
  });

  // 2. Enrolled Learners Roster for a Selected Course (ONLY validated paid active/completed enrollments)
  app.get(
    '/api/live/manage/courses/:courseId/learners',
    ...teacherOrAdmin,
    async (req: AuthRequest, res: Response) => {
      const courseId = parsePositiveInt(getParam(req, 'courseId'));
      if (!courseId) return res.status(400).json({ error: 'Formation invalide.' });

      const actor = toActor(req);
      try {
        const canManage = await isTeacherAssignedToCourse(actor, courseId);
        if (!canManage) {
          await db
            .insert(liveAccessLogs)
            .values({
              courseId,
              requestedCode: `ROSTER-COURSE-${courseId}`,
              userId: actor.id,
              userEmail: actor.email,
              roleAtAttempt: actor.role,
              decision: 'denied',
              reasonCode: 'TEACHER_NOT_ASSIGNED',
              ipAddress: getClientIp(req),
              userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
            })
            .catch(() => {});
          return res.status(403).json({
            error:
              "Accès refusé : vous n'êtes pas autorisé à consulter les apprenants d'une formation qui ne vous est pas attribuée.",
          });
        }

        await ensureCourseLiveRooms(actor.id);
        const [courseOpt] = await buildManageCourseOptions([courseId]);
        if (!courseOpt) return res.status(404).json({ error: 'Formation introuvable.' });

        // Query ALL validated paid active/completed enrollments joined with profiles
        const validRows = await db
          .select({
            enrollmentId: enrollments.id,
            enrollmentNumber: enrollments.enrollmentNumber,
            enrollmentStatus: enrollments.enrollmentStatus,
            paymentStatus: enrollments.paymentStatus,
            progress: enrollments.progress,
            enrolledAt: enrollments.createdAt,
            updatedAt: enrollments.updatedAt,
            userId: profiles.id,
            fullName: profiles.fullName,
            email: profiles.email,
            phone: profiles.phone,
            avatarUrl: profiles.avatarUrl,
            accountStatus: profiles.accountStatus,
            lastLoginAt: profiles.lastLoginAt,
          })
          .from(enrollments)
          .innerJoin(profiles, eq(enrollments.userId, profiles.id))
          .where(
            and(
              eq(enrollments.courseId, courseId),
              eq(enrollments.paymentStatus, 'paid'),
              inArray(enrollments.enrollmentStatus, ['active', 'completed'])
            )
          )
          .orderBy(desc(enrollments.createdAt));

        // Deduplicate by userId (prefer active over completed if both exist)
        const dedupedMap = new Map<number, (typeof validRows)[number]>();
        for (const r of validRows) {
          const prev = dedupedMap.get(r.userId);
          if (!prev || (prev.enrollmentStatus !== 'active' && r.enrollmentStatus === 'active')) {
            dedupedMap.set(r.userId, r);
          }
        }
        const uniqueRows = Array.from(dedupedMap.values());

        // Real presence in any currently active LIVE session of this course
        const activeLiveSessions = await db
          .select({
            id: liveSessions.id,
            sessionCode: liveSessions.sessionCode,
            title: liveSessions.title,
          })
          .from(liveSessions)
          .where(and(eq(liveSessions.courseId, courseId), eq(liveSessions.status, 'live')));

        const liveSessionMap = new Map(activeLiveSessions.map((s) => [s.id, s]));
        const liveSessionIds = activeLiveSessions.map((s) => s.id);

        const userLiveSessionMap = new Map<number, { sessionCode: string; title: string }>();
        if (liveSessionIds.length > 0) {
          const connectedDb = await db
            .select({
              userId: liveParticipants.userId,
              sessionId: liveParticipants.sessionId,
            })
            .from(liveParticipants)
            .where(
              and(
                inArray(liveParticipants.sessionId, liveSessionIds),
                eq(liveParticipants.connectionStatus, 'connected')
              )
            );
          for (const cp of connectedDb) {
            const info = liveSessionMap.get(cp.sessionId);
            if (info) userLiveSessionMap.set(cp.userId, info);
          }
          for (const sid of liveSessionIds) {
            const info = liveSessionMap.get(sid);
            if (!info) continue;
            for (const uid of liveHub.getActivePeerIds(sid)) {
              userLiveSessionMap.set(uid, info);
            }
          }
        }

        const recentLoginThresholdMs = Date.now() - 15 * 60_000;
        const allLearners: LiveCourseLearnerItem[] = uniqueRows.map((r) => {
          const currentLive = userLiveSessionMap.get(r.userId) || null;
          const inLive = Boolean(currentLive);
          const isOnline =
            !inLive &&
            (liveHub.isUserOnline(r.userId) ||
              (r.lastLoginAt !== null && r.lastLoginAt.getTime() >= recentLoginThresholdMs));

          return {
            userId: r.userId,
            enrollmentId: r.enrollmentId,
            enrollmentNumber: r.enrollmentNumber,
            fullName: r.fullName || r.email.split('@')[0],
            email: r.email,
            phone: r.phone || '',
            avatarUrl: r.avatarUrl || '',
            accountStatus: r.accountStatus,
            courseId,
            courseTitle: courseOpt.title,
            enrollmentStatus: r.enrollmentStatus as 'active' | 'completed',
            paymentStatus: 'paid',
            progress: r.progress || 0,
            enrolledAt: r.enrolledAt.toISOString(),
            lastLoginAt: r.lastLoginAt ? r.lastLoginAt.toISOString() : null,
            availabilityStatus: inLive ? 'in_live' : isOnline ? 'online' : 'offline',
            inLiveSession: inLive,
            currentSessionCode: currentLive?.sessionCode ?? null,
            currentSessionTitle: currentLive?.title ?? null,
          };
        });

        // Sort: in_live first, then online, then active before completed, then alphabetical
        allLearners.sort((a, b) => {
          const rank = (x: LiveCourseLearnerItem) =>
            x.availabilityStatus === 'in_live' ? 0 : x.availabilityStatus === 'online' ? 1 : 2;
          const diff = rank(a) - rank(b);
          if (diff !== 0) return diff;
          if (a.enrollmentStatus !== b.enrollmentStatus) {
            return a.enrollmentStatus === 'active' ? -1 : 1;
          }
          return a.fullName.localeCompare(b.fullName, 'fr');
        });

        const activeLearners = allLearners.filter(
          (l) => l.enrollmentStatus === 'active' && l.accountStatus === 'active'
        );
        const presentInLive = allLearners.filter((l) => l.inLiveSession).length;
        const onlineNow = allLearners.filter((l) => l.availabilityStatus === 'online').length;

        // Server-side search & filters
        const q = normalizeSearch(typeof req.query.q === 'string' ? req.query.q : '');
        const statusParam = typeof req.query.status === 'string' ? req.query.status : 'all';
        const presenceParam = typeof req.query.presence === 'string' ? req.query.presence : 'all';

        const filtered = allLearners.filter((l) => {
          if (statusParam === 'active' && l.enrollmentStatus !== 'active') return false;
          if (statusParam === 'completed' && l.enrollmentStatus !== 'completed') return false;
          if (presenceParam === 'in_live' && !l.inLiveSession) return false;
          if (presenceParam === 'online' && l.availabilityStatus !== 'online') return false;
          if (presenceParam === 'offline' && l.availabilityStatus !== 'offline') return false;
          if (!q) return true;
          const hay = normalizeSearch(`${l.fullName} ${l.email} ${l.enrollmentNumber} ${l.phone}`);
          return q.split(/\s+/).every((t) => hay.includes(t));
        });

        const pageSize = Math.max(6, Math.min(100, Number(req.query.pageSize) || 24));
        const totalFiltered = filtered.length;
        const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
        const page = Math.max(1, Math.min(totalPages, Number(req.query.page) || 1));
        const startIdx = (page - 1) * pageSize;
        const pagedLearners = filtered.slice(startIdx, startIdx + pageSize);

        // Eligible instructors list for session launch configuration
        const teacherCandidates =
          actor.role === 'admin'
            ? await db
                .select({
                  id: profiles.id,
                  fullName: profiles.fullName,
                  email: profiles.email,
                  role: profiles.role,
                })
                .from(profiles)
                .where(inArray(profiles.role, ['admin', 'instructor']))
                .orderBy(asc(profiles.fullName))
            : [];

        const assignedRoleMap = new Map(courseOpt.teachers.map((t) => [t.id, t.roleLabel]));
        const teachers =
          actor.role === 'admin'
            ? teacherCandidates.map((t) => ({
                id: t.id,
                fullName: t.fullName || t.email.split('@')[0],
                email: t.email,
                role: t.role,
                roleLabel:
                  assignedRoleMap.get(t.id) ||
                  (t.role === 'admin' ? 'Administrateur' : 'Enseignant'),
              }))
            : courseOpt.teachers.map((t) => ({ ...t, role: 'instructor' }));

        const payload: LiveCourseRosterResponse = {
          course: courseOpt,
          summary: {
            totalValidEnrolled: allLearners.length,
            activeEnrolled: allLearners.filter((l) => l.enrollmentStatus === 'active').length,
            completedEnrolled: allLearners.filter((l) => l.enrollmentStatus === 'completed').length,
            presentInLive,
            notConnected: Math.max(0, allLearners.length - presentInLive),
            onlineNow,
            excludedUnconfirmed: courseOpt.excludedUnconfirmedCount,
          },
          learners: pagedLearners,
          allActiveUserIds: activeLearners.map((l) => l.userId),
          allValidUserIds: allLearners
            .filter((l) => l.accountStatus === 'active')
            .map((l) => l.userId),
          pagination: {
            page,
            pageSize,
            totalFiltered,
            totalPages,
          },
          teachers,
        };

        return res.json(payload);
      } catch (error) {
        console.error('GET /api/live/manage/courses/:courseId/learners error:', error);
        return res.status(500).json({ error: 'Impossible de charger la liste des apprenants inscrits.' });
      }
    }
  );

  // 3. Detailed Learner Profile & Live Attendance History (assigned teacher or admin only)
  app.get(
    '/api/live/manage/courses/:courseId/learners/:userId',
    ...teacherOrAdmin,
    async (req: AuthRequest, res: Response) => {
      const courseId = parsePositiveInt(getParam(req, 'courseId'));
      const userId = parsePositiveInt(getParam(req, 'userId'));
      if (!courseId || !userId) return res.status(400).json({ error: 'Paramètres invalides.' });

      const actor = toActor(req);
      try {
        const canManage = await isTeacherAssignedToCourse(actor, courseId);
        if (!canManage) {
          return res.status(403).json({
            error: "Accès refusé : cette formation ne vous est pas attribuée.",
          });
        }

        const [enrRow] = await db
          .select({
            enrollment: enrollments,
            user: profiles,
            courseTitle: courses.title,
          })
          .from(enrollments)
          .innerJoin(profiles, eq(enrollments.userId, profiles.id))
          .innerJoin(courses, eq(enrollments.courseId, courses.id))
          .where(
            and(
              eq(enrollments.courseId, courseId),
              eq(enrollments.userId, userId),
              eq(enrollments.paymentStatus, 'paid'),
              inArray(enrollments.enrollmentStatus, ['active', 'completed'])
            )
          )
          .orderBy(desc(enrollments.updatedAt))
          .limit(1);

        if (!enrRow) {
          return res.status(404).json({
            error: "Cet utilisateur ne possède pas d'inscription validée à cette formation.",
          });
        }

        const [lessonCountRow, attRows, activeLive] = await Promise.all([
          db
            .select({ cnt: sql<number>`count(*)::int` })
            .from(lessons)
            .where(eq(lessons.courseId, courseId)),
          db
            .select({
              att: liveAttendance,
              sessionTitle: liveSessions.title,
              sessionCode: liveSessions.sessionCode,
            })
            .from(liveAttendance)
            .innerJoin(liveSessions, eq(liveAttendance.sessionId, liveSessions.id))
            .where(and(eq(liveAttendance.courseId, courseId), eq(liveAttendance.userId, userId)))
            .orderBy(desc(liveAttendance.joinedAt))
            .limit(20),
          db
            .select({ id: liveSessions.id, sessionCode: liveSessions.sessionCode })
            .from(liveSessions)
            .where(and(eq(liveSessions.courseId, courseId), eq(liveSessions.status, 'live'))),
        ]);

        const activeSessionId = liveHub.getActiveSessionIdForUser(
          userId,
          activeLive.map((s) => s.id)
        );
        const activeSessionCode =
          activeLive.find((s) => s.id === activeSessionId)?.sessionCode || null;

        const distinctSessions = new Set(attRows.map((a) => a.att.sessionId)).size;
        const totalDurationSeconds = attRows.reduce(
          (sum, a) => sum + (a.att.durationSeconds || 0),
          0
        );

        const detail: LiveLearnerProfileDetail = {
          user: {
            id: enrRow.user.id,
            fullName: enrRow.user.fullName || enrRow.user.email.split('@')[0],
            email: enrRow.user.email,
            phone: enrRow.user.phone || '',
            avatarUrl: enrRow.user.avatarUrl || '',
            role: enrRow.user.role,
            accountStatus: enrRow.user.accountStatus,
            lastLoginAt: enrRow.user.lastLoginAt ? enrRow.user.lastLoginAt.toISOString() : null,
            createdAt: enrRow.user.createdAt.toISOString(),
          },
          enrollment: {
            id: enrRow.enrollment.id,
            enrollmentNumber: enrRow.enrollment.enrollmentNumber,
            courseId,
            courseTitle: enrRow.courseTitle,
            enrollmentStatus: enrRow.enrollment.enrollmentStatus,
            paymentStatus: enrRow.enrollment.paymentStatus,
            progress: enrRow.enrollment.progress || 0,
            completedLessonsCount: Array.isArray(enrRow.enrollment.completedLessonIds)
              ? enrRow.enrollment.completedLessonIds.length
              : 0,
            totalLessonsCount: Number(lessonCountRow[0]?.cnt || 0),
            enrolledAt: enrRow.enrollment.createdAt.toISOString(),
            updatedAt: enrRow.enrollment.updatedAt.toISOString(),
          },
          attendanceSummary: {
            sessionsAttended: distinctSessions,
            totalDurationSeconds,
            currentlyInLive: Boolean(activeSessionCode),
            currentSessionCode: activeSessionCode,
          },
          recentAttendance: attRows.map((a) => ({
            id: a.att.id,
            sessionId: a.att.sessionId,
            sessionTitle: a.sessionTitle,
            sessionCode: a.sessionCode,
            joinedAt: a.att.joinedAt.toISOString(),
            leftAt: a.att.leftAt ? a.att.leftAt.toISOString() : null,
            durationSeconds: a.att.durationSeconds || 0,
          })),
        };

        return res.json(detail);
      } catch (error) {
        console.error('GET /api/live/manage/courses/:courseId/learners/:userId error:', error);
        return res.status(500).json({ error: 'Impossible de charger le profil de l’apprenant.' });
      }
    }
  );
}
