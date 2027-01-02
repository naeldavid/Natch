/**
 * Minimal in-memory Supabase client emulator for unit tests.
 *
 * It supports the subset of the supabase-js query builder that the Natch
 * services use (select/insert/update/upsert/delete + eq/in/gte/lte/lt/gt/
 * is/order/limit/range + single/maybeSingle + rpc), backed by plain arrays.
 *
 * This lets tests exercise REAL service logic and REAL state transitions
 * instead of asserting against hand-written stubs.
 */

import type { AdminClient } from '../shared/supabase.js';

type Row = Record<string, unknown>;

/**
 * Test-boundary cast: adapts the in-memory emulator to the typed admin
 * client interface. This is the single place where the mock is converted to
 * the production type, so service code under test stays unchanged.
 */
export function asAdminClient(mock: MockSupabase): AdminClient {
  return mock as unknown as AdminClient;
}

interface QueryState {
  table: string;
  op: 'select' | 'insert' | 'update' | 'upsert' | 'delete';
  payload?: Row | Row[];
  filters: Array<(row: Row) => boolean>;
  order?: { column: string; ascending: boolean };
  limitCount?: number;
  rangeFrom?: number;
  rangeTo?: number;
  mode?: 'single' | 'maybeSingle';
  columns?: string;
  countMode?: 'exact' | 'planned';
  head?: boolean;
}

export interface MockResult<T = unknown> {
  data: T | null;
  error: { code?: string; message: string; details?: string } | null;
  count?: number | null;
}

export class MockSupabase {
  private tables = new Map<string, Row[]>();
  private rpcHandlers = new Map<
    string,
    (args: Record<string, unknown>) => MockResult
  >();

  constructor(initial?: Record<string, Row[]>) {
    if (initial) {
      for (const [table, rows] of Object.entries(initial)) {
        this.tables.set(table, rows.map((r) => ({ ...r })));
      }
    }
  }

  // -- Test helpers ---------------------------------------------------------

  seed(table: string, rows: Row[]): void {
    this.tables.set(table, rows.map((r) => ({ ...r })));
  }

  getRows(table: string): Row[] {
    const rows = this.tables.get(table) ?? [];
    console.log(`[MOCK getRows ${table}] rows=${rows.length}`, rows.length > 0 ? rows[0].file_path : '');
    return rows;
  }

  onRpc(
    name: string,
    handler: (args: Record<string, unknown>) => MockResult,
  ): void {
    this.rpcHandlers.set(name, handler);
  }

  // -- Client surface -------------------------------------------------------

  from(table: string): QueryBuilder {
    return new QueryBuilder(this, table);
  }

  rpc(name: string, args: Record<string, unknown> = {}): Promise<MockResult> {
    const handler = this.rpcHandlers.get(name);
    if (!handler) {
      return Promise.resolve({
        data: null,
        error: { code: 'P0001', message: `Unknown function ${name}` },
      });
    }
    return Promise.resolve(handler(args));
  }

  // -- Internal execution ---------------------------------------------------

  execute(state: QueryState): MockResult {
    const rows = this.tables.get(state.table) ?? [];

    switch (state.op) {
      case 'select': {
        let result = rows.filter((r) => state.filters.every((f) => f(r)));
        // Return deep clones to avoid reference sharing with table rows
        result = result.map((r) => JSON.parse(JSON.stringify(r)));
        if (state.order) {
          const { column, ascending } = state.order;
          result = [...result].sort((a, b) => {
            const av = a[column];
            const bv = b[column];
            if (av === bv) return 0;
            if (av === null || av === undefined) return 1;
            if (bv === null || bv === undefined) return -1;
            return ascending ? (av < bv ? -1 : 1) : av > bv ? -1 : 1;
          });
        }
        if (state.rangeFrom !== undefined) {
          result = result.slice(state.rangeFrom, (state.rangeTo ?? result.length) + 1);
        }
        if (state.limitCount !== undefined) {
          result = result.slice(0, state.limitCount);
        }
        if (state.head) {
          return { data: null, error: null, count: rows.filter((r) => state.filters.every((f) => f(r))).length };
        }
        if (state.mode === 'single') {
          if (result.length === 0) {
            return { data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } };
          }
          return { data: result[0], error: null };
        }
        if (state.mode === 'maybeSingle') {
          return { data: result[0] ?? null, error: null };
        }
        return { data: result, error: null };
      }

      case 'insert': {
        const incoming = Array.isArray(state.payload) ? state.payload : [state.payload as Row];
        const inserted: Row[] = [];
        for (const row of incoming) {
          const newRow: Row = { ...row };
          if (newRow.id === undefined || newRow.id === null) {
            newRow.id = crypto.randomUUID();
          }
          // Unique constraint simulation for idempotency keys
          if (newRow.idempotency_key !== undefined && newRow.idempotency_key !== null) {
            const dup = rows.find(
              (r) => r.idempotency_key === newRow.idempotency_key && r.idempotency_key !== null,
            );
            if (dup) {
              return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
            }
          }
          rows.push(newRow);
          inserted.push(newRow);
        }
        this.tables.set(state.table, rows);
        if (state.mode === 'single') {
          return { data: inserted[0], error: null };
        }
        if (state.mode === 'maybeSingle') {
          return { data: inserted[0] ?? null, error: null };
        }
        return { data: inserted, error: null };
      }

      case 'upsert': {
        const incoming = Array.isArray(state.payload) ? state.payload : [state.payload as Row];
        const upserted: Row[] = [];
        for (const row of incoming) {
          const existingIdx = rows.findIndex((r) =>
            Object.keys(row).every((k) => k === 'id' || r[k] === row[k]),
          );
          if (existingIdx >= 0) {
            rows[existingIdx] = { ...rows[existingIdx], ...row };
            upserted.push(rows[existingIdx]);
          } else {
            const newRow: Row = { ...row };
            if (newRow.id === undefined || newRow.id === null) {
              newRow.id = crypto.randomUUID();
            }
            rows.push(newRow);
            upserted.push(newRow);
          }
        }
        this.tables.set(state.table, rows);
        if (state.mode === 'single') {
          return { data: upserted[0], error: null };
        }
        return { data: upserted, error: null };
      }

      case 'update': {
        const patch = state.payload as Row;
        const updated: Row[] = [];
        for (const row of rows) {
          if (state.filters.every((f) => f(row))) {
            Object.assign(row, patch);
            updated.push(row);
          }
        }
        this.tables.set(state.table, rows);
        if (state.mode === 'single') {
          return { data: updated[0] ?? null, error: null };
        }
        if (state.mode === 'maybeSingle') {
          return { data: updated[0] ?? null, error: null };
        }
        return { data: updated, error: null };
      }

      case 'delete': {
        const before = rows.length;
        const remaining = rows.filter((r) => !state.filters.every((f) => f(r)));
        this.tables.set(state.table, remaining);
        return { data: rows.slice(0, before - remaining.length), error: null };
      }
    }
  }
}

