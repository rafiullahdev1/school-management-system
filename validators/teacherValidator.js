/**
 * validators/teacherValidator.js
 *
 * Schemas:
 *  createTeacherSchema    — create a teacher record
 *  updateTeacherSchema    — partial update (PATCH semantics)
 *  assignSubjectsSchema   — body for PUT /api/teachers/:id/assign-subjects
 *                           Replaces the entire assignedSubjects array atomically.
 *
 * assignedSubjects validation intentionally does NOT check FK consistency here
 * (class/section/subject cross-references) — that is the service layer's job.
 * The validator only enforces shape, types, and duplicate entries.
 */
import { z } from 'zod';

// ─── Reusable primitives ──────────────────────────────────────────────────────

const objectId = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid 24-character ID');

// ─── Create ───────────────────────────────────────────────────────────────────

export const createTeacherSchema = z.object({
  /** Auth account — optional at creation time; can be linked later via PATCH. */
  userId: objectId.optional(),

  fullName: z.string().trim().min(2, 'Full name is required').max(150),
  phone: z.string().trim().min(7, 'Phone number too short').max(20),
  email: z.string().trim().toLowerCase().email('Invalid email address').max(254),
  employeeId: z.string().trim().min(1, 'Employee ID is required').max(30),
  designation: z.string().trim().max(100).optional(),

  /** Class teacher of a specific section — validated by service against school. */
  classTeacherOf: objectId.optional(),

  isActive: z.boolean().default(true),
});

// ─── Update ───────────────────────────────────────────────────────────────────

export const updateTeacherSchema = z.object({
  userId: objectId.optional().nullable(),
  fullName: z.string().trim().min(2).max(150).optional(),
  phone: z.string().trim().min(7).max(20).optional(),
  email: z.string().trim().toLowerCase().email().max(254).optional(),
  employeeId: z.string().trim().min(1).max(30).optional(),
  designation: z.string().trim().max(100).optional(),
  classTeacherOf: objectId.optional().nullable(),
  isActive: z.boolean().optional(),
});

// ─── Assign subjects ──────────────────────────────────────────────────────────

const assignmentEntrySchema = z.object({
  classId: objectId,
  sectionId: objectId,
  subjectId: objectId,
});

export const assignSubjectsSchema = z
  .object({
    subjects: z
      .array(assignmentEntrySchema)
      .max(100, 'Cannot assign more than 100 subjects at once'),
  })
  .superRefine(({ subjects }, ctx) => {
    // Detect duplicate { classId, sectionId, subjectId } tuples in the request
    const seen = new Set();
    subjects.forEach((s, i) => {
      const key = `${s.classId}:${s.sectionId}:${s.subjectId}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Duplicate assignment entry',
          path: [i],
        });
      }
      seen.add(key);
    });
  });

// ─── Re-export validate helper ────────────────────────────────────────────────
export { validate } from '@/validators/authValidator';
