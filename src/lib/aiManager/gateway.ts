import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { eq, gte, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { aiSystemSettings, aiUsage } from '../../db/schema.ts';

export type GatewayProvider = 'gemini' | 'openai' | 'anthropic';

export interface GatewayCallInput {
  provider?: GatewayProvider;
  model?: string;
  thinkingLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
  systemInstruction: string;
  contents:
    | string
    | Array<{
        role: 'user' | 'model';
        parts: Array<{ text: string }>;
      }>;
  responseMimeType?: 'text/plain' | 'application/json';
  agentId?: number | null;
  missionId?: number | null;
  conversationId?: number | null;
  operationType: 'mission' | 'routing' | 'chat' | 'report' | 'event' | 'guardian';
}

export interface GatewayCallResult {
  text: string;
  provider: GatewayProvider;
  model: string;
  promptTokens: number;
  completionTokens: number;
  thoughtsTokens: number;
  totalTokens: number;
  estimatedCostUsdMicros: number;
  estimatedCostXaf: number;
  latencyMs: number;
}

// Allowed safe active Gemini models (never deprecated models; default stays free-tier friendly)
export const SUPPORTED_GEMINI_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
] as const;

export const SUPPORTED_OPENAI_MODELS = ['gpt-4o-mini', 'gpt-4.1-mini'] as const;
export const SUPPORTED_ANTHROPIC_MODELS = ['claude-3-5-haiku-latest', 'claude-3-7-sonnet-latest'] as const;

// In-memory sliding window rate limiter for outbound AI calls
const recentCallTimestamps: number[] = [];

function checkAndRecordOutboundRate(maxPerMinute: number): void {
  const now = Date.now();
  const cutoff = now - 60_000;
  while (recentCallTimestamps.length > 0 && recentCallTimestamps[0] < cutoff) {
    recentCallTimestamps.shift();
  }
  if (recentCallTimestamps.length >= Math.max(1, maxPerMinute)) {
    const err = new Error(
      `Limite de sécurité atteinte (${maxPerMinute} appels IA/minute). Réessayez dans quelques instants.`
    ) as Error & { statusCode?: number; errorCode?: string };
    err.statusCode = 429;
    err.errorCode = 'LOCAL_RPM_LIMIT';
    throw err;
  }
  recentCallTimestamps.push(now);
}

export function getProvidersStatus() {
  return {
    gemini: {
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      label: 'Google Gemini (@google/genai)',
      activeModels: [...SUPPORTED_GEMINI_MODELS],
    },
    openai: {
      configured: Boolean(process.env.OPENAI_API_KEY?.trim()),
      label: 'OpenAI (adaptateur extensible)',
      activeModels: [...SUPPORTED_OPENAI_MODELS],
    },
    anthropic: {
      configured: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
      label: 'Anthropic Claude (adaptateur extensible)',
      activeModels: [...SUPPORTED_ANTHROPIC_MODELS],
    },
    cronSecretConfigured: Boolean(process.env.CRON_SECRET?.trim()),
  };
}

export async function getAiSystemSettingsRow() {
  const [existing] = await db
    .select()
    .from(aiSystemSettings)
    .where(eq(aiSystemSettings.key, 'main'))
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(aiSystemSettings)
    .values({ key: 'main' })
    .onConflictDoNothing()
    .returning();
  if (created) return created;

  const [fallback] = await db
    .select()
    .from(aiSystemSettings)
    .where(eq(aiSystemSettings.key, 'main'))
    .limit(1);
  return fallback;
}

export function estimateCostFromTokens(
  promptTokens: number,
  completionTokens: number,
  thoughtsTokens: number,
  settings: {
    inputTokenPricePerMillionUsd: string;
    outputTokenPricePerMillionUsd: string;
    usdToXafRate: number;
  }
): { usdMicros: number; xaf: number } {
  const inPrice = Number(settings.inputTokenPricePerMillionUsd) || 0.15;
  const outPrice = Number(settings.outputTokenPricePerMillionUsd) || 0.6;
  const fx = settings.usdToXafRate || 610;
  const outputTotal = Math.max(0, completionTokens) + Math.max(0, thoughtsTokens);
  const costUsd = (Math.max(0, promptTokens) * inPrice + outputTotal * outPrice) / 1_000_000;
  const usdMicros = Math.round(costUsd * 1_000_000);
  const xaf = Math.round(costUsd * fx);
  return { usdMicros, xaf };
}

