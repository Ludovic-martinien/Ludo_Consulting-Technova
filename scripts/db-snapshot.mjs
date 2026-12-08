#!/usr/bin/env node
/**
 * Ludo_Consulting-TechNova — Sauvegarde, vérification et restauration PostgreSQL
 * (Remplace `pg_dump`/`pg_restore` via `pg` natif, 100 % portable vers Neon).
 *
 * Garanties de sécurité :
 *  - ZERO secret affiché dans les logs (ni mot de passe, ni URL complète).
 *  - Sauvegardes enregistrées par défaut dans `private_storage/backups/`
 *    (déjà exclu de Git via `.gitignore`, exclu de Docker via `.dockerignore`,
 *     et bloqué en HTTP 403 côté Express).
 *  - `export` s'exécute en transaction READ ONLY + REPEATABLE READ (zéro écriture).
 *  - `restore` ne supprime/tronque JAMAIS aucune table ni donnée existante.
 *  - `restore` exige `--confirm` pour écrire (sans `--confirm`, bascule en `--dry-run`).
 *  - `restore` s'exécute dans UNE transaction atomique (ROLLBACK complet en cas d'erreur).
 *  - Préserve les IDs exacts, les relations (tri topologique FK), les horodatages sans
 *    décalage de fuseau, les champs JSON/JSONB, les binaires `bytea` et les 68 séquences.
 *
 * Exemples d'utilisation :
 *   node scripts/db-snapshot.mjs export
 *   node scripts/db-snapshot.mjs export --out private_storage/backups/mon-export.json
 *   node scripts/db-snapshot.mjs inspect --file private_storage/backups/<fichier>.json
 *   node scripts/db-snapshot.mjs verify --file private_storage/backups/<fichier>.json
 *   TARGET_DATABASE_URL="postgresql://..." node scripts/db-snapshot.mjs verify --file <fichier>.json --url-env TARGET_DATABASE_URL
 *   TARGET_DATABASE_URL="postgresql://..." node scripts/db-snapshot.mjs restore --file <fichier>.json --url-env TARGET_DATABASE_URL --dry-run
 *   TARGET_DATABASE_URL="postgresql://..." node scripts/db-snapshot.mjs restore --file <fichier>.json --url-env TARGET_DATABASE_URL --confirm
 */

import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const { Pool, types } = pg;

// Préserver les dates/horodatages en texte brut exact (aucun décalage timezone ni perte de microsecondes)
const PG_OID_DATE = 1082;
const PG_OID_TIMESTAMP = 1114;
const PG_OID_TIMESTAMPTZ = 1184;
const PG_OID_INT8 = 20;
const PG_OID_NUMERIC = 1700;
types.setTypeParser(PG_OID_DATE, (val) => val);
types.setTypeParser(PG_OID_TIMESTAMP, (val) => val);
types.setTypeParser(PG_OID_TIMESTAMPTZ, (val) => val);
types.setTypeParser(PG_OID_INT8, (val) => val);
types.setTypeParser(PG_OID_NUMERIC, (val) => val);

const SAFE_IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const DEFAULT_BACKUP_DIR = path.resolve(process.cwd(), 'private_storage', 'backups');
const SNAPSHOT_FORMAT_VERSION = 1;
const INSERT_BATCH_ROWS = 100;

function quoteIdent(ident) {
  if (typeof ident !== 'string' || !SAFE_IDENT_RE.test(ident)) {
    throw new Error(`Identifiant SQL invalide rejeté : ${String(ident).slice(0, 60)}`);
  }
  return `"${ident}"`;
}

function parseCliArgs(argv) {
  const [command = 'help', ...rest] = argv;
  const flags = {};
  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i];
    if (!token.startsWith('--')) continue;
    const eqIdx = token.indexOf('=');
    if (eqIdx !== -1) {
      flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
    } else {
      const key = token.slice(2);
      const next = rest[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    }
  }
  return { command, flags };
}

function shouldUseSslForUrl(rawUrl) {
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
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return false;
    return (
      host.endsWith('.neon.tech') ||
      host.endsWith('.supabase.co') ||
      host.endsWith('.supabase.com') ||
      host.endsWith('.render.com')
    );
  } catch {
    return false;
  }
}

