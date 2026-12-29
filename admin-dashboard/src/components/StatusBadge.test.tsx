import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  BookingStatusBadge,
  VerificationStatusBadge,
  PaymentStatusBadge,
  PayoutStatusBadge,
} from './StatusBadge';

describe('BookingStatusBadge', () => {
  it('renders the French label for a known status', () => {
    render(<BookingStatusBadge status="confirmed" />);
    expect(screen.getByText('Confirmée')).toBeInTheDocument();
  });

  it('renders unknown statuses verbatim instead of crashing', () => {
    render(<BookingStatusBadge status="mystery" />);
    expect(screen.getByText('mystery')).toBeInTheDocument();
  });

  it('covers the full lifecycle', () => {
    const { rerender } = render(<BookingStatusBadge status="pending" />);
    expect(screen.getByText('En attente')).toBeInTheDocument();
    rerender(<BookingStatusBadge status="completed" />);
    expect(screen.getByText('Terminée')).toBeInTheDocument();
    rerender(<BookingStatusBadge status="disputed" />);
    expect(screen.getByText('Litige')).toBeInTheDocument();
  });
});

describe('VerificationStatusBadge', () => {
  it('maps pending_verification to "En examen"', () => {
    render(<VerificationStatusBadge status="pending_verification" />);
    expect(screen.getByText('En examen')).toBeInTheDocument();
  });

  it('maps verified to "Vérifié"', () => {
    render(<VerificationStatusBadge status="verified" />);
    expect(screen.getByText('Vérifié')).toBeInTheDocument();
  });
});

describe('PaymentStatusBadge', () => {
  it('maps succeeded to "Réussi"', () => {
    render(<PaymentStatusBadge status="succeeded" />);
    expect(screen.getByText('Réussi')).toBeInTheDocument();
  });
});

describe('PayoutStatusBadge', () => {
  it('maps paid to "Payé"', () => {
    render(<PayoutStatusBadge status="paid" />);
    expect(screen.getByText('Payé')).toBeInTheDocument();
  });

  it('maps pending to "En attente"', () => {
    render(<PayoutStatusBadge status="pending" />);
    expect(screen.getByText('En attente')).toBeInTheDocument();
  });
});