import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const directDatabaseUrl =
  process.env.DATABASE_URL_UNPOOLED?.trim() ||
  process.env.DIRECT_DATABASE_URL?.trim() ||
  process.env.DATABASE_URL?.trim();

function buildDbCredentials() {
  if (directDatabaseUrl) {
    return {
      url: directDatabaseUrl,
    };
  }

  const sqlHost = process.env.SQL_HOST;
  const sqlDbName = process.env.SQL_DB_NAME;
  const user = process.env.SQL_ADMIN_USER || process.env.SQL_USER;
  const password = process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD;

  if (!sqlHost) {
    throw new Error('DATABASE_URL or SQL_HOST must be set in environment variables.');
  }
  if (!sqlDbName) {
    throw new Error('SQL_DB_NAME must be set in environment variables when DATABASE_URL is absent.');
  }
  if (!user) {
    throw new Error(
      'SQL_ADMIN_USER (or SQL_USER) must be set in environment variables when DATABASE_URL is absent.'
    );
  }
  if (!password) {
    throw new Error(
      'SQL_ADMIN_PASSWORD (or SQL_PASSWORD) must be set in environment variables when DATABASE_URL is absent.'
    );
  }

  const isUnixSocket = sqlHost.startsWith('/');
  const parsedPort = Number(process.env.SQL_PORT);
  const port = !isUnixSocket && Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : undefined;
  const useSsl =
    !isUnixSocket &&
    ['true', '1', 'require'].includes((process.env.SQL_SSL || '').trim().toLowerCase());

  return {
    host: sqlHost,
    ...(port ? { port } : {}),
    user,
    password,
    database: sqlDbName,
    ssl: useSsl
      ? { rejectUnauthorized: process.env.SQL_SSL_REJECT_UNAUTHORIZED !== 'false' }
      : false,
  };
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: buildDbCredentials(),
  verbose: true,
});
