/**
 * POST /api/parents/:id/restore
 *
 * Restore a soft-deleted parent record.
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | RECEPTION
 *
 * Response 200: restored Parent document (fully populated)
 *
 * Errors:
 *   404 — parent not found or not currently soft-deleted
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { restoreParent } from '@/services/parentService';

async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { id } = req.query;
  const filter = getSchoolFilter(req.user, req.query);

  const doc = await restoreParent({ id, filter });
  return res.status(200).json({ data: doc });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'RECEPTION')(handler))
);
