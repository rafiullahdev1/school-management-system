/**
 * GET    /api/exams/[id]
 * PATCH  /api/exams/[id]
 * DELETE /api/exams/[id]
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 */
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import Exam from '@/models/Exam';
import { withErrorHandler, getSchoolFilter } from '@/lib/helpers';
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

const updateExamSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  type: z.enum(['UNIT', 'MID', 'FINAL']).optional(),
  termId: objectId.optional(),
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
});

async function handler(req, res) {
  await connectDB();
  const { id } = req.query;
  const filter = { _id: id, ...getSchoolFilter(req.user, req.query) };

  if (req.method === 'GET') {
    const doc = await Exam.findOne(filter).select('-__v').lean();
    if (!doc) return res.status(404).json({ message: 'Exam not found' });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'PATCH') {
    const parsed = updateExamSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ message: parsed.error.errors.map((e) => e.message).join(', ') });
    }
    const doc = await Exam.findOneAndUpdate(
      filter,
      { $set: parsed.data },
      { new: true, runValidators: true }
    )
      .select('-__v')
      .lean();
    if (!doc) return res.status(404).json({ message: 'Exam not found' });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'DELETE') {
    const doc = await Exam.findOneAndDelete(filter);
    if (!doc) return res.status(404).json({ message: 'Exam not found' });
    return res.status(200).json({ message: 'Exam deleted' });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