function describeConnectionTarget(urlEnvName) {
  const rawUrl = urlEnvName ? process.env[urlEnvName]?.trim() : process.env.DATABASE_URL?.trim();
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      const dbName = parsed.pathname.replace(/^\/+/, '') || '(défaut)';
      return `URL(${urlEnvName || 'DATABASE_URL'}) → hôte=${parsed.hostname}, base=${dbName}`;
    } catch {
      return `URL(${urlEnvName || 'DATABASE_URL'})`;
    }
  }
  const host = process.env.SQL_HOST?.trim() || '(non défini)';
  const mode = host.startsWith('/') ? 'socket_unix' : 'tcp';
  return `SQL_*(${mode}) → base=${process.env.SQL_DB_NAME || '(non définie)'}`;
}

function createPgPool(urlEnvName) {
  const envKey = typeof urlEnvName === 'string' && urlEnvName.trim() ? urlEnvName.trim() : null;
  if (envKey) {
    const rawUrl = process.env[envKey]?.trim();
    if (!rawUrl) {
      throw new Error(
        `La variable d'environnement ${envKey} est vide ou absente. Définissez-la avant de relancer la commande.`
      );
    }
    const useSsl = shouldUseSslForUrl(rawUrl);
    return new Pool({
      connectionString: rawUrl,
      ...(useSsl
        ? { ssl: { rejectUnauthorized: process.env.SQL_SSL_REJECT_UNAUTHORIZED !== 'false' } }
        : {}),
      max: 2,
      connectionTimeoutMillis: 30000,
      idleTimeoutMillis: 10000,
    });
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    const useSsl = shouldUseSslForUrl(databaseUrl);
    return new Pool({
      connectionString: databaseUrl,
      ...(useSsl
        ? { ssl: { rejectUnauthorized: process.env.SQL_SSL_REJECT_UNAUTHORIZED !== 'false' } }
        : {}),
      max: 2,
      connectionTimeoutMillis: 30000,
      idleTimeoutMillis: 10000,
    });
  }

  const host = process.env.SQL_HOST?.trim();
  const database = process.env.SQL_DB_NAME?.trim();
  const user = process.env.SQL_USER?.trim() || process.env.SQL_ADMIN_USER?.trim();
  const password = process.env.SQL_PASSWORD || process.env.SQL_ADMIN_PASSWORD;
  if (!host || !database || !user) {
    throw new Error(
      'Aucune configuration PostgreSQL détectée (définissez DATABASE_URL, --url-env <VAR> ou SQL_HOST/SQL_DB_NAME/SQL_USER/SQL_PASSWORD).'
    );
  }
  const isUnixSocket = host.startsWith('/');
  const rawPort = Number(process.env.SQL_PORT);
  const port = !isUnixSocket && Number.isInteger(rawPort) && rawPort > 0 ? rawPort : undefined;
  const useSsl =
    !isUnixSocket &&
    ['true', '1', 'require'].includes((process.env.SQL_SSL || '').trim().toLowerCase());

  return new Pool({
    host,
    ...(port ? { port } : {}),
    database,
    user,
    password,
    ...(useSsl
      ? { ssl: { rejectUnauthorized: process.env.SQL_SSL_REJECT_UNAUTHORIZED !== 'false' } }
      : {}),
    max: 2,
    connectionTimeoutMillis: 30000,
    idleTimeoutMillis: 10000,
  });
}

function assertSafeOutputPath(outPath, allowCustomPath) {
  const resolved = path.resolve(outPath);
  const relToBackups = path.relative(DEFAULT_BACKUP_DIR, resolved);
  const insideBackups =
    relToBackups !== '' && !relToBackups.startsWith('..') && !path.isAbsolute(relToBackups);
  const insideTmp = resolved.startsWith('/tmp/');

  if (!insideBackups && !insideTmp && !allowCustomPath) {
    throw new Error(
      `Par sécurité (éviter toute publication GitHub), l'export doit être enregistré dans ${DEFAULT_BACKUP_DIR} (déjà ignoré par .gitignore) ou /tmp/. Ajoutez --allow-custom-path si vous assumez un autre dossier local.`
    );
  }
  return resolved;
}