function resolveThinkingLevel(level: string | undefined, model: string): ThinkingLevel | undefined {
  if (model === 'gemini-3.1-flash-lite') {
    return ThinkingLevel.MINIMAL;
  }
  switch ((level || 'LOW').toUpperCase()) {
    case 'HIGH':
      return ThinkingLevel.HIGH;
    case 'MEDIUM':
      return ThinkingLevel.MEDIUM;
    default:
      return ThinkingLevel.LOW;
  }
}

function classifyProviderError(err: unknown): {
  statusCode: number;
  errorCode: string;
  message: string;
  retryable: boolean;
} {
  const raw = err instanceof Error ? err.message : String(err);
  const explicitStatus = (err as { statusCode?: number; status?: number })?.statusCode ??
    (err as { status?: number })?.status;

  if (explicitStatus === 503 || raw.includes('absente côté serveur')) {
    return { statusCode: 503, errorCode: 'PROVIDER_NOT_CONFIGURED', message: raw, retryable: false };
  }
  if (explicitStatus === 429 || /RESOURCE_EXHAUSTED|429|quota|rate limit/i.test(raw)) {
    return {
      statusCode: 429,
      errorCode: 'RESOURCE_EXHAUSTED',
      message:
        'Quota du fournisseur IA temporairement atteint (429). Patientez quelques instants ou vérifiez votre forfait API.',
      retryable: true,
    };
  }
  if (explicitStatus === 403 || /PERMISSION_DENIED|API_KEY_INVALID|401|403/i.test(raw)) {
    return {
      statusCode: 502,
      errorCode: 'AUTH_OR_PERMISSION_ERROR',
      message:
        'Le fournisseur IA a refusé la clé configurée côté serveur. Vérifiez le secret dans Settings > Secrets.',
      retryable: false,
    };
  }
  if (/503|500|UNAVAILABLE|timeout|ECONNRESET|fetch failed/i.test(raw)) {
    return {
      statusCode: 502,
      errorCode: 'UPSTREAM_TRANSIENT',
      message: `Service IA momentanément indisponible : ${raw.slice(0, 220)}`,
      retryable: true,
    };
  }
  return {
    statusCode: 502,
    errorCode: 'UPSTREAM_ERROR',
    message: `Erreur du fournisseur IA : ${raw.slice(0, 280)}`,
    retryable: false,
  };
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function invokeGemini(
  input: GatewayCallInput,
  model: string
): Promise<{
  text: string;
  promptTokens: number;
  completionTokens: number;
  thoughtsTokens: number;
  totalTokens: number;
}> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'Clé GEMINI_API_KEY absente côté serveur. Configurez-la dans Settings > Secrets.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const safeModel = (SUPPORTED_GEMINI_MODELS as readonly string[]).includes(model)
    ? model
    : 'gemini-4-hydrogen';

  const thinkingLevel = resolveThinkingLevel(input.thinkingLevel, safeModel);

  const response = await ai.models.generateContent({
    model: safeModel,
    contents: input.contents,
    config: {
      systemInstruction: input.systemInstruction,
      ...(input.responseMimeType ? { responseMimeType: input.responseMimeType } : {}),
      ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
    },
  });

  const text = (response.text ?? '').trim();
  const usage = response.usageMetadata;
  const promptTokens = Number(usage?.promptTokenCount ?? 0);
  const completionTokens = Number(usage?.candidatesTokenCount ?? 0);
  const thoughtsTokens = Number(usage?.thoughtsTokenCount ?? 0);
  const totalTokens = Number(
    usage?.totalTokenCount ?? promptTokens + completionTokens + thoughtsTokens
  );

  if (!text) {
    throw new Error('Réponse vide renvoyée par Gemini.');
  }

  return { text, promptTokens, completionTokens, thoughtsTokens, totalTokens };
}

