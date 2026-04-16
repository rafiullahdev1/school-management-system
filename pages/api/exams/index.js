/**
 * GET  /api/exams — list exams
 * POST /api/exams — create exam
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 */
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import Exam from '@/models/Exam';
import { withErrorHandler, resolveSchoolId, getSchoolFilter, getPagination } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';

const objectId = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Invalid ID');
const isoDate = z
  .string()
  .min(1)
  .transform((v, ctx) => {
    const d = new Date(v);
    if (isNaN(d)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid date' });
      return z.NEVER;
    }
    return d;
  });

const createExamSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(150),
    type: z.enum(['UNIT', 'MID', 'FINAL'], { message: 'Type must be UNIT, MID, or FINAL' }),
    academicYearId: objectId,
    termId: objectId.optional(),
    startDate: isoDate,
    endDate: isoDate,
  })
  .refine((d) => d.endDate >= d.startDate, {
    message: 'End date must be on or after start date',
    path: ['endDate'],
  });

async function handler(req, res) {
  await connectDB();

  if (req.method === 'GET') {
    const filter = getSchoolFilter(req.user, req.query);
    if (req.query.academicYearId) filter.academicYearId = req.query.academicYearId;
    if (req.query.termId) filter.termId = req.query.termId;

    const { page, limit, skip } = getPagination(req.query);
    const [data, total] = await Promise.all([
      Exam.find(filter).sort({ startDate: 1 }).skip(skip).limit(limit).select('-__v').lean(),
      Exam.countDocuments(filter),
    ]);
    return res.status(200).json({ data, total, page, limit, pages: Math.ceil(total / limit) });
  }

  if (req.method === 'POST') {
    const schoolId = resolveSchoolId(req.user, req.body);
    const parsed = createExamSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ message: parsed.error.errors.map((e) => e.message).join(', ') });
    }
    const doc = await Exam.create({ ...parsed.data, schoolId });
    return res.status(201).json({ data: doc.toObject() });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
