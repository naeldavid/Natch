/**
 * Isolated full-stack E2E harness for Natch.
 *
 * Classification: END-TO-END. Uses a fresh per-run PostgreSQL database built
 * from the repository migrations, PostgREST over that database, the local
 * Supabase gateway (auth -> configured Supabase project, REST -> local
 * PostgREST), and the real Express backend. Only the explicit dev/test mock
 * payment adapter is simulated; no real payment transaction is created.
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(scriptsDir, '..', '..');
dotenv.config({ path: path.join(root, '.env') });

const VERBOSE = process.env.NATCH_E2E_VERBOSE === 'true';
const PG_PORT = process.env.NATCH_E2E_PG_PORT ?? process.env.NATCH_LOCAL_PG_PORT ?? '5432';
const PG_URI_BASE = `postgres://${encodeURIComponent(process.env.USER ?? 'postgres')}@127.0.0.1:${PG_PORT}`;

function log(message) {
  console.log(message);
}

function debugProcess(label, chunk) {
  if (!VERBOSE) return;
  const text = String(chunk);
  for (const line of text.split('\n')) {
    if (line.trim()) console.log(`[${label}] ${line}`);
  }
}

function runSync(bin, args, options = {}) {
  const result = spawnSync(bin, args, { cwd: root, encoding: 'utf8', ...options });
  if (result.error) {
    throw new Error(`${bin} failed: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`${bin} ${args.join(' ')} failed:\n${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

function psql(dbName, args = [], options = {}) {
  return runSync('psql', ['-h', '127.0.0.1', '-p', PG_PORT, '-d', dbName, ...args], options);
}

function sql(dbName, statement) {
  return psql(dbName, ['-v', 'ON_ERROR_STOP=1', '-tAc', statement]).trim();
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
    socket.setTimeout(400, () => done(false));
  });
}

async function waitForPort(port, label, getOutput, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isPortOpen(port)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${label} did not start on port ${port}\n${getOutput ? getOutput() : ''}`);
}

async function waitForHttp(url, label, getOutput, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = '';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (res.ok) return;
      lastError = `status ${res.status}`;
    } catch (error) {
      lastError = String(error?.message ?? error);
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`${label} did not become ready at ${url} (${lastError})\n${getOutput ? getOutput() : ''}`);
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

export function assertStatus(res, expected, label) {
  const allowed = Array.isArray(expected) ? expected : [expected];
  if (!allowed.includes(res.status)) {
    throw new Error(
      `${label ?? 'request'}: expected HTTP ${allowed.join('/')} but got ${res.status}\n${res.text?.slice(0, 1200) ?? ''}`,
    );
  }
  return res.body;
}

export function makeApiClient(baseUrl, name, initialToken = null) {
  const client = {
    name,
    token: initialToken,
    async request(method, pathname, options = {}) {
      const headers = {
        'User-Agent': options.userAgent ?? `natch-e2e-${name}`,
        ...(options.headers ?? {}),
      };
      const token = options.token !== undefined ? options.token : client.token;
      if (token) headers.Authorization = `Bearer ${token}`;
      let body;
      if (options.body !== undefined) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(options.body);
      }
      const res = await fetch(baseUrl + pathname, { method, headers, body });
      const text = await res.text();
      let parsed = null;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = text;
        }
      }
      return { status: res.status, body: parsed, text, headers: res.headers };
    },
    call(method, pathname, options = {}) {
      const expected = options.expected ?? (method === 'POST' ? 201 : 200);
      return client.request(method, pathname, options).then((res) => {
        assertStatus(res, expected, `${name} ${method} ${pathname}`);
        return res.body;
      });
    },
  };
  return client;
}

export async function createE2EContext() {
  const remoteUrl = String(process.env.SUPABASE_REMOTE_URL ?? '').replace(/\/+$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const jwtSecret = process.env.SUPABASE_JWT_SECRET;
  if (!remoteUrl || !serviceKey || !anonKey || !jwtSecret) {
    throw new Error(
      'Missing required backend/.env values: SUPABASE_REMOTE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_JWT_SECRET',
    );
  }
  for (const bin of ['psql', 'createdb', 'dropdb', 'postgrest']) {
    const check = spawnSync('which', [bin], { encoding: 'utf8' });
    if (check.status !== 0) throw new Error(`"${bin}" is required on PATH`);
  }

  const runId = `${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
  const dbName = `natch_e2e_${runId}`;
  const password = `NatchE2e!${runId}Aa1`;
  const emails = {
    admin: `e2e.${runId}.admin@example.com`,
    provider: `e2e.${runId}.provider@example.com`,
    customer: `e2e.${runId}.customer@example.com`,
    customer2: `e2e.${runId}.customer2@example.com`,
  };

  const children = [];
  const childOutputs = new Map();
  const createdAuthUsers = [];
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'natch-e2e-'));
  let dropped = false;

  function spawnService(label, command, args, options = {}) {
    const child = spawn(command, args, {
      cwd: root,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      ...options,
    });
    let output = '';
    const append = (chunk) => {
      const text = String(chunk);
      output = `${output}${text}`.slice(-8000);
      debugProcess(label, text);
    };
    child.stdout.on('data', append);
    child.stderr.on('data', append);
    child.on('exit', (code, signal) => {
      if (VERBOSE) console.log(`[${label}] exited code=${code} signal=${signal}`);
    });
    children.push({ label, child });
    childOutputs.set(label, () => output);
    return child;
  }

  async function stopChildren() {
    for (const { child } of [...children].reverse()) {
      if (!child.pid || child.exitCode !== null) continue;
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    for (const { child } of children) {
      if (!child.pid || child.exitCode !== null) continue;
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        // ignore
      }
    }
  }

  async function deleteRemoteUser(id) {
    try {
      const res = await fetch(`${remoteUrl}/auth/v1/admin/users/${id}`, {
        method: 'DELETE',
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
      });
      if (!res.ok && res.status !== 404) {
        console.warn(`Cleanup warning: remote auth user ${id} -> HTTP ${res.status}`);
      }
    } catch (error) {
      console.warn(`Cleanup warning: remote auth user ${id} -> ${error.message}`);
    }
  }

  async function cleanup() {
    await stopChildren();
    for (const id of createdAuthUsers) {
      await deleteRemoteUser(id);
    }
    createdAuthUsers.length = 0;
    if (!dropped) {
      dropped = true;
      if (process.env.NATCH_E2E_KEEP_DB === 'true') {
        console.log(`E2E database kept for inspection: ${dbName}`);
      } else {
        try {
          runSync('dropdb', ['-h', '127.0.0.1', '-p', PG_PORT, '--if-exists', dbName]);
        } catch (error) {
          console.warn(`Cleanup warning: dropdb ${dbName}: ${error.message}`);
        }
      }
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  const ctx = {
    runId,
    dbName,
    password,
    emails,
    backendUrl: '',
    gatewayUrl: '',
    postgrestUrl: '',
    clients: {},
    ids: {},
    state: {},
    cleanup,
  };

  try {
    // -----------------------------------------------------------------------
    // Fresh database from migrations
    // -----------------------------------------------------------------------
    const exists = sql('postgres', `select 1 from pg_database where datname = '${dbName}'`);
    if (exists === '1') throw new Error(`Refusing to reuse existing database ${dbName}`);
    runSync('createdb', ['-h', '127.0.0.1', '-p', PG_PORT, dbName]);
    psql(dbName, [
      '-q', '-v', 'ON_ERROR_STOP=1', '-f',
      path.join(root, 'supabase/tests/setup_auth_shim.sql'),
    ]);
    const roleSql = `
      do $$ begin
        if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin noinherit; end if;
        if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin noinherit; end if;
        if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin noinherit bypassrls; end if;
      end $$;
    `;
    psql(dbName, ['-q', '-v', 'ON_ERROR_STOP=1', '-c', roleSql]);

    const migrationsDir = path.join(root, 'supabase/migrations');
    const migrations = fs
      .readdirSync(migrationsDir)
      .filter((f) => /^\d{4}_.*\.sql$/.test(f))
      .sort();
    for (const file of migrations) {
      psql(dbName, [
        '-q', '-v', 'ON_ERROR_STOP=1', '--single-transaction',
        '-f', path.join(migrationsDir, file),
      ]);
    }
    psql(dbName, ['-q', '-v', 'ON_ERROR_STOP=1'], {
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
    ctx.migrationCount = migrations.length;

    // -----------------------------------------------------------------------
    // Local stack: PostgREST -> gateway -> backend
    // -----------------------------------------------------------------------
    const [postgrestPort, gatewayPort, backendPort] = await Promise.all([
      findFreePort(),
      findFreePort(),
      findFreePort(),
    ]);
    ctx.postgrestUrl = `http://127.0.0.1:${postgrestPort}`;
    ctx.gatewayUrl = `http://127.0.0.1:${gatewayPort}`;
    ctx.backendUrl = `http://127.0.0.1:${backendPort}`;

    const escapedSecret = jwtSecret.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const confPath = path.join(tempDir, 'postgrest.conf');
    fs.writeFileSync(
      confPath,
      [
        `db-uri = "${PG_URI_BASE}/${dbName}"`,
        'db-schemas = "public"',
        'db-anon-role = "anon"',
        `jwt-secret = "${escapedSecret}"`,
        'server-host = "127.0.0.1"',
        `server-port = ${postgrestPort}`,
      ].join('\n') + '\n',
    );

    spawnService('postgrest', 'postgrest', [confPath]);
    await waitForPort(postgrestPort, 'PostgREST', childOutputs.get('postgrest'));

    spawnService('gateway', process.execPath, [path.join(root, 'scripts/local-gateway.mjs')], {
      env: {
        ...process.env,
        NATCH_LOCAL_POSTGREST_URL: ctx.postgrestUrl,
        NATCH_GATEWAY_PORT: String(gatewayPort),
      },
    });
    await waitForHttp(`${ctx.gatewayUrl}/health`, 'local gateway', childOutputs.get('gateway'));

    spawnService('backend', path.join(root, 'node_modules/.bin/tsx'), ['src/index.ts'], {
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: String(backendPort),
        API_URL: ctx.backendUrl,
        SUPABASE_URL: ctx.gatewayUrl,
        SUPABASE_ANON_KEY: anonKey,
        SUPABASE_SERVICE_ROLE_KEY: serviceKey,
        ADMIN_EMAILS: '',
      },
    });
    await waitForHttp(`${ctx.backendUrl}/health`, 'backend', childOutputs.get('backend'));

    // -----------------------------------------------------------------------
    // Helpers bound to the stack
    // -----------------------------------------------------------------------
    async function localRest(table, options = {}) {
      const method = options.method ?? 'GET';
      const query = options.query ? `?${options.query}` : '';
      const headers = {
        Accept: 'application/json',
        Prefer: options.prefer ?? 'return=representation',
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      };
      const res = await fetch(`${ctx.gatewayUrl}/rest/v1/${table}${query}`, {
        method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      const text = await res.text();
      let data = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = text;
        }
      }
      if (!res.ok) {
        throw new Error(`local REST ${method} ${table}${query} -> ${res.status} ${text.slice(0, 600)}`);
      }
      return data;
    }

    async function createRemoteUser(email) {
      const res = await fetch(`${remoteUrl}/auth/v1/admin/users`, {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password, email_confirm: true }),
      });
      const body = await res.json().catch(() => ({}));
      const id = body?.id ?? body?.user?.id;
      if (!res.ok || !id) {
        throw new Error(`Remote auth admin create failed (${res.status}): ${JSON.stringify(body)}`);
      }
      createdAuthUsers.push(id);
      return id;
    }

    async function createLocalAccount(key, role, firstName, lastName) {
      const email = emails[key];
      const id = await createRemoteUser(email);
      await localRest('users', {
        method: 'POST',
        prefer: 'return=minimal',
        body: { id, email, role, email_verified: true, is_active: true },
      });
      await localRest('user_profiles', {
        method: 'POST',
        prefer: 'return=minimal',
        body: { user_id: id, first_name: firstName, last_name: lastName },
      });
      ctx.ids[`${key}UserId`] = id;
      return { id, email };
    }

    await createLocalAccount('admin', 'admin', 'Admin', 'E2E');
    await createLocalAccount('provider', 'customer', 'Fatou', 'Sow');
    await createLocalAccount('customer', 'customer', 'Awa', 'Diop');
    await createLocalAccount('customer2', 'customer', 'Moussa', 'Ba');

    async function login(key) {
      const client = makeApiClient(ctx.backendUrl, key);
      const body = await client.call('POST', '/api/v1/auth/login', {
        body: { email: emails[key], password },
        expected: 200,
      });
      const session = body?.data?.session;
      assert.ok(session?.accessToken, `login ${key}: missing accessToken`);
      assert.ok(session?.refreshToken, `login ${key}: missing refreshToken`);
      client.token = session.accessToken;
      ctx.clients[key] = client;
      ctx.ids[`${key}Session`] = session;
      ctx.ids[`${key}Profile`] = body.data.user;
      return body.data;
    }

    ctx.login = login;
    ctx.localRest = localRest;
    ctx.api = (key) => ctx.clients[key];
    ctx.createClient = (name, token = null) => makeApiClient(ctx.backendUrl, name, token);
    ctx.createRemoteUser = createRemoteUser;

    return ctx;
  } catch (error) {
    await cleanup();
    throw error;
  }
}

export async function runSteps(steps) {
  let passed = 0;
  for (const { name, fn } of steps) {
    const start = Date.now();
    try {
      const result = await fn();
      passed += 1;
      log(`  ✓ ${name} (${Date.now() - start}ms)`);
      void result;
    } catch (error) {
      console.error(`  ✗ ${name} (${Date.now() - start}ms)`);
      throw error;
    }
  }
  return passed;
}
