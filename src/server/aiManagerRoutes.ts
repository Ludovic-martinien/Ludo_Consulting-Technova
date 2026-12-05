import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  aiAgentPermissions,
  aiAgents,
  aiApprovals,
  aiAuditLogs,
  aiConversations,
  aiMemory,
  aiMessages,
  aiMissionLogs,
  aiMissions,
  aiNotifications,
  aiSchedules,
  aiSystemSettings,
  aiUsage,
  profiles,
  serviceRequests,
} from '../db/schema.ts';
import { optionalAuth, requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { generateReference } from '../lib/security.ts';
import { notifyAllAdmins, writeAuditLog } from '../lib/fintech.ts';
import {
  getAiSystemSettingsRow,
  getProvidersStatus,
  SUPPORTED_ANTHROPIC_MODELS,
  SUPPORTED_GEMINI_MODELS,
  SUPPORTED_OPENAI_MODELS,
} from '../lib/aiManager/gateway.ts';
import { computeNextRunAt, ensureAiManagerSeeded } from '../lib/aiManager/seed.ts';
import {
  createMissionRecord,
  dispatchAiEvent,
  emitAiNotification,
  executeMission,
  executeScheduleNow,
  getBackgroundWorkerState,
  reviewApproval,
  routeMissionToAgent,
  runDueAiSchedules,
  runLearnerAcademyChat,
  runPublicClientChat,
  writeAiAudit,
  type AgentCode,
} from '../lib/aiManager/engine.ts';
import { toolRunGuardianAnomalyScan } from '../lib/aiManager/tools.ts';

function parseId(req: Request, name = 'id'): number | null {
  const raw = req.params[name];
  const str = Array.isArray(raw) ? raw[0] : raw;
  const n = Number(str);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function getIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string') return fwd.split(',')[0]?.trim().slice(0, 64) || '';
  return (req.ip || '').slice(0, 64);
}

function zodErr(err: { issues?: Array<{ message: string }> }): string {
  return err.issues?.[0]?.message || 'Données invalides.';
}

function timingSafeCompare(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

// =========================================================================
// ZOD VALIDATORS
// =========================================================================

const updateAgentSchema = z.object({
  status: z.enum(['active', 'paused', 'disabled']).optional(),
  autonomyLevel: z.number().int().min(1).max(3).optional(),
  provider: z.enum(['gemini', 'openai', 'anthropic']).optional(),
  model: z.string().trim().min(2).max(80).optional(),
  thinkingLevel: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  maxDailyMissions: z.number().int().min(1).max(500).optional(),
  maxDailyTokens: z.number().int().min(1000).max(5000000).optional(),
  maxStepsPerMission: z.number().int().min(1).max(10).optional(),
  systemPromptExtra: z.string().trim().max(2500).optional(),
});

const updatePermissionSchema = z.object({
  isAllowed: z.boolean().optional(),
  requiresApproval: z.boolean().optional(),
  minAutonomyLevel: z.number().int().min(1).max(3).optional(),
});

const createMissionSchema = z.object({
  prompt: z.string().trim().min(4, 'Décrivez la mission (min. 4 caractères).').max(3000),
  title: z.string().trim().max(140).optional(),
  agentCode: z.enum(['auto', 'admin', 'client', 'academy', 'business', 'guardian']).optional().default('auto'),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).optional().default('normal'),
  executeImmediately: z.boolean().optional().default(true),
});

const reviewApprovalSchema = z.object({
  decision: z.enum(['approve', 'reject', 'modify_and_approve', 'request_clarification']),
  adminNote: z.string().trim().max(1000).optional().default(''),
  clarificationQuestion: z.string().trim().max(1000).optional().default(''),
  editedPayload: z.record(z.string(), z.unknown()).optional(),
});

const createScheduleSchema = z.object({
  agentCode: z.enum(['admin', 'client', 'academy', 'business', 'guardian']),
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().max(400).optional().default(''),
  scheduleType: z.enum(['cron', 'event']),
  cronFrequency: z.enum(['hourly', 'daily', 'weekly', 'monthly']).optional().default('daily'),
  runHourUtc: z.number().int().min(0).max(23).optional().default(7),
  runDayOfWeek: z.number().int().min(0).max(6).optional().default(1),
  runDayOfMonth: z.number().int().min(1).max(28).optional().default(1),
  eventTrigger: z
    .enum([
      '',
      'new_enrollment',
      'new_order',
      'new_service_request',
      'new_contact_message',
      'new_payment_proof',
      'payment_failed',
      'technical_error',
    ])
    .optional()
    .default(''),
  missionPromptTemplate: z.string().trim().min(10).max(2500),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).optional().default('normal'),
  isEnabled: z.boolean().optional().default(true),
});

const updateScheduleSchema = z.object({
  name: z.string().trim().min(3).max(120).optional(),
  description: z.string().trim().max(400).optional(),
  isEnabled: z.boolean().optional(),
  cronFrequency: z.enum(['hourly', 'daily', 'weekly', 'monthly']).optional(),
  runHourUtc: z.number().int().min(0).max(23).optional(),
  runDayOfWeek: z.number().int().min(0).max(6).optional(),
  runDayOfMonth: z.number().int().min(1).max(28).optional(),
  missionPromptTemplate: z.string().trim().min(10).max(2500).optional(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
});

const memoryInputSchema = z.object({
  agentId: z.number().int().positive().nullable().optional(),
  category: z.enum([
    'official_info',
    'validated_instruction',
    'internal_procedure',
    'admin_decision',
    'preference',
    'temporary_context',
    'ai_proposal',
  ]),
  trustLevel: z.enum(['official', 'validated', 'temporary', 'ai_proposal']),
  title: z.string().trim().min(3).max(160),
  content: z.string().trim().min(5).max(4000),
  tags: z.array(z.string().trim().max(32)).max(8).optional().default([]),
  isActive: z.boolean().optional().default(true),
  expiresAt: z.string().datetime().nullable().optional(),
});

const updateSettingsSchema = z.object({
  globalEnabled: z.boolean().optional(),
  backgroundWorkerEnabled: z.boolean().optional(),
  workerIntervalSeconds: z.number().int().min(30).max(3600).optional(),
  defaultProvider: z.enum(['gemini', 'openai', 'anthropic']).optional(),
  defaultModel: z.string().trim().min(2).max(80).optional(),
  defaultThinkingLevel: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  globalDailyTokenLimit: z.number().int().min(5000).max(20000000).optional(),
  globalDailyMissionLimit: z.number().int().min(5).max(2000).optional(),
  maxRequestsPerMinute: z.number().int().min(1).max(120).optional(),
  usdToXafRate: z.number().int().min(100).max(2000).optional(),
  inputTokenPricePerMillionUsd: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,4})?$/, 'Tarif d’entrée USD invalide.')
    .optional(),
  outputTokenPricePerMillionUsd: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,4})?$/, 'Tarif de sortie USD invalide.')
    .optional(),
  notifyOnApproval: z.boolean().optional(),
  notifyOnCriticalAnomaly: z.boolean().optional(),
  notifyOnAgentError: z.boolean().optional(),
  notifyOnReport: z.boolean().optional(),
  dedupeWindowMinutes: z.number().int().min(5).max(1440).optional(),
});

const publicClientChatSchema = z.object({
  message: z.string().trim().min(1, 'Saisissez votre question.').max(1500),
  sessionKey: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{12,64}$/)
    .optional(),
});

const publicClientQuoteSchema = z.object({
  fullName: z.string().trim().min(2, 'Nom complet requis.').max(120),
  email: z.string().trim().email('Adresse e-mail invalide.').max(160),
  phone: z.string().trim().min(6, 'Téléphone requis.').max(40),
  company: z.string().trim().max(120).optional().default(''),
  serviceType: z.string().trim().min(2, 'Type de service requis.').max(120),
  estimatedBudget: z.string().trim().max(100).optional().default('À définir'),
  requestedDeadline: z.string().trim().max(100).optional().default('À discuter'),
  description: z.string().trim().min(10, 'Décrivez brièvement votre besoin.').max(2500),
});

