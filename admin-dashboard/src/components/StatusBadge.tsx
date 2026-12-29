/**
 * Status badges with consistent color semantics across the dashboard.
 */

import { Badge } from './ui';

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand';

const BOOKING_STATUS: Record<string, { tone: Tone; label: string }> = {
  pending: { tone: 'warning', label: 'En attente' },
  accepted: { tone: 'info', label: 'Acceptée' },
  rejected: { tone: 'danger', label: 'Refusée' },
  confirmed: { tone: 'brand', label: 'Confirmée' },
  in_progress: { tone: 'brand', label: 'En cours' },
  completed: { tone: 'success', label: 'Terminée' },
  cancelled: { tone: 'neutral', label: 'Annulée' },
  refunded: { tone: 'neutral', label: 'Remboursée' },
  disputed: { tone: 'danger', label: 'Litige' },
};

const VERIFICATION_STATUS: Record<string, { tone: Tone; label: string }> = {
  unverified: { tone: 'neutral', label: 'Non vérifié' },
  pending_verification: { tone: 'warning', label: 'En examen' },
  verified: { tone: 'success', label: 'Vérifié' },
  suspended: { tone: 'danger', label: 'Suspendu' },
};

const PAYMENT_STATUS: Record<string, { tone: Tone; label: string }> = {
  created: { tone: 'neutral', label: 'Créé' },
  pending: { tone: 'warning', label: 'En attente' },
  succeeded: { tone: 'success', label: 'Réussi' },
  failed: { tone: 'danger', label: 'Échoué' },
  cancelled: { tone: 'neutral', label: 'Annulé' },
  refunded: { tone: 'info', label: 'Remboursé' },
  partially_refunded: { tone: 'info', label: 'Part. remboursé' },
};

const PAYOUT_STATUS: Record<string, { tone: Tone; label: string }> = {
  pending: { tone: 'warning', label: 'En attente' },
  processing: { tone: 'info', label: 'En traitement' },
  paid: { tone: 'success', label: 'Payé' },
  failed: { tone: 'danger', label: 'Échoué' },
  cancelled: { tone: 'neutral', label: 'Annulé' },
};

const MODERATION_STATUS: Record<string, { tone: Tone; label: string }> = {
  draft: { tone: 'neutral', label: 'Brouillon' },
  pending_review: { tone: 'warning', label: 'En revue' },
  approved: { tone: 'success', label: 'Approuvé' },
  rejected: { tone: 'danger', label: 'Refusé' },
  suspended: { tone: 'danger', label: 'Suspendu' },
};

const DISPUTE_STATUS: Record<string, { tone: Tone; label: string }> = {
  open: { tone: 'warning', label: 'Ouvert' },
  under_review: { tone: 'info', label: 'En examen' },
  resolved: { tone: 'success', label: 'Résolu' },
  rejected: { tone: 'danger', label: 'Rejeté' },
  closed: { tone: 'neutral', label: 'Fermé' },
};

function render(map: Record<string, { tone: Tone; label: string }>, status: string) {
  const entry = map[status];
  if (!entry) {
    return <Badge tone="neutral">{status}</Badge>;
  }
  return <Badge tone={entry.tone}>{entry.label}</Badge>;
}

export function BookingStatusBadge({ status }: { status: string }) {
  return render(BOOKING_STATUS, status);
}

export function VerificationStatusBadge({ status }: { status: string }) {
  return render(VERIFICATION_STATUS, status);
}

export function PaymentStatusBadge({ status }: { status: string }) {
  return render(PAYMENT_STATUS, status);
}

export function PayoutStatusBadge({ status }: { status: string }) {
  return render(PAYOUT_STATUS, status);
}

export function ModerationStatusBadge({ status }: { status: string }) {
  return render(MODERATION_STATUS, status);
}

export function DisputeStatusBadge({ status }: { status: string }) {
  return render(DISPUTE_STATUS, status);
}