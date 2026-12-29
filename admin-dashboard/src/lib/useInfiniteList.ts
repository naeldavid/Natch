/**
 * Reusable cursor-pagination hook for admin list screens.
 * Wraps useInfiniteQuery around the backend's `{ data, meta.pagination }`
 * envelope so pages only deal with flat rows + a "load more" trigger.
 */

import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from './api';
import type { ListMeta } from '../types/api';

export interface InfiniteListPage<T> {
  rows: T[];
  nextCursor?: string;
  hasMore: boolean;
}

export type ListParams = Record<string, string | number | boolean | undefined>;

export function useInfiniteList<T>(
  queryKeyBase: string[],
  path: string,
  params: ListParams = {},
) {
  const query = useInfiniteQuery({
    queryKey: [...queryKeyBase, params],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const res = await api.get<T[]>(path, { ...params, cursor: pageParam });
      const pagination: ListMeta['pagination'] = res.meta?.pagination ?? {
        cursor: null,
        hasMore: false,
        limit: 25,
      };
      return {
        rows: res.data ?? [],
        nextCursor: pagination.cursor ?? undefined,
        hasMore: pagination.hasMore,
      };
    },
    getNextPageParam: (lastPage): string | undefined =>
      lastPage.hasMore ? lastPage.nextCursor : undefined,
  });

  const rows = query.data?.pages.flatMap((p) => p.rows) ?? [];

  return {
    rows,
    isLoading: query.isLoading,
    isFetchingNextPage: query.isFetchingNextPage,
    hasNextPage: query.hasNextPage ?? false,
    fetchNextPage: query.fetchNextPage,
    error: query.error,
    refetch: query.refetch,
  };
}