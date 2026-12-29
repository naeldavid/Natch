/**
 * User management — list, search, filter, suspend / reactivate.
 * Data comes from /admin/users via infinite (cursor) pagination.
 * Mutations are audited server-side. Rows navigate to the detail page.
 */

import { useState } from 'react';
import { useMutation, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { formatDate, formatRelative } from '../lib/format';
import { DataTable, type Column } from '../components/DataTable';
import { Badge, Button, Input, Modal, PageHeader, Select } from '../components/ui';
import type { AdminUserRow } from '../types/api';

const PAGE_SIZE = 25;

const ROLE_OPTIONS = [
  { value: '', label: 'Tous les rôles' },
  { value: 'customer', label: 'Clients' },
  { value: 'provider', label: 'Prestataires' },
  { value: 'admin', label: 'Administrateurs' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'Tous les statuts' },
  { value: 'active', label: 'Actifs' },
  { value: 'suspended', label: 'Suspendus' },
];

export function UsersPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');

  const {
    data,
    isLoading,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    error,
    refetch,
  } = useInfiniteQuery({
    queryKey: ['admin-users', role, status, search],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const res = await api.get<AdminUserRow[]>('/admin/users', {
        role: role || undefined,
        status: status || undefined,
        query: search || undefined,
        cursor: pageParam,
        limit: PAGE_SIZE,
      });
      return {
        rows: res.data,
        nextCursor: res.meta?.pagination.cursor ?? undefined,
        hasMore: res.meta?.pagination.hasMore ?? false,
      };
    },
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.nextCursor : undefined),
  });

  const rows = data?.pages.flatMap((p) => p.rows) ?? [];

  const [suspendTarget, setSuspendTarget] = useState<AdminUserRow | null>(null);
  const [suspendReason, setSuspendReason] = useState('');

  const suspendMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.post(`/admin/users/${id}/suspend`, { reason }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      setSuspendTarget(null);
      setSuspendReason('');
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: (id: string) => api.post(`/admin/users/${id}/reactivate`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
    },
  });

  const columns: Column<AdminUserRow>[] = [
    {
      key: 'user',
      header: 'Utilisateur',
      render: (row) => (
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">
            {(row.firstName?.[0] || row.email[0]).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate font-medium text-slate-900 dark:text-slate-100">
              {[row.firstName, row.lastName].filter(Boolean).join(' ') || '—'}
            </p>
            <p className="truncate text-xs text-slate-500">{row.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Rôle',
      render: (row) => <Badge tone={row.role === 'admin' ? 'brand' : 'neutral'}>{row.role}</Badge>,
    },
    {
      key: 'status',
      header: 'Statut',
      render: (row) =>
        row.deletedAt ? (
          <Badge tone="neutral">Supprimé</Badge>
        ) : row.isActive ? (
          <Badge tone="success">Actif</Badge>
        ) : (
          <Badge tone="danger">Suspendu</Badge>
        ),
    },
    {
      key: 'created',
      header: 'Inscrit',
      render: (row) => <span className="text-slate-500">{formatDate(row.createdAt)}</span>,
    },
    {
      key: 'lastLogin',
      header: 'Dernière connexion',
      render: (row) => (
        <span className="text-slate-500">{row.lastLoginAt ? formatRelative(row.lastLoginAt) : '—'}</span>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (row) =>
        row.role === 'admin' ? (
          <span className="text-xs text-slate-400">—</span>
        ) : row.isActive ? (
          <Button
            variant="secondary"
            onClick={(e) => {
              e.stopPropagation();
              setSuspendTarget(row);
            }}
          >
            Suspendre
          </Button>
        ) : (
          <Button
            variant="primary"
            loading={reactivateMutation.isPending}
            onClick={(e) => {
              e.stopPropagation();
              reactivateMutation.mutate(row.id);
            }}
          >
            Réactiver
          </Button>
        ),
    },
  ];

  return (
    <div>
      <PageHeader title="Utilisateurs" description="Gérer les comptes clients et prestataires" />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-64">
          <Input
            name="search"
            placeholder="Rechercher par email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="w-44">
          <Select name="role" options={ROLE_OPTIONS} value={role} onChange={(e) => setRole(e.target.value)} />
        </div>
        <div className="w-44">
          <Select name="status" options={STATUS_OPTIONS} value={status} onChange={(e) => setStatus(e.target.value)} />
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        isLoading={isLoading}
        error={error}
        onRetry={refetch}
        emptyTitle="Aucun utilisateur trouvé"
        emptyDescription="Ajustez les filtres ou la recherche."
        onRowClick={(row) => navigate(`/users/${row.id}`)}
      />

      {hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={() => fetchNextPage()} loading={isFetchingNextPage}>
            Charger plus
          </Button>
        </div>
      )}

      <Modal open={suspendTarget !== null} onClose={() => setSuspendTarget(null)} title="Suspendre le compte">
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Suspendre <strong>{suspendTarget?.email}</strong> ? L'utilisateur ne pourra plus
            se connecter ni réserver.
          </p>
          <Input
            label="Motif de la suspension"
            name="reason"
            value={suspendReason}
            onChange={(e) => setSuspendReason(e.target.value)}
            placeholder="Motif communiqué à l'utilisateur"
          />
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setSuspendTarget(null)}>
              Annuler
            </Button>
            <Button
              variant="danger"
              loading={suspendMutation.isPending}
              disabled={suspendReason.trim().length < 3}
              onClick={() =>
                suspendTarget && suspendMutation.mutate({ id: suspendTarget.id, reason: suspendReason })
              }
            >
              Suspendre
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}