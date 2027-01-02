/**
 * Financial management — reports, transactions, payouts and refunds.
 * Payout/refund confirmation represents a human-verified action performed in
 * the payment provider's merchant console; each is audit-logged server-side.
 */

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useInfiniteList } from '../lib/useInfiniteList';
import { formatXof, formatXofCompact, formatDateTime } from '../lib/format';
import { DataTable, type Column } from '../components/DataTable';
import { StatCard } from '../components/StatCard';
import { Badge, Button, Input, Modal, PageHeader, Select } from '../components/ui';
import { PaymentStatusBadge, PayoutStatusBadge } from '../components/StatusBadge';
import { DataBoundary, ErrorState, LoadingState } from '../components/StateViews';
import type { FinancialReport, PayoutRow, RefundRow, TransactionRow } from '../types/api';

type Tab = 'report' | 'transactions' | 'payouts' | 'refunds';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'report', label: 'Rapport' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'payouts', label: 'Décaissements' },
  { id: 'refunds', label: 'Remboursements' },
];

export function FinancialPage() {
  const [tab, setTab] = useState<Tab>('report');

  return (
    <div>
      <PageHeader title="Finances" description="Transactions, commissions, décaissements et remboursements" />

      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              tab === t.id
                ? 'border-brand-600 text-brand-600'
                : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'report' && <ReportTab />}
      {tab === 'transactions' && <TransactionsTab />}
      {tab === 'payouts' && <PayoutsTab />}
      {tab === 'refunds' && <RefundsTab />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

function ReportTab() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-financial-report'],
    queryFn: async () => (await api.get<FinancialReport>('/admin/financial/report')).data,
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : undefined} onRetry={refetch} />;
  if (!data) return null;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <StatCard label="Volume brut" value={formatXofCompact(data.grossVolumeXof)} hint={`${data.transactionCount} transactions`} />
      <StatCard label="Revenus commission" value={formatXofCompact(data.commissionRevenueXof)} tone="brand" />
      <StatCard label="Proceeds prestataires" value={formatXofCompact(data.providerProceedsXof)} />
      <StatCard label="Remboursés" value={formatXofCompact(data.refundedXof)} tone="warning" />
      <StatCard label="Décaissements en attente" value={formatXofCompact(data.pendingPayoutsXof)} tone="warning" />
      <StatCard label="Décaissements payés" value={formatXofCompact(data.paidOutXof)} tone="success" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------------

const TX_STATUS_OPTIONS = [
  { value: '', label: 'Tous les statuts' },
  { value: 'succeeded', label: 'Réussies' },
  { value: 'pending', label: 'En attente' },
  { value: 'failed', label: 'Échouées' },
  { value: 'refunded', label: 'Remboursées' },
  { value: 'partially_refunded', label: 'Part. remboursées' },
];

function TransactionsTab() {
  const [status, setStatus] = useState('');

  const { rows, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage, error, refetch } =
    useInfiniteList<TransactionRow>(['admin-transactions'], '/admin/financial/transactions', {
      status: status || undefined,
      limit: 25,
    });

  const columns: Column<TransactionRow>[] = [
    {
      key: 'booking',
      header: 'Réservation',
      render: (row) => (
        <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
          {row.bookingNumber ?? '—'}
        </span>
      ),
    },
    {
      key: 'provider',
      header: 'Prestataire',
      render: (row) => <span className="truncate">{row.providerBusinessName ?? '—'}</span>,
    },
    {
      key: 'amount',
      header: 'Montant',
      align: 'right',
      render: (row) => <span className="font-medium">{formatXof(row.amountXof)}</span>,
    },
    {
      key: 'commission',
      header: 'Commission',
      align: 'right',
      render: (row) => (
        <span className="text-brand-600 dark:text-brand-400">
          {formatXof(row.commissionAmountXof)}
          {row.commissionBpsSnapshot !== null && (
            <span className="ml-1 text-xs text-slate-400">({row.commissionBpsSnapshot / 100}%)</span>
          )}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Statut',
      render: (row) => <PaymentStatusBadge status={row.status} />,
    },
    {
      key: 'date',
      header: 'Date',
      render: (row) => <span className="text-slate-500">{formatDateTime(row.paidAt ?? row.createdAt)}</span>,
    },
  ];

  return (
    <div>
      <div className="mb-4 w-52">
        <Select name="status" options={TX_STATUS_OPTIONS} value={status} onChange={(e) => setStatus(e.target.value)} />
      </div>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        isLoading={isLoading}
        error={error}
        onRetry={refetch}
        emptyTitle="Aucune transaction"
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

// ---------------------------------------------------------------------------
// Payouts
// ---------------------------------------------------------------------------

const PAYOUT_STATUS_OPTIONS = [
  { value: '', label: 'Tous les statuts' },
  { value: 'pending', label: 'En attente' },
  { value: 'processing', label: 'En traitement' },
  { value: 'paid', label: 'Payés' },
  { value: 'failed', label: 'Échoués' },
  { value: 'cancelled', label: 'Annulés' },
];

function PayoutsTab() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState('pending');
  const [confirmTarget, setConfirmTarget] = useState<PayoutRow | null>(null);
  const [failTarget, setFailTarget] = useState<PayoutRow | null>(null);
  const [reference, setReference] = useState('');
  const [failReason, setFailReason] = useState('');

  const { rows, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage, error, refetch } =
    useInfiniteList<PayoutRow>(['admin-payouts'], '/admin/financial/payouts', {
      status: status || undefined,
      limit: 25,
    });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-payouts'] });
    queryClient.invalidateQueries({ queryKey: ['overview'] });
    queryClient.invalidateQueries({ queryKey: ['admin-financial-report'] });
  };

  const confirmMutation = useMutation({
    mutationFn: ({ id, ref }: { id: string; ref?: string }) =>
      api.post(`/admin/financial/payouts/${id}/confirm`, { providerReference: ref || undefined }),
    onSuccess: () => {
      invalidate();
      setConfirmTarget(null);
      setReference('');
    },
  });

  const failMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.post(`/admin/financial/payouts/${id}/fail`, { reason }),
    onSuccess: () => {
      invalidate();
      setFailTarget(null);
      setFailReason('');
    },
  });

  const columns: Column<PayoutRow>[] = [
    {
      key: 'provider',
      header: 'Prestataire',
      render: (row) => <span className="font-medium">{row.providerBusinessName ?? '—'}</span>,
    },
    {
      key: 'amount',
      header: 'Montant',
      align: 'right',
      render: (row) => <span className="font-medium">{formatXof(row.amountXof)}</span>,
    },
    {
      key: 'status',
      header: 'Statut',
      render: (row) => <PayoutStatusBadge status={row.status} />,
    },
    {
      key: 'requested',
      header: 'Demandé le',
      render: (row) => <span className="text-slate-500">{formatDateTime(row.requestedAt)}</span>,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (row) =>
        ['pending', 'processing'].includes(row.status) ? (
          <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
            <Button variant="primary" onClick={() => setConfirmTarget(row)}>
              Confirmer payé
            </Button>
            <Button variant="secondary" onClick={() => setFailTarget(row)}>
              Échec
            </Button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">
            {row.settledAt ? formatDateTime(row.settledAt) : '—'}
          </span>
        ),
    },
  ];

  return (
    <div>
      <div className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
        Un décaissement n'est marqué « payé » qu'après vérification dans la console marchand
        du fournisseur de paiement. Chaque confirmation est journalisée.
      </div>
      <div className="mb-4 w-52">
        <Select name="status" options={PAYOUT_STATUS_OPTIONS} value={status} onChange={(e) => setStatus(e.target.value)} />
      </div>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        isLoading={isLoading}
        error={error}
        onRetry={refetch}
        emptyTitle="Aucun décaissement"
      />
      {hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={() => fetchNextPage()} loading={isFetchingNextPage}>
            Charger plus
          </Button>
        </div>
      )}

      <Modal open={confirmTarget !== null} onClose={() => setConfirmTarget(null)} title="Confirmer le décaissement">
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Confirmer que le décaissement de{' '}
            <strong>{formatXof(confirmTarget?.amountXof ?? 0)}</strong> vers{' '}
            <strong>{confirmTarget?.providerBusinessName}</strong> a été effectué dans la console
            marchand ?
          </p>
          <Input
            label="Référence fournisseur (optionnel)"
            name="reference"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="Référence de la transaction provider"
          />
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setConfirmTarget(null)}>
              Annuler
            </Button>
            <Button
              loading={confirmMutation.isPending}
              onClick={() =>
                confirmTarget &&
                confirmMutation.mutate({ id: confirmTarget.id, ref: reference.trim() })
              }
            >
              Confirmer
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={failTarget !== null} onClose={() => setFailTarget(null)} title="Marquer comme échoué">
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Marquer le décaissement de <strong>{formatXof(failTarget?.amountXof ?? 0)}</strong> comme
            échoué ? Le montant redeviendra disponible pour le prestataire.
          </p>
          <Input
            label="Motif de l'échec (requis)"
            name="failReason"
            value={failReason}
            onChange={(e) => setFailReason(e.target.value)}
            placeholder="Ex : compte bénéficiaire incorrect"
          />
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setFailTarget(null)}>
              Annuler
            </Button>
            <Button
              variant="danger"
              loading={failMutation.isPending}
              disabled={failReason.trim().length < 3}
              onClick={() =>
                failTarget && failMutation.mutate({ id: failTarget.id, reason: failReason.trim() })
              }
            >
              Confirmer l'échec
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Refunds
// ---------------------------------------------------------------------------

