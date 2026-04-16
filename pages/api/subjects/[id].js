/**
 * /api/subjects/[id]
 *
 * GET    — fetch one subject (populated with class name)
 * PATCH  — partial update (name, code, isOptional — classId cannot change)
 * DELETE — delete
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, updateSubjectSchema } from '@/validators/masterDataValidator';
import { getSubjectById, updateSubject, deleteSubject } from '@/services/subjectService';

async function handler(req, res) {
  await connectDB();

  const { id } = req.query;
  const filter = getSchoolFilter(req.user, req.query);

  if (req.method === 'GET') {
    const doc = await getSubjectById({ id, filter });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'PATCH') {
    const data = validate(req.body, updateSubjectSchema);
    const doc = await updateSubject({ id, filter, data });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'DELETE') {
    await deleteSubject({ id, filter });
    return res.status(200).json({ message: 'Subject deleted successfully' });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
