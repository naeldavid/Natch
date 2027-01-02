#!/usr/bin/env node
/**
 * One-command local backend for machines without Docker/Supabase CLI:
 *
 *   1. Creates/loads the `natch_dev` PostgreSQL database from migrations.
 *   2. Starts PostgREST on :3001 (REST API over local PostgreSQL).
 *   3. Starts scripts/local-gateway.mjs on :54321 (auth -> Supabase cloud,
 *      REST -> local PostgREST).
 *   4. Seeds/refreshes the three test accounts.
 *   5. Starts the Express backend on :3000.
 *
 * Requirements: local PostgreSQL running on :5432, PostgREST installed
 * (`brew install postgrest`), and backend/.env with SUPABASE_REMOTE_URL,
 * SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_JWT_SECRET.
 *
 * Usage: npm run dev:local
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { validateSeedTarget } from './seed-test-users.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, '.env') });

const DB_NAME = process.env.NATCH_LOCAL_DB ?? 'natch_dev';
const PG_PORT = process.env.NATCH_LOCAL_PG_PORT ?? '5432';
const POSTGREST_PORT = Number(process.env.NATCH_LOCAL_POSTGREST_PORT ?? 3001);
const GATEWAY_PORT = Number(process.env.NATCH_GATEWAY_PORT ?? 54321);
const BACKEND_PORT = Number(process.env.PORT ?? 3000);
const STATE_DIR = process.env.NATCH_LOCAL_STATE_DIR ?? '/tmp/natch-local-dev';
const DB_URI = `postgres://${process.env.USER}@127.0.0.1:${PG_PORT}/${DB_NAME}`;
const LOCAL_SUPABASE_URL = `http://127.0.0.1:${GATEWAY_PORT}`;

function fail(message) {
  console.error(`\n✗ ${message}`);
  for (const child of owned) {
    if (!child.pid || child.exitCode !== null) continue;
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      // Already gone.
    }
  }
  process.exit(1);
}

function run(bin, args, options = {}) {
  const result = spawnSync(bin, args, {
    cwd: root,
    encoding: 'utf8',
    ...options,
  });
  if (result.error) fail(`${bin} failed: ${result.error.message}`);
  if (result.status !== 0) {
    fail(`${bin} ${args.join(' ')} failed:\n${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1');
    const done = (open) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.setTimeout(500, () => done(false));
  });
}

async function waitForPort(port, label, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isPortOpen(port)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  fail(`${label} did not start on port ${port}`);
}

export const MIGRATION_MARKERS = {
  '0001_extensions_and_helpers.sql':
    "select to_regprocedure('public.set_updated_at()') is not null",
  '0002_users_and_profiles.sql': "select to_regclass('public.users') is not null",
  '0003_providers.sql': "select to_regclass('public.provider_profiles') is not null",
  '0004_catalog.sql': "select to_regclass('public.categories') is not null",
  '0005_availability.sql': "select to_regclass('public.provider_availability') is not null",
  '0006_bookings.sql': "select to_regclass('public.bookings') is not null",
  '0007_financial.sql': "select to_regclass('public.payments') is not null",
  '0008_reviews.sql': "select to_regclass('public.reviews') is not null",
  '0009_messaging_notifications.sql': "select to_regclass('public.conversations') is not null",
  '0010_admin_disputes.sql': "select to_regclass('public.disputes') is not null",
  '0011_seed.sql':
    "select exists(select 1 from public.platform_config where config_key = 'payments_enabled')",
  '0012_integrity_fixes.sql':
    "select to_regprocedure('public.create_payout_request(uuid,integer,text,text,uuid)') is not null " +
    "and to_regclass('public.idx_payments_one_active_per_booking') is not null " +
    "and to_regclass('public.idx_refunds_one_active_per_payment') is not null " +
    "and to_regclass('public.idx_payouts_provider_idempotency') is not null " +
    "and to_regclass('public.idx_disputes_one_active_per_booking') is not null " +
    "and exists(select 1 from pg_trigger where tgname = 'trg_reviews_delete_provider_rating' and not tgisinternal)",
  '0013_fix_available_slots.sql':
    "select pg_get_functiondef('public.compute_available_slots(uuid,date,date)'::regprocedure) like '%make_interval(mins => n)%'",
};

export function listMigrationFiles(migrationsDir) {
  return fs
    .readdirSync(migrationsDir)
    .filter((f) => /^\d{4}_.*\.sql$/.test(f))
    .sort();
}

/**
 * Decide which migrations must be applied. Returns `{ baseline, pending }`.
 * Legacy databases (created before schema_migrations existed) are baselined
 * from per-migration markers. Non-contiguous legacy state is rejected.
 */