function RefundsTab() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState('pending');
  const [confirmTarget, setConfirmTarget] = useState<RefundRow | null>(null);
  const [reference, setReference] = useState('');

  const { data: refunds, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-refunds', status],
    queryFn: async () =>
      (await api.get<{ refunds: RefundRow[] }>('/admin/financial/refunds', {
        status: status || undefined,
      })).data.refunds,
  });

  const confirmMutation = useMutation({
    mutationFn: ({ id, ref }: { id: string; ref?: string }) =>
      api.post(`/admin/financial/refunds/${id}/confirm`, { providerReference: ref || undefined }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-refunds'] });
      setConfirmTarget(null);
      setReference('');
    },
  });

  return (
    <div>
      <div className="mb-4 rounded-lg bg-sky-50 px-4 py-3 text-sm text-sky-800 dark:bg-sky-900/30 dark:text-sky-300">
        Les remboursements automatiques ne sont pas encore vérifiés chez le fournisseur de
        paiement. Confirmez ici qu'un remboursement a été exécuté manuellement dans la console
        marchand.
      </div>
      <div className="mb-4 w-52">
        <Select
          name="status"
          options={[
            { value: 'pending', label: 'En attente' },
            { value: 'processing', label: 'En traitement' },
            { value: 'succeeded', label: 'Effectués' },
            { value: 'failed', label: 'Échoués' },
            { value: '', label: 'Tous' },
          ]}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        />
      </div>

      <DataBoundary isLoading={isLoading} error={error} data={refunds} isEmpty={!refunds || refunds.length === 0} onRetry={refetch} emptyTitle="Aucun remboursement">
        <ul className="divide-y divide-slate-100 rounded-xl bg-white shadow-card dark:divide-slate-800 dark:bg-slate-900">
          {(refunds ?? []).map((refund) => (
            <li key={refund.id} className="flex items-center justify-between gap-4 px-5 py-4">
              <div>
                <p className="font-medium text-slate-900 dark:text-slate-100">
                  {formatXof(refund.amount_xof)}
                </p>
                <p className="text-xs text-slate-500">
                  {refund.payment?.booking?.booking_number ?? '—'} · {refund.reason} ·{' '}
                  {formatDateTime(refund.created_at)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Badge
                  tone={
                    refund.status === 'succeeded'
                      ? 'success'
                      : refund.status === 'failed'
                        ? 'danger'
                        : 'warning'
                  }
                >
                  {refund.status === 'succeeded'
                    ? 'Effectué'
                    : refund.status === 'failed'
                      ? 'Échoué'
                      : 'En attente'}
                </Badge>
                {refund.status === 'pending' && (
                  <Button variant="primary" onClick={() => setConfirmTarget(refund)}>
                    Confirmer exécuté
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </DataBoundary>

      <Modal open={confirmTarget !== null} onClose={() => setConfirmTarget(null)} title="Confirmer le remboursement">
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Confirmer que le remboursement de <strong>{formatXof(confirmTarget?.amount_xof ?? 0)}</strong>{' '}
            a été exécuté dans la console marchand ?
          </p>
          <Input
            label="Référence fournisseur (optionnel)"
            name="reference"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="Référence de la transaction provider"
          />
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setConfirmTarget(null)}>
              Annuler
            </Button>
            <Button
              loading={confirmMutation.isPending}
              onClick={() =>
                confirmTarget &&
                confirmMutation.mutate({ id: confirmTarget.id, ref: reference.trim() })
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