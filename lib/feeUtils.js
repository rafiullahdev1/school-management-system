/**
 * lib/feeUtils.js
 *
 * Pure fee calculation utilities — no database dependencies.
 * Extracted from the service layer so they can be unit-tested in isolation.
 *
 * All functions are synchronous and side-effect free.
 */

// ─── Invoice totals ───────────────────────────────────────────────────────────

/**
 * Calculate the total amount for an invoice from a fee plan's components.
 *
 * When `selectedIds` is null (the default), ALL components in the plan are
 * included. When an array of component IDs is supplied, only those components
 * are included (useful for optional / à-la-carte fee structures).
 *
 * @param {Array<{ _id?: string|object, name: string, amount: number, mandatory?: boolean }>} components
 * @param {string[]|null} [selectedIds]  Component _id strings to include; null = all.
 * @returns {number}  Total amount (same unit as component.amount).
 *
 * @example
 *   calcInvoiceTotal([{ amount: 500 }, { amount: 200 }])        // → 700
 *   calcInvoiceTotal([{ amount: 500 }, { amount: 200 }], [])    // → 0
 */
export function calcInvoiceTotal(components = [], selectedIds = null) {
  if (!Array.isArray(components)) return 0;

  const eligible =
    selectedIds === null
      ? components
      : components.filter((c) => selectedIds.includes(String(c._id ?? c.name)));

  return eligible.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
}

/**
 * Apply a partial or full payment to a due amount.
 * Clamps to 0 so overpayments never produce negative dueAmounts.
 *
 * @param {number} dueAmount      Current outstanding amount.
 * @param {number} paymentAmount  Amount being paid (must be > 0).
 * @returns {number}  New due amount after the payment.
 *
 * @example
 *   applyPayment(1000, 400)   // → 600
 *   applyPayment(1000, 1500)  // → 0  (overpayment clamped)
 */
export function applyPayment(dueAmount, paymentAmount) {
  if (paymentAmount < 0) throw new RangeError('paymentAmount must be ≥ 0');
  return Math.max(0, (Number(dueAmount) || 0) - (Number(paymentAmount) || 0));
}

/**
 * Determine whether an invoice due-date has passed.
 *
 * @param {Date|string|number} dueDate  The invoice due date.
 * @param {Date} [now]                  Override "now" (useful in tests).
 * @returns {boolean}
 *
 * @example
 *   isOverdue('2024-01-01')  // → true (assuming today is later)
 */
export function isOverdue(dueDate, now = new Date()) {
  const due = new Date(dueDate);
  if (isNaN(due.getTime())) return false;
  return due < now;
}

/**
 * Round a monetary value to 2 decimal places using "round half up".
 * Avoids floating-point drift in fee computations.
 *
 * @param {number} n
 * @returns {number}
 *
 * @example
 *   roundMoney(10.005)  // → 10.01
 *   roundMoney(10.004)  // → 10.00
 */
export function roundMoney(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Calculate the remaining discount amount given a gross amount and a
 * percentage discount (0–100).
 *
 * @param {number} grossAmount
 * @param {number} discountPct  Discount percentage, e.g. 10 for 10 %
 * @returns {{ discountAmount: number, netAmount: number }}
 *
 * @example
 *   applyDiscount(1000, 10)  // → { discountAmount: 100, netAmount: 900 }
 */
export function applyDiscount(grossAmount, discountPct) {
  if (discountPct < 0 || discountPct > 100) {
    throw new RangeError('discountPct must be between 0 and 100');
  }
  const discountAmount = roundMoney(grossAmount * (discountPct / 100));
  return { discountAmount, netAmount: roundMoney(grossAmount - discountAmount) };
}
