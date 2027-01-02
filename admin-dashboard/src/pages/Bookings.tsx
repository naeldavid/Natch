/**
 * Booking oversight — list all bookings with status filter and search.
 * Read-only monitoring; dispute access is via the Disputes page.
 */

import { useState } from 'react';
import { useInfiniteList } from '../lib/useInfiniteList';
import { DataTable, type Column } from '../components/DataTable';
import { Button, Input, PageHeader, Select } from '../components/ui';
import { BookingStatusBadge } from '../components/StatusBadge';
import { formatXof, formatDateTime } from '../lib/format';
import type { AdminBookingRow } from '../types/api';

const STATUS_OPTIONS = [
  { value: '', label: 'Tous les statuts' },
  { value: 'pending', label: 'En attente' },
  { value: 'accepted', label: 'Acceptées' },
  { value: 'confirmed', label: 'Confirmées' },
  { value: 'in_progress', label: 'En cours' },
  { value: 'completed', label: 'Terminées' },
  { value: 'cancelled', label: 'Annulées' },
  { value: 'refunded', label: 'Remboursées' },
  { value: 'disputed', label: 'En litige' },
  { value: 'rejected', label: 'Rejetées' },
];

export function BookingsPage() {
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');

  const { rows, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage, error, refetch } =
    useInfiniteList<AdminBookingRow>(['admin-bookings'], '/admin/bookings', {
      status: status || undefined,
      query: search || undefined,
      limit: 25,
    });

  const columns: Column<AdminBookingRow>[] = [
    {
      key: 'number',
      header: 'Réservation',
      render: (row) => (
        <span className="font-mono text-xs font-medium text-slate-700 dark:text-slate-300">
          {row.bookingNumber}
        </span>
      ),
    },
    {
      key: 'parties',
      header: 'Client / Prestataire',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-slate-900 dark:text-slate-100">
            {row.customerName ?? row.customerEmail ?? '—'}
          </p>
          <p className="truncate text-xs text-slate-500">{row.providerBusinessName ?? '—'}</p>
        </div>
      ),
    },
    {
      key: 'scheduled',
      header: 'Planifiée',
      render: (row) => (
        <span className="text-slate-500">{formatDateTime(row.scheduledStartAt)}</span>
      ),
    },
    {
      key: 'amount',
      header: 'Montant',
      align: 'right',
      render: (row) => <span className="font-medium">{formatXof(row.totalAmountXof)}</span>,
    },
    {
      key: 'status',
      header: 'Statut',
      render: (row) => <BookingStatusBadge status={row.status} />,
    },
  ];

  return (
    <div>
      <PageHeader title="Réservations" description="Supervision de toutes les réservations" />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-52">
          <Select name="status" options={STATUS_OPTIONS} value={status} onChange={(e) => setStatus(e.target.value)} />
        </div>
        <div className="w-full sm:w-64">
          <Input
            name="search"
            placeholder="Rechercher par numéro…"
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
        emptyTitle="Aucune réservation"
        emptyDescription="Aucune réservation ne correspond à ce filtre."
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