function encodeValue(val) {
  if (val === null || val === undefined) return null;
  if (Buffer.isBuffer(val)) {
    return { __ludoBinary: 'base64', data: val.toString('base64') };
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  return val;
}

function decodeValue(val, colMeta) {
  if (val === null || val === undefined) return null;
  if (
    typeof val === 'object' &&
    !Array.isArray(val) &&
    val.__ludoBinary === 'base64' &&
    typeof val.data === 'string'
  ) {
    return Buffer.from(val.data, 'base64');
  }
  if (colMeta.dataType === 'json' || colMeta.dataType === 'jsonb') {
    return JSON.stringify(val);
  }
  return val;
}

function computePayloadSha256(payload) {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

/**
 * Trie les tables dans l'ordre topologique des clés étrangères (parents avant enfants).
 */
function sortTablesByForeignKeys(tableNames, foreignKeys) {
  const tableSet = new Set(tableNames);
  const parentsOf = new Map();
  const childrenOf = new Map();

  for (const t of tableNames) {
    parentsOf.set(t, new Set());
    childrenOf.set(t, new Set());
  }

  for (const fk of foreignKeys) {
    if (!tableSet.has(fk.tableName) || !tableSet.has(fk.foreignTableName)) continue;
    if (fk.tableName === fk.foreignTableName) continue; // Auto-référence gérée à part
    parentsOf.get(fk.tableName).add(fk.foreignTableName);
    childrenOf.get(fk.foreignTableName).add(fk.tableName);
  }

  const inDegree = new Map();
  const queue = [];
  for (const t of [...tableNames].sort()) {
    const deg = parentsOf.get(t).size;
    inDegree.set(t, deg);
    if (deg === 0) queue.push(t);
  }

  const ordered = [];
  while (queue.length > 0) {
    const current = queue.shift();
    ordered.push(current);
    const children = [...childrenOf.get(current)].sort();
    for (const child of children) {
      const nextDeg = (inDegree.get(child) || 0) - 1;
      inDegree.set(child, nextDeg);
      if (nextDeg === 0) {
        queue.push(child);
      }
    }
  }

  const remaining = tableNames.filter((t) => !ordered.includes(t)).sort();
  return {
    ordered: [...ordered, ...remaining],
    hasCycles: remaining.length > 0,
    cycleTables: remaining,
  };
}

async function fetchSchemaMetadata(client) {
  const tablesRes = await client.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);
  const tableNames = tablesRes.rows.map((r) => r.table_name);

  const colsRes = await client.query(`
    SELECT
      table_name,
      column_name,
      ordinal_position,
      data_type,
      udt_name,
      is_nullable,
      column_default,
      is_identity,
      identity_generation,
      is_generated
    FROM information_schema.columns
    WHERE table_schema = 'public'
    ORDER BY table_name, ordinal_position
  `);

  const columnsByTable = new Map();
  for (const t of tableNames) columnsByTable.set(t, []);
  for (const r of colsRes.rows) {
    if (!columnsByTable.has(r.table_name)) continue;
    columnsByTable.get(r.table_name).push({
      name: r.column_name,
      dataType: r.data_type,
      udtName: r.udt_name,
      nullable: r.is_nullable === 'YES',
      defaultValue: r.column_default,
      isIdentity: r.is_identity === 'YES',
      identityGeneration: r.identity_generation,
      isGenerated: r.is_generated !== 'NEVER',
    });
  }

  // Lire les clés primaires et étrangères via pg_constraint (lisible même sans être propriétaire
  // des tables, contrairement à information_schema.constraint_column_usage).
  const pkRes = await client.query(`
    SELECT
      tbl.relname AS table_name,
      att.attname AS column_name,
      ord.pos AS ordinal_position
    FROM pg_constraint con
    JOIN pg_class tbl ON tbl.oid = con.conrelid
    JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
    JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS ord(attnum, pos) ON true
    JOIN pg_attribute att ON att.attrelid = tbl.oid AND att.attnum = ord.attnum
    WHERE ns.nspname = 'public' AND con.contype = 'p'
    ORDER BY tbl.relname, ord.pos
  `);
  const primaryKeysByTable = new Map();
  for (const t of tableNames) primaryKeysByTable.set(t, []);
  for (const r of pkRes.rows) {
    primaryKeysByTable.get(r.table_name)?.push(r.column_name);
  }

  const fkRes = await client.query(`
    SELECT
      con.conname AS constraint_name,
      src.relname AS table_name,
      src_att.attname AS column_name,
      tgt.relname AS foreign_table_name,
      tgt_att.attname AS foreign_column_name
    FROM pg_constraint con
    JOIN pg_class src ON src.oid = con.conrelid
    JOIN pg_namespace src_ns ON src_ns.oid = src.relnamespace
    JOIN pg_class tgt ON tgt.oid = con.confrelid
    JOIN pg_namespace tgt_ns ON tgt_ns.oid = tgt.relnamespace
    JOIN LATERAL unnest(con.conkey, con.confkey) WITH ORDINALITY AS k(src_attnum, tgt_attnum, pos) ON true
    JOIN pg_attribute src_att ON src_att.attrelid = src.oid AND src_att.attnum = k.src_attnum
    JOIN pg_attribute tgt_att ON tgt_att.attrelid = tgt.oid AND tgt_att.attnum = k.tgt_attnum
    WHERE src_ns.nspname = 'public'
      AND tgt_ns.nspname = 'public'
      AND con.contype = 'f'
    ORDER BY src.relname, con.conname, k.pos
  `);
  const foreignKeys = fkRes.rows.map((r) => ({
    constraintName: r.constraint_name,
    tableName: r.table_name,
    columnName: r.column_name,
    foreignTableName: r.foreign_table_name,
    foreignColumnName: r.foreign_column_name,
  }));

  const seqRes = await client.query(`
    SELECT
      s.sequencename AS sequence_name,
      s.last_value,
      s.start_value,
      t.relname AS owner_table,
      a.attname AS owner_column
    FROM pg_sequences s
    LEFT JOIN pg_class seq_cls
      ON seq_cls.relname = s.sequencename
     AND seq_cls.relnamespace = 'public'::regnamespace
    LEFT JOIN pg_depend d
      ON d.objid = seq_cls.oid
     AND d.deptype IN ('a', 'i')
     AND d.classid = 'pg_class'::regclass
     AND d.refclassid = 'pg_class'::regclass
    LEFT JOIN pg_class t ON t.oid = d.refobjid
    LEFT JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
    WHERE s.schemaname = 'public'
    ORDER BY s.sequencename
  `);

  const sequences = seqRes.rows.map((r) => ({
    name: r.sequence_name,
    lastValue: r.last_value !== null ? String(r.last_value) : null,
    startValue: r.start_value !== null ? String(r.start_value) : '1',
    isCalled: r.last_value !== null,
    ownerTable: r.owner_table || null,
    ownerColumn: r.owner_column || null,
  }));

  return { tableNames, columnsByTable, primaryKeysByTable, foreignKeys, sequences };
}

async function cmdExport(flags) {
  const urlEnv = typeof flags['url-env'] === 'string' ? flags['url-env'] : undefined;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const rawOut =
    typeof flags.out === 'string'
      ? flags.out
      : path.join(DEFAULT_BACKUP_DIR, `ludo_snapshot_${stamp}.json`);
  const outPath = assertSafeOutputPath(rawOut, Boolean(flags['allow-custom-path']));

  console.log(`[export] Source : ${describeConnectionTarget(urlEnv)}`);
  console.log(`[export] Sortie : ${outPath}`);

  const pool = createPgPool(urlEnv);
  const client = await pool.connect();

  try {
    // Lecture strictement cohérente et 100 % en lecture seule (aucune écriture possible)
    await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');

    const verRes = await client.query(
      'SELECT version() AS ver, current_database() AS db_name, pg_size_pretty(pg_database_size(current_database())) AS db_size'
    );
    const meta = await fetchSchemaMetadata(client);
    const topo = sortTablesByForeignKeys(meta.tableNames, meta.foreignKeys);

    const tablesPayload = {};
    const counts = {};
    let totalRows = 0;

    for (const tableName of topo.ordered) {
      const cols = meta.columnsByTable.get(tableName) || [];
      const pkCols = meta.primaryKeysByTable.get(tableName) || [];
      const orderBy =
        pkCols.length > 0 ? ` ORDER BY ${pkCols.map(quoteIdent).join(', ')}` : '';
      const selectCols = cols.map((c) => quoteIdent(c.name)).join(', ');
      const res = await client.query(
        `SELECT ${selectCols} FROM public.${quoteIdent(tableName)}${orderBy}`
      );
      const rows = res.rows.map((row) => {
        const clean = {};
        for (const c of cols) {
          clean[c.name] = encodeValue(row[c.name]);
        }
        return clean;
      });
      tablesPayload[tableName] = {
        columns: cols,
        primaryKey: pkCols,
        rowCount: rows.length,
        rows,
      };
      counts[tableName] = rows.length;
      totalRows += rows.length;
    }

    await client.query('COMMIT');

    const core = {
      formatVersion: SNAPSHOT_FORMAT_VERSION,
      createdAt: new Date().toISOString(),
      source: {
        postgresVersion: String(verRes.rows[0].ver || '').split(' ').slice(0, 2).join(' '),
        databaseName: verRes.rows[0].db_name,
        databaseSizePretty: verRes.rows[0].db_size,
      },
      tableCount: topo.ordered.length,
      totalRows,
      restoreOrder: topo.ordered,
      foreignKeyCycles: topo.cycleTables,
      foreignKeys: meta.foreignKeys,
      sequences: meta.sequences,
      counts,
      tables: tablesPayload,
    };

    const sha256 = computePayloadSha256(core);
    const finalDocument = { ...core, integrity: { algorithm: 'sha256', sha256 } };

    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(finalDocument, null, 2), { mode: 0o600 });

    const sizeBytes = fs.statSync(outPath).size;
    console.log(
      `[export] SUCCÈS — ${core.tableCount} tables, ${totalRows} enregistrements, ${meta.sequences.length} séquences.`
    );
    console.log(`[export] Taille fichier : ${(sizeBytes / 1024).toFixed(1)} Ko (permissions 0600)`);
    console.log(`[export] SHA-256 : ${sha256}`);
    if (topo.hasCycles) {
      console.warn(`[export] ATTENTION : cycles FK détectés sur : ${topo.cycleTables.join(', ')}`);
    }
    console.log('[export] Rappel : ne publiez JAMAIS ce fichier sur GitHub.');
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback failure
    }
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

function loadAndValidateSnapshot(filePath) {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error('Paramètre obligatoire manquant : --file <chemin-du-snapshot.json>');
  }
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Fichier de sauvegarde introuvable : ${resolved}`);
  }
  const raw = fs.readFileSync(resolved, 'utf8');
  const doc = JSON.parse(raw);

  if (doc.formatVersion !== SNAPSHOT_FORMAT_VERSION) {
    throw new Error(`Version de format snapshot non supportée : ${String(doc.formatVersion)}`);
  }
  const { integrity, ...core } = doc;
  const expected = integrity?.sha256;
  const actual = computePayloadSha256(core);
  if (!expected || expected !== actual) {
    throw new Error(
      `Échec de vérification d'intégrité SHA-256 ! Fichier corrompu ou modifié (attendu=${expected}, calculé=${actual}).`
    );
  }
  return { resolved, doc };
}

