/**
 * validators/parentValidator.js
 *
 * Schemas:
 *  createParentSchema    — create a parent record
 *  updateParentSchema    — partial update (PATCH semantics)
 *  linkStudentSchema     — body for POST /api/parents/:id/link-student
 *  unlinkStudentSchema   — body for POST /api/parents/:id/unlink-student
 *
 * email is optional in both schemas. When supplied it is trimmed and
 * lowercased. An empty string is coerced to undefined so the field is
 * omitted from the saved document (required for the sparse index to work
 * correctly — stored as absent, not null).
 */
import { z } from 'zod';

// ─── Reusable primitives ──────────────────────────────────────────────────────

const objectId = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid 24-character ID');

/**
 * Optional email field — trims, lowercases, validates format.
 * Empty string is treated as "not provided" (transformed to undefined).
 */
const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .email('Invalid email address')
  .optional()
  .or(z.literal(''))
  .transform((v) => v || undefined);

// ─── Create ───────────────────────────────────────────────────────────────────

export const createParentSchema = z.object({
  /**
   * Link to the User auth account for this parent.
   * Optional — a parent record can be created before the login account exists.
   */
  userId: objectId.optional(),

  fullName: z.string().trim().min(2, 'Full name is required').max(150),
  phone: z.string().trim().min(7, 'Phone number too short').max(20),
  email: optionalEmail,
  address: z.string().trim().max(255).optional(),
});

// ─── Update ───────────────────────────────────────────────────────────────────

export const updateParentSchema = z.object({
  userId: objectId.optional().nullable(),
  fullName: z.string().trim().min(2).max(150).optional(),
  phone: z.string().trim().min(7).max(20).optional(),
  email: optionalEmail,
  address: z.string().trim().max(255).optional(),
});

// ─── Link student ─────────────────────────────────────────────────────────────

export const linkStudentSchema = z.object({
  studentId: objectId,
  relationshipType: z.string().trim().min(1, 'Relationship type is required').max(50),
});

// ─── Unlink student ───────────────────────────────────────────────────────────

export const unlinkStudentSchema = z.object({
  studentId: objectId,
});

// ─── Re-export validate helper ────────────────────────────────────────────────
export { validate } from '@/validators/authValidator';
