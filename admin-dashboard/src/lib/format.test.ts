import { describe, it, expect } from 'vitest';
import {
  formatXof,
  formatXofCompact,
  formatNumber,
  bpsToPercent,
  formatDate,
} from './format';

/**
 * Normalize every Unicode space-like character (regular space, no-break space
 * U+00A0, narrow no-break space U+202F, thin space U+2009) to a plain space so
 * assertions are stable across ICU versions, which differ in the fr-FR
 * grouping separator.
 */
function normalize(value: string): string {
  return value.replace(/[\u00A0\u202F\u2009]/g, ' ');
}

describe('formatXof', () => {
  it('formats integer XOF with grouping and FCFA suffix', () => {
    expect(normalize(formatXof(50000))).toBe('50 000 FCFA');
    expect(normalize(formatXof(1500))).toBe('1 500 FCFA');
    expect(formatXof(0)).toBe('0 FCFA');
  });

  it('rounds to whole FCFA (no sub-unit)', () => {
    expect(normalize(formatXof(1234.6))).toBe('1 235 FCFA');
  });

  it('handles null/undefined/NaN gracefully', () => {
    expect(formatXof(null)).toBe('—');
    expect(formatXof(undefined)).toBe('—');
    expect(formatXof(NaN)).toBe('—');
  });

  it('formats large amounts', () => {
    expect(normalize(formatXof(1_000_000))).toBe('1 000 000 FCFA');
  });
});

describe('formatXofCompact', () => {
  it('compacts thousands', () => {
    expect(formatXofCompact(1500)).toBe('1.5 K FCFA');
  });
  it('compacts millions', () => {
    expect(formatXofCompact(2_500_000)).toBe('2.5 M FCFA');
  });
  it('compacts billions', () => {
    expect(formatXofCompact(1_500_000_000)).toBe('1.5 Md FCFA');
  });
  it('leaves small amounts as full format', () => {
    expect(formatXofCompact(500)).toBe('500 FCFA');
  });
});

describe('formatNumber', () => {
  it('formats with grouping', () => {
    expect(normalize(formatNumber(12345))).toBe('12 345');
  });
  it('handles null', () => {
    expect(formatNumber(null)).toBe('—');
  });
});

describe('bpsToPercent', () => {
  it('converts basis points to percent', () => {
    expect(bpsToPercent(1000)).toBe('10 %');
    expect(bpsToPercent(1250)).toBe('12,5 %');
    expect(bpsToPercent(0)).toBe('0 %');
    expect(bpsToPercent(10000)).toBe('100 %');
  });

  it('reports unset commission distinctly', () => {
    expect(bpsToPercent(null)).toBe('Non configurée');
    expect(bpsToPercent(undefined)).toBe('Non configurée');
  });
});

describe('formatDate', () => {
  it('formats ISO dates', () => {
    expect(formatDate('2026-01-15T10:30:00Z')).toMatch(/2026/);
  });
  it('handles null and invalid', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate('not-a-date')).toBe('—');
  });
});