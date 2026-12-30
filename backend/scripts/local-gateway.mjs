#!/usr/bin/env node
/**
 * Local Docker-free Supabase gateway used by `npm run dev:local`.
 *
 *   /auth/v1/*  -> remote Supabase Auth (email/password credentials + sessions)
 *   /rest/v1/*  -> local PostgREST (public schema built from migrations) using a
 *                  locally signed service_role JWT
 *
 * This lets the real backend and the iOS app run locally on a machine without
 * Docker/Supabase CLI while credentials stay in Supabase Auth.
 */
import http from 'node:http';
import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config({ path: new URL('../.env', import.meta.url) });

const REMOTE = process.env.SUPABASE_REMOTE_URL;
const JWT_SECRET = process.env.SUPABASE_JWT_SECRET;
const LOCAL_REST = process.env.NATCH_LOCAL_POSTGREST_URL ?? 'http://127.0.0.1:3001';
const PORT = Number(process.env.NATCH_GATEWAY_PORT ?? 54321);

if (!REMOTE) {
  console.error('SUPABASE_REMOTE_URL must be set in backend/.env (your Supabase project URL).');
  process.exit(1);
}
if (!JWT_SECRET) {
  console.error('SUPABASE_JWT_SECRET must be set in backend/.env.');
  process.exit(1);
}

function base64url(input) {
  return Buffer.from(JSON.stringify(input)).toString('base64url');
}

function signServiceJwt() {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url({ alg: 'HS256', typ: 'JWT' });
  const payload = base64url({
    role: 'service_role',
    iss: 'natch-local-gateway',
    iat: now,
    exp: now + 60 * 60 * 24 * 365 * 10,
  });
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${signature}`;
}

const SERVICE_JWT = signServiceJwt();
const HOP_BY_HOP = new Set([
  'host',
  'connection',
  'content-length',
  'transfer-encoding',
  'keep-alive',
  'expect',
]);

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;

    const headers = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (HOP_BY_HOP.has(key) || value === undefined) continue;
      headers[key] = value;
    }

    let target;
    if (url.pathname === '/rest/v1' || url.pathname.startsWith('/rest/v1/')) {
      target = LOCAL_REST + url.pathname.replace(/^\/rest\/v1/, '') + url.search;
      headers.authorization = `Bearer ${SERVICE_JWT}`;
      delete headers.apikey;
    } else if (url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', mode: 'local-gateway' }));
      return;
    } else {
      target = REMOTE + url.pathname + url.search;
    }

    const hasBody = body && req.method !== 'GET' && req.method !== 'HEAD';
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body: hasBody ? body : undefined,
      redirect: 'manual',
    });
    const responseBody = Buffer.from(await upstream.arrayBuffer());

    const responseHeaders = {};
    upstream.headers.forEach((value, key) => {
      if (['content-encoding', 'content-length', 'transfer-encoding', 'connection'].includes(key)) {
        return;
      }
      responseHeaders[key] = value;
    });

    res.writeHead(upstream.status, responseHeaders);
    res.end(responseBody);
  } catch (error) {
    res.writeHead(502, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        error: 'gateway_error',
        message: String(error?.message ?? error),
      }),
    );
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Natch local Supabase gateway: http://127.0.0.1:${PORT}`);
});
