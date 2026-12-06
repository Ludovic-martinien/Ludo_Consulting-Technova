import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const TRANSIENT_PG_CODES = new Set([
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now (e.g. Cloud SQL waking up)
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
  /connection terminated|server closed the connection|socket hang up|terminating connection due to administrator|Client has encountered a connection error|the database system is starting up/i;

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
  if (Number.isInteger(raw) && raw >= 2 && raw <= 30) return raw;
  return 10;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const host = process.env.SQL_HOST?.trim() || undefined;
    const isUnixSocket = Boolean(host && host.startsWith('/'));
    const rawPort = Number(process.env.SQL_PORT);
    const port = !isUnixSocket && Number.isInteger(rawPort) && rawPort > 0 ? rawPort : undefined;
    const useSsl =
      !isUnixSocket &&
      ['true', '1', 'require'].includes((process.env.SQL_SSL || '').trim().toLowerCase());

    global._postgresPool = new Pool({
      host,
      ...(port ? { port } : {}),
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      ...(useSsl ? { ssl: { rejectUnauthorized: process.env.SQL_SSL_REJECT_UNAUTHORIZED !== 'false' } } : {}),
      max: parsePoolMax(),
      // Release idle sockets quickly so proxy restarts or Cloud SQL scale-to-zero
      // do not leave stale pooled connections sitting open.
      idleTimeoutMillis: 5000,
      connectionTimeoutMillis: 20000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      maxUses: 7500,
      allowExitOnIdle: true,
    });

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
