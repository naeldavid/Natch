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

function ensureDatabase() {
  const exists = run('psql', [
    '-h', '127.0.0.1', '-p', PG_PORT, '-d', 'postgres', '-tAc',
    `select 1 from pg_database where datname = '${DB_NAME}'`,
  ]).trim();

  if (exists !== '1') {
    run('createdb', ['-h', '127.0.0.1', '-p', PG_PORT, DB_NAME]);
  }

  const initialized = run('psql', [
    '-h', '127.0.0.1', '-p', PG_PORT, '-d', DB_NAME, '-tAc',
    "select to_regclass('public.categories') is not null",
  ]).trim();

  if (initialized !== 't') {
    console.log('Applying migrations to local database…');
    run('psql', [
      '-h', '127.0.0.1', '-p', PG_PORT, '-d', DB_NAME, '-q', '-v', 'ON_ERROR_STOP=1',
      '-f', path.join(root, 'supabase/tests/setup_auth_shim.sql'),
    ]);
    const migrationsDir = path.join(root, 'supabase/migrations');
    const files = fs.readdirSync(migrationsDir).filter((f) => /^0.*\.sql$/.test(f)).sort();
    for (const file of files) {
      run('psql', [
        '-h', '127.0.0.1', '-p', PG_PORT, '-d', DB_NAME, '-q', '-v', 'ON_ERROR_STOP=1',
        '-f', path.join(migrationsDir, file),
      ]);
    }
  }

  run(
    'psql',
    ['-h', '127.0.0.1', '-p', PG_PORT, '-d', DB_NAME, '-q', '-v', 'ON_ERROR_STOP=1'],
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
        -- Auth users live in Supabase cloud; the local shim only needs matching UUIDs,
        -- so the FK to auth.users is dropped for this Docker-free dev mode.
        alter table public.users drop constraint if exists users_id_fkey;
      `,
    },
  );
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
  if (!process.env.SUPABASE_REMOTE_URL) {
    fail('SUPABASE_REMOTE_URL is missing in backend/.env');
  }
  if (!process.env.SUPABASE_JWT_SECRET) {
    fail('SUPABASE_JWT_SECRET is missing in backend/.env');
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
  run(process.execPath, [path.join(root, 'scripts/seed-test-users.mjs')], {
    env: { ...process.env, SUPABASE_URL: LOCAL_SUPABASE_URL },
    stdio: 'inherit',
  });

  const backend = startOwned(path.join(root, 'node_modules/.bin/tsx'), ['watch', 'src/index.ts'], {
    env: { ...process.env, SUPABASE_URL: LOCAL_SUPABASE_URL },
  });
  await waitForBackend(BACKEND_PORT, backend);
  backend.on('exit', (code) => shutdown(code ?? 0));
}

main().catch((error) => fail(error.message));
