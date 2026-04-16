/**
 * /api/grade-scales/:id
 *
 * GET    — fetch one grade scale
 * PATCH  — update name, isDefault, or ranges[]
 * DELETE — hard delete (cannot delete the active default while others exist)
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 *
 * PATCH body: any subset of { name, isDefault, ranges }
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, updateGradeScaleSchema } from '@/validators/gradeScaleValidator';
import {
  getGradeScaleById,
  updateGradeScale,
  deleteGradeScale,
} from '@/services/gradeScaleService';

async function handler(req, res) {
  await connectDB();

  const { id } = req.query;
  const filter = getSchoolFilter(req.user, req.query);

  if (req.method === 'GET') {
    const doc = await getGradeScaleById({ id, filter });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'PATCH') {
    const body = validate(req.body, updateGradeScaleSchema);
    const doc = await updateGradeScale({ id, filter, body });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'DELETE') {
    await deleteGradeScale({ id, filter });
    return res.status(200).json({ message: 'Grade scale deleted successfully' });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