function cmdInspect(flags) {
  const { resolved, doc } = loadAndValidateSnapshot(flags.file);
  const nonEmpty = Object.entries(doc.counts || {})
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);

  console.log(`[inspect] Fichier valide (SHA-256 OK) : ${resolved}`);
  console.log(`[inspect] Créé le        : ${doc.createdAt}`);
  console.log(`[inspect] Source         : ${doc.source?.postgresVersion} (${doc.source?.databaseSizePretty})`);
  console.log(`[inspect] Tables         : ${doc.tableCount}`);
  console.log(`[inspect] Enregistrements: ${doc.totalRows}`);
  console.log(`[inspect] Séquences      : ${(doc.sequences || []).length}`);
  console.log(`[inspect] Clés étrangères: ${(doc.foreignKeys || []).length}`);
  console.log(`[inspect] Cycles FK      : ${(doc.foreignKeyCycles || []).length}`);
  console.log(`[inspect] Tables non vides (${nonEmpty.length}) :`);
  for (const [name, count] of nonEmpty) {
    console.log(`  - ${name}: ${count}`);
  }
}

async function verifyAgainstPool(pool, doc, label = 'verify') {
  const client = await pool.connect();
  try {
    const tablesRes = await client.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `);
    const targetTables = new Set(tablesRes.rows.map((r) => r.table_name));
    const missingTables = [];
    const mismatches = [];
    let matchedTables = 0;
    let totalTargetRows = 0;

    for (const tableName of doc.restoreOrder) {
      const expectedCount = Number(doc.counts[tableName] ?? 0);
      if (!targetTables.has(tableName)) {
        missingTables.push(tableName);
        continue;
      }
      const res = await client.query(
        `SELECT count(*)::bigint AS cnt FROM public.${quoteIdent(tableName)}`
      );
      const actualCount = Number(res.rows[0].cnt);
      totalTargetRows += actualCount;
      if (actualCount !== expectedCount) {
        mismatches.push({ tableName, expectedCount, actualCount });
      } else {
        matchedTables += 1;
      }
    }

    console.log(
      `[${label}] Tables conformes : ${matchedTables}/${doc.restoreOrder.length} | Total lignes cible=${totalTargetRows} (snapshot=${doc.totalRows})`
    );
    if (missingTables.length > 0) {
      console.error(`[${label}] Tables manquantes (${missingTables.length}) : ${missingTables.join(', ')}`);
    }
    if (mismatches.length > 0) {
      console.error(`[${label}] Écarts de comptage (${mismatches.length}) :`);
      for (const m of mismatches) {
        console.error(`  - ${m.tableName}: attendu=${m.expectedCount}, trouvé=${m.actualCount}`);
      }
    }
    return {
      ok: missingTables.length === 0 && mismatches.length === 0,
      missingTables,
      mismatches,
      matchedTables,
      totalTargetRows,
    };
  } finally {
    client.release();
  }
}

async function cmdVerify(flags) {
  const { doc } = loadAndValidateSnapshot(flags.file);
  const urlEnv = typeof flags['url-env'] === 'string' ? flags['url-env'] : undefined;
  console.log(`[verify] Cible : ${describeConnectionTarget(urlEnv)}`);
  const pool = createPgPool(urlEnv);
  try {
    const result = await verifyAgainstPool(pool, doc, 'verify');
    if (!result.ok) {
      process.exitCode = 1;
      return;
    }
    console.log('[verify] SUCCÈS — Tous les comptages correspondent exactement au snapshot.');
  } finally {
    await pool.end();
  }
}

async function cmdRestore(flags) {
  const { doc } = loadAndValidateSnapshot(flags.file);
  const urlEnv = typeof flags['url-env'] === 'string' ? flags['url-env'] : undefined;
  const confirmed = flags.confirm === true;
  const dryRun = flags['dry-run'] === true || !confirmed;
  const skipExisting = flags['skip-existing'] === true;

  console.log(`[restore] Cible : ${describeConnectionTarget(urlEnv)}`);
  console.log(
    `[restore] Mode  : ${dryRun ? 'SIMULATION (--dry-run, aucune écriture)' : 'RESTAURATION RÉELLE (transaction atomique)'}`
  );
  if (!confirmed && !flags['dry-run']) {
    console.log('[restore] Info  : ajoutez --confirm pour exécuter réellement la restauration.');
  }

  const pool = createPgPool(urlEnv);
  const client = await pool.connect();

  try {
    const targetMeta = await fetchSchemaMetadata(client);
    const targetTableSet = new Set(targetMeta.tableNames);

    // 1. Vérifier que les 69 tables et leurs colonnes existent dans la cible (schéma Drizzle déjà poussé)
    const missingTables = doc.restoreOrder.filter((t) => !targetTableSet.has(t));
    if (missingTables.length > 0) {
      throw new Error(
        `Schéma cible incomplet (${missingTables.length} table(s) manquante(s) : ${missingTables.slice(0, 10).join(', ')}). Exécutez d'abord "npm run db:push" sur la base cible.`
      );
    }

    const columnIssues = [];
    for (const tableName of doc.restoreOrder) {
      const snapCols = (doc.tables[tableName]?.columns || []).filter((c) => !c.isGenerated);
      const targetCols = new Set((targetMeta.columnsByTable.get(tableName) || []).map((c) => c.name));
      for (const col of snapCols) {
        if (!targetCols.has(col.name)) {
          columnIssues.push(`${tableName}.${col.name}`);
        }
      }
    }
    if (columnIssues.length > 0) {
      throw new Error(
        `Colonnes manquantes dans la base cible : ${columnIssues.slice(0, 10).join(', ')}. Synchronisez le schéma avec "npm run db:push".`
      );
    }

    // 2. Contrôle anti-écrasement : ne JAMAIS supprimer de données existantes
    const nonEmptyTarget = [];
    for (const tableName of doc.restoreOrder) {
      const cntRes = await client.query(
        `SELECT count(*)::bigint AS cnt FROM public.${quoteIdent(tableName)}`
      );
      const cnt = Number(cntRes.rows[0].cnt);
      if (cnt > 0) {
        nonEmptyTarget.push({ tableName, count: cnt });
      }
    }

    if (nonEmptyTarget.length > 0 && !skipExisting) {
      const preview = nonEmptyTarget
        .slice(0, 8)
        .map((t) => `${t.tableName}(${t.count})`)
        .join(', ');
      const msg = `La base cible contient déjà des données dans ${nonEmptyTarget.length} table(s) (${preview}${nonEmptyTarget.length > 8 ? ', ...' : ''}). Aucune donnée n'a été supprimée ni modifiée.`;
      if (dryRun) {
        console.log(`[restore:dry-run] Schéma OK (${doc.restoreOrder.length} tables compatibles).`);
        console.log(`[restore:dry-run] Protection anti-écrasement active : ${msg}`);
        console.log(
          '[restore:dry-run] Utilisez une base Neon fraîchement initialisée via "npm run db:push" (ou ajoutez --skip-existing pour ON CONFLICT DO NOTHING).'
        );
        return;
      }
      throw new Error(`${msg} Utilisez une base vide initialisée ou passez --skip-existing.`);
    }

    if (dryRun) {
      console.log(
        `[restore:dry-run] PRÊT — ${doc.restoreOrder.length} tables compatibles, ${doc.totalRows} lignes à insérer, ${(doc.sequences || []).length} séquences à synchroniser.`
      );
      console.log('[restore:dry-run] Aucune donnée n’a été écrite.');
      return;
    }

    // 3. Restauration réelle dans UNE transaction atomique (ROLLBACK total en cas d'erreur)
    await client.query('BEGIN');
    let insertedTotal = 0;

    for (const tableName of doc.restoreOrder) {
      const entry = doc.tables[tableName];
      if (!entry || !entry.rows || entry.rows.length === 0) continue;

      const writableCols = entry.columns.filter((c) => !c.isGenerated);
      const colByName = new Map(writableCols.map((c) => [c.name, c]));
      const pkCols = entry.primaryKey || [];
      const selfFkCols = Array.from(
        new Set(
          (doc.foreignKeys || [])
            .filter((fk) => fk.tableName === tableName && fk.foreignTableName === tableName)
            .map((fk) => fk.columnName)
            .filter((colName) => colByName.get(colName)?.nullable && pkCols.length > 0)
        )
      );
      const pendingSelfFkUpdates = [];

      const hasAlwaysIdentity = writableCols.some(
        (c) => c.isIdentity && c.identityGeneration === 'ALWAYS'
      );
      const colListSql = writableCols.map((c) => quoteIdent(c.name)).join(', ');
      const overridingSql = hasAlwaysIdentity ? ' OVERRIDING SYSTEM VALUE' : '';
      const conflictSql = skipExisting ? ' ON CONFLICT DO NOTHING' : '';

      const maxRowsPerBatch = Math.max(
        1,
        Math.min(INSERT_BATCH_ROWS, Math.floor(60000 / Math.max(1, writableCols.length)))
      );

      for (let offset = 0; offset < entry.rows.length; offset += maxRowsPerBatch) {
        const chunk = entry.rows.slice(offset, offset + maxRowsPerBatch);
        const params = [];
        const rowTuples = [];

        for (const row of chunk) {
          const placeholders = [];
          const deferredVals = {};
          let hasDeferred = false;
          for (const col of writableCols) {
            let rawVal = row[col.name];
            if (selfFkCols.includes(col.name) && rawVal !== null && rawVal !== undefined) {
              deferredVals[col.name] = rawVal;
              hasDeferred = true;
              rawVal = null;
            }
            params.push(decodeValue(rawVal, col));
            const idx = params.length;
            if (col.dataType === 'jsonb') {
              placeholders.push(`$${idx}::jsonb`);
            } else if (col.dataType === 'json') {
              placeholders.push(`$${idx}::json`);
            } else {
              placeholders.push(`$${idx}`);
            }
          }
          if (hasDeferred) {
            pendingSelfFkUpdates.push({ row, deferredVals });
          }
          rowTuples.push(`(${placeholders.join(', ')})`);
        }

        const insertSql = `INSERT INTO public.${quoteIdent(tableName)} (${colListSql})${overridingSql} VALUES ${rowTuples.join(', ')}${conflictSql}`;
        const res = await client.query(insertSql, params);
        insertedTotal += res.rowCount ?? chunk.length;
      }

      // Passe 2 : rétablir les éventuelles clés étrangères auto-référencées (ex. customers.merged_into_customer_id)
      for (const item of pendingSelfFkUpdates) {
        const setParts = [];
        const whereParts = [];
        const params = [];
        for (const [colName, val] of Object.entries(item.deferredVals)) {
          params.push(decodeValue(val, colByName.get(colName)));
          setParts.push(`${quoteIdent(colName)} = $${params.length}`);
        }
        for (const pkCol of pkCols) {
          params.push(decodeValue(item.row[pkCol], colByName.get(pkCol)));
          whereParts.push(`${quoteIdent(pkCol)} = $${params.length}`);
        }
        await client.query(
          `UPDATE public.${quoteIdent(tableName)} SET ${setParts.join(', ')} WHERE ${whereParts.join(' AND ')}`,
          params
        );
      }
    }

    // 4. Synchronisation de toutes les séquences PostgreSQL
    const targetSeqNames = new Set(targetMeta.sequences.map((s) => s.name));
    let seqUpdated = 0;
    for (const seq of doc.sequences || []) {
      if (!targetSeqNames.has(seq.name)) continue;

      let maxColVal = null;
      if (seq.ownerTable && seq.ownerColumn && targetTableSet.has(seq.ownerTable)) {
        const maxRes = await client.query(
          `SELECT MAX(${quoteIdent(seq.ownerColumn)})::bigint AS max_id FROM public.${quoteIdent(seq.ownerTable)}`
        );
        if (maxRes.rows[0]?.max_id !== null && maxRes.rows[0]?.max_id !== undefined) {
          maxColVal = BigInt(maxRes.rows[0].max_id);
        }
      }

      const snapLast = seq.lastValue !== null ? BigInt(seq.lastValue) : null;
      let targetVal = null;
      let isCalled = false;

      if (snapLast !== null && maxColVal !== null) {
        targetVal = snapLast > maxColVal ? snapLast : maxColVal;
        isCalled = true;
      } else if (maxColVal !== null) {
        targetVal = maxColVal;
        isCalled = true;
      } else if (snapLast !== null) {
        targetVal = snapLast;
        isCalled = true;
      } else {
        targetVal = BigInt(seq.startValue || '1');
        isCalled = false;
      }

      await client.query('SELECT setval($1::regclass, $2::bigint, $3::boolean)', [
        `public.${quoteIdent(seq.name)}`,
        targetVal.toString(),
        isCalled,
      ]);
      seqUpdated += 1;
    }

    await client.query('COMMIT');
    console.log(
      `[restore] COMMIT réussi — ${insertedTotal} ligne(s) insérée(s), ${seqUpdated} séquence(s) synchronisée(s).`
    );

    // 5. Vérification automatique post-restauration
    const verification = await verifyAgainstPool(pool, doc, 'post-check');
    if (!verification.ok) {
      throw new Error(
        'La restauration a été validée mais des écarts de comptage ont été détectés (voir détails ci-dessus).'
      );
    }
    console.log('[restore] SUCCÈS COMPLET — Tous les comptages avant/après sont identiques.');
  } catch (err) {
    try {
      await client.query('ROLLBACK');
      if (!dryRun) {
        console.error('[restore] ROLLBACK exécuté — aucune donnée cible n’a été altérée.');
      }
    } catch {
      // ignore if no transaction active
    }
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

function printHelp() {
  console.log(`Usage : node scripts/db-snapshot.mjs <commande> [options]

Commandes :
  export   Exporte en lecture seule (REPEATABLE READ) les 69 tables + 68 séquences.
           Options : --out <fichier.json>  --url-env <NOM_VAR>  --allow-custom-path

  inspect  Vérifie l'intégrité SHA-256 et affiche le résumé d'un snapshot (hors-ligne).
           Options : --file <fichier.json>

  verify   Compare les comptages exacts (COUNT(*)) des 69 tables avec un snapshot.
           Options : --file <fichier.json>  --url-env <NOM_VAR>

  restore  Restaure un snapshot dans une base vide initialisée (transaction atomique).
           Ne supprime JAMAIS aucune donnée existante.
           Options : --file <fichier.json>  --url-env <NOM_VAR>
                     --dry-run (défaut) | --confirm  [--skip-existing]
`);
}

async function main() {
  const { command, flags } = parseCliArgs(process.argv.slice(2));
  if (command === 'export') {
    await cmdExport(flags);
  } else if (command === 'inspect') {
    cmdInspect(flags);
  } else if (command === 'verify') {
    await cmdVerify(flags);
  } else if (command === 'restore') {
    await cmdRestore(flags);
  } else {
    printHelp();
  }
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`[db-snapshot] ERREUR : ${message}`);
  process.exit(1);
});
