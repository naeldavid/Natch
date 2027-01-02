/**
 * Exhaustive PostgREST pagination for aggregate/report queries.
 *
 * PostgREST caps the number of rows returned in a single response
 * (`max-rows` on Supabase, default 1000), regardless of a larger `.limit()`.
 * Aggregating a capped first page would silently under-report financial
 * totals. Every page is fetched with an explicit `.range()` window and the
 * caller's query must have a deterministic `.order()` on a unique column.
 *
 * The loop advances by the number of rows actually returned (not by the
 * requested page size), so it remains correct even when the server enforces a
 * cap smaller than `pageSize`.
 */
export interface RangeQuery<T> {
  range: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown }>;
}

export async function fetchAllPages<T>(
  buildQuery: () => RangeQuery<T>,
  pageSize = 1000,
): Promise<T[]> {
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new Error('pageSize must be a positive integer');
  }

  const rows: T[] = [];
  let offset = 0;

  for (;;) {
    const { data, error } = await buildQuery().range(offset, offset + pageSize - 1);
    if (error) {
      throw error;
    }
    const page = data ?? [];
    if (page.length === 0) {
      break;
    }
    rows.push(...page);
    offset += page.length;
  }

  return rows;
}
