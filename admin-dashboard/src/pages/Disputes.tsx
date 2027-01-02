/**
 * Dispute management — review open disputes and resolve them with a refund
 * decision (full / partial / none). Resolutions trigger the refund flow and
 * are audit-logged.
 */

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { formatXof, formatDateTime } from '../lib/format';
import { Badge, Button, Input, Modal, PageHeader, Select } from '../components/ui';
import { DisputeStatusBadge } from '../components/StatusBadge';
import { DataBoundary, ErrorState, LoadingState } from '../components/StateViews';
import type { DisputeRow } from '../types/api';

function validateRefundAmount(amount: string, max: number): string | undefined {
  const trimmed = amount.trim();
  if (!trimmed) return 'Montant requis';
  const value = Number(trimmed);
  if (Number.isNaN(value) || !Number.isInteger(value)) return 'Doit être un entier';
  if (value <= 0) return 'Doit être positif';
  if (value > max) return `Ne peut pas dépasser ${formatXof(max)}`;
  return undefined;
}

export function DisputesPage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState('open');
  const [resolveTarget, setResolveTarget] = useState<DisputeRow | null>(null);
  const [resolution, setResolution] = useState('');
  const [resolutionType, setResolutionType] = useState<'full_refund' | 'partial_refund' | 'no_refund'>('full_refund');
  const [refundAmount, setRefundAmount] = useState('');
  const [resolveError, setResolveError] = useState<string | null>(null);

  const { data: disputes, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-disputes', status],
    queryFn: async () =>
      (await api.get<{ disputes: DisputeRow[] }>('/admin/disputes', {
        status: status || undefined,
      })).data.disputes,
  });

  const resolveMutation = useMutation({
    mutationFn: () => {
      const maxAmount = resolveTarget?.booking?.totalAmountXof ?? 0;
      const amountError = validateRefundAmount(refundAmount, maxAmount);
      if (resolutionType === 'partial_refund' && amountError) {
        throw new Error(amountError);
      }
      return api.post(`/admin/disputes/${resolveTarget!.id}/resolve`, {
        resolution,
        resolutionType,
        refundAmountXof:
          resolutionType === 'partial_refund' && refundAmount ? Number(refundAmount) : undefined,
        finalBookingStatus: resolutionType === 'no_refund' ? 'completed' : 'refunded',
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-disputes'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      setResolveTarget(null);
      setResolution('');
      setRefundAmount('');
      setResolveError(null);
    },
    onError: (err) => {
      setResolveError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Erreur inattendue');
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'under_review' | 'closed' }) =>
      api.patch(`/admin/disputes/${id}/status`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-disputes'] }),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : undefined} onRetry={refetch} />;

  return (
    <div>
      <PageHeader title="Litiges" description="Résoudre les litiges entre clients et prestataires" />

      <div className="mb-4 w-52">
        <Select
          name="status"
          options={[
            { value: 'open', label: 'Ouverts' },
            { value: 'under_review', label: 'En examen' },
            { value: 'resolved', label: 'Résolus' },
            { value: 'closed', label: 'Clos' },
            { value: 'rejected', label: 'Rejetés' },
            { value: '', label: 'Tous' },
          ]}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        />
      </div>

      <DataBoundary
        isLoading={false}
        error={null}
        data={disputes}
        isEmpty={!disputes || disputes.length === 0}
        emptyTitle="Aucun litige"
        emptyDescription="Aucun litige ne correspond à ce filtre."
      >
        <div className="space-y-4">
          {(disputes ?? []).map((dispute) => (
            <div key={dispute.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-slate-500">
                      {dispute.booking?.bookingNumber ?? '—'}
                    </span>
                    <DisputeStatusBadge status={dispute.status} />
                    <Badge tone="neutral">ouvert par {dispute.openedByRole === 'customer' ? 'le client' : 'le prestataire'}</Badge>
                  </div>
                  <p className="mt-2 font-medium text-slate-900 dark:text-slate-100">{dispute.reason}</p>
                  {dispute.description && (
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{dispute.description}</p>
                  )}
                  <p className="mt-2 text-xs text-slate-400">
                    Ouvert le {formatDateTime(dispute.createdAt)}
                    {dispute.booking
                      ? ` · Réservation ${formatXof(dispute.booking.totalAmountXof)}`
                      : ''}
                  </p>
                  {dispute.resolution && (
                    <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <strong>Résolution :</strong> {dispute.resolution}
                      {dispute.refundAmountXof ? ` · Remboursement ${formatXof(dispute.refundAmountXof)}` : ''}
                    </p>
                  )}
                </div>

                {['open', 'under_review'].includes(dispute.status) && (
                  <div className="flex shrink-0 gap-2">
                    {dispute.status === 'open' && (
                      <Button
                        variant="secondary"
                        loading={statusMutation.isPending}
                        onClick={() => statusMutation.mutate({ id: dispute.id, status: 'under_review' })}
                      >
                        Prendre en examen
                      </Button>
                    )}
                    <Button onClick={() => setResolveTarget(dispute)}>Résoudre</Button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </DataBoundary>

      <Modal
        open={resolveTarget !== null}
        onClose={() => setResolveTarget(null)}
        title="Résoudre le litige"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Litige sur la réservation{' '}
            <strong>{resolveTarget?.booking?.bookingNumber}</strong> (
            {formatXof(resolveTarget?.booking?.totalAmountXof ?? 0)}).
          </p>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Type de résolution
            </label>
            <Select
              name="resolutionType"
              options={[
                { value: 'full_refund', label: 'Remboursement intégral' },
                { value: 'partial_refund', label: 'Remboursement partiel' },
                { value: 'no_refund', label: 'Aucun remboursement' },
              ]}
              value={resolutionType}
              onChange={(e) => setResolutionType(e.target.value as typeof resolutionType)}
            />
          </div>

          {resolutionType === 'partial_refund' && (
            <Input
              label="Montant du remboursement (FCFA)"
              name="refundAmount"
              type="number"
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
              placeholder={String(resolveTarget?.booking?.totalAmountXof ?? '')}
              error={
                validateRefundAmount(
                  refundAmount,
                  resolveTarget?.booking?.totalAmountXof ?? 0
                )
              }
            />
          )}

          <Input
            label="Résolution (requis)"
            name="resolution"
            value={resolution}
            onChange={(e) => setResolution(e.target.value)}
            placeholder="Expliquez la décision communiquée aux parties"
          />

          {resolveError && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">
              {resolveError}
            </div>
          )}

          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setResolveTarget(null)}>
              Annuler
            </Button>
            <Button
              loading={resolveMutation.isPending}
              disabled={resolution.trim().length < 3 || resolveMutation.isPending}
              onClick={() => resolveMutation.mutate()}
            >
              Résoudre
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}