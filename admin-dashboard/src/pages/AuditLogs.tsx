/**
 * Administrative audit log — immutable trail of every privileged action.
 * Read-only; the table is append-only at the database level.
 */

import { useState } from 'react';
import { useInfiniteList } from '../lib/useInfiniteList';
import { formatDateTime } from '../lib/format';
import { Badge, Button, PageHeader, Select } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';
import type { AuditLogRow } from '../types/api';

const ACTION_GROUPS = [
  { value: '', label: 'Toutes les actions' },
  { value: 'config.', label: 'Configuration' },
  { value: 'provider.verification', label: 'Vérifications' },
  { value: 'service.', label: 'Modération' },
  { value: 'user.', label: 'Utilisateurs' },
  { value: 'payout.', label: 'Décaissements' },
  { value: 'refund.', label: 'Remboursements' },
  { value: 'dispute.', label: 'Litiges' },
];

export function AuditLogsPage() {
  const [actionFilter, setActionFilter] = useState('');

  // The backend filters by exact action; we fetch all and filter client-side
  // for group prefixes, while still paginating server-side.
  const { rows, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage, error, refetch } =
    useInfiniteList<AuditLogRow>(['admin-audit-logs'], '/admin/audit-logs', { limit: 50 });

  const filtered = actionFilter
    ? rows.filter((r) => r.action.startsWith(actionFilter))
    : rows;

  const columns: Column<AuditLogRow>[] = [
    {
      key: 'action',
      header: 'Action',
      render: (row) => <Badge tone="brand">{row.action}</Badge>,
    },
    {
      key: 'resource',
      header: 'Ressource',
      render: (row) => (
        <span className="text-slate-600 dark:text-slate-300">
          {row.resource_type}
          {row.resource_id ? ` · ${row.resource_id.slice(0, 8)}…` : ''}
        </span>
      ),
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (row) => (
        <span className="text-slate-500">
          {row.actor_role ?? 'system'}
          {row.actor_id ? ` · ${row.actor_id.slice(0, 8)}…` : ''}
        </span>
      ),
    },
    {
      key: 'changes',
      header: 'Modifications',
      render: (row) => (
        <div className="max-w-xs text-xs">
          {row.before_values && (
            <p className="truncate text-slate-400">
              avant : <code>{JSON.stringify(row.before_values)}</code>
            </p>
          )}
          {row.after_values && (
            <p className="truncate text-slate-600 dark:text-slate-300">
              après : <code>{JSON.stringify(row.after_values)}</code>
            </p>
          )}
          {!row.before_values && !row.after_values && <span className="text-slate-400">—</span>}
        </div>
      ),
    },
    {
      key: 'date',
      header: 'Date',
      render: (row) => (
        <span className="whitespace-nowrap text-slate-500">{formatDateTime(row.created_at)}</span>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Journal d'audit"
        description="Trace immuable de toutes les actions privilégiées"
      />

      <div className="mb-4 w-64">
        <Select
          name="action"
          options={ACTION_GROUPS}
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
        />
      </div>

      <DataTable
        columns={columns}
        rows={filtered}
        rowKey={(row) => row.id}
        isLoading={isLoading}
        error={error}
        onRetry={refetch}
        emptyTitle="Aucune entrée d'audit"
        emptyDescription={
          actionFilter
            ? 'Aucune action de ce type n\'a encore été effectuée.'
            : 'Les actions administratives apparaîtront ici.'
        }
      />

      {hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={() => fetchNextPage()} loading={isFetchingNextPage}>
            Charger plus
          </Button>
        </div>
      )}

      {actionFilter && filtered.length === 0 && rows.length > 0 && (
        <p className="mt-4 text-center text-sm text-slate-500">
          {rows.length} entrées chargées, aucune ne correspond au filtre « {actionFilter} ».
          Chargez plus pour explorer davantage.
        </p>
      )}
    </div>
  );
}