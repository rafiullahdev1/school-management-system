/**
 * POST /api/parents/[id]/unlink-student
 *
 * Removes a student from a parent's linkedStudents array.
 * Returns 404 if the student is not currently linked (not idempotent —
 * callers should check before unlinking if they need idempotency).
 *
 * Body: { studentId }
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | RECEPTION
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, unlinkStudentSchema } from '@/validators/parentValidator';
import { unlinkStudent } from '@/services/parentService';

async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { id } = req.query;
  const filter = getSchoolFilter(req.user, req.query);
  const { studentId } = validate(req.body, unlinkStudentSchema);

  const doc = await unlinkStudent({ id, filter, studentId });
  return res.status(200).json({ data: doc });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'RECEPTION')(handler))
);
