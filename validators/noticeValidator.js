/**
 * validators/noticeValidator.js
 *
 * Schemas for:
 *   createNoticeSchema — POST /api/notices
 *   updateNoticeSchema — PATCH /api/notices/:id
 */
import { z } from 'zod';

const objectId = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid 24-character ID');

const AUDIENCE_VALUES = ['ALL', 'TEACHERS', 'PARENTS', 'STUDENTS'];

export const createNoticeSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  message: z.string().trim().min(1, 'Message is required').max(5000),
  audience: z.enum(AUDIENCE_VALUES, {
    errorMap: () => ({ message: 'audience must be ALL, TEACHERS, PARENTS, or STUDENTS' }),
  }),
  classId: objectId.optional(),
  sectionId: objectId.optional(),
  /** Attachment URLs — validated as proper URLs, max 10 */
  attachments: z
    .array(z.string().url('Each attachment must be a valid URL'))
    .max(10, 'Maximum 10 attachments allowed')
    .default([]),
  /** Allow scheduling/back-dating via ISO 8601 datetime string */
  publishedAt: z.string().datetime({ offset: true }).optional(),
});

export const updateNoticeSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    message: z.string().trim().min(1).max(5000).optional(),
    audience: z.enum(AUDIENCE_VALUES).optional(),
    classId: objectId.nullable().optional(),
    sectionId: objectId.nullable().optional(),
    attachments: z.array(z.string().url('Each attachment must be a valid URL')).max(10).optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: 'Provide at least one field to update',
  });

// ─── Re-export validate helper ────────────────────────────────────────────────
export { validate } from '@/validators/authValidator';
