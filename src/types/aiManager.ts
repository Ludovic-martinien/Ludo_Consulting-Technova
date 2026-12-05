export type AiAgentCode = 'admin' | 'client' | 'academy' | 'business' | 'guardian';
export type AiAgentStatus = 'active' | 'paused' | 'disabled';
export type AiAutonomyLevel = 1 | 2 | 3;
export type AiProvider = 'gemini' | 'openai' | 'anthropic';
export type AiThinkingLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export type AiMissionStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'failed'
  | 'awaiting_approval'
  | 'cancelled';

export type AiMissionPriority = 'low' | 'normal' | 'high' | 'urgent';

export type AiApprovalStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'clarification_requested'
  | 'executed';

export type AiNotificationSeverity = 'info' | 'attention' | 'important' | 'critical';

export type AiMemoryCategory =
  | 'official_info'
  | 'validated_instruction'
  | 'internal_procedure'
  | 'admin_decision'
  | 'preference'
  | 'temporary_context'
  | 'ai_proposal';

export type AiMemoryTrustLevel = 'official' | 'validated' | 'temporary' | 'ai_proposal';

export interface AiSystemSettingsRecord {
  id: number;
  key: string;
  globalEnabled: boolean;
  backgroundWorkerEnabled: boolean;
  workerIntervalSeconds: number;
  defaultProvider: AiProvider;
  defaultModel: string;
  defaultThinkingLevel: AiThinkingLevel;
  globalDailyTokenLimit: number;
  globalDailyMissionLimit: number;
  maxRequestsPerMinute: number;
  usdToXafRate: number;
  inputTokenPricePerMillionUsd: string;
  outputTokenPricePerMillionUsd: string;
  notifyOnApproval: boolean;
  notifyOnCriticalAnomaly: boolean;
  notifyOnAgentError: boolean;
  notifyOnReport: boolean;
  dedupeWindowMinutes: number;
  updatedAt: string;
  providersStatus?: {
    gemini: { configured: boolean; label: string; activeModels: string[] };
    openai: { configured: boolean; label: string; activeModels: string[] };
    anthropic: { configured: boolean; label: string; activeModels: string[] };
    cronSecretConfigured: boolean;
  };
}

export interface AiAgentPermissionRecord {
  id: number;
  agentId: number;
  permissionKey: string;
  label: string;
  description: string;
  category: 'read' | 'draft' | 'write' | 'notify' | 'report' | 'sensitive';
  isAllowed: boolean;
  requiresApproval: boolean;
  minAutonomyLevel: number;
  isHardLocked: boolean;
  updatedAt: string;
}

export interface AiAgentRecord {
  id: number;
  code: AiAgentCode;
  name: string;
  roleTitle: string;
  description: string;
  missionStatement: string;
  responsibilities: string[];
  avatarIcon: string;
  accentColor: string;
  status: AiAgentStatus;
  autonomyLevel: AiAutonomyLevel;
  provider: AiProvider;
  model: string;
  thinkingLevel: AiThinkingLevel;
  maxDailyMissions: number;
  maxDailyTokens: number;
  maxStepsPerMission: number;
  systemPromptExtra: string;
  config: Record<string, unknown>;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
  permissions?: AiAgentPermissionRecord[];
  stats?: {
    totalMissions: number;
    completedMissions: number;
    failedMissions: number;
    awaitingApproval: number;
    todayMissions: number;
    todayTokens: number;
    totalTokens: number;
    estimatedCostXaf: number;
  };
}

