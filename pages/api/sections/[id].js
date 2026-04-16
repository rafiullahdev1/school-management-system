/**
 * /api/sections/[id]
 *
 * GET    — fetch one section (populated with class name)
 * PATCH  — partial update (name, capacity only — classId cannot change)
 * DELETE — delete
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, updateSectionSchema } from '@/validators/masterDataValidator';
import { getSectionById, updateSection, deleteSection } from '@/services/sectionService';

async function handler(req, res) {
  await connectDB();

  const { id } = req.query;
  const filter = getSchoolFilter(req.user, req.query);

  if (req.method === 'GET') {
    const doc = await getSectionById({ id, filter });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'PATCH') {
    const data = validate(req.body, updateSectionSchema);
    const doc = await updateSection({ id, filter, data });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'DELETE') {
    await deleteSection({ id, filter });
    return res.status(200).json({ message: 'Section deleted successfully' });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
