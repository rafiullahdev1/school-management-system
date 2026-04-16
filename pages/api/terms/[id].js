/**
 * /api/terms/[id]
 *
 * GET    — fetch one term (populated with academicYear name)
 * PATCH  — partial update (dates re-validated against parent year)
 * DELETE — delete
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, updateTermSchema } from '@/validators/masterDataValidator';
import { getTermById, updateTerm, deleteTerm } from '@/services/termService';

async function handler(req, res) {
  await connectDB();

  const { id } = req.query;
  const filter = getSchoolFilter(req.user, req.query);

  if (req.method === 'GET') {
    const doc = await getTermById({ id, filter });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'PATCH') {
    const data = validate(req.body, updateTermSchema);
    const doc = await updateTerm({ id, filter, data });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'DELETE') {
    await deleteTerm({ id, filter });
    return res.status(200).json({ message: 'Term deleted successfully' });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
