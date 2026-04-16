/**
 * validators/attendanceValidator.js
 *
 * createAttendanceSchema  — POST /api/attendance
 * updateAttendanceSchema  — PATCH /api/attendance/:id
 *
 * The locked field is present in updateAttendanceSchema but the route strips
 * it from non-admin requests before calling the service. The validator only
 * enforces shape.
 *
 * Business rules enforced here:
 *   - records array has no duplicate studentIds (superRefine)
 *   - date must be a YYYY-MM-DD string (service normalises to midnight UTC)
 *
 * FK checks (students enrolled in section, academic year exists, etc.) are
 * handled by the service layer.
 */
import { z } from 'zod';
import { ATTENDANCE_STATUSES } from '@/models/Attendance';

// ─── Reusable primitives ──────────────────────────────────────────────────────

const objectId = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid 24-character ID');

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

// ─── Record sub-schema ────────────────────────────────────────────────────────

const recordSchema = z.object({
  studentId: objectId,
  status: z.enum(ATTENDANCE_STATUSES, {
    message: 'Status must be PRESENT, ABSENT, LATE, or LEAVE',
  }),
  note: z.string().trim().max(200, 'Note must be 200 characters or fewer').optional(),
});

/** Shared superRefine — rejects duplicate studentIds within the array. */
function noDuplicateStudents(records, ctx) {
  const seen = new Set();
  records.forEach((r, i) => {
    if (seen.has(r.studentId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Duplicate studentId in records',
        path: [i, 'studentId'],
      });
    }
    seen.add(r.studentId);
  });
}

const recordsArray = z
  .array(recordSchema)
  .min(1, 'At least one student record is required')
  .max(200, 'Cannot mark attendance for more than 200 students at once')
  .superRefine(noDuplicateStudents);

// ─── Create ───────────────────────────────────────────────────────────────────

export const createAttendanceSchema = z.object({
  date: isoDate,
  academicYearId: objectId,
  classId: objectId,
  sectionId: objectId,
  records: recordsArray,
});

// ─── Update ───────────────────────────────────────────────────────────────────

/**
 * Both fields are optional — admin may lock/unlock without changing records,
 * or a teacher may update records without touching the locked flag.
 * The route strips `locked` for non-admin callers before passing to the service.
 */
export const updateAttendanceSchema = z
  .object({
    records: recordsArray.optional(),
    locked: z.boolean().optional(),
  })
  .refine((d) => d.records !== undefined || d.locked !== undefined, {
    message: 'Provide at least one of: records, locked',
  });

// ─── Re-export validate helper ────────────────────────────────────────────────
export { validate } from '@/validators/authValidator';
