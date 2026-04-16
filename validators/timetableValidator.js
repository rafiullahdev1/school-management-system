/**
 * validators/timetableValidator.js
 *
 * createTimetableSchema  — POST /api/timetables
 * updateTimetableSchema  — PATCH /api/timetables/:id  (entries-only update)
 *
 * Note: duplicate-slot detection within the entries array (same dayOfWeek +
 * periodIndex for the same section) and FK consistency checks (subject belongs
 * to class, teacher exists in school, collision across timetables) are all
 * handled in the service layer, not here. The validator only enforces shape.
 *
 * DAY_ORDER is exported so the service can sort by canonical day order.
 */
import { z } from 'zod';

// ─── Constants ────────────────────────────────────────────────────────────────

export const DAYS_OF_WEEK = /** @type {const} */ ([
  'MON',
  'TUE',
  'WED',
  'THU',
  'FRI',
  'SAT',
  'SUN',
]);

/** Lookup for sorting days in calendar order */
export const DAY_ORDER = Object.fromEntries(DAYS_OF_WEEK.map((d, i) => [d, i]));

// ─── Reusable primitives ──────────────────────────────────────────────────────

const objectId = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid 24-character ID');

// ─── Entry sub-schema ─────────────────────────────────────────────────────────

const entrySchema = z.object({
  dayOfWeek: z.enum(DAYS_OF_WEEK, { message: 'Must be MON, TUE, WED, THU, FRI, SAT, or SUN' }),
  periodIndex: z.number().int('Must be a whole number').min(1).max(20),
  subjectId: objectId,
  teacherId: objectId,
  room: z.string().trim().max(50).optional(),
});

// ─── Create ───────────────────────────────────────────────────────────────────

export const createTimetableSchema = z.object({
  academicYearId: objectId,
  classId: objectId,
  sectionId: objectId,
  entries: z.array(entrySchema).max(200, 'Cannot have more than 200 entries').default([]),
});

// ─── Update (entries only) ────────────────────────────────────────────────────

/**
 * PATCH replaces the entire entries array.
 * Identity fields (academicYearId / classId / sectionId) are immutable after
 * creation — send them to the wrong endpoint and they are silently ignored.
 */
export const updateTimetableSchema = z.object({
  entries: z.array(entrySchema).max(200, 'Cannot have more than 200 entries'),
});

// ─── Re-export validate helper ────────────────────────────────────────────────
export { validate } from '@/validators/authValidator';
