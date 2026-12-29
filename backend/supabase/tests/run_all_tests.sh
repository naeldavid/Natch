#!/usr/bin/env bash
# Runs the full database test suite against clean local PostgreSQL databases.
#
# Each test suite runs against its OWN freshly created database, because the
# suites reuse overlapping fixture IDs and would otherwise interfere.
#
# Requirements:
#   * PostgreSQL running locally (psql/createdb/dropdb on PATH)
#   * Superuser rights to create test databases and the `authenticated` role
#
# Usage: ./supabase/tests/run_all_tests.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MIGRATIONS_DIR="$SCRIPT_DIR/../migrations"

# Create the shared `authenticated` role once (idempotent).
psql -d postgres -qc "do \$\$ begin if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin nosuperuser noinherit; end if; end \$\$;" 2>/dev/null || true

prepare_db() {
  local db="$1"
  dropdb --if-exists "$db" >/dev/null
  createdb "$db"
  psql -d "$db" -q -v ON_ERROR_STOP=1 -f "$SCRIPT_DIR/setup_auth_shim.sql" >/dev/null
  for f in "$MIGRATIONS_DIR"/0*.sql; do
    psql -d "$db" -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null
  done
}

run_suite() {
  local db="$1"
  local test_file="$2"
  local label="$3"
  echo "==> $label (database: $db)"
  prepare_db "$db"
  psql -d "$db" -q -v ON_ERROR_STOP=1 -f "$SCRIPT_DIR/$test_file" | tail -3
  dropdb --if-exists "$db" >/dev/null
}

run_suite "natch_rls_test"  "rls_smoke_test.sql"    "RLS smoke tests"
run_suite "natch_rpc_test"  "booking_rpc_test.sql"  "Booking RPC tests"

echo "==> ALL DATABASE TESTS PASSED"