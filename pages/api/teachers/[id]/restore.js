/**
 * POST /api/teachers/:id/restore
 *
 * Restore a soft-deleted teacher record.
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 *
 * Response 200: restored Teacher document (fully populated)
 *
 * Errors:
 *   404 — teacher not found or not currently soft-deleted
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { restoreTeacher } from '@/services/teacherService';

async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { id } = req.query;
  const filter = getSchoolFilter(req.user, req.query);

  const doc = await restoreTeacher({ id, filter });
  return res.status(200).json({ data: doc });
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