export function planMigrations(files, recordedVersions, markerResults) {
  const recorded = new Set(recordedVersions ?? []);
  if (recorded.size > 0) {
    return {
      baseline: [],
      pending: files.filter((f) => !recorded.has(f)),
    };
  }

  const markerFlags = files.map((f) => Boolean(markerResults?.[f]));
  if (!markerFlags.some(Boolean)) {
    return { baseline: [], pending: [...files] };
  }

  let prefix = 0;
  while (prefix < files.length && markerFlags[prefix]) prefix += 1;
  for (let i = prefix; i < markerFlags.length; i += 1) {
    if (markerFlags[i]) {
      throw new Error(
        `Inconsistent legacy migration state: "${files[i]}" appears applied but ` +
          `"${files[prefix]}" does not. Reset the local database (drop and recreate) before continuing.`,
      );
    }
  }
  return {
    baseline: files.slice(0, prefix),
    pending: files.slice(prefix),
  };
}

function psql(dbName, args, options = {}) {
  return run('psql', ['-h', '127.0.0.1', '-p', PG_PORT, '-d', dbName, ...args], options);
}

function ensureRolesAndShim(dbName) {
  run('psql', [
    '-h', '127.0.0.1', '-p', PG_PORT, '-d', dbName, '-q', '-v', 'ON_ERROR_STOP=1',
    '-f', path.join(root, 'supabase/tests/setup_auth_shim.sql'),
  ]);
  psql(
    dbName,
    ['-q', '-v', 'ON_ERROR_STOP=1'],
    {
      input: `
        do $$ begin
          if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin noinherit; end if;
          if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin noinherit; end if;
          if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin noinherit bypassrls; end if;
        end $$;
        grant usage on schema public to anon, authenticated, service_role;
        grant all on all tables in schema public to service_role;
        grant all on all sequences in schema public to service_role;
        grant execute on all functions in schema public to service_role;
        alter default privileges in schema public grant all on tables to service_role;
        alter default privileges in schema public grant all on sequences to service_role;
        alter default privileges in schema public grant execute on functions to service_role;
      `,
    },
  );
}

function readMarker(dbName, sql) {
  try {
    const result = spawnSync(
      'psql',
      ['-h', '127.0.0.1', '-p', PG_PORT, '-d', dbName, '-tAc', sql],
      { cwd: root, encoding: 'utf8' },
    );
    return result.status === 0 && result.stdout.trim() === 't';
  } catch {
    return false;
  }
}

