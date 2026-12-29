/**
 * Formatting helpers. All money is integer XOF (no sub-unit) — formatted with
 * French (Senegal) grouping and the FCFA suffix. Never use floating point for
 * arithmetic on these values; formatting only.
 */

const XOF_FORMATTER = new Intl.NumberFormat('fr-FR', {
  maximumFractionDigits: 0,
});

export function formatXof(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '—';
  }
  return `${XOF_FORMATTER.format(Math.round(amount))} FCFA`;
}

export function formatXofCompact(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '—';
  }
  const abs = Math.abs(amount);
  if (abs >= 1_000_000_000) {
    return `${(amount / 1_000_000_000).toFixed(1)} Md FCFA`;
  }
  if (abs >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(1)} M FCFA`;
  }
  if (abs >= 1_000) {
    return `${(amount / 1_000).toFixed(1)} K FCFA`;
  }
  return formatXof(amount);
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return XOF_FORMATTER.format(value);
}

const DATE_FORMATTER = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const DATETIME_FORMATTER = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return DATE_FORMATTER.format(date);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return DATETIME_FORMATTER.format(date);
}

export function formatRelative(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';

  const diffMs = date.getTime() - Date.now();
  const absDiff = Math.abs(diffMs);
  const rtf = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });

  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (absDiff < hour) return rtf.format(Math.round(diffMs / minute), 'minute');
  if (absDiff < day) return rtf.format(Math.round(diffMs / hour), 'hour');
  if (absDiff < 30 * day) return rtf.format(Math.round(diffMs / day), 'day');
  return formatDate(iso);
}

/** Convert basis points to a percentage string, e.g. 1250 → "12,5 %". */
export function bpsToPercent(bps: number | null | undefined): string {
  if (bps === null || bps === undefined) return 'Non configurée';
  const percent = bps / 100;
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(percent)} %`;
}