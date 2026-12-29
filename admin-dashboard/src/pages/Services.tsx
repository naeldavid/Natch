/**
 * Service moderation — review submitted services, approve / reject / suspend.
 * Filter by moderation status (default: pending review queue).
 */

import { useState } from 'react';
import { useMutation, useQueryClient, useInfiniteQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { formatXof, formatDate } from '../lib/format';
import { DataTable, type Column } from '../components/DataTable';
import { Button, Input, Modal, PageHeader, Select } from '../components/ui';
import { ModerationStatusBadge } from '../components/StatusBadge';
import type { ModerationServiceRow } from '../types/api';

const STATUS_OPTIONS = [
  { value: 'pending_review', label: 'En revue' },
  { value: 'approved', label: 'Approuvés' },
  { value: 'rejected', label: 'Refusés' },
  { value: 'suspended', label: 'Suspendus' },
  { value: 'draft', label: 'Brouillons' },
];

export function ServicesPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const status = searchParams.get('status') ?? 'pending_review';
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState<ModerationServiceRow | null>(null);
  const [decision, setDecision] = useState<'approved' | 'rejected' | 'suspended'>('approved');
  const [note, setNote] = useState('');

  const {
    data,
    isLoading,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    error,
    refetch,
  } = useInfiniteQuery({
    queryKey: ['admin-services', status, search],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const res = await api.get<ModerationServiceRow[]>('/admin/services', {
        status,
        query: search || undefined,
        cursor: pageParam,
        limit: 25,
      });
      return {
        rows: res.data,
        nextCursor: res.meta?.pagination.cursor,
        hasMore: res.meta?.pagination.hasMore ?? false,
      };
    },
    getNextPageParam: (last) => (last.hasMore ? last.nextCursor : undefined),
  });

  const rows = data?.pages.flatMap((p) => p.rows) ?? [];

  const moderateMutation = useMutation({
    mutationFn: ({ id, decision, note }: { id: string; decision: string; note?: string }) =>
      api.post(`/admin/services/${id}/moderate`, { decision, note: note || undefined }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-services'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      setTarget(null);
      setNote('');
    },
  });

  const openDecision = (row: ModerationServiceRow, d: 'approved' | 'rejected' | 'suspended') => {
    setTarget(row);
    setDecision(d);
    setNote('');
  };

  const columns: Column<ModerationServiceRow>[] = [
    {
      key: 'service',
      header: 'Service',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-slate-900 dark:text-slate-100">{row.titleFr}</p>
          <p className="truncate text-xs text-slate-500">
            {row.provider?.businessName ?? '—'}
            {row.category ? ` · ${row.category.nameFr}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'price',
      header: 'Prix',
      align: 'right',
      render: (row) => <span className="font-medium">{formatXof(row.basePriceXof)}</span>,
    },
    {
      key: 'status',
      header: 'Modération',
      render: (row) => <ModerationStatusBadge status={row.moderationStatus} />,
    },
    {
      key: 'submitted',
      header: 'Soumis le',
      render: (row) => (
        <span className="text-slate-500">{row.submittedAt ? formatDate(row.submittedAt) : '—'}</span>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (row) => (
        <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
          {row.moderationStatus !== 'approved' && (
            <Button variant="primary" onClick={() => openDecision(row, 'approved')}>
              Approuver
            </Button>
          )}
          {row.moderationStatus === 'pending_review' && (
            <Button variant="danger" onClick={() => openDecision(row, 'rejected')}>
              Refuser
            </Button>
          )}
          {row.moderationStatus === 'approved' && (
            <Button variant="secondary" onClick={() => openDecision(row, 'suspended')}>
              Suspendre
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Modération des services"
        description="Approuver, refuser ou suspendre les services publiés"
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-52">
          <Select
            name="status"
            options={STATUS_OPTIONS}
            value={status}
            onChange={(e) => {
              const next = new URLSearchParams(searchParams);
              next.set('status', e.target.value);
              setSearchParams(next);
            }}
          />
        </div>
        <div className="w-full sm:w-64">
          <Input
            name="search"
            placeholder="Rechercher un service…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        isLoading={isLoading}
        error={error}
        onRetry={refetch}
        emptyTitle="Aucun service dans cette file"
        emptyDescription="Aucun service ne correspond à ce filtre."
      />

      {hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={() => fetchNextPage()} loading={isFetchingNextPage}>
            Charger plus
          </Button>
        </div>
      )}

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title={
          decision === 'approved'
            ? 'Approuver le service'
            : decision === 'rejected'
              ? 'Refuser le service'
              : 'Suspendre le service'
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            « <strong>{target?.titleFr}</strong> » — {target?.provider?.businessName}
          </p>
          <Input
            label={decision === 'approved' ? 'Note (optionnel)' : 'Motif (requis pour refus/suspension)'}
            name="note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Message communiqué au prestataire"
          />
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setTarget(null)}>
              Annuler
            </Button>
            <Button
              variant={decision === 'approved' ? 'primary' : 'danger'}
              loading={moderateMutation.isPending}
              disabled={decision !== 'approved' && note.trim().length < 3}
              onClick={() =>
                target &&
                moderateMutation.mutate({
                  id: target.id,
                  decision,
                  note: note.trim(),
                })
              }
            >
              Confirmer
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}