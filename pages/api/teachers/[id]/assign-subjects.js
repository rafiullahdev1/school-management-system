/**
 * PUT /api/teachers/[id]/assign-subjects
 *
 * Atomically replaces the teacher's entire assignedSubjects array.
 * Use this to set (or clear) a teacher's full timetable in one operation.
 *
 * Body:
 *   { subjects: [{ classId, sectionId, subjectId }] }
 *   Pass an empty array to clear all assignments.
 *
 * Service validates:
 *   - Each classId belongs to the school
 *   - Each sectionId belongs to its stated classId (and school)
 *   - Each subjectId belongs to its stated classId (and school)
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, assignSubjectsSchema } from '@/validators/teacherValidator';
import { assignSubjects } from '@/services/teacherService';

async function handler(req, res) {
  if (req.method !== 'PUT') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { id } = req.query;
  const filter = getSchoolFilter(req.user, req.query);
  const { subjects } = validate(req.body, assignSubjectsSchema);

  const doc = await assignSubjects({ id, filter, subjects });
  return res.status(200).json({ data: doc });
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
