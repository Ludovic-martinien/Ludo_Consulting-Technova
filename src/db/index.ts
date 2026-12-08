import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const TRANSIENT_PG_CODES = new Set([
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now (e.g. Cloud SQL / Neon waking up)
  '08000', // connection_exception
  '08001', // sqlclient_unable_to_establish_sqlconnection
  '08003', // connection_does_not_exist
  '08006', // connection_failure
  '08P01', // protocol_violation on abruptly closed socket
  'ECONNRESET',
  'ECONNREFUSED',
  'EPIPE',
  'ETIMEDOUT',
  'ENOTCONN',
  'ENOENT', // Unix socket briefly absent during cloud_sql_proxy restart
]);

const TRANSIENT_MESSAGE_RE =
  /connection terminated|server closed the connection|socket hang up|terminating connection due to administrator|Client has encountered a connection error|the database system is starting up|endpoint is starting|control plane request failed|connection closed/i;

export function isTransientSqlConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as { code?: unknown; message?: unknown; cause?: unknown };
  if (typeof candidate.code === 'string' && TRANSIENT_PG_CODES.has(candidate.code)) {
    return true;
  }
  if (typeof candidate.message === 'string' && TRANSIENT_MESSAGE_RE.test(candidate.message)) {
    return true;
  }
  if (candidate.cause && candidate.cause !== err) {
    return isTransientSqlConnectionError(candidate.cause);
  }
  return false;
}

function parsePoolMax(): number {
  const raw = Number(process.env.SQL_POOL_MAX);
  if (Number.isInteger(raw) && raw >= 1 && raw <= 30) return raw;
  // Leaner default pool size on Render free tier (512 MB RAM) and serverless Neon
  if (process.env.RENDER === 'true' || Boolean(process.env.DATABASE_URL?.trim())) {
    return 5;
  }
  return 10;
}

function shouldUseSslForConnectionUrl(rawUrl: string): boolean {
  const explicit = (process.env.SQL_SSL || '').trim().toLowerCase();
  if (['false', '0', 'disable', 'off'].includes(explicit)) return false;
  if (['true', '1', 'require', 'on'].includes(explicit)) return true;

  try {
    const parsed = new URL(rawUrl);
    const sslMode = (parsed.searchParams.get('sslmode') || '').trim().toLowerCase();
    if (sslMode === 'disable') return false;
    if (['require', 'prefer', 'verify-ca', 'verify-full', 'no-verify'].includes(sslMode)) {
      return true;
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
      return false;
    }
    if (
      host.endsWith('.neon.tech') ||
      host.endsWith('.supabase.co') ||
      host.endsWith('.supabase.com') ||
      host.endsWith('.render.com')
    ) {
      return true;
    }
  } catch {
    // Fall back to explicit flag only if URL parsing fails
  }
  return false;
}

function buildPoolConfig(): PoolConfig {
  const shared: PoolConfig = {
    max: parsePoolMax(),
    // Release idle sockets quickly so Neon / Cloud SQL can scale to zero cleanly
    // without leaving stale pooled connections sitting open or consuming CU-hours.
    idleTimeoutMillis: 10000,
    // Allow up to 30s for serverless PostgreSQL cold wake-ups (e.g. Neon free tier)
    connectionTimeoutMillis: 30000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    maxUses: 7500,
    allowExitOnIdle: true,
  };

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    const useSsl = shouldUseSslForConnectionUrl(databaseUrl);
    const rejectUnauthorized = process.env.SQL_SSL_REJECT_UNAUTHORIZED !== 'false';
    try {
      const parsed = new URL(databaseUrl);
      if (parsed.hostname.includes('-pooler.')) {
        console.warn(
          '[db] DATABASE_URL points to a pooled endpoint (-pooler). Use the direct Neon connection URL so PostgreSQL session advisory locks work reliably.'
        );
      }
    } catch {
      // Ignore parse warning; pg will report malformed connection strings explicitly.
    }
    return {
      ...shared,
      connectionString: databaseUrl,
      ...(useSsl ? { ssl: { rejectUnauthorized } } : {}),
    };
  }

  // Backward-compatible object configuration (Cloud SQL Auth Proxy Unix socket or TCP host)
  const host = process.env.SQL_HOST?.trim() || undefined;
  const isUnixSocket = Boolean(host && host.startsWith('/'));
  const rawPort = Number(process.env.SQL_PORT);
  const port = !isUnixSocket && Number.isInteger(rawPort) && rawPort > 0 ? rawPort : undefined;
  const useSsl =
    !isUnixSocket &&
    ['true', '1', 'require'].includes((process.env.SQL_SSL || '').trim().toLowerCase());

  return {
    ...shared,
    host,
    ...(port ? { port } : {}),
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    ...(useSsl
      ? { ssl: { rejectUnauthorized: process.env.SQL_SSL_REJECT_UNAUTHORIZED !== 'false' } }
      : {}),
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      // pg.Pool automatically evicts an errored idle client and opens a fresh
      // connection on the next checkout. Avoid dumping raw internal Client/Error
      // properties (_events, _connectionError) on expected proxy/scale-to-zero drops.
      const message = err instanceof Error ? err.message : String(err);
      if (isTransientSqlConnectionError(err)) {
        console.log(`[db] Idle SQL connection dropped (${message}); pool will reconnect automatically.`);
        return;
      }
      console.error(`[db] Unexpected SQL pool error: ${message}`);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();

export const db = drizzle(pool, { schema });

export async function checkDatabaseHealth(): Promise<{ ok: boolean; latencyMs: number }> {
  const start = Date.now();
  try {
    await pool.query('SELECT 1');
    return { ok: true, latencyMs: Date.now() - start };
  } catch {
    return { ok: false, latencyMs: Date.now() - start };
  }
}
