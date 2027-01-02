/**
 * Provider verification review — inspect submitted documents, review each,
 * and make the overall verification decision (approve / reject / suspend).
 * Every decision is recorded server-side with history + audit log.
 */

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { formatDate, formatDateTime } from '../lib/format';
import { Badge, Button, Card, CardHeader, Input, Modal, PageHeader } from '../components/ui';
import { DataBoundary, ErrorState, LoadingState } from '../components/StateViews';
import { VerificationStatusBadge } from '../components/StatusBadge';
import type { ProviderVerificationDetail, VerificationDocument } from '../types/api';

const DOC_TYPE_LABELS: Record<string, string> = {
  national_id: "Carte nationale d'identité",
  passport: 'Passeport',
  business_permit: 'Permis / registre entreprise',
  certificate: 'Certificat',
  other: 'Autre',
};

export function ProviderVerificationPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-provider-verification', id],
    queryFn: async () =>
      (await api.get<ProviderVerificationDetail>(`/admin/providers/${id}/verification`)).data,
    enabled: Boolean(id),
  });

  const [decisionModal, setDecisionModal] = useState<null | 'approve' | 'reject' | 'suspend'>(null);
  const [reason, setReason] = useState('');
  const [docModal, setDocModal] = useState<null | { doc: VerificationDocument; decision: 'approved' | 'rejected' }>(null);
  const [docNote, setDocNote] = useState('');

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-provider-verification', id] });
    queryClient.invalidateQueries({ queryKey: ['admin-providers'] });
    queryClient.invalidateQueries({ queryKey: ['overview'] });
  };

  const openDocModal = (next: { doc: VerificationDocument; decision: 'approved' | 'rejected' }) => {
    setDocNote('');
    setDocModal(next);
  };

  const docDecisionMutation = useMutation({
    mutationFn: ({ docId, decision, note }: { docId: string; decision: 'approved' | 'rejected'; note?: string }) =>
      api.post(`/admin/providers/${id}/verification/documents/${docId}`, { decision, note }),
    onSuccess: () => {
      invalidate();
      setDocModal(null);
      setDocNote('');
    },
  });

  const decisionMutation = useMutation({
    mutationFn: ({ decision, reason }: { decision: 'approve' | 'reject' | 'suspend'; reason?: string }) =>
      api.post(`/admin/providers/${id}/verification`, { decision, reason: reason || undefined }),
    onSuccess: () => {
      invalidate();
      setDecisionModal(null);
      setReason('');
    },
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : undefined} onRetry={refetch} />;
  if (!data) return null;

  const { provider, documents, history } = data;
  const status = provider.verification_status;
  const pendingDocs = documents.filter((d) => d.status === 'pending');

  return (
    <div>
      <button
        onClick={() => navigate('/providers')}
        className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 transition hover:text-slate-700 dark:hover:text-slate-300"
      >
        ← Retour aux prestataires
      </button>

      <PageHeader
        title={provider.business_name}
        description={provider.city ?? undefined}
        action={<VerificationStatusBadge status={status} />}
      />

      {provider.rejection_reason && (
        <div className="mb-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">
          <strong>Dernier motif de refus :</strong> {provider.rejection_reason}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Documents */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader
              title={`Documents (${documents.length})`}
              action={
                pendingDocs.length > 0 ? (
                  <Badge tone="warning">{pendingDocs.length} en attente</Badge>
                ) : undefined
              }
            />
            <DataBoundary
              isLoading={false}
              error={null}
              data={documents}
              isEmpty={documents.length === 0}
              emptyTitle="Aucun document soumis"
              emptyDescription="Le prestataire n'a pas encore téléversé de document de vérification."
            >
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {documents.map((doc) => (
                  <li key={doc.id} className="flex items-center justify-between gap-4 px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800">
                        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                      </div>
                      <div>
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {DOC_TYPE_LABELS[doc.document_type] ?? doc.document_type}
                        </p>
                        <p className="text-xs text-slate-500">
                          {doc.file_name} · {formatDate(doc.created_at)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        tone={
                          doc.status === 'approved'
                            ? 'success'
                            : doc.status === 'rejected'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {doc.status === 'approved'
                          ? 'Approuvé'
                          : doc.status === 'rejected'
                            ? 'Refusé'
                            : 'En attente'}
                      </Badge>
                      {doc.status === 'pending' && (
                        <>
                          <Button
                            variant="secondary"
                            onClick={() => openDocModal({ doc, decision: 'approved' })}
                          >
                            Approuver
                          </Button>
                          <Button
                            variant="danger"
                            onClick={() => openDocModal({ doc, decision: 'rejected' })}
                          >
                            Refuser
                          </Button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </DataBoundary>
          </Card>

          {/* History */}
          {history.length > 0 && (
            <Card className="mt-6">
              <CardHeader title="Historique de vérification" />
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((entry) => (
                  <li key={entry.id} className="px-5 py-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-sm">
                        {entry.from_status && (
                          <>
                            <VerificationStatusBadge status={entry.from_status} />
                            <span className="text-slate-400">→</span>
                          </>
                        )}
                        <VerificationStatusBadge status={entry.to_status} />
                      </div>
                      <span className="text-xs text-slate-400">{formatDateTime(entry.created_at)}</span>
                    </div>
                    {entry.reason && (
                      <p className="mt-1 text-sm text-slate-500">Motif : {entry.reason}</p>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        {/* Decision panel */}
        <div>
          <Card>
            <CardHeader title="Décision" />
            <div className="space-y-3 p-5">
              {status === 'pending_verification' ? (
                <>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Examinez les documents soumis, puis prenez une décision. La vérification
                    n'est jamais automatique.
                  </p>
                  <Button className="w-full" onClick={() => setDecisionModal('approve')}>
                    Approuver la vérification
                  </Button>
                  <Button
                    variant="danger"
                    className="w-full"
                    onClick={() => setDecisionModal('reject')}
                  >
                    Refuser le dossier
                  </Button>
                </>
              ) : status === 'verified' ? (
                <>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Ce prestataire est vérifié.
                  </p>
                  <Button variant="danger" className="w-full" onClick={() => setDecisionModal('suspend')}>
                    Suspendre le compte
                  </Button>
                </>
              ) : (
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Aucune action de vérification disponible pour le statut « {status} ».
                </p>
              )}
            </div>
          </Card>

          <Card className="mt-6">
            <CardHeader title="Détails" />
            <div className="space-y-3 p-5 text-sm">
              <DetailRow label="Ville" value={provider.city ?? '—'} />
              <DetailRow label="Inscrit le" value={formatDate(provider.created_at)} />
              <DetailRow
                label="Soumis le"
                value={provider.verification_submitted_at ? formatDate(provider.verification_submitted_at) : '—'}
              />
              <DetailRow label="Note moyenne" value={provider.average_rating.toFixed(1)} />
              <DetailRow label="Avis" value={String(provider.total_reviews)} />
            </div>
          </Card>
        </div>
      </div>

      {/* Document decision modal */}
      <Modal
        open={docModal !== null}
        onClose={() => setDocModal(null)}
        title={docModal?.decision === 'approved' ? 'Approuver le document' : 'Refuser le document'}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {docModal?.decision === 'approved'
              ? 'Approuver ce document de vérification ?'
              : 'Refuser ce document ? Expliquez le motif pour aider le prestataire.'}
          </p>
          {docModal?.decision === 'rejected' && (
            <Input
              label="Motif (recommandé)"
              name="docNote"
              value={docNote}
              onChange={(e) => setDocNote(e.target.value)}
              placeholder="Ex : document illisible ou expiré"
            />
          )}
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setDocModal(null)}>
              Annuler
            </Button>
            <Button
              variant={docModal?.decision === 'approved' ? 'primary' : 'danger'}
              loading={docDecisionMutation.isPending}
              onClick={() =>
                docModal &&
                docDecisionMutation.mutate({
                  docId: docModal.doc.id,
                  decision: docModal.decision,
                  note: docNote || undefined,
                })
              }
            >
              Confirmer
            </Button>
          </div>
        </div>
      </Modal>

      {/* Overall decision modal */}
      <Modal
        open={decisionModal !== null}
        onClose={() => setDecisionModal(null)}
        title={
          decisionModal === 'approve'
            ? 'Approuver la vérification'
            : decisionModal === 'reject'
              ? 'Refuser le dossier'
              : 'Suspendre le prestataire'
        }
      >
        <div className="space-y-4">
          {decisionModal === 'approve' && (
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Marquer ce prestataire comme <strong>vérifié</strong> ? Il pourra publier et
              vendre ses services.
            </p>
          )}
          {decisionModal === 'reject' && (
            <>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Refuser ce dossier. Le prestataire pourra le corriger et le soumettre à
                nouveau.
              </p>
              <Input
                label="Motif du refus (requis)"
                name="reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Expliquez ce qui doit être corrigé"
              />
            </>
          )}
          {decisionModal === 'suspend' && (
            <>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Suspendre ce prestataire ? Ses services seront masqués.
              </p>
              <Input
                label="Motif (requis)"
                name="reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Motif de la suspension"
              />
            </>
          )}
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setDecisionModal(null)}>
              Annuler
            </Button>
            <Button
              variant={decisionModal === 'approve' ? 'primary' : 'danger'}
              loading={decisionMutation.isPending}
              disabled={
                (decisionModal === 'reject' || decisionModal === 'suspend') &&
                reason.trim().length < 3
              }
              onClick={() =>
                decisionModal &&
                decisionMutation.mutate({ decision: decisionModal, reason: reason.trim() })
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

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-slate-500">{label}</span>
      <span className="font-medium text-slate-900 dark:text-slate-100">{value}</span>
    </div>
  );
}