/**
 * Platform configuration.
 *
 * The global commission is the most sensitive setting on the platform:
 *  - expressed in basis points (10000 = 100 %)
 *  - changing it NEVER modifies historical transactions (each payment stores
 *    its own snapshot)
 *  - every change is audit-logged with before/after values
 *
 * While the commission is unset, the backend refuses to process payments.
 */

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { bpsToPercent } from '../lib/format';
import { Badge, Button, Card, CardHeader, Input, PageHeader } from '../components/ui';
import { DataBoundary, ErrorState, LoadingState } from '../components/StateViews';
import type { ConfigEntry } from '../types/api';

export function SettingsPage() {
  const queryClient = useQueryClient();
  const [commissionInput, setCommissionInput] = useState<string>('');
  const [commissionError, setCommissionError] = useState<string | null>(null);
  const [commissionSuccess, setCommissionSuccess] = useState<string | null>(null);

  const { data: config, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-config'],
    queryFn: async () => (await api.get<{ config: ConfigEntry[] }>('/admin/config')).data.config,
  });

  const commissionEntry = config?.find((c) => c.key === 'global_commission_bps');
  const currentBps =
    typeof commissionEntry?.value === 'number' ? (commissionEntry.value as number) : null;

  const commissionMutation = useMutation({
    mutationFn: (bps: number) => api.put('/admin/config/commission', { commissionBps: bps }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['admin-config'] });
      queryClient.invalidateQueries({ queryKey: ['admin-audit-logs'] });
      const data = result.data as { previousBps: number | null; newBps: number };
      setCommissionSuccess(
        `Commission mise à jour : ${data.previousBps === null ? 'non configurée' : bpsToPercent(data.previousBps)} → ${bpsToPercent(data.newBps)}. Les transactions historiques sont inchangées.`,
      );
      setCommissionError(null);
      setCommissionInput('');
    },
    onError: (err: Error) => {
      setCommissionError(err.message);
      setCommissionSuccess(null);
    },
  });

  const handleCommissionSubmit = () => {
    setCommissionError(null);
    setCommissionSuccess(null);
    const percent = Number(commissionInput.replace(',', '.'));
    if (Number.isNaN(percent) || percent < 0 || percent > 100) {
      setCommissionError('Entrez un pourcentage entre 0 et 100.');
      return;
    }
    const bps = Math.round(percent * 100);
    commissionMutation.mutate(bps);
  };

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : undefined} onRetry={refetch} />;

  const paymentsEnabled = config?.find((c) => c.key === 'payments_enabled')?.value === true;

  return (
    <div>
      <PageHeader
        title="Configuration de la plateforme"
        description="Paramètres globaux — les modifications sont journalisées"
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Commission */}
        <Card>
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                Commission globale
                {currentBps === null ? (
                  <Badge tone="danger">Non configurée</Badge>
                ) : (
                  <Badge tone="success">{bpsToPercent(currentBps)}</Badge>
                )}
              </span>
            }
          />
          <div className="space-y-4 p-5">
            {currentBps === null && (
              <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">
                <strong>Les paiements sont bloqués.</strong> Configurez la commission globale
                avant d'activer le traitement des transactions. Un seul taux s'applique à tous
                les prestataires et toutes les catégories.
              </div>
            )}

            <p className="text-sm text-slate-600 dark:text-slate-300">
              Taux unique appliqué à chaque transaction. Exemple : sur 50 000 FCFA à 10 %, la
              commission Natch est de 5 000 FCFA et les proceeds prestataire de 45 000 FCFA.
              Changer ce taux n'affecte jamais les transactions passées (instantané conservé).
            </p>

            <div className="flex items-end gap-3">
              <div className="flex-1">
                <Input
                  label="Nouveau taux (%)"
                  name="commission"
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={commissionInput}
                  onChange={(e) => setCommissionInput(e.target.value)}
                  placeholder={currentBps === null ? 'ex : 10' : bpsToPercent(currentBps).replace(' %', '')}
                />
              </div>
              <Button
                loading={commissionMutation.isPending}
                disabled={commissionInput.trim() === ''}
                onClick={handleCommissionSubmit}
              >
                Mettre à jour
              </Button>
            </div>

            {commissionError && (
              <p className="text-sm text-red-600 dark:text-red-400">{commissionError}</p>
            )}
            {commissionSuccess && (
              <p className="text-sm text-emerald-600 dark:text-emerald-400">{commissionSuccess}</p>
            )}
          </div>
        </Card>

        {/* Payments switch */}
        <Card>
          <CardHeader title="Traitement des paiements" />
          <div className="space-y-4 p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-slate-900 dark:text-slate-100">Paiements</p>
                <p className="text-sm text-slate-500">
                  {paymentsEnabled
                    ? 'Le traitement des paiements est activé.'
                    : 'Les paiements sont désactivés (exigence merchant non remplie).'}
                </p>
              </div>
              <Badge tone={paymentsEnabled ? 'success' : 'warning'}>
                {paymentsEnabled ? 'Activé' : 'Désactivé'}
              </Badge>
            </div>
            <div className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              L'activation des paiements exige au préalable : la configuration de la commission,
              la validation merchant du fournisseur de paiement et le respect des exigences KYC.
            </div>
          </div>
        </Card>

        {/* All config */}
        <Card className="lg:col-span-2">
          <CardHeader title="Tous les paramètres" />
          <DataBoundary isLoading={false} error={null} data={config} isEmpty={!config || config.length === 0} emptyTitle="Aucun paramètre">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/40">
                    <th className="px-5 py-3">Clé</th>
                    <th className="px-5 py-3">Valeur</th>
                    <th className="px-5 py-3">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(config ?? []).map((entry) => (
                    <tr key={entry.key}>
                      <td className="px-5 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                        {entry.key}
                      </td>
                      <td className="px-5 py-3">
                        <code className="rounded bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800">
                          {String(entry.value)}
                        </code>
                      </td>
                      <td className="px-5 py-3 text-slate-500">{entry.description ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
</table>
            </div>
          </DataBoundary>
        </Card>
      </div>
    </div>
  );
}