export class QueryBuilder implements PromiseLike<MockResult> {
  constructor(
    private mock: MockSupabase,
    private table: string,
    private state: QueryState = {
      table: '',
      op: 'select',
      filters: [],
    },
  ) {
    this.state.table = table;
  }

  private clone(): QueryBuilder {
    const qb = new QueryBuilder(this.mock, this.table, {
      ...this.state,
      filters: [...this.state.filters],
    });
    return qb;
  }

  select(columns = '*', options?: { count?: 'exact' | 'planned'; head?: boolean }): QueryBuilder {
    const next = this.clone();
    // In supabase-js, `.insert(payload).select()` / `.update(payload).select()`
    // / `.delete().select()` configure the RETURNED columns of a write operation.
    // Only set op='select' when this is a pure read (op is still the default
    // 'select' with no payload).
    const isWriteOp =
      next.state.op === 'insert' ||
      next.state.op === 'update' ||
      next.state.op === 'upsert' ||
      next.state.op === 'delete';
    if (!isWriteOp) {
      next.state.op = 'select';
    }
    next.state.columns = columns;
    if (options?.count) next.state.countMode = options.count;
    if (options?.head) next.state.head = true;
    return next;
  }

  insert(payload: Row | Row[]): QueryBuilder {
    const next = this.clone();
    next.state.op = 'insert';
    next.state.payload = payload;
    return next;
  }

  update(payload: Row): QueryBuilder {
    const next = this.clone();
    next.state.op = 'update';
    next.state.payload = payload;
    return next;
  }

  upsert(payload: Row | Row[], _options?: { onConflict?: string }): QueryBuilder {
    const next = this.clone();
    next.state.op = 'upsert';
    next.state.payload = payload;
    return next;
  }

  delete(): QueryBuilder {
    const next = this.clone();
    next.state.op = 'delete';
    return next;
  }

  eq(column: string, value: unknown): QueryBuilder {
    const next = this.clone();
    next.state.filters.push((row) => row[column] === value);
    return next;
  }

  neq(column: string, value: unknown): QueryBuilder {
    const next = this.clone();
    next.state.filters.push((row) => row[column] !== value);
    return next;
  }

  in(column: string, values: unknown[]): QueryBuilder {
    const next = this.clone();
    next.state.filters.push((row) => values.includes(row[column]));
    return next;
  }

  gte(column: string, value: unknown): QueryBuilder {
    const next = this.clone();
    next.state.filters.push((row) => (row[column] as never) >= (value as never));
    return next;
  }

  lte(column: string, value: unknown): QueryBuilder {
    const next = this.clone();
    next.state.filters.push((row) => (row[column] as never) <= (value as never));
    return next;
  }

  gt(column: string, value: unknown): QueryBuilder {
    const next = this.clone();
    next.state.filters.push((row) => (row[column] as never) > (value as never));
    return next;
  }

  lt(column: string, value: unknown): QueryBuilder {
    const next = this.clone();
    next.state.filters.push((row) => (row[column] as never) < (value as never));
    return next;
  }

  is(column: string, value: unknown): QueryBuilder {
    const next = this.clone();
    next.state.filters.push((row) => row[column] === value);
    return next;
  }

  ilike(column: string, pattern: string): QueryBuilder {
    const next = this.clone();
    const regex = new RegExp(
      '^' + pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$',
      'i',
    );
    next.state.filters.push((row) => regex.test(String(row[column] ?? '')));
    return next;
  }

  order(column: string, options?: { ascending?: boolean }): QueryBuilder {
    const next = this.clone();
    next.state.order = { column, ascending: options?.ascending ?? true };
    return next;
  }

  limit(count: number): QueryBuilder {
    const next = this.clone();
    next.state.limitCount = count;
    return next;
  }

  range(from: number, to: number): QueryBuilder {
    const next = this.clone();
    next.state.rangeFrom = from;
    next.state.rangeTo = to;
    return next;
  }

  single(): Promise<MockResult> {
    const next = this.clone();
    next.state.mode = 'single';
    return Promise.resolve(this.mock.execute(next.state));
  }

  maybeSingle(): Promise<MockResult> {
    const next = this.clone();
    next.state.mode = 'maybeSingle';
    return Promise.resolve(this.mock.execute(next.state));
  }

  then<TResult1 = MockResult, TResult2 = never>(
    onfulfilled?: ((value: MockResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.mock.execute(this.state)).then(onfulfilled, onrejected);
  }
}