function ensureDatabase() {
  const exists = run('psql', [
    '-h', '127.0.0.1', '-p', PG_PORT, '-d', 'postgres', '-tAc',
    `select 1 from pg_database where datname = '${DB_NAME}'`,
  ]).trim();

  if (exists !== '1') {
    run('createdb', ['-h', '127.0.0.1', '-p', PG_PORT, DB_NAME]);
  }

  ensureRolesAndShim(DB_NAME);

  psql(DB_NAME, [
    '-q', '-v', 'ON_ERROR_STOP=1',
    '-c',
    `create table if not exists public.natch_schema_migrations (
       version text primary key,
       applied_at timestamptz not null default now()
     );`,
  ]);

  const migrationsDir = path.join(root, 'supabase/migrations');
  const files = listMigrationFiles(migrationsDir);
  const recorded = psql(DB_NAME, [
    '-tAc', 'select version from public.natch_schema_migrations order by version',
  ])
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  let markers = {};
  if (recorded.length === 0) {
    for (const file of files) {
      const markerSql = MIGRATION_MARKERS[file];
      markers[file] = markerSql ? readMarker(DB_NAME, markerSql) : false;
    }
  }

  const { baseline, pending } = planMigrations(files, recorded, markers);

  if (baseline.length > 0) {
    console.log(
      `Existing local database detected — recording ${baseline.length} already-applied migration(s).`,
    );
    for (const file of baseline) {
      psql(DB_NAME, [
        '-q', '-v', 'ON_ERROR_STOP=1',
        '-c', `insert into public.natch_schema_migrations(version) values ('${file}') on conflict do nothing`,
      ]);
    }
  }

  if (pending.length > 0) {
    console.log(`Applying ${pending.length} pending migration(s) to local database…`);
    for (const file of pending) {
      console.log(`  → ${file}`);
      run('psql', [
        '-h', '127.0.0.1', '-p', PG_PORT, '-d', DB_NAME,
        '-q', '-v', 'ON_ERROR_STOP=1', '--single-transaction',
        '-f', path.join(migrationsDir, file),
      ]);
      psql(DB_NAME, [
        '-q', '-v', 'ON_ERROR_STOP=1',
        '-c', `insert into public.natch_schema_migrations(version) values ('${file}')`,
      ]);
    }
  } else {
    console.log('Local database schema is up to date.');
  }

  // Refresh grants after migrations and detach the FK to auth.users because
  // remote auth users live in Supabase cloud, not in the local shim.
  psql(DB_NAME, ['-q', '-v', 'ON_ERROR_STOP=1'], {
    input: `
      grant usage on schema public to anon, authenticated, service_role;
      grant all on all tables in schema public to service_role;
      grant all on all sequences in schema public to service_role;
      grant execute on all functions in schema public to service_role;
      alter default privileges in schema public grant all on tables to service_role;
      alter default privileges in schema public grant all on sequences to service_role;
      alter default privileges in schema public grant execute on functions to service_role;
      alter table public.users drop constraint if exists users_id_fkey;
    `,
  });
}

export function buildSeedEnvironment(baseEnv, password) {
  // Always validate the exact local target before enabling seeding.
  validateSeedTarget({
    url: LOCAL_SUPABASE_URL,
    allowSeed: 'true',
    nodeEnv: baseEnv.NODE_ENV,
    remoteDev: false,
    remoteHosts: '',
    serviceKey: baseEnv.SUPABASE_SERVICE_ROLE_KEY,
    testPassword: password,
  });
  return {
    ...baseEnv,
    SUPABASE_URL: LOCAL_SUPABASE_URL,
    ALLOW_SEED: 'true',
    TEST_USER_PASSWORD: password,
  };
}

export function validateLauncherEnvironment(env = process.env) {
  const nodeEnv = String(env.NODE_ENV ?? '').toLowerCase();
  if (nodeEnv === 'production' || nodeEnv === 'prod') {
    throw new Error('dev:local refuses to run with NODE_ENV=production.');
  }
  if (!env.SUPABASE_REMOTE_URL) {
    throw new Error('SUPABASE_REMOTE_URL is missing in backend/.env');
  }
  if (!env.SUPABASE_JWT_SECRET) {
    throw new Error('SUPABASE_JWT_SECRET is missing in backend/.env');
  }
  if (!env.TEST_USER_PASSWORD) {
    throw new Error('TEST_USER_PASSWORD must be set in backend/.env for local development seeding.');
  }
  validateSeedTarget({
    url: LOCAL_SUPABASE_URL,
    allowSeed: 'true',
    nodeEnv,
    remoteDev: false,
    remoteHosts: '',
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
    testPassword: env.TEST_USER_PASSWORD,
  });
}

const owned = [];
let shuttingDown = false;

function startOwned(command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: root,
    detached: true,
    stdio: 'inherit',
    ...options,
  });
  owned.push(child);
  return child;
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of owned) {
    if (!child.pid || child.exitCode !== null) continue;
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      // Already gone.
    }
  }
  setTimeout(() => process.exit(code), 150);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

