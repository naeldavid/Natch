/**
 * Provider list — filter by verification status, search, navigate to the
 * verification review page.
 */

import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useInfiniteList } from '../lib/useInfiniteList';
import { DataTable, type Column } from '../components/DataTable';
import { Button, Input, PageHeader, Select } from '../components/ui';
import { VerificationStatusBadge } from '../components/StatusBadge';
import { formatDate } from '../lib/format';
import type { AdminProviderRow } from '../types/api';

const STATUS_OPTIONS = [
  { value: '', label: 'Tous les statuts' },
  { value: 'pending_verification', label: 'En examen' },
  { value: 'verified', label: 'Vérifiés' },
  { value: 'unverified', label: 'Non vérifiés' },
  { value: 'suspended', label: 'Suspendus' },
];

export function ProvidersPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');

  const status = searchParams.get('status') ?? '';

  const { rows, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage, error, refetch } =
    useInfiniteList<AdminProviderRow>(['admin-providers'], '/admin/providers', {
      status: status || undefined,
      query: search || undefined,
      limit: 25,
    });

  const columns: Column<AdminProviderRow>[] = [
    {
      key: 'business',
      header: 'Prestataire',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-slate-900 dark:text-slate-100">
            {row.businessName}
          </p>
          <p className="truncate text-xs text-slate-500">
            {row.email ?? '—'}
            {row.city ? ` · ${row.city}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Vérification',
      render: (row) => <VerificationStatusBadge status={row.verificationStatus} />,
    },
    {
      key: 'rating',
      header: 'Note',
      render: (row) =>
        row.totalReviews > 0 ? (
          <span className="font-medium">
            {row.averageRating.toFixed(1)}{' '}
            <span className="text-xs text-slate-400">({row.totalReviews})</span>
          </span>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    {
      key: 'completed',
      header: 'Prestations',
      align: 'right',
      render: (row) => <span>{row.totalCompletedBookings}</span>,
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
        <Button
          variant={row.verificationStatus === 'pending_verification' ? 'primary' : 'secondary'}
          onClick={(e) => {
            e.stopPropagation();
            navigate(`/providers/${row.id}`);
          }}
        >
          {row.verificationStatus === 'pending_verification' ? 'Examiner' : 'Voir'}
        </Button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Prestataires"
        description="Vérification et supervision des prestataires de services"
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-64">
          <Input
            name="search"
            placeholder="Rechercher par entreprise…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="w-52">
          <Select
            name="status"
            options={STATUS_OPTIONS}
            value={status}
            onChange={(e) => {
              const next = new URLSearchParams(searchParams);
              if (e.target.value) next.set('status', e.target.value);
              else next.delete('status');
              setSearchParams(next);
            }}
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
        emptyTitle="Aucun prestataire trouvé"
        emptyDescription="Ajustez les filtres ou la recherche."
        onRowClick={(row) => navigate(`/providers/${row.id}`)}
      />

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