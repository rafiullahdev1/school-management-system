/**
 * POST /api/parents/[id]/link-student
 *
 * Links an existing student to a parent record.
 * The student must belong to the same school as the parent.
 * Linking the same student twice returns 409.
 *
 * Body: { studentId, relationshipType }
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | RECEPTION
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, linkStudentSchema } from '@/validators/parentValidator';
import { linkStudent } from '@/services/parentService';

async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { id } = req.query;
  const filter = getSchoolFilter(req.user, req.query);
  const { studentId, relationshipType } = validate(req.body, linkStudentSchema);

  const doc = await linkStudent({ id, filter, studentId, relationshipType });
  return res.status(200).json({ data: doc });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'RECEPTION')(handler))
);