async function checkBackendPort() {
  if (!(await isPortOpen(BACKEND_PORT))) return false;
  try {
    const response = await fetch(`http://127.0.0.1:${BACKEND_PORT}/health`, {
      signal: AbortSignal.timeout(1500),
    });
    if (response.ok) {
      const body = await response.json();
      if (body?.status === 'ok' && typeof body?.version === 'string') {
        console.log(`API Natch déjà démarrée sur http://127.0.0.1:${BACKEND_PORT} — réutilisation du serveur existant.`);
        return true;
      }
    }
  } catch {
    // Port occupied by something else (or not an HTTP server).
  }
  fail(
    `Le port ${BACKEND_PORT} est déjà utilisé par un autre service. Arrêtez-le ou lancez avec PORT=3001 npm run dev:local.`,
  );
}

async function waitForBackend(port, child) {
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      fail(`L'API Natch s'est arrêtée au démarrage (code ${child.exitCode}).`);
    }
    if (await isPortOpen(port)) return;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  fail(`L'API Natch n'a pas démarré sur le port ${port}.`);
}

async function main() {
  try {
    validateLauncherEnvironment(process.env);
  } catch (error) {
    fail(error.message);
  }

  for (const bin of ['psql', 'createdb', 'postgrest']) {
    const check = spawnSync('which', [bin], { encoding: 'utf8' });
    if (check.status !== 0) fail(`"${bin}" is required. Install PostgREST with: brew install postgrest`);
  }

  // If a Natch API is already running, just reuse it instead of crashing on EADDRINUSE.
  if (await checkBackendPort()) return;

  ensureDatabase();
  fs.mkdirSync(STATE_DIR, { recursive: true });

  const postgrestConfig = [
    `db-uri = "${DB_URI}"`,
    'db-schemas = "public"',
    'db-anon-role = "anon"',
    `jwt-secret = "${process.env.SUPABASE_JWT_SECRET.replace(/"/g, '\\"')}"`,
    'server-host = "127.0.0.1"',
    `server-port = ${POSTGREST_PORT}`,
  ].join('\n');

  if (!(await isPortOpen(POSTGREST_PORT))) {
    const confPath = path.join(STATE_DIR, 'postgrest.conf');
    fs.writeFileSync(confPath, `${postgrestConfig}\n`);
    startOwned('postgrest', [confPath]);
    await waitForPort(POSTGREST_PORT, 'PostgREST');
  }

  if (!(await isPortOpen(GATEWAY_PORT))) {
    startOwned(process.execPath, [path.join(root, 'scripts/local-gateway.mjs')], {
      env: {
        ...process.env,
        SUPABASE_URL: LOCAL_SUPABASE_URL,
        NATCH_LOCAL_POSTGREST_URL: `http://127.0.0.1:${POSTGREST_PORT}`,
        NATCH_GATEWAY_PORT: String(GATEWAY_PORT),
      },
    });
    await waitForPort(GATEWAY_PORT, 'local Supabase gateway');
  }

  // Seed/refresh the test accounts against the local public schema + cloud auth.
  // The seed script requires explicit opt-in (ALLOW_SEED) and a password; we
  // only pass the flag after validating the exact loopback target above.
  const password = process.env.TEST_USER_PASSWORD;
  const seedEnv = buildSeedEnvironment(process.env, password);
  run(process.execPath, [path.join(root, 'scripts/seed-test-users.mjs')], {
    env: seedEnv,
    stdio: 'inherit',
  });

  const backend = startOwned(path.join(root, 'node_modules/.bin/tsx'), ['watch', 'src/index.ts'], {
    env: { ...process.env, SUPABASE_URL: LOCAL_SUPABASE_URL },
  });
  await waitForBackend(BACKEND_PORT, backend);
  backend.on('exit', (code) => shutdown(code ?? 0));
}

const isEntryPoint =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntryPoint) {
  main().catch((error) => fail(error.message));
}
