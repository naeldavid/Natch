/**
 * Administrative audit log — immutable trail of every privileged action.
 * Read-only; the table is append-only at the database level.
 */

import { useState } from 'react';
import { useInfiniteList } from '../lib/useInfiniteList';
import { formatDateTime } from '../lib/format';
import { Button, PageHeader, Select } from '../components/ui';
import { DataTable } from '../components/DataTable';
import { DataBoundary, ErrorState, LoadingState } from '../components/StateViews';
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

  const { rows, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage, error, refetch } =
    useInfiniteList<AuditLogRow>(['admin-audit-logs', actionFilter], '/admin/audit-logs', {
      action: actionFilter || undefined,
    });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : undefined} onRetry={refetch} />;

  return (
    <div>
      <PageHeader title="Journal d'audit" description="Actions administratives (en lecture seule)" />

      <div className="mb-4 flex flex-wrap items-center gap-4">
        <Select
          name="actionFilter"
          options={ACTION_GROUPS}
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="w-64"
        />
      </div>

      <DataBoundary
        isLoading={isLoading}
        error={error}
        data={rows}
        isEmpty={rows.length === 0}
        emptyTitle="Aucune entrée"
      >
        <DataTable
          columns={[
            { key: 'created_at', header: 'Date', render: (row) => formatDateTime(row.created_at) },
            { key: 'action', header: 'Action', render: (row) => row.action },
            { key: 'resource_type', header: 'Type', render: (row) => row.resource_type },
            { key: 'resource_id', header: 'Ressource', render: (row) => row.resource_id ?? '—' },
            { key: 'actor_id', header: 'Administrateur', render: (row) => row.actor_id ?? '—' },
            { key: 'ip_address', header: 'IP', render: (row) => row.ip_address ?? '—' },
          ]}
          rows={rows}
          rowKey={(row) => row.id}
          isLoading={isLoading}
          error={error}
          onRetry={refetch}
          emptyTitle="Aucune entrée"
        />
      </DataBoundary>
      {hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={() => fetchNextPage()} loading={isFetchingNextPage}>
            Charger plus
          </Button>
        </div>
      )}
    </div>
  );
}