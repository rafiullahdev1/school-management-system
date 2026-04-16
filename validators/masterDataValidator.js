/**
 * validators/masterDataValidator.js
 *
 * Zod schemas for all Master Data entities.
 * Each entity has a create schema (all required fields) and an update schema
 * (all fields optional — PATCH semantics).
 *
 * `isoDate` accepts any parseable date string (ISO 8601, YYYY-MM-DD, etc.)
 * and coerces it to a JS Date object. Invalid strings fail with a clear message.
 *
 * Foreign key fields (academicYearId, classId) are validated as 24-char hex
 * ObjectId strings. They are present in create schemas but excluded from update
 * schemas — structural relationships should not change after creation.
 */
import { z } from 'zod';

// ─── Reusable primitives ──────────────────────────────────────────────────────

const objectId = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid 24-character ID');

/**
 * Accepts any date-like string and coerces to Date.
 * Rejects clearly invalid inputs (e.g. empty string, "not-a-date").
 */
const isoDate = z
  .string()
  .min(1, 'Date is required')
  .transform((val, ctx) => {
    const d = new Date(val);
    if (isNaN(d.getTime())) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid date value' });
      return z.NEVER;
    }
    return d;
  });

// ─── AcademicYear ─────────────────────────────────────────────────────────────

export const createAcademicYearSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(50),
    startDate: isoDate,
    endDate: isoDate,
    isActive: z.boolean().default(false),
  })
  .refine((d) => d.endDate > d.startDate, {
    message: 'End date must be after start date',
    path: ['endDate'],
  });

export const updateAcademicYearSchema = z
  .object({
    name: z.string().trim().min(1).max(50).optional(),
    startDate: isoDate.optional(),
    endDate: isoDate.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((d) => !(d.startDate && d.endDate) || d.endDate > d.startDate, {
    message: 'End date must be after start date',
    path: ['endDate'],
  });

// ─── Term ─────────────────────────────────────────────────────────────────────

export const createTermSchema = z
  .object({
    academicYearId: objectId,
    name: z.string().trim().min(1, 'Name is required').max(50),
    startDate: isoDate,
    endDate: isoDate,
  })
  .refine((d) => d.endDate > d.startDate, {
    message: 'End date must be after start date',
    path: ['endDate'],
  });

/** Note: academicYearId is intentionally excluded — moving a term between
 *  academic years is a delete + recreate operation. */
export const updateTermSchema = z
  .object({
    name: z.string().trim().min(1).max(50).optional(),
    startDate: isoDate.optional(),
    endDate: isoDate.optional(),
  })
  .refine((d) => !(d.startDate && d.endDate) || d.endDate > d.startDate, {
    message: 'End date must be after start date',
    path: ['endDate'],
  });

// ─── Class ────────────────────────────────────────────────────────────────────

export const createClassSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
  sortOrder: z.number().int('Must be a whole number').min(0).default(0),
});

export const updateClassSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  sortOrder: z.number().int().min(0).optional(),
});

// ─── Section ──────────────────────────────────────────────────────────────────

export const createSectionSchema = z.object({
  classId: objectId,
  name: z.string().trim().min(1, 'Name is required').max(20),
  capacity: z
    .number()
    .int('Capacity must be a whole number')
    .min(1, 'Capacity must be at least 1')
    .max(500, 'Capacity cannot exceed 500'),
});

/** classId is excluded — use delete + recreate to move a section. */
export const updateSectionSchema = z.object({
  name: z.string().trim().min(1).max(20).optional(),
  capacity: z.number().int().min(1).max(500).optional(),
});

// ─── Subject ──────────────────────────────────────────────────────────────────

export const createSubjectSchema = z.object({
  classId: objectId,
  name: z.string().trim().min(1, 'Name is required').max(100),
  code: z
    .string()
    .trim()
    .min(1, 'Code is required')
    .max(20)
    .transform((s) => s.toUpperCase()),
  isOptional: z.boolean().default(false),
});

/** classId is excluded — use delete + recreate to move a subject. */
export const updateSubjectSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  code: z
    .string()
    .trim()
    .min(1)
    .max(20)
    .transform((s) => s.toUpperCase())
    .optional(),
  isOptional: z.boolean().optional(),
});

// ─── Shared validate helper (re-exported for convenience) ────────────────────
export { validate } from '@/validators/authValidator';