export interface AiMissionLogRecord {
  id: number;
  missionId: number;
  agentId: number;
  level: 'info' | 'warn' | 'error' | 'tool';
  stepNumber: number;
  toolName: string | null;
  message: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AiMissionRecord {
  id: number;
  referenceCode: string;
  agentId: number;
  agentCode?: AiAgentCode;
  agentName?: string;
  agentColor?: string;
  requestedBy: number | null;
  triggerType: 'manual' | 'event' | 'schedule' | 'visitor' | 'learner';
  triggerEvent: string | null;
  title: string;
  description: string;
  priority: AiMissionPriority;
  status: AiMissionStatus;
  autonomySnapshot: number;
  inputPayload: Record<string, unknown>;
  resultSummary: string | null;
  resultMarkdown: string | null;
  resultData: Record<string, unknown>;
  proposedAction: Record<string, unknown> | null;
  errorMessage: string | null;
  attempts: number;
  maxAttempts: number;
  durationMs: number | null;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsdMicros: number;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  logs?: AiMissionLogRecord[];
}

export interface AiApprovalRecord {
  id: number;
  referenceCode: string;
  missionId: number;
  missionReference?: string;
  missionTitle?: string;
  agentId: number;
  agentCode?: AiAgentCode;
  agentName?: string;
  agentColor?: string;
  actionType: string;
  title: string;
  contextSummary: string;
  proposedActionSummary: string;
  affectedEntityType: string | null;
  affectedEntityId: string | null;
  payload: Record<string, unknown>;
  editedPayload: Record<string, unknown> | null;
  possibleConsequences: string;
  expectedOutcome: string;
  status: AiApprovalStatus;
  adminNote: string | null;
  clarificationQuestion: string | null;
  reviewedBy: number | null;
  reviewerName?: string | null;
  reviewedAt: string | null;
  executedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AiScheduleRecord {
  id: number;
  code: string;
  agentId: number;
  agentCode?: AiAgentCode;
  agentName?: string;
  name: string;
  description: string;
  scheduleType: 'cron' | 'event';
  cronFrequency: 'hourly' | 'daily' | 'weekly' | 'monthly' | null;
  runHourUtc: number | null;
  runDayOfWeek: number | null;
  runDayOfMonth: number | null;
  eventTrigger: string | null;
  missionPromptTemplate: string;
  priority: AiMissionPriority;
  isEnabled: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastStatus: string | null;
  lastError: string | null;
  runCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AiMemoryRecord {
  id: number;
  agentId: number | null;
  agentCode?: AiAgentCode | null;
  agentName?: string | null;
  category: AiMemoryCategory;
  trustLevel: AiMemoryTrustLevel;
  title: string;
  content: string;
  tags: string[];
  isActive: boolean;
  expiresAt: string | null;
  createdBy: number | null;
  validatedBy: number | null;
  validatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AiNotificationRecord {
  id: number;
  dedupeKey: string | null;
  agentId: number | null;
  agentCode?: AiAgentCode | null;
  agentName?: string | null;
  missionId: number | null;
  approvalId: number | null;
  severity: AiNotificationSeverity;
  category: string;
  title: string;
  message: string;
  metadata: Record<string, unknown>;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface AiAuditLogRecord {
  id: number;
  actorType: string;
  actorId: number | null;
  actorLabel: string;
  agentId: number | null;
  agentCode?: AiAgentCode | null;
  agentName?: string | null;
  missionId: number | null;
  approvalId: number | null;
  action: string;
  severity: 'info' | 'warning' | 'critical';
  summary: string;
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  createdAt: string;
}

export interface AiUsageSummaryResponse {
  periodDays: number;
  totals: {
    calls: number;
    successfulCalls: number;
    failedCalls: number;
    promptTokens: number;
    completionTokens: number;
    thoughtsTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
    estimatedCostXaf: number;
    avgLatencyMs: number;
  };
  today: {
    calls: number;
    tokens: number;
    missions: number;
    estimatedCostXaf: number;
    dailyTokenLimit: number;
    dailyMissionLimit: number;
  };
  byDay: Array<{
    date: string;
    label: string;
    calls: number;
    totalTokens: number;
    estimatedCostXaf: number;
    errors: number;
  }>;
  byAgent: Array<{
    agentId: number | null;
    agentCode: string;
    agentName: string;
    color: string;
    calls: number;
    totalTokens: number;
    estimatedCostUsd: number;
    estimatedCostXaf: number;
    errors: number;
  }>;
  recentCalls: Array<{
    id: number;
    agentName: string;
    provider: string;
    model: string;
    operationType: string;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    estimatedCostXaf: number;
    latencyMs: number;
    success: boolean;
    errorCode: string | null;
    createdAt: string;
  }>;
  pricingNote: string;
}

export interface AiDashboardOverviewResponse {
  generatedAt: string;
  system: {
    globalEnabled: boolean;
    backgroundWorkerEnabled: boolean;
    workerRunning: boolean;
    lastWorkerTickAt: string | null;
    geminiConfigured: boolean;
    openaiConfigured: boolean;
    anthropicConfigured: boolean;
    cronSecretConfigured: boolean;
    defaultProvider: string;
    defaultModel: string;
    usdToXafRate: number;
  };
  kpis: {
    totalAgents: number;
    activeAgents: number;
    pausedAgents: number;
    disabledAgents: number;
    totalMissions: number;
    completedMissions: number;
    runningMissions: number;
    pendingMissions: number;
    awaitingApprovalMissions: number;
    failedMissions: number;
    cancelledMissions: number;
    successRatePct: number | null;
    pendingApprovals: number;
    unreadNotifications: number;
    alertsBySeverity: {
      info: number;
      attention: number;
      important: number;
      critical: number;
    };
    totalApiCalls30d: number;
    totalTokens30d: number;
    todayTokens: number;
    dailyTokenLimit: number;
    estimatedCostUsd30d: number;
    estimatedCostXaf30d: number;
    activeAutomations: number;
    validatedMemories: number;
  };
  agents: AiAgentRecord[];
  recentMissions: AiMissionRecord[];
  recentAlerts: AiNotificationRecord[];
  recentAudit: AiAuditLogRecord[];
}

export interface AiConversationRecord {
  id: number;
  referenceCode: string;
  agentId: number;
  agentCode?: AiAgentCode;
  channel: string;
  title: string;
  contextEntityType: string | null;
  contextEntityId: string | null;
  status: string;
  lastMessageAt: string;
  createdAt: string;
}

export interface AiMessageRecord {
  id: number;
  conversationId: number;
  role: 'user' | 'assistant' | 'system';
  content: string;
  totalTokens: number;
  modelUsed: string | null;
  createdAt: string;
}
