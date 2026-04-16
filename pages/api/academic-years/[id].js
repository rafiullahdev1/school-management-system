/**
 * /api/academic-years/[id]
 *
 * GET    — fetch one academic year
 * PATCH  — partial update
 * DELETE — delete (blocked if terms exist)
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 * School scoping is applied automatically via getSchoolFilter so a
 * SCHOOL_ADMIN cannot accidentally access another school's records.
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, updateAcademicYearSchema } from '@/validators/masterDataValidator';
import {
  getAcademicYearById,
  updateAcademicYear,
  deleteAcademicYear,
} from '@/services/academicYearService';

async function handler(req, res) {
  await connectDB();

  const { id } = req.query;
  const filter = getSchoolFilter(req.user, req.query);

  if (req.method === 'GET') {
    const doc = await getAcademicYearById({ id, filter });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'PATCH') {
    const data = validate(req.body, updateAcademicYearSchema);
    const doc = await updateAcademicYear({ id, filter, data });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'DELETE') {
    await deleteAcademicYear({ id, filter });
    return res.status(200).json({ message: 'Academic year deleted successfully' });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