async function invokeOpenAiCompatible(
  input: GatewayCallInput,
  model: string
): Promise<{
  text: string;
  promptTokens: number;
  completionTokens: number;
  thoughtsTokens: number;
  totalTokens: number;
}> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'Fournisseur OpenAI sélectionné mais OPENAI_API_KEY est absente côté serveur. Basculez sur Google Gemini ou configurez le secret.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: input.systemInstruction },
  ];
  if (typeof input.contents === 'string') {
    messages.push({ role: 'user', content: input.contents });
  } else {
    for (const msg of input.contents) {
      messages.push({
        role: msg.role === 'model' ? 'assistant' : 'user',
        content: msg.parts.map((p) => p.text).join('\n'),
      });
    }
  }

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: model || 'gpt-4o-mini',
      messages,
      ...(input.responseMimeType === 'application/json'
        ? { response_format: { type: 'json_object' } }
        : {}),
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    const err = new Error(`OpenAI HTTP ${res.status}: ${errText.slice(0, 200)}`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  };
  const text = (data.choices?.[0]?.message?.content ?? '').trim();
  const promptTokens = Number(data.usage?.prompt_tokens ?? 0);
  const completionTokens = Number(data.usage?.completion_tokens ?? 0);
  const totalTokens = Number(data.usage?.total_tokens ?? promptTokens + completionTokens);
  if (!text) throw new Error('Réponse vide renvoyée par OpenAI.');
  return { text, promptTokens, completionTokens, thoughtsTokens: 0, totalTokens };
}

async function invokeAnthropic(
  input: GatewayCallInput,
  model: string
): Promise<{
  text: string;
  promptTokens: number;
  completionTokens: number;
  thoughtsTokens: number;
  totalTokens: number;
}> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'Fournisseur Anthropic sélectionné mais ANTHROPIC_API_KEY est absente côté serveur. Basculez sur Google Gemini ou configurez le secret.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  const messages: Array<{ role: 'user' | 'assistant'; content: string }> =
    typeof input.contents === 'string'
      ? [{ role: 'user', content: input.contents }]
      : input.contents.map((m) => ({
          role: m.role === 'model' ? 'assistant' : 'user',
          content: m.parts.map((p) => p.text).join('\n'),
        }));

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: model || 'claude-3-5-haiku-latest',
      max_tokens: 2048,
      system: input.systemInstruction,
      messages,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    const err = new Error(`Anthropic HTTP ${res.status}: ${errText.slice(0, 200)}`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }

  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const text = (data.content?.map((c) => c.text || '').join('') ?? '').trim();
  const promptTokens = Number(data.usage?.input_tokens ?? 0);
  const completionTokens = Number(data.usage?.output_tokens ?? 0);
  if (!text) throw new Error('Réponse vide renvoyée par Anthropic.');
  return {
    text,
    promptTokens,
    completionTokens,
    thoughtsTokens: 0,
    totalTokens: promptTokens + completionTokens,
  };
}

/**
 * Centralized server-side AI gateway with:
 * - Global kill-switch check
 * - Daily token quota enforcement (global + per-agent)
 * - Outbound RPM rate-limiting
 * - Multi-provider routing (Gemini default, extensible OpenAI & Anthropic)
 * - Exponential backoff retry for transient errors
 * - Exact token usage logging into `ai_usage`
 * - Honest error propagation (never returns simulated/fake responses)
 */
