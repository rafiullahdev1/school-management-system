/**
 * /api/parents/[id]
 *
 * GET    — fetch one parent (populated userId + linkedStudents)
 * PATCH  — partial update (fullName, phone, email, address, userId)
 * DELETE — hard delete
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | RECEPTION
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, updateParentSchema } from '@/validators/parentValidator';
import { getParentById, updateParent, deleteParent, restoreParent } from '@/services/parentService';

async function handler(req, res) {
  await connectDB();

  const { id } = req.query;
  const filter = getSchoolFilter(req.user, req.query);

  if (req.method === 'GET') {
    const doc = await getParentById({ id, filter });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'PATCH') {
    const data = validate(req.body, updateParentSchema);
    const doc = await updateParent({ id, filter, data });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'DELETE') {
    await deleteParent({ id, filter, deletedBy: req.user.sub });
    return res.status(200).json({ message: 'Parent deleted successfully' });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'RECEPTION')(handler))
);