const learnerChatSchema = z.object({
  message: z.string().trim().min(1, 'Posez votre question pédagogique.').max(2500),
  conversationId: z.number().int().positive().nullable().optional(),
  courseId: z.number().int().positive().nullable().optional(),
  learnerLevel: z.enum(['debutant', 'intermediaire', 'avance']).optional().default('intermediaire'),
});

export function registerAiManagerRoutes(app: Express) {
  const adminOnly = [requireAuth, requireRole(['admin'])];
  const adminAiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 45,
    keyPrefix: 'ai-admin',
  });
  const publicAiLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 18,
    keyPrefix: 'ai-public-client',
  });
  const learnerAiLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 30,
    keyPrefix: 'ai-learner',
  });

  // =========================================================================
  // 1. ADMIN OVERVIEW DASHBOARD
  // =========================================================================
  app.get('/api/admin/ai-manager/overview', ...adminOnly, async (_req, res: Response) => {
    try {
      await ensureAiManagerSeeded();
      const now = new Date();
      const todayStart = new Date(now);
      todayStart.setUTCHours(0, 0, 0, 0);
      const since30d = new Date(now.getTime() - 30 * 86_400_000);

      const [
        settings,
        agentRows,
        permRows,
        missionRows,
        approvalRows,
        notifRows,
        usage30dRows,
        scheduleRows,
        memRows,
        auditRows,
      ] = await Promise.all([
        getAiSystemSettingsRow(),
        db.select().from(aiAgents).orderBy(asc(aiAgents.id)),
        db.select().from(aiAgentPermissions).orderBy(asc(aiAgentPermissions.id)),
        db.select().from(aiMissions).orderBy(desc(aiMissions.createdAt)).limit(200),
        db
          .select({ id: aiApprovals.id, status: aiApprovals.status })
          .from(aiApprovals),
        db.select().from(aiNotifications).orderBy(desc(aiNotifications.createdAt)).limit(100),
        db
          .select()
          .from(aiUsage)
          .where(gte(aiUsage.createdAt, since30d)),
        db.select({ id: aiSchedules.id, isEnabled: aiSchedules.isEnabled }).from(aiSchedules),
        db
          .select({ id: aiMemory.id, isActive: aiMemory.isActive, trustLevel: aiMemory.trustLevel })
          .from(aiMemory),
        db.select().from(aiAuditLogs).orderBy(desc(aiAuditLogs.createdAt)).limit(20),
      ]);

      const agentMap = new Map(agentRows.map((a) => [a.id, a]));
      const permsByAgent = new Map<number, typeof permRows>();
      for (const p of permRows) {
        const list = permsByAgent.get(p.agentId) ?? [];
        list.push(p);
        permsByAgent.set(p.agentId, list);
      }

      const enrichedAgents = agentRows.map((a) => {
        const aMissions = missionRows.filter((m) => m.agentId === a.id);
        const aUsage = usage30dRows.filter((u) => u.agentId === a.id);
        const aTodayUsage = aUsage.filter((u) => new Date(u.createdAt) >= todayStart);
        return {
          ...a,
          permissions: permsByAgent.get(a.id) ?? [],
          stats: {
            totalMissions: aMissions.length,
            completedMissions: aMissions.filter((m) => m.status === 'completed').length,
            failedMissions: aMissions.filter((m) => m.status === 'failed').length,
            awaitingApproval: aMissions.filter((m) => m.status === 'awaiting_approval').length,
            todayMissions: aMissions.filter((m) => new Date(m.createdAt) >= todayStart).length,
            todayTokens: aTodayUsage.reduce((s, u) => s + u.totalTokens, 0),
            totalTokens: aUsage.reduce((s, u) => s + u.totalTokens, 0),
            estimatedCostXaf: aUsage.reduce((s, u) => s + u.estimatedCostXaf, 0),
          },
        };
      });

      const completedMissions = missionRows.filter((m) => m.status === 'completed').length;
      const awaitingApprovalMissions = missionRows.filter(
        (m) => m.status === 'awaiting_approval'
      ).length;
      const failedMissions = missionRows.filter((m) => m.status === 'failed').length;
      const finishedCount = completedMissions + awaitingApprovalMissions + failedMissions;
      const successRatePct =
        finishedCount > 0
          ? Math.round(((completedMissions + awaitingApprovalMissions) / finishedCount) * 100)
          : null;

      const unreadNotifs = notifRows.filter((n) => !n.isRead);
      const todayUsage = usage30dRows.filter((u) => new Date(u.createdAt) >= todayStart);
      const totalUsdMicros = usage30dRows.reduce((s, u) => s + u.estimatedCostUsdMicros, 0);
      const totalXaf = usage30dRows.reduce((s, u) => s + u.estimatedCostXaf, 0);
      const providers = getProvidersStatus();
      const worker = getBackgroundWorkerState();

      return res.json({
        generatedAt: now.toISOString(),
        system: {
          globalEnabled: settings.globalEnabled,
          backgroundWorkerEnabled: settings.backgroundWorkerEnabled,
          workerRunning: worker.workerRunning,
          lastWorkerTickAt: worker.lastWorkerTickAt,
          geminiConfigured: providers.gemini.configured,
          openaiConfigured: providers.openai.configured,
          anthropicConfigured: providers.anthropic.configured,
          cronSecretConfigured: providers.cronSecretConfigured,
          defaultProvider: settings.defaultProvider,
          defaultModel: settings.defaultModel,
          usdToXafRate: settings.usdToXafRate,
        },
        kpis: {
          totalAgents: agentRows.length,
          activeAgents: agentRows.filter((a) => a.status === 'active').length,
          pausedAgents: agentRows.filter((a) => a.status === 'paused').length,
          disabledAgents: agentRows.filter((a) => a.status === 'disabled').length,
          totalMissions: missionRows.length,
          completedMissions,
          runningMissions: missionRows.filter((m) => m.status === 'running').length,
          pendingMissions: missionRows.filter((m) => m.status === 'pending').length,
          awaitingApprovalMissions,
          failedMissions,
          cancelledMissions: missionRows.filter((m) => m.status === 'cancelled').length,
          successRatePct,
          pendingApprovals: approvalRows.filter(
            (ap) => ap.status === 'pending' || ap.status === 'clarification_requested'
          ).length,
          unreadNotifications: unreadNotifs.length,
          alertsBySeverity: {
            info: unreadNotifs.filter((n) => n.severity === 'info').length,
            attention: unreadNotifs.filter((n) => n.severity === 'attention').length,
            important: unreadNotifs.filter((n) => n.severity === 'important').length,
            critical: unreadNotifs.filter((n) => n.severity === 'critical').length,
          },
          totalApiCalls30d: usage30dRows.length,
          totalTokens30d: usage30dRows.reduce((s, u) => s + u.totalTokens, 0),
          todayTokens: todayUsage.reduce((s, u) => s + u.totalTokens, 0),
          dailyTokenLimit: settings.globalDailyTokenLimit,
          estimatedCostUsd30d: Number((totalUsdMicros / 1_000_000).toFixed(4)),
          estimatedCostXaf30d: totalXaf,
          activeAutomations: scheduleRows.filter((s) => s.isEnabled).length,
          validatedMemories: memRows.filter(
            (m) => m.isActive && (m.trustLevel === 'official' || m.trustLevel === 'validated')
          ).length,
        },
        agents: enrichedAgents,
        recentMissions: missionRows.slice(0, 8).map((m) => {
          const ag = agentMap.get(m.agentId);
          return {
            ...m,
            agentCode: ag?.code,
            agentName: ag?.name,
            agentColor: ag?.accentColor,
          };
        }),
        recentAlerts: notifRows.slice(0, 8).map((n) => {
          const ag = n.agentId ? agentMap.get(n.agentId) : undefined;
          return {
            ...n,
            agentCode: ag?.code ?? null,
            agentName: ag?.name ?? null,
          };
        }),
        recentAudit: auditRows.slice(0, 10).map((l) => {
          const ag = l.agentId ? agentMap.get(l.agentId) : undefined;
          return {
            ...l,
            agentCode: ag?.code ?? null,
            agentName: ag?.name ?? null,
          };
        }),
      });
    } catch (error) {
      console.error('GET /api/admin/ai-manager/overview error:', error);
      return res.status(500).json({ error: 'Impossible de charger LUDO AI MANAGER.' });
    }
  });

  // =========================================================================
  // 2. AGENTS & PERMISSIONS
  // =========================================================================
  app.patch(
    '/api/admin/ai-manager/agents/:id',
    ...adminOnly,
    async (req: AuthRequest, res: Response) => {
      const id = parseId(req);
      if (!id) return res.status(400).json({ error: 'Identifiant agent invalide.' });
      const parsed = updateAgentSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: zodErr(parsed.error) });

      try {
        const [existing] = await db.select().from(aiAgents).where(eq(aiAgents.id, id)).limit(1);
        if (!existing) return res.status(404).json({ error: 'Agent introuvable.' });

        const targetProvider = parsed.data.provider ?? existing.provider;
        let targetModel = parsed.data.model ?? existing.model;
        if (targetProvider === 'gemini' && !(SUPPORTED_GEMINI_MODELS as readonly string[]).includes(targetModel)) {
          targetModel = 'gemini-4-hydrogen';
        } else if (
          targetProvider === 'openai' &&
          !(SUPPORTED_OPENAI_MODELS as readonly string[]).includes(targetModel)
        ) {
          targetModel = 'gpt-4o-mini';
        } else if (
          targetProvider === 'anthropic' &&
          !(SUPPORTED_ANTHROPIC_MODELS as readonly string[]).includes(targetModel)
        ) {
          targetModel = 'claude-3-5-haiku-latest';
        }

        const [updated] = await db
          .update(aiAgents)
          .set({
            status: parsed.data.status ?? existing.status,
            autonomyLevel: parsed.data.autonomyLevel ?? existing.autonomyLevel,
            provider: targetProvider,
            model: targetModel,
            thinkingLevel: parsed.data.thinkingLevel ?? existing.thinkingLevel,
            maxDailyMissions: parsed.data.maxDailyMissions ?? existing.maxDailyMissions,
            maxDailyTokens: parsed.data.maxDailyTokens ?? existing.maxDailyTokens,
            maxStepsPerMission: parsed.data.maxStepsPerMission ?? existing.maxStepsPerMission,
            systemPromptExtra:
              parsed.data.systemPromptExtra !== undefined
                ? parsed.data.systemPromptExtra
                : existing.systemPromptExtra,
            updatedAt: new Date(),
          })
          .where(eq(aiAgents.id, id))
          .returning();

        await writeAiAudit({
          actorType: 'admin',
          actorId: req.profile!.id,
          actorLabel: req.profile!.email,
          agentId: id,
          action: 'agent.updated',
          severity: parsed.data.autonomyLevel === 3 ? 'warning' : 'info',
          summary: `${updated.name} mis à jour (état : ${updated.status}, autonomie : niveau ${updated.autonomyLevel}).`,
          metadata: parsed.data,
          ipAddress: getIp(req),
        });

        await writeAuditLog({
          req,
          action: 'ai.agent_updated',
          entityType: 'ai_agent',
          entityId: id,
          summary: `${updated.name} → ${updated.status} / autonomie niveau ${updated.autonomyLevel}`,
          severity: 'info',
        });

        return res.json(updated);
      } catch (error) {
        console.error('PATCH /api/admin/ai-manager/agents/:id error:', error);
        return res.status(500).json({ error: 'Impossible de modifier cet agent.' });
      }
    }
  );

  app.patch(
    '/api/admin/ai-manager/permissions/:id',
    ...adminOnly,
    async (req: AuthRequest, res: Response) => {
      const id = parseId(req);
      if (!id) return res.status(400).json({ error: 'Identifiant permission invalide.' });
      const parsed = updatePermissionSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: zodErr(parsed.error) });

      try {
        const [existing] = await db
          .select()
          .from(aiAgentPermissions)
          .where(eq(aiAgentPermissions.id, id))
          .limit(1);
        if (!existing) return res.status(404).json({ error: 'Permission introuvable.' });

        if (existing.isHardLocked) {
          return res.status(403).json({
            error:
              'Verrou de sécurité absolu : cette permission sensible/irréversible ne peut jamais être activée pour une IA.',
          });
        }

        const [updated] = await db
          .update(aiAgentPermissions)
          .set({
            isAllowed: parsed.data.isAllowed ?? existing.isAllowed,
            requiresApproval: parsed.data.requiresApproval ?? existing.requiresApproval,
            minAutonomyLevel: parsed.data.minAutonomyLevel ?? existing.minAutonomyLevel,
            updatedBy: req.profile!.id,
            updatedAt: new Date(),
          })
          .where(eq(aiAgentPermissions.id, id))
          .returning();

        await writeAiAudit({
          actorType: 'admin',
          actorId: req.profile!.id,
          actorLabel: req.profile!.email,
          agentId: existing.agentId,
          action: 'permission.updated',
          severity: 'warning',
          summary: `Permission « ${existing.permissionKey} » modifiée (autorisée: ${updated.isAllowed}, validation: ${updated.requiresApproval}).`,
          ipAddress: getIp(req),
        });

        return res.json(updated);
      } catch (error) {
        console.error('PATCH /api/admin/ai-manager/permissions/:id error:', error);
        return res.status(500).json({ error: 'Impossible de modifier cette permission.' });
      }
    }
  );

  // =========================================================================
  // 3. MISSIONS
  // =========================================================================
  app.get('/api/admin/ai-manager/missions', ...adminOnly, async (req, res: Response) => {
    try {
      await ensureAiManagerSeeded();
      const status = typeof req.query.status === 'string' ? req.query.status : 'all';
      const agentCode = typeof req.query.agent === 'string' ? req.query.agent : 'all';

      const [agentRows, rows] = await Promise.all([
        db.select().from(aiAgents),
        db.select().from(aiMissions).orderBy(desc(aiMissions.createdAt)).limit(150),
      ]);
      const agentMap = new Map(agentRows.map((a) => [a.id, a]));

      const filtered = rows
        .map((m) => {
          const ag = agentMap.get(m.agentId);
          return {
            ...m,
            agentCode: ag?.code,
            agentName: ag?.name,
            agentColor: ag?.accentColor,
          };
        })
        .filter((m) => (status === 'all' ? true : m.status === status))
        .filter((m) => (agentCode === 'all' ? true : m.agentCode === agentCode));

      return res.json(filtered);
    } catch (error) {
      console.error('GET /api/admin/ai-manager/missions error:', error);
      return res.status(500).json({ error: 'Impossible de charger les missions.' });
    }
  });

  app.get('/api/admin/ai-manager/missions/:id', ...adminOnly, async (req, res: Response) => {
    const id = parseId(req);
    if (!id) return res.status(400).json({ error: 'Identifiant mission invalide.' });
    try {
      const [mission] = await db.select().from(aiMissions).where(eq(aiMissions.id, id)).limit(1);
      if (!mission) return res.status(404).json({ error: 'Mission introuvable.' });

      const [[agent], logs] = await Promise.all([
        db.select().from(aiAgents).where(eq(aiAgents.id, mission.agentId)).limit(1),
        db
          .select()
          .from(aiMissionLogs)
          .where(eq(aiMissionLogs.missionId, id))
          .orderBy(asc(aiMissionLogs.createdAt)),
      ]);

      return res.json({
        ...mission,
        agentCode: agent?.code,
        agentName: agent?.name,
        agentColor: agent?.accentColor,
        logs,
      });
    } catch (error) {
      console.error('GET /api/admin/ai-manager/missions/:id error:', error);
      return res.status(500).json({ error: 'Impossible de charger cette mission.' });
    }
  });

  app.post(
    '/api/admin/ai-manager/missions/route-preview',
    ...adminOnly,
    (req: AuthRequest, res: Response) => {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt : '';
      return res.json(routeMissionToAgent(prompt));
    }
  );

  app.post(
    '/api/admin/ai-manager/missions',
    ...adminOnly,
    adminAiLimiter,
    async (req: AuthRequest, res: Response) => {
      const parsed = createMissionSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: zodErr(parsed.error) });

      try {
        const { mission } = await createMissionRecord({
          prompt: parsed.data.prompt,
          title: parsed.data.title,
          agentCode: parsed.data.agentCode as AgentCode | 'auto',
          priority: parsed.data.priority,
          triggerType: 'manual',
          requestedBy: req.profile!.id,
          requestedByLabel: req.profile!.email,
          ipAddress: getIp(req),
        });

        const finalMission = parsed.data.executeImmediately
          ? await executeMission(mission.id)
          : mission;

        const [[agent], logs] = await Promise.all([
          db.select().from(aiAgents).where(eq(aiAgents.id, finalMission.agentId)).limit(1),
          db
            .select()
            .from(aiMissionLogs)
            .where(eq(aiMissionLogs.missionId, finalMission.id))
            .orderBy(asc(aiMissionLogs.createdAt)),
        ]);

        return res.status(201).json({
          ...finalMission,
          agentCode: agent?.code,
          agentName: agent?.name,
          agentColor: agent?.accentColor,
          logs,
        });
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Erreur création mission.';
        return res.status(500).json({ error: msg });
      }
    }
  );

  app.post(
    '/api/admin/ai-manager/missions/:id/run',
    ...adminOnly,
    adminAiLimiter,
    async (req: AuthRequest, res: Response) => {
      const id = parseId(req);
      if (!id) return res.status(400).json({ error: 'Identifiant mission invalide.' });
      try {
        const executed = await executeMission(id);
        const logs = await db
          .select()
          .from(aiMissionLogs)
          .where(eq(aiMissionLogs.missionId, id))
          .orderBy(asc(aiMissionLogs.createdAt));
        return res.json({ ...executed, logs });
      } catch (error) {
        return res
          .status(500)
          .json({ error: error instanceof Error ? error.message : 'Erreur exécution.' });
      }
    }
  );

  app.post(
    '/api/admin/ai-manager/missions/:id/cancel',
    ...adminOnly,
    async (req: AuthRequest, res: Response) => {
      const id = parseId(req);
      if (!id) return res.status(400).json({ error: 'Identifiant mission invalide.' });
      try {
        const [existing] = await db.select().from(aiMissions).where(eq(aiMissions.id, id)).limit(1);
        if (!existing) return res.status(404).json({ error: 'Mission introuvable.' });

        const [updated] = await db
          .update(aiMissions)
          .set({ status: 'cancelled', updatedAt: new Date() })
          .where(eq(aiMissions.id, id))
          .returning();

        await writeAiAudit({
          actorType: 'admin',
          actorId: req.profile!.id,
          actorLabel: req.profile!.email,
          agentId: existing.agentId,
          missionId: id,
          action: 'mission.cancelled',
          summary: `Mission ${existing.referenceCode} annulée manuellement.`,
          ipAddress: getIp(req),
        });
        return res.json(updated);
      } catch (error) {
        console.error('cancel mission error:', error);
        return res.status(500).json({ error: 'Impossible d’annuler cette mission.' });
      }
    }
  );

  // Instant deterministic Guardian scan (works even without calling external LLM!)
  app.post(
    '/api/admin/ai-manager/guardian/scan',
    ...adminOnly,
    async (req: AuthRequest, res: Response) => {
      try {
        await ensureAiManagerSeeded();
        const [guardian] = await db
          .select()
          .from(aiAgents)
          .where(eq(aiAgents.code, 'guardian'))
          .limit(1);
        const scan = await toolRunGuardianAnomalyScan();
        let emitted = 0;
        for (const f of scan.findings) {
          const created = await emitAiNotification({
            dedupeKey: f.dedupeKey,
            agentId: guardian?.id ?? null,
            severity: f.severity,
            category: f.category,
            title: f.title,
            message: `${f.details}${f.samples.length ? ` Exemples : ${f.samples.join(', ')}` : ''}`,
            metadata: { count: f.count, samples: f.samples },
            mirrorToMainBell: f.severity === 'critical',
          });
          if (created) emitted++;
        }
        if (guardian) {
          await db
            .update(aiAgents)
            .set({ lastRunAt: new Date(), updatedAt: new Date() })
            .where(eq(aiAgents.id, guardian.id));
        }
        await writeAiAudit({
          actorType: 'admin',
          actorId: req.profile!.id,
          actorLabel: req.profile!.email,
          agentId: guardian?.id ?? null,
          action: 'guardian.manual_scan',
          summary: `Scan Guardian exécuté : ${scan.findings.length} signal(aux), ${emitted} nouvelle(s) alerte(s).`,
          metadata: scan.metrics,
          ipAddress: getIp(req),
        });
        return res.json({ ...scan, emittedNotifications: emitted });
      } catch (error) {
        console.error('guardian scan error:', error);
        return res.status(500).json({ error: 'Erreur lors du scan Guardian.' });
      }
    }
  );

  // =========================================================================
  // 4. HUMAN VALIDATION CENTER (APPROVALS)
  // =========================================================================
  app.get('/api/admin/ai-manager/approvals', ...adminOnly, async (_req, res: Response) => {
    try {
      await ensureAiManagerSeeded();
      const [rows, agentRows, missionRows, userRows] = await Promise.all([
        db.select().from(aiApprovals).orderBy(desc(aiApprovals.createdAt)).limit(120),
        db.select().from(aiAgents),
        db
          .select({ id: aiMissions.id, ref: aiMissions.referenceCode, title: aiMissions.title })
          .from(aiMissions),
        db.select({ id: profiles.id, fullName: profiles.fullName, email: profiles.email }).from(profiles),
      ]);
      const agentMap = new Map(agentRows.map((a) => [a.id, a]));
      const missionMap = new Map(missionRows.map((m) => [m.id, m]));
      const userMap = new Map(userRows.map((u) => [u.id, u]));

      return res.json(
        rows.map((ap) => {
          const ag = agentMap.get(ap.agentId);
          const ms = missionMap.get(ap.missionId);
          const rev = ap.reviewedBy ? userMap.get(ap.reviewedBy) : undefined;
          return {
            ...ap,
            agentCode: ag?.code,
            agentName: ag?.name,
            agentColor: ag?.accentColor,
            missionReference: ms?.ref,
            missionTitle: ms?.title,
            reviewerName: rev ? rev.fullName || rev.email : null,
          };
        })
      );
    } catch (error) {
      console.error('GET /api/admin/ai-manager/approvals error:', error);
      return res.status(500).json({ error: 'Impossible de charger les validations.' });
    }
  });

  app.post(
    '/api/admin/ai-manager/approvals/:id/review',
    ...adminOnly,
    async (req: AuthRequest, res: Response) => {
      const id = parseId(req);
      if (!id) return res.status(400).json({ error: 'Identifiant validation invalide.' });
      const parsed = reviewApprovalSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: zodErr(parsed.error) });

      try {
        const result = await reviewApproval({
          approvalId: id,
          decision: parsed.data.decision,
          adminId: req.profile!.id,
          adminEmail: req.profile!.email,
          adminNote: parsed.data.adminNote,
          clarificationQuestion: parsed.data.clarificationQuestion,
          editedPayload: parsed.data.editedPayload,
          ipAddress: getIp(req),
        });

        await writeAuditLog({
          req,
          action: `ai.approval_${parsed.data.decision}`,
          entityType: 'ai_approval',
          entityId: id,
          summary: `${result.approval.referenceCode} → ${result.approval.status}`,
          severity: 'info',
        });

        return res.json(result);
      } catch (error) {
        const status = (error as { statusCode?: number })?.statusCode || 500;
        return res.status(status).json({
          error: error instanceof Error ? error.message : 'Erreur traitement validation.',
        });
      }
    }
  );

  // =========================================================================
  // 5. AUTOMATIONS & SCHEDULED REPORTS
  // =========================================================================
  app.get('/api/admin/ai-manager/schedules', ...adminOnly, async (_req, res: Response) => {
    try {
      await ensureAiManagerSeeded();
      const [rows, agentRows] = await Promise.all([
        db.select().from(aiSchedules).orderBy(asc(aiSchedules.scheduleType), asc(aiSchedules.id)),
        db.select().from(aiAgents),
      ]);
      const agentMap = new Map(agentRows.map((a) => [a.id, a]));
      return res.json(
        rows.map((s) => {
          const ag = agentMap.get(s.agentId);
          return { ...s, agentCode: ag?.code, agentName: ag?.name };
        })
      );
    } catch (error) {
      console.error('GET /api/admin/ai-manager/schedules error:', error);
      return res.status(500).json({ error: 'Impossible de charger les automatisations.' });
    }
  });

  app.post('/api/admin/ai-manager/schedules', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const parsed = createScheduleSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodErr(parsed.error) });
    try {
      const [agent] = await db
        .select()
        .from(aiAgents)
        .where(eq(aiAgents.code, parsed.data.agentCode))
        .limit(1);
      if (!agent) return res.status(404).json({ error: 'Agent introuvable.' });

      const code = `CUSTOM_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const [created] = await db
        .insert(aiSchedules)
        .values({
          code,
          agentId: agent.id,
          name: parsed.data.name,
          description: parsed.data.description,
          scheduleType: parsed.data.scheduleType,
          cronFrequency: parsed.data.scheduleType === 'cron' ? parsed.data.cronFrequency : null,
          runHourUtc: parsed.data.scheduleType === 'cron' ? parsed.data.runHourUtc : null,
          runDayOfWeek: parsed.data.scheduleType === 'cron' ? parsed.data.runDayOfWeek : null,
          runDayOfMonth: parsed.data.scheduleType === 'cron' ? parsed.data.runDayOfMonth : null,
          eventTrigger: parsed.data.scheduleType === 'event' ? parsed.data.eventTrigger : '',
          missionPromptTemplate: parsed.data.missionPromptTemplate,
          priority: parsed.data.priority,
          isEnabled: parsed.data.isEnabled,
          nextRunAt:
            parsed.data.scheduleType === 'cron'
              ? computeNextRunAt(
                  parsed.data.cronFrequency,
                  parsed.data.runHourUtc,
                  parsed.data.runDayOfWeek,
                  parsed.data.runDayOfMonth
                )
              : null,
        })
        .returning();

      await writeAiAudit({
        actorType: 'admin',
        actorId: req.profile!.id,
        actorLabel: req.profile!.email,
        agentId: agent.id,
        action: 'schedule.created',
        summary: `Automatisation créée : ${created.name} (${created.scheduleType}).`,
        ipAddress: getIp(req),
      });

      return res.status(201).json({ ...created, agentCode: agent.code, agentName: agent.name });
    } catch (error) {
      console.error('POST /api/admin/ai-manager/schedules error:', error);
      return res.status(500).json({ error: 'Impossible de créer l’automatisation.' });
    }
  });

  app.patch('/api/admin/ai-manager/schedules/:id', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const id = parseId(req);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const parsed = updateScheduleSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodErr(parsed.error) });
    try {
      const [existing] = await db.select().from(aiSchedules).where(eq(aiSchedules.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Automatisation introuvable.' });

      const freq = parsed.data.cronFrequency ?? existing.cronFrequency;
      const hour = parsed.data.runHourUtc ?? existing.runHourUtc;
      const dow = parsed.data.runDayOfWeek ?? existing.runDayOfWeek;
      const dom = parsed.data.runDayOfMonth ?? existing.runDayOfMonth;

      const [updated] = await db
        .update(aiSchedules)
        .set({
          name: parsed.data.name ?? existing.name,
          description: parsed.data.description ?? existing.description,
          isEnabled: parsed.data.isEnabled ?? existing.isEnabled,
          cronFrequency: freq,
          runHourUtc: hour,
          runDayOfWeek: dow,
          runDayOfMonth: dom,
          missionPromptTemplate: parsed.data.missionPromptTemplate ?? existing.missionPromptTemplate,
          priority: parsed.data.priority ?? existing.priority,
          nextRunAt:
            existing.scheduleType === 'cron' ? computeNextRunAt(freq, hour, dow, dom) : null,
          updatedAt: new Date(),
        })
        .where(eq(aiSchedules.id, id))
        .returning();

      await writeAiAudit({
        actorType: 'admin',
        actorId: req.profile!.id,
        actorLabel: req.profile!.email,
        agentId: existing.agentId,
        action: 'schedule.updated',
        summary: `Automatisation « ${updated.name} » ${updated.isEnabled ? 'activée' : 'désactivée'}.`,
        ipAddress: getIp(req),
      });

      return res.json(updated);
    } catch (error) {
      console.error('PATCH /api/admin/ai-manager/schedules/:id error:', error);
      return res.status(500).json({ error: 'Impossible de modifier l’automatisation.' });
    }
  });

  app.delete('/api/admin/ai-manager/schedules/:id', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const id = parseId(req);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    try {
      const [existing] = await db.select().from(aiSchedules).where(eq(aiSchedules.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Automatisation introuvable.' });
      if (!existing.code.startsWith('CUSTOM_')) {
        return res.status(400).json({
          error: 'Les automatisations système officielles ne peuvent pas être supprimées (désactivez-les à la place).',
        });
      }
      await db.delete(aiSchedules).where(eq(aiSchedules.id, id));
      return res.json({ deleted: true });
    } catch (error) {
      console.error('DELETE schedule error:', error);
      return res.status(500).json({ error: 'Suppression impossible.' });
    }
  });

  app.post(
    '/api/admin/ai-manager/schedules/:id/run',
    ...adminOnly,
    adminAiLimiter,
    async (req: AuthRequest, res: Response) => {
      const id = parseId(req);
      if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
      try {
        const result = await executeScheduleNow(id, {
          triggeredBy: req.profile!.id,
          actorLabel: req.profile!.email,
          isCron: false,
        });
        return res.json(result);
      } catch (error) {
        return res.status(500).json({
          error: error instanceof Error ? error.message : 'Erreur d’exécution.',
        });
      }
    }
  );

  // =========================================================================
  // 6. OPERATIONAL MEMORY
  // =========================================================================
  app.get('/api/admin/ai-manager/memory', ...adminOnly, async (_req, res: Response) => {
    try {
      await ensureAiManagerSeeded();
      const [rows, agentRows] = await Promise.all([
        db.select().from(aiMemory).orderBy(desc(aiMemory.updatedAt)).limit(200),
        db.select().from(aiAgents),
      ]);
      const agentMap = new Map(agentRows.map((a) => [a.id, a]));
      return res.json(
        rows.map((m) => {
          const ag = m.agentId ? agentMap.get(m.agentId) : undefined;
          return {
            ...m,
            agentCode: ag?.code ?? null,
            agentName: ag?.name ?? null,
          };
        })
      );
    } catch (error) {
      console.error('GET /api/admin/ai-manager/memory error:', error);
      return res.status(500).json({ error: 'Impossible de charger la mémoire opérationnelle.' });
    }
  });

  app.post('/api/admin/ai-manager/memory', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const parsed = memoryInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodErr(parsed.error) });
    try {
      const now = new Date();
      const isValidated =
        parsed.data.trustLevel === 'official' || parsed.data.trustLevel === 'validated';
      const [created] = await db
        .insert(aiMemory)
        .values({
          agentId: parsed.data.agentId ?? null,
          category: parsed.data.category,
          trustLevel: parsed.data.trustLevel,
          title: parsed.data.title,
          content: parsed.data.content,
          tags: parsed.data.tags,
          isActive: parsed.data.isActive,
          expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null,
          createdBy: req.profile!.id,
          validatedBy: isValidated ? req.profile!.id : null,
          validatedAt: isValidated ? now : null,
        })
        .returning();

      await writeAiAudit({
        actorType: 'admin',
        actorId: req.profile!.id,
        actorLabel: req.profile!.email,
        agentId: created.agentId,
        action: 'memory.created',
        summary: `Mémoire ajoutée (${created.trustLevel}) : ${created.title}`,
        ipAddress: getIp(req),
      });

      return res.status(201).json(created);
    } catch (error) {
      console.error('POST memory error:', error);
      return res.status(500).json({ error: 'Impossible d’enregistrer cette mémoire.' });
    }
  });

  app.patch('/api/admin/ai-manager/memory/:id', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const id = parseId(req);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const parsed = memoryInputSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: zodErr(parsed.error) });
    try {
      const [existing] = await db.select().from(aiMemory).where(eq(aiMemory.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Entrée mémoire introuvable.' });

      const nextTrust = parsed.data.trustLevel ?? existing.trustLevel;
      const promoting =
        (nextTrust === 'validated' || nextTrust === 'official') &&
        existing.trustLevel !== 'validated' &&
        existing.trustLevel !== 'official';

      const [updated] = await db
        .update(aiMemory)
        .set({
          agentId: parsed.data.agentId !== undefined ? parsed.data.agentId : existing.agentId,
          category: parsed.data.category ?? existing.category,
          trustLevel: nextTrust,
          title: parsed.data.title ?? existing.title,
          content: parsed.data.content ?? existing.content,
          tags: parsed.data.tags ?? existing.tags,
          isActive: parsed.data.isActive ?? existing.isActive,
          expiresAt:
            parsed.data.expiresAt !== undefined
              ? parsed.data.expiresAt
                ? new Date(parsed.data.expiresAt)
                : null
              : existing.expiresAt,
          validatedBy: promoting ? req.profile!.id : existing.validatedBy,
          validatedAt: promoting ? new Date() : existing.validatedAt,
          updatedAt: new Date(),
        })
        .where(eq(aiMemory.id, id))
        .returning();

      await writeAiAudit({
        actorType: 'admin',
        actorId: req.profile!.id,
        actorLabel: req.profile!.email,
        agentId: updated.agentId,
        action: promoting ? 'memory.validated' : 'memory.updated',
        summary: `Mémoire « ${updated.title} » ${promoting ? 'validée' : 'modifiée'}.`,
        ipAddress: getIp(req),
      });

      return res.json(updated);
    } catch (error) {
      console.error('PATCH memory error:', error);
      return res.status(500).json({ error: 'Modification impossible.' });
    }
  });

  app.delete('/api/admin/ai-manager/memory/:id', ...adminOnly, async (req: AuthRequest, res: Response) => {
    const id = parseId(req);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    try {
      const [existing] = await db.select().from(aiMemory).where(eq(aiMemory.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Entrée introuvable.' });
      await db.delete(aiMemory).where(eq(aiMemory.id, id));
      await writeAiAudit({
        actorType: 'admin',
        actorId: req.profile!.id,
        actorLabel: req.profile!.email,
        action: 'memory.deleted',
        summary: `Entrée mémoire supprimée : ${existing.title}`,
        ipAddress: getIp(req),
      });
      return res.json({ deleted: true });
    } catch (error) {
      console.error('DELETE memory error:', error);
      return res.status(500).json({ error: 'Suppression impossible.' });
    }
  });

  // =========================================================================
  // 7. NOTIFICATIONS & AUDIT LOGS
  // =========================================================================
  app.get('/api/admin/ai-manager/notifications', ...adminOnly, async (_req, res: Response) => {
    try {
      const [rows, agentRows] = await Promise.all([
        db.select().from(aiNotifications).orderBy(desc(aiNotifications.createdAt)).limit(150),
        db.select().from(aiAgents),
      ]);
      const agentMap = new Map(agentRows.map((a) => [a.id, a]));
      return res.json(
        rows.map((n) => {
          const ag = n.agentId ? agentMap.get(n.agentId) : undefined;
          return { ...n, agentCode: ag?.code ?? null, agentName: ag?.name ?? null };
        })
      );
    } catch (error) {
      console.error('GET ai notifications error:', error);
      return res.status(500).json({ error: 'Impossible de charger les notifications IA.' });
    }
  });

  app.patch('/api/admin/ai-manager/notifications/:id/read', ...adminOnly, async (req, res: Response) => {
    const id = parseId(req);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    await db
      .update(aiNotifications)
      .set({ isRead: true, readAt: new Date() })
      .where(eq(aiNotifications.id, id));
    return res.json({ ok: true });
  });

  app.post('/api/admin/ai-manager/notifications/read-all', ...adminOnly, async (_req, res: Response) => {
    await db
      .update(aiNotifications)
      .set({ isRead: true, readAt: new Date() })
      .where(eq(aiNotifications.isRead, false));
    return res.json({ ok: true });
  });

  app.get('/api/admin/ai-manager/audit-logs', ...adminOnly, async (_req, res: Response) => {
    try {
      const [rows, agentRows] = await Promise.all([
        db.select().from(aiAuditLogs).orderBy(desc(aiAuditLogs.createdAt)).limit(250),
        db.select().from(aiAgents),
      ]);
      const agentMap = new Map(agentRows.map((a) => [a.id, a]));
      return res.json(
        rows.map((l) => {
          const ag = l.agentId ? agentMap.get(l.agentId) : undefined;
          return { ...l, agentCode: ag?.code ?? null, agentName: ag?.name ?? null };
        })
      );
    } catch (error) {
      console.error('GET ai audit logs error:', error);
      return res.status(500).json({ error: 'Impossible de charger le journal d’audit IA.' });
    }
  });

  // =========================================================================
  // 8. SYSTEM SETTINGS (NO API KEY INPUTS — READ-ONLY ENV DETECTION)
  // =========================================================================
  app.get('/api/admin/ai-manager/settings', ...adminOnly, async (_req, res: Response) => {
    try {
      await ensureAiManagerSeeded();
      const settings = await getAiSystemSettingsRow();
      return res.json({
        ...settings,
        providersStatus: getProvidersStatus(),
      });
    } catch (error) {
      console.error('GET ai settings error:', error);
      return res.status(500).json({ error: 'Impossible de charger les paramètres IA.' });
    }
  });

  app.patch(
    '/api/admin/ai-manager/settings',
    ...adminOnly,
    async (req: AuthRequest, res: Response) => {
      const parsed = updateSettingsSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: zodErr(parsed.error) });
      try {
        const current = await getAiSystemSettingsRow();
        const [updated] = await db
          .update(aiSystemSettings)
          .set({
            ...parsed.data,
            updatedBy: req.profile!.id,
            updatedAt: new Date(),
          })
          .where(eq(aiSystemSettings.id, current.id))
          .returning();

        await writeAiAudit({
          actorType: 'admin',
          actorId: req.profile!.id,
          actorLabel: req.profile!.email,
          action: 'settings.updated',
          severity: parsed.data.globalEnabled === false ? 'warning' : 'info',
          summary: `Paramètres globaux IA mis à jour (système ${
            updated.globalEnabled ? 'actif' : 'désactivé'
          }, worker ${updated.backgroundWorkerEnabled ? 'actif' : 'en pause'}).`,
          metadata: parsed.data,
          ipAddress: getIp(req),
        });

        return res.json({
          ...updated,
          providersStatus: getProvidersStatus(),
        });
      } catch (error) {
        console.error('PATCH ai settings error:', error);
        return res.status(500).json({ error: 'Impossible d’enregistrer les paramètres IA.' });
      }
    }
  );

  // =========================================================================
  // 9. USAGE & COST ANALYTICS (100% REAL usageMetadata LEDGER)
  // =========================================================================
  app.get('/api/admin/ai-manager/usage', ...adminOnly, async (req, res: Response) => {
    try {
      await ensureAiManagerSeeded();
      const rawDays = Number(req.query.days || 30);
      const periodDays = [7, 14, 30, 90].includes(rawDays) ? rawDays : 30;
      const now = new Date();
      const since = new Date(now.getTime() - periodDays * 86_400_000);
      const todayStart = new Date(now);
      todayStart.setUTCHours(0, 0, 0, 0);

      const [settings, rows, agentRows, [todayMissionsRow]] = await Promise.all([
        getAiSystemSettingsRow(),
        db
          .select()
          .from(aiUsage)
          .where(gte(aiUsage.createdAt, since))
          .orderBy(desc(aiUsage.createdAt)),
        db.select().from(aiAgents),
        db
          .select({ cnt: sql<number>`count(*)::int` })
          .from(aiMissions)
          .where(gte(aiMissions.startedAt, todayStart)),
      ]);

      const agentMap = new Map(agentRows.map((a) => [a.id, a]));
      const dayBuckets = new Map<
        string,
        { date: string; label: string; calls: number; totalTokens: number; estimatedCostXaf: number; errors: number }
      >();

      for (let i = periodDays - 1; i >= 0; i--) {
        const d = new Date(now.getTime() - i * 86_400_000);
        const key = d.toISOString().slice(0, 10);
        const label = `${String(d.getUTCDate()).padStart(2, '0')}/${String(
          d.getUTCMonth() + 1
        ).padStart(2, '0')}`;
        dayBuckets.set(key, {
          date: key,
          label,
          calls: 0,
          totalTokens: 0,
          estimatedCostXaf: 0,
          errors: 0,
        });
      }

      const byAgentMap = new Map<
        string,
        {
          agentId: number | null;
          agentCode: string;
          agentName: string;
          color: string;
          calls: number;
          totalTokens: number;
          usdMicros: number;
          estimatedCostXaf: number;
          errors: number;
        }
      >();

      for (const a of agentRows) {
        byAgentMap.set(a.code, {
          agentId: a.id,
          agentCode: a.code,
          agentName: a.name,
          color: a.accentColor,
          calls: 0,
          totalTokens: 0,
          usdMicros: 0,
          estimatedCostXaf: 0,
          errors: 0,
        });
      }

      let promptTokens = 0;
      let completionTokens = 0;
      let thoughtsTokens = 0;
      let totalTokens = 0;
      let usdMicros = 0;
      let costXaf = 0;
      let latencySum = 0;
      let successfulCalls = 0;
      let failedCalls = 0;

      for (const r of rows) {
        promptTokens += r.promptTokens;
        completionTokens += r.completionTokens;
        thoughtsTokens += r.thoughtsTokens;
        totalTokens += r.totalTokens;
        usdMicros += r.estimatedCostUsdMicros;
        costXaf += r.estimatedCostXaf;
        latencySum += r.latencyMs;
        if (r.success) successfulCalls++;
        else failedCalls++;

        const dayKey = new Date(r.createdAt).toISOString().slice(0, 10);
        const b = dayBuckets.get(dayKey);
        if (b) {
          b.calls++;
          b.totalTokens += r.totalTokens;
          b.estimatedCostXaf += r.estimatedCostXaf;
          if (!r.success) b.errors++;
        }

        const ag = r.agentId ? agentMap.get(r.agentId) : undefined;
        const aKey = ag?.code || 'system';
        const cur = byAgentMap.get(aKey) ?? {
          agentId: null,
          agentCode: 'system',
          agentName: 'Système / Routage',
          color: '#64748B',
          calls: 0,
          totalTokens: 0,
          usdMicros: 0,
          estimatedCostXaf: 0,
          errors: 0,
        };
        cur.calls++;
        cur.totalTokens += r.totalTokens;
        cur.usdMicros += r.estimatedCostUsdMicros;
        cur.estimatedCostXaf += r.estimatedCostXaf;
        if (!r.success) cur.errors++;
        byAgentMap.set(aKey, cur);
      }

      const todayRows = rows.filter((r) => new Date(r.createdAt) >= todayStart);

      return res.json({
        periodDays,
        totals: {
          calls: rows.length,
          successfulCalls,
          failedCalls,
          promptTokens,
          completionTokens,
          thoughtsTokens,
          totalTokens,
          estimatedCostUsd: Number((usdMicros / 1_000_000).toFixed(4)),
          estimatedCostXaf: costXaf,
          avgLatencyMs: rows.length > 0 ? Math.round(latencySum / rows.length) : 0,
        },
        today: {
          calls: todayRows.length,
          tokens: todayRows.reduce((s, r) => s + r.totalTokens, 0),
          missions: todayMissionsRow?.cnt ?? 0,
          estimatedCostXaf: todayRows.reduce((s, r) => s + r.estimatedCostXaf, 0),
          dailyTokenLimit: settings.globalDailyTokenLimit,
          dailyMissionLimit: settings.globalDailyMissionLimit,
        },
        byDay: Array.from(dayBuckets.values()),
        byAgent: Array.from(byAgentMap.values()).map((x) => ({
          agentId: x.agentId,
          agentCode: x.agentCode,
          agentName: x.agentName,
          color: x.color,
          calls: x.calls,
          totalTokens: x.totalTokens,
          estimatedCostUsd: Number((x.usdMicros / 1_000_000).toFixed(4)),
          estimatedCostXaf: x.estimatedCostXaf,
          errors: x.errors,
        })),
        recentCalls: rows.slice(0, 40).map((r) => ({
          id: r.id,
          agentName: (r.agentId ? agentMap.get(r.agentId)?.name : null) || 'Système',
          provider: r.provider,
          model: r.model,
          operationType: r.operationType,
          promptTokens: r.promptTokens,
          completionTokens: r.completionTokens,
          totalTokens: r.totalTokens,
          estimatedCostXaf: r.estimatedCostXaf,
          latencyMs: r.latencyMs,
          success: r.success,
          errorCode: r.errorCode || null,
          createdAt: r.createdAt,
        })),
        pricingNote: `Estimation transparente basée sur les tokens réels (usageMetadata) au barème configurable : $${settings.inputTokenPricePerMillionUsd}/1M entrée, $${settings.outputTokenPricePerMillionUsd}/1M sortie, taux 1 USD = ${settings.usdToXafRate} FCFA.`,
      });
    } catch (error) {
      console.error('GET ai usage error:', error);
      return res.status(500).json({ error: 'Impossible de charger les statistiques d’usage.' });
    }
  });

  // =========================================================================
  // 10. PUBLIC VISITOR ASSISTANT — LUDO AI CLIENT
  // =========================================================================
  app.get('/api/ai/client/status', async (_req, res: Response) => {
    try {
      await ensureAiManagerSeeded();
      const [settings, [agent]] = await Promise.all([
        getAiSystemSettingsRow(),
        db.select().from(aiAgents).where(eq(aiAgents.code, 'client')).limit(1),
      ]);
      const providers = getProvidersStatus();
      const providerReady =
        agent?.provider === 'openai'
          ? providers.openai.configured
          : agent?.provider === 'anthropic'
            ? providers.anthropic.configured
            : providers.gemini.configured;

      return res.json({
        available: Boolean(settings.globalEnabled && agent?.status === 'active' && providerReady),
        agentStatus: !settings.globalEnabled ? 'disabled' : agent?.status || 'disabled',
        canRegisterQuote: Boolean(agent && agent.status === 'active' && agent.autonomyLevel >= 2),
        agentName: agent?.name || 'LUDO AI CLIENT',
      });
    } catch {
      return res.json({ available: false, agentStatus: 'disabled', canRegisterQuote: false });
    }
  });

  app.post(
    '/api/ai/client/chat',
    publicAiLimiter,
    optionalAuth,
    async (req: AuthRequest, res: Response) => {
      const parsed = publicClientChatSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: zodErr(parsed.error) });

      const sessionKey =
        parsed.data.sessionKey || `pub_${crypto.randomBytes(12).toString('hex')}`;

      try {
        const result = await runPublicClientChat({
          message: parsed.data.message,
          sessionKey,
          userId: req.profile?.id ?? null,
          ipAddress: getIp(req),
        });
        return res.json({ ...result, sessionKey });
      } catch (error) {
        const status = (error as { statusCode?: number })?.statusCode || 502;
        return res.status(status).json({
          error:
            error instanceof Error
              ? error.message
              : 'Assistant client momentanément indisponible.',
        });
      }
    }
  );

  app.post(
    '/api/ai/client/quote',
    publicAiLimiter,
    optionalAuth,
    async (req: AuthRequest, res: Response) => {
      const parsed = publicClientQuoteSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: zodErr(parsed.error) });
      try {
        await ensureAiManagerSeeded();
        const [agent] = await db
          .select()
          .from(aiAgents)
          .where(eq(aiAgents.code, 'client'))
          .limit(1);
        if (!agent || agent.status !== 'active' || agent.autonomyLevel < 2) {
          return res.status(403).json({
            error:
              'L’enregistrement direct de devis par l’assistant est désactivé. Utilisez la page Solutions / Devis.',
          });
        }

        const referenceCode = generateReference('DEV');
        const [created] = await db
          .insert(serviceRequests)
          .values({
            referenceCode,
            userId: req.profile?.id ?? null,
            fullName: parsed.data.fullName,
            company: parsed.data.company,
            email: parsed.data.email,
            phone: parsed.data.phone,
            serviceType: parsed.data.serviceType,
            estimatedBudget: parsed.data.estimatedBudget,
            requestedDeadline: parsed.data.requestedDeadline,
            description: `${parsed.data.description}\n\n[Source : enregistré via LUDO AI CLIENT]`,
            requestStatus: 'new',
          })
          .returning();

        await notifyAllAdmins({
          title: `Nouveau devis via LUDO AI CLIENT (${referenceCode})`,
          message: `${parsed.data.fullName} — ${parsed.data.serviceType}`,
          kind: 'system',
        }).catch(() => undefined);

        await writeAiAudit({
          actorType: req.profile ? 'user' : 'visitor',
          actorId: req.profile?.id ?? null,
          actorLabel: parsed.data.email,
          agentId: agent.id,
          action: 'client.quote_registered',
          summary: `Demande de devis ${referenceCode} enregistrée par LUDO AI CLIENT (${parsed.data.serviceType}).`,
          ipAddress: getIp(req),
        });

        dispatchAiEvent(
          'new_service_request',
          created.id,
          `${referenceCode} — ${parsed.data.fullName} (${parsed.data.serviceType})`,
          {
            serviceRequestId: created.id,
            referenceCode,
            serviceType: parsed.data.serviceType,
            estimatedBudget: parsed.data.estimatedBudget,
          }
        );

        return res.status(201).json({
          referenceCode,
          id: created.id,
          message: `Votre demande de devis (${referenceCode}) a bien été enregistrée. L’équipe LUDO_CONSULTING la validera rapidement.`,
        });
      } catch (error) {
        console.error('POST /api/ai/client/quote error:', error);
        return res.status(500).json({ error: 'Impossible d’enregistrer la demande de devis.' });
      }
    }
  );

  // =========================================================================
  // 11. AUTHENTICATED LEARNER TUTOR — LUDO AI ACADEMY (STRICT USER ISOLATION)
  // =========================================================================
  app.get('/api/ai/academy/status', requireAuth, async (_req, res: Response) => {
    try {
      await ensureAiManagerSeeded();
      const [settings, [agent]] = await Promise.all([
        getAiSystemSettingsRow(),
        db.select().from(aiAgents).where(eq(aiAgents.code, 'academy')).limit(1),
      ]);
      const providers = getProvidersStatus();
      const providerReady =
        agent?.provider === 'openai'
          ? providers.openai.configured
          : agent?.provider === 'anthropic'
            ? providers.anthropic.configured
            : providers.gemini.configured;
      return res.json({
        available: Boolean(settings.globalEnabled && agent?.status === 'active' && providerReady),
        agentStatus: !settings.globalEnabled ? 'disabled' : agent?.status || 'disabled',
        agentName: agent?.name || 'LUDO AI ACADEMY',
      });
    } catch {
      return res.json({ available: false, agentStatus: 'disabled' });
    }
  });

  app.get('/api/ai/academy/conversations', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(aiConversations)
        .where(
          and(
            eq(aiConversations.userId, req.profile!.id),
            eq(aiConversations.channel, 'learner_academy')
          )
        )
        .orderBy(desc(aiConversations.lastMessageAt))
        .limit(25);
      return res.json(rows);
    } catch (error) {
      console.error('GET academy conversations error:', error);
      return res.status(500).json({ error: 'Impossible de charger vos conversations.' });
    }
  });

  app.get(
    '/api/ai/academy/conversations/:id/messages',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const id = parseId(req);
      if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
      try {
        const [conv] = await db
          .select({ id: aiConversations.id })
          .from(aiConversations)
          .where(
            and(
              eq(aiConversations.id, id),
              eq(aiConversations.userId, req.profile!.id),
              eq(aiConversations.channel, 'learner_academy')
            )
          )
          .limit(1);
        if (!conv) return res.status(404).json({ error: 'Conversation introuvable.' });

        const msgs = await db
          .select({
            id: aiMessages.id,
            conversationId: aiMessages.conversationId,
            role: aiMessages.role,
            content: aiMessages.content,
            totalTokens: aiMessages.totalTokens,
            modelUsed: aiMessages.modelUsed,
            createdAt: aiMessages.createdAt,
          })
          .from(aiMessages)
          .where(eq(aiMessages.conversationId, id))
          .orderBy(asc(aiMessages.createdAt))
          .limit(100);
        return res.json(msgs);
      } catch (error) {
        console.error('GET academy messages error:', error);
        return res.status(500).json({ error: 'Impossible de charger les messages.' });
      }
    }
  );

  app.post(
    '/api/ai/academy/chat',
    requireAuth,
    learnerAiLimiter,
    async (req: AuthRequest, res: Response) => {
      const parsed = learnerChatSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: zodErr(parsed.error) });
      try {
        const result = await runLearnerAcademyChat({
          userId: req.profile!.id,
          userEmail: req.profile!.email,
          userName: req.profile!.fullName || req.profile!.email,
          message: parsed.data.message,
          conversationId: parsed.data.conversationId ?? null,
          courseId: parsed.data.courseId ?? null,
          learnerLevel: parsed.data.learnerLevel,
        });
        return res.json(result);
      } catch (error) {
        const status = (error as { statusCode?: number })?.statusCode || 502;
        return res.status(status).json({
          error:
            error instanceof Error
              ? error.message
              : 'Assistant pédagogique momentanément indisponible.',
        });
      }
    }
  );

  // =========================================================================
  // 12. EXTERNAL CRON WEBHOOK (Vercel Cron / Cloud Scheduler compatible)
  // =========================================================================
  app.post('/api/cron/ai-tick', async (req: Request, res: Response) => {
    const configuredSecret = process.env.CRON_SECRET?.trim();
    if (!configuredSecret) {
      return res.status(503).json({
        error:
          'CRON_SECRET non configuré sur le serveur. Le worker interne Express reste actif ; ajoutez CRON_SECRET pour déclencher via un cron externe.',
      });
    }

    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const headerSecret =
      bearer || (typeof req.headers['x-cron-secret'] === 'string' ? req.headers['x-cron-secret'].trim() : '');

    if (!headerSecret || !timingSafeCompare(headerSecret, configuredSecret)) {
      return res.status(401).json({ error: 'Jeton Cron invalide.' });
    }

    try {
      const result = await runDueAiSchedules();
      return res.json(result);
    } catch (error) {
      console.error('POST /api/cron/ai-tick error:', error);
      return res.status(500).json({ error: 'Échec du tick planifié.' });
    }
  });
}
