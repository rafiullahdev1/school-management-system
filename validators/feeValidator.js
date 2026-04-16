/**
 * validators/feeValidator.js
 *
 * Schemas for:
 *   createFeePlanSchema    — POST /api/fee-plans
 *   updateFeePlanSchema    — PATCH /api/fee-plans/:id
 *   createInvoiceSchema    — POST /api/invoices
 *   updateInvoiceSchema    — PATCH /api/invoices/:id
 *   generateInvoicesSchema — POST /api/invoices/generate
 *   createPaymentSchema    — POST /api/invoices/:id/pay
 */
import { z } from 'zod';

// ─── Shared primitives ────────────────────────────────────────────────────────

const objectId = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid 24-character ID');
const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');
const month = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}$/, 'Month must be YYYY-MM');

// ─── FeePlan ──────────────────────────────────────────────────────────────────

const feeItemSchema = z.object({
  feeType: z.string().trim().min(1, 'Fee type is required').max(80),
  description: z.string().trim().max(200).optional(),
  amount: z.number().min(0, 'Amount cannot be negative'),
});

export const createFeePlanSchema = z.object({
  academicYearId: objectId,
  classId: objectId,
  name: z.string().trim().min(1, 'Plan name is required').max(150),
  items: z.array(feeItemSchema).min(1, 'At least one fee item is required').max(50),
  isActive: z.boolean().default(true),
});

export const updateFeePlanSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  items: z.array(feeItemSchema).min(1).max(50).optional(),
  isActive: z.boolean().optional(),
});

// ─── Invoice ──────────────────────────────────────────────────────────────────

const lineItemSchema = z.object({
  feeType: z.string().trim().min(1).max(80),
  description: z.string().trim().max(200).optional(),
  amount: z.number().min(0),
});

const discountSchema = z.object({
  label: z.string().trim().min(1).max(100),
  amount: z.number().min(0),
});

export const createInvoiceSchema = z
  .object({
    studentId: objectId,
    academicYearId: objectId,
    classId: objectId,
    sectionId: objectId,
    month: month.optional(),
    termId: objectId.optional(),
    dueDate: isoDate,
    items: z.array(lineItemSchema).min(1, 'At least one item is required').max(50),
    discounts: z.array(discountSchema).max(20).default([]),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((d) => d.month || d.termId, {
    message: 'Either month or termId is required',
    path: ['month'],
  });

export const updateInvoiceSchema = z.object({
  dueDate: isoDate.optional(),
  items: z.array(lineItemSchema).min(1).max(50).optional(),
  discounts: z.array(discountSchema).max(20).optional(),
  notes: z.string().trim().max(500).optional(),
});

// ─── Auto-generate invoices ───────────────────────────────────────────────────

export const generateInvoicesSchema = z
  .object({
    feePlanId: objectId,
    month: month.optional(),
    termId: objectId.optional(),
    dueDate: isoDate,
    /** Limit generation to one section; omit for all sections in the class */
    sectionId: objectId.optional(),
  })
  .refine((d) => d.month || d.termId, {
    message: 'Either month or termId is required',
    path: ['month'],
  });

// ─── Payment ──────────────────────────────────────────────────────────────────

export const createPaymentSchema = z.object({
  amount: z.number().positive('Amount must be positive'),
  method: z.enum(['CASH', 'BANK', 'ONLINE'], {
    message: 'Method must be CASH, BANK, or ONLINE',
  }),
  notes: z.string().trim().max(500).optional(),
});

// ─── Re-export validate helper ────────────────────────────────────────────────
export { validate } from '@/validators/authValidator';
