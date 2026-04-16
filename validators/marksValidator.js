/**
 * validators/marksValidator.js
 *
 * Zod schemas for the /api/marks-sheets endpoint.
 *
 *  upsertMarksSheetSchema — POST /api/marks-sheets
 */
import { z } from 'zod';
import { validate } from '@/validators/authValidator';

const objectId = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid 24-character ObjectId');

// ─── Per-student entry ────────────────────────────────────────────────────────

const entrySchema = z
  .object({
    studentId: objectId,

    /**
     * Numeric score. Required unless isAbsent is true.
     * Upper bound (≤ totalMarks) is validated in the service against the
     * ExamSchedule document — the validator only checks the type/range here.
     */
    obtainedMarks: z.number().min(0, 'obtainedMarks cannot be negative').optional(),

    /** true = student was absent; obtainedMarks will be cleared server-side */
    isAbsent: z.boolean().default(false),

    /** Optional free-text note, e.g. "Medical leave" */
    note: z.string().trim().max(200).optional(),
  })
  .refine((e) => e.isAbsent || e.obtainedMarks !== undefined, {
    message: 'obtainedMarks is required unless isAbsent is true',
    path: ['obtainedMarks'],
  });

// ─── Marks sheet upsert ───────────────────────────────────────────────────────

export const upsertMarksSheetSchema = z.object({
  examId: objectId,
  classId: objectId,
  sectionId: objectId,
  subjectId: objectId,

  /**
   * One entry per student in the section.
   * At least one entry is required; max 500 covers very large class sizes.
   */
  entries: z
    .array(entrySchema)
    .min(1, 'At least one entry is required')
    .max(500, 'Too many entries'),
});

export { validate };
