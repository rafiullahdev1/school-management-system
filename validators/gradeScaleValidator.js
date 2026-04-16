/**
 * validators/gradeScaleValidator.js
 *
 * createGradeScaleSchema  — POST /api/grade-scales
 * updateGradeScaleSchema  — PATCH /api/grade-scales/:id
 *
 * Business rules validated here:
 *   - Each range: minPercentage <= maxPercentage
 *   - No overlapping ranges within the submitted array (superRefine)
 *   - At least one range is required
 */
import { z } from 'zod';

// ─── Range sub-schema ─────────────────────────────────────────────────────────

const rangeSchema = z
  .object({
    minPercentage: z.number().min(0).max(100),
    maxPercentage: z.number().min(0).max(100),
    grade: z.string().trim().min(1).max(5),
    gradePoint: z.number().min(0).max(10),
    remark: z.string().trim().max(50).optional(),
  })
  .refine((r) => r.minPercentage <= r.maxPercentage, {
    message: 'minPercentage must be ≤ maxPercentage',
    path: ['minPercentage'],
  });

/**
 * Detect overlapping percentage ranges within the submitted array.
 * Two ranges overlap if one's min falls inside the other's [min, max].
 */
function noOverlappingRanges(ranges, ctx) {
  for (let i = 0; i < ranges.length; i++) {
    for (let j = i + 1; j < ranges.length; j++) {
      const a = ranges[i];
      const b = ranges[j];
      const overlaps = a.minPercentage <= b.maxPercentage && a.maxPercentage >= b.minPercentage;
      if (overlaps) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Range ${i} (${a.minPercentage}–${a.maxPercentage}%) overlaps range ${j} (${b.minPercentage}–${b.maxPercentage}%)`,
          path: [j],
        });
      }
    }
  }
}

const rangesArray = z
  .array(rangeSchema)
  .min(1, 'At least one grade range is required')
  .max(20, 'Cannot have more than 20 grade ranges')
  .superRefine(noOverlappingRanges);

// ─── Create ───────────────────────────────────────────────────────────────────

export const createGradeScaleSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  isDefault: z.boolean().default(false),
  ranges: rangesArray,
});

// ─── Update ───────────────────────────────────────────────────────────────────

export const updateGradeScaleSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  isDefault: z.boolean().optional(),
  ranges: rangesArray.optional(),
});

// ─── Re-export validate helper ────────────────────────────────────────────────
export { validate } from '@/validators/authValidator';
