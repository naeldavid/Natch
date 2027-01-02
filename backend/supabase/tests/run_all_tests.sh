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
  local with_storage="${2:-false}"
  dropdb --if-exists "$db" >/dev/null
  createdb "$db"
  psql -d "$db" -q -v ON_ERROR_STOP=1 -f "$SCRIPT_DIR/setup_auth_shim.sql" >/dev/null
  if [ "$with_storage" = "true" ]; then
    psql -d "$db" -q -v ON_ERROR_STOP=1 -f "$SCRIPT_DIR/setup_storage_shim.sql" >/dev/null
  fi
  for f in "$MIGRATIONS_DIR"/0*.sql; do
    psql -d "$db" -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null
  done
}

run_suite() {
  local db="$1"
  local test_file="$2"
  local label="$3"
  local with_storage="${4:-false}"
  echo "==> $label (database: $db)"
  prepare_db "$db" "$with_storage"
  psql -d "$db" -q -v ON_ERROR_STOP=1 -f "$SCRIPT_DIR/$test_file" | tail -3
  dropdb --if-exists "$db" >/dev/null
}

run_upgrade_test() {
  local db="natch_upgrade_test"
  echo "==> Fresh + upgrade migration test (database: $db)"
  dropdb --if-exists "$db" >/dev/null
  createdb "$db"
  psql -d "$db" -q -v ON_ERROR_STOP=1 -f "$SCRIPT_DIR/setup_auth_shim.sql" >/dev/null
  psql -d "$db" -q -v ON_ERROR_STOP=1 -f "$SCRIPT_DIR/setup_storage_shim.sql" >/dev/null

  # Simulate an existing deployment at migration 0013, then apply 0014.
  for f in "$MIGRATIONS_DIR"/0*.sql; do
    case "$(basename "$f")" in
      0014_*) continue ;;
    esac
    psql -d "$db" -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null
  done

  local before
  before="$(psql -d "$db" -tAc "select count(*) from information_schema.columns where table_schema='public' and table_name='provider_verification_documents' and column_name='checksum_sha256'")"
  if [ "$before" != "0" ]; then
    echo "Expected checksum_sha256 to be absent before 0014" >&2
    exit 1
  fi

  psql -d "$db" -q -v ON_ERROR_STOP=1 -f "$MIGRATIONS_DIR/0014_private_verification_documents.sql" >/dev/null
  # Re-applying must be safe/idempotent.
  psql -d "$db" -q -v ON_ERROR_STOP=1 -f "$MIGRATIONS_DIR/0014_private_verification_documents.sql" >/dev/null

  local after bucket_public
  after="$(psql -d "$db" -tAc "select count(*) from information_schema.columns where table_schema='public' and table_name='provider_verification_documents' and column_name='checksum_sha256'")"
  bucket_public="$(psql -d "$db" -tAc "select public from storage.buckets where id='verification-documents'")"
  if [ "$after" != "1" ] || [ "$bucket_public" != "f" ]; then
    echo "Upgrade migration verification failed (column=$after, bucket_public=$bucket_public)" >&2
    exit 1
  fi
  dropdb --if-exists "$db" >/dev/null
  echo "upgrade 0013 -> 0014 idempotent: OK"
}

run_suite "natch_rls_test"  "rls_smoke_test.sql"    "RLS smoke tests"
run_suite "natch_rpc_test"  "booking_rpc_test.sql"  "Booking RPC tests"
run_suite "natch_storage_test" "storage_security_test.sql" "Private storage security tests" "true"
run_upgrade_test

echo "==> ALL DATABASE TESTS PASSED"