export async function callAiGateway(
  input: GatewayCallInput,
  agentQuota?: { maxDailyTokens: number }
): Promise<GatewayCallResult> {
  const settings = await getAiSystemSettingsRow();

  if (!settings.globalEnabled) {
    const err = new Error(
      'Le système LUDO AI MANAGER est actuellement désactivé par l’administrateur (interrupteur global).'
    ) as Error & { statusCode?: number; errorCode?: string };
    err.statusCode = 503;
    err.errorCode = 'GLOBAL_DISABLED';
    throw err;
  }

  // Enforce global daily token quota
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);

  const [globalUsage] = await db
    .select({
      tokens: sql<number>`coalesce(sum(${aiUsage.totalTokens}), 0)::int`,
    })
    .from(aiUsage)
    .where(gte(aiUsage.createdAt, todayStart));

  if ((globalUsage?.tokens ?? 0) >= settings.globalDailyTokenLimit) {
    const err = new Error(
      `Quota quotidien global atteint (${globalUsage?.tokens ?? 0} / ${settings.globalDailyTokenLimit} tokens). Ajustez le plafond dans Paramètres IA.`
    ) as Error & { statusCode?: number; errorCode?: string };
    err.statusCode = 429;
    err.errorCode = 'GLOBAL_DAILY_QUOTA';
    throw err;
  }

  // Enforce per-agent daily token quota when specified
  if (input.agentId && agentQuota && agentQuota.maxDailyTokens > 0) {
    const [agentUsage] = await db
      .select({
        tokens: sql<number>`coalesce(sum(${aiUsage.totalTokens}), 0)::int`,
      })
      .from(aiUsage)
      .where(
        sql`${aiUsage.agentId} = ${input.agentId} AND ${aiUsage.createdAt} >= ${todayStart}`
      );
    if ((agentUsage?.tokens ?? 0) >= agentQuota.maxDailyTokens) {
      const err = new Error(
        `Quota quotidien de l’agent atteint (${agentUsage?.tokens ?? 0} / ${agentQuota.maxDailyTokens} tokens).`
      ) as Error & { statusCode?: number; errorCode?: string };
      err.statusCode = 429;
      err.errorCode = 'AGENT_DAILY_QUOTA';
      throw err;
    }
  }

  checkAndRecordOutboundRate(settings.maxRequestsPerMinute);

  const provider = (input.provider || settings.defaultProvider || 'gemini') as GatewayProvider;
  const model =
    input.model ||
    (provider === 'gemini'
      ? settings.defaultModel || 'gemini-4-hydrogen'
      : provider === 'openai'
        ? 'gpt-4o-mini'
        : 'claude-3-5-haiku-latest');

  const startTime = Date.now();
  const maxAttempts = 2;
  let lastClassified = {
    statusCode: 502,
    errorCode: 'UPSTREAM_ERROR',
    message: 'Erreur inconnue du fournisseur IA.',
    retryable: false,
  };

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const raw =
        provider === 'openai'
          ? await invokeOpenAiCompatible(input, model)
          : provider === 'anthropic'
            ? await invokeAnthropic(input, model)
            : await invokeGemini(input, model);

      const latencyMs = Date.now() - startTime;
      const { usdMicros, xaf } = estimateCostFromTokens(
        raw.promptTokens,
        raw.completionTokens,
        raw.thoughtsTokens,
        settings
      );

      await db.insert(aiUsage).values({
        agentId: input.agentId ?? null,
        missionId: input.missionId ?? null,
        conversationId: input.conversationId ?? null,
        provider,
        model: provider === 'gemini' && !(SUPPORTED_GEMINI_MODELS as readonly string[]).includes(model)
          ? 'gemini-4-hydrogen'
          : model,
        operationType: input.operationType,
        promptTokens: raw.promptTokens,
        completionTokens: raw.completionTokens,
        thoughtsTokens: raw.thoughtsTokens,
        totalTokens: raw.totalTokens,
        estimatedCostUsdMicros: usdMicros,
        estimatedCostXaf: xaf,
        latencyMs,
        success: true,
        errorCode: '',
      });

      return {
        text: raw.text,
        provider,
        model:
          provider === 'gemini' && !(SUPPORTED_GEMINI_MODELS as readonly string[]).includes(model)
            ? 'gemini-4-hydrogen'
            : model,
        promptTokens: raw.promptTokens,
        completionTokens: raw.completionTokens,
        thoughtsTokens: raw.thoughtsTokens,
        totalTokens: raw.totalTokens,
        estimatedCostUsdMicros: usdMicros,
        estimatedCostXaf: xaf,
        latencyMs,
      };
    } catch (err) {
      lastClassified = classifyProviderError(err);
      if (lastClassified.retryable && attempt < maxAttempts) {
        await sleep(650 * attempt);
        continue;
      }

      const latencyMs = Date.now() - startTime;
      await db
        .insert(aiUsage)
        .values({
          agentId: input.agentId ?? null,
          missionId: input.missionId ?? null,
          conversationId: input.conversationId ?? null,
          provider,
          model,
          operationType: input.operationType,
          promptTokens: 0,
          completionTokens: 0,
          thoughtsTokens: 0,
          totalTokens: 0,
          estimatedCostUsdMicros: 0,
          estimatedCostXaf: 0,
          latencyMs,
          success: false,
          errorCode: lastClassified.errorCode,
        })
        .catch(() => undefined);

      const finalErr = new Error(lastClassified.message) as Error & {
        statusCode?: number;
        errorCode?: string;
      };
      finalErr.statusCode = lastClassified.statusCode;
      finalErr.errorCode = lastClassified.errorCode;
      throw finalErr;
    }
  }

  const fallbackErr = new Error(lastClassified.message) as Error & {
    statusCode?: number;
    errorCode?: string;
  };
  fallbackErr.statusCode = lastClassified.statusCode;
  fallbackErr.errorCode = lastClassified.errorCode;
  throw fallbackErr;
}
