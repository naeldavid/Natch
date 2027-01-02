#!/usr/bin/env node
/**
 * Genuine end-to-end suite for Natch.
 *
 * Classification: END-TO-END. Starts an isolated fresh PostgreSQL database
 * (migrated 0001..0013), PostgREST, the local Supabase gateway and the real
 * Express backend, then drives the public REST API for customer, provider and
 * administrator journeys. Remote Supabase Auth is used only to host temporary
 * per-run test identities; each identity is deleted in cleanup. Payments use
 * the explicit dev/test mock adapter — no real money moves.
 *
 * Usage: npm run test:e2e
 * Env:   NATCH_E2E_VERBOSE=true for service logs
 *        NATCH_E2E_KEEP_DB=true to keep the temporary database for inspection
 */
import { createE2EContext, runSteps } from './e2e/harness.mjs';
import { foundationSteps } from './e2e/journeys-foundation.mjs';
import { bookingSteps } from './e2e/journeys-booking.mjs';
import { financialSteps } from './e2e/journeys-financial.mjs';

const steps = [...foundationSteps(), ...bookingSteps(), ...financialSteps()];

let ctx;
let interrupted = false;

async function cleanupAndExit(code) {
  if (ctx) {
    try {
      await ctx.cleanup();
    } catch (error) {
      console.error(`Cleanup error: ${error.message}`);
    }
  }
  process.exit(code);
}

process.once('SIGINT', () => {
  interrupted = true;
  void cleanupAndExit(130);
});
process.once('SIGTERM', () => {
  interrupted = true;
  void cleanupAndExit(143);
});

try {
  ctx = await createE2EContext();
  console.log(`E2E isolated stack ready (db=${ctx.dbName}, migrations=${ctx.migrationCount})`);
  console.log(`  backend=${ctx.backendUrl} gateway=${ctx.gatewayUrl}`);

  const passed = await runSteps(
    steps.map(({ name, fn }) => ({
      name,
      fn: () => fn(ctx),
    })),
  );
  console.log(`E2E PASS: ${passed}/${steps.length} journeys succeeded`);
  process.exitCode = 0;
} catch (error) {
  if (!interrupted) {
    console.error('E2E FAIL:', error?.stack ?? error);
  }
  process.exitCode = 1;
} finally {
  if (!interrupted && ctx) {
    await ctx.cleanup();
  }
}
