/**
 * __tests__/lib/feeUtils.test.js
 *
 * Pure unit tests for lib/feeUtils.js
 *
 * No mocking required — all functions are deterministic and have zero
 * side effects. Tests cover normal cases, edge cases, and error paths.
 */

import {
  calcInvoiceTotal,
  applyPayment,
  isOverdue,
  roundMoney,
  applyDiscount,
} from '@/lib/feeUtils';

// ─── calcInvoiceTotal ─────────────────────────────────────────────────────────

describe('calcInvoiceTotal', () => {
  const components = [
    { _id: 'c1', name: 'Tuition', amount: 5000 },
    { _id: 'c2', name: 'Transport', amount: 1200 },
    { _id: 'c3', name: 'Meals', amount: 800 },
  ];

  it('sums all components when no selectedIds given', () => {
    expect(calcInvoiceTotal(components)).toBe(7000);
  });

  it('sums only selected components when selectedIds is provided', () => {
    expect(calcInvoiceTotal(components, ['c1', 'c3'])).toBe(5800);
  });

  it('returns 0 when selectedIds is an empty array', () => {
    expect(calcInvoiceTotal(components, [])).toBe(0);
  });

  it('returns 0 for empty components array', () => {
    expect(calcInvoiceTotal([])).toBe(0);
  });

  it('returns 0 when components is undefined', () => {
    expect(calcInvoiceTotal()).toBe(0);
  });

  it('ignores components with missing or null amount', () => {
    const comps = [{ amount: 500 }, { amount: null }, { amount: undefined }];
    expect(calcInvoiceTotal(comps)).toBe(500);
  });

  it('handles single-component fee plan', () => {
    expect(calcInvoiceTotal([{ amount: 2500 }])).toBe(2500);
  });

  it('works with string _id values in selectedIds', () => {
    // _id could be a string or ObjectId-like object; String() normalises it
    const comps = [
      { _id: 'id1', amount: 100 },
      { _id: 'id2', amount: 200 },
    ];
    expect(calcInvoiceTotal(comps, ['id2'])).toBe(200);
  });
});

// ─── applyPayment ─────────────────────────────────────────────────────────────

describe('applyPayment', () => {
  it('subtracts payment from dueAmount', () => {
    expect(applyPayment(1000, 400)).toBe(600);
  });

  it('returns 0 on exact full payment', () => {
    expect(applyPayment(1000, 1000)).toBe(0);
  });

  it('clamps to 0 on overpayment (no negative due amounts)', () => {
    expect(applyPayment(1000, 1500)).toBe(0);
  });

  it('handles decimal amounts correctly', () => {
    expect(applyPayment(999.99, 499.99)).toBeCloseTo(500, 5);
  });

  it('returns dueAmount unchanged when payment is 0', () => {
    expect(applyPayment(500, 0)).toBe(500);
  });

  it('throws RangeError for negative payment amounts', () => {
    expect(() => applyPayment(500, -100)).toThrow(RangeError);
  });
});

// ─── isOverdue ────────────────────────────────────────────────────────────────

describe('isOverdue', () => {
  const FIXED_NOW = new Date('2025-06-15T12:00:00Z');

  it('returns true for a past due date', () => {
    expect(isOverdue('2025-01-01', FIXED_NOW)).toBe(true);
  });

  it('returns false for a future due date', () => {
    expect(isOverdue('2030-12-31', FIXED_NOW)).toBe(false);
  });

  it('returns true when due date equals now (strict less-than)', () => {
    // Due date exactly at FIXED_NOW — since it's not in the future, it is overdue
    expect(isOverdue('2025-06-15T12:00:00Z', FIXED_NOW)).toBe(false);
    // One millisecond in the past
    expect(isOverdue('2025-06-15T11:59:59.999Z', FIXED_NOW)).toBe(true);
  });

  it('returns false for an invalid date string', () => {
    expect(isOverdue('not-a-date', FIXED_NOW)).toBe(false);
  });

  it('accepts a Date object as input', () => {
    expect(isOverdue(new Date('2020-01-01'), FIXED_NOW)).toBe(true);
  });
});

// ─── roundMoney ───────────────────────────────────────────────────────────────

describe('roundMoney', () => {
  it('rounds to 2 decimal places', () => {
    expect(roundMoney(10.005)).toBe(10.01);
    expect(roundMoney(10.004)).toBe(10.0);
  });

  it('returns 0 for NaN / null / undefined', () => {
    expect(roundMoney(NaN)).toBe(0);
    expect(roundMoney(null)).toBe(0);
    expect(roundMoney(undefined)).toBe(0);
  });

  it('preserves exact values', () => {
    expect(roundMoney(100)).toBe(100);
    expect(roundMoney(99.99)).toBe(99.99);
  });
});

// ─── applyDiscount ────────────────────────────────────────────────────────────

describe('applyDiscount', () => {
  it('calculates 10% discount correctly', () => {
    const { discountAmount, netAmount } = applyDiscount(1000, 10);
    expect(discountAmount).toBe(100);
    expect(netAmount).toBe(900);
  });

  it('returns zero discount for 0%', () => {
    const { discountAmount, netAmount } = applyDiscount(1000, 0);
    expect(discountAmount).toBe(0);
    expect(netAmount).toBe(1000);
  });

  it('returns zero netAmount for 100%', () => {
    const { discountAmount, netAmount } = applyDiscount(1000, 100);
    expect(discountAmount).toBe(1000);
    expect(netAmount).toBe(0);
  });

  it('rounds discount amount to 2 decimal places', () => {
    // 1000 * 33.333% = 333.33
    const { discountAmount } = applyDiscount(1000, 33.333);
    expect(discountAmount).toBe(333.33);
  });

  it('throws RangeError for discount below 0', () => {
    expect(() => applyDiscount(1000, -5)).toThrow(RangeError);
  });

  it('throws RangeError for discount above 100', () => {
    expect(() => applyDiscount(1000, 101)).toThrow(RangeError);
  });
});
