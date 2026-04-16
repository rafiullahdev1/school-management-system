/**
 * validators/studentValidator.js
 *
 * Zod schemas for Student create and update operations.
 *
 * Update schema allows reassigning academicYearId / classId / sectionId —
 * this is intentional (grade promotion, section transfer). The service layer
 * re-validates the cross-school FK consistency whenever these change.
 *
 * photoUrl / documents accept any non-empty string (typically an HTTPS URL from
 * the storage layer). URL format is not strictly enforced here because file-upload
 * services may return path-only strings during local development.
 */
import { z } from 'zod';

// ─── Reusable primitives ──────────────────────────────────────────────────────

const objectId = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid 24-character ID');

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

const GENDERS = /** @type {const} */ (['MALE', 'FEMALE', 'OTHER']);
const STATUSES = /** @type {const} */ (['ACTIVE', 'TRANSFERRED', 'ALUMNI', 'DROPPED']);

// ─── Guardian contact sub-schema ──────────────────────────────────────────────

const guardianContactSchema = z.object({
  name: z.string().trim().min(1, 'Guardian name is required').max(100),
  phone: z.string().trim().min(7, 'Phone number too short').max(20),
  relation: z.string().trim().min(1, 'Relation is required').max(50),
});

// ─── Create ───────────────────────────────────────────────────────────────────

export const createStudentSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required').max(150),
    dob: isoDate,
    gender: z.enum(GENDERS, { message: 'Must be MALE, FEMALE, or OTHER' }),

    address: z.string().trim().max(255).optional(),
    city: z.string().trim().max(100).optional(),

    guardianContacts: z
      .array(guardianContactSchema)
      .max(5, 'At most 5 guardian contacts allowed')
      .default([]),

    academicYearId: objectId,
    classId: objectId,
    sectionId: objectId,

    status: z.enum(STATUSES).default('ACTIVE'),

    photoUrl: z.string().trim().max(500).optional(),
    documents: z
      .array(z.string().trim().min(1).max(500))
      .max(20, 'At most 20 documents allowed')
      .default([]),
  })
  .refine((d) => d.dob < new Date(), {
    message: 'Date of birth must be in the past',
    path: ['dob'],
  });

// ─── Update ───────────────────────────────────────────────────────────────────

/**
 * All fields optional. academicYearId / classId / sectionId CAN be updated
 * (grade promotion, section transfer). The service validates cross-school
 * consistency and ensures sectionId still belongs to the final classId.
 */
export const updateStudentSchema = z
  .object({
    admissionNo: z.string().trim().min(1).max(30).optional(),
    fullName: z.string().trim().min(2).max(150).optional(),
    dob: isoDate.optional(),
    gender: z.enum(GENDERS).optional(),

    address: z.string().trim().max(255).optional(),
    city: z.string().trim().max(100).optional(),

    guardianContacts: z.array(guardianContactSchema).max(5).optional(),

    academicYearId: objectId.optional(),
    classId: objectId.optional(),
    sectionId: objectId.optional(),

    status: z.enum(STATUSES).optional(),

    photoUrl: z.string().trim().max(500).optional(),
    documents: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
  })
  .refine((d) => !d.dob || d.dob < new Date(), {
    message: 'Date of birth must be in the past',
    path: ['dob'],
  });

// ─── Re-export validate helper ────────────────────────────────────────────────
export { validate } from '@/validators/authValidator';
