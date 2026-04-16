/**
 * GET /api/timetables/by-class
 *
 * Returns the full timetable for a specific section, with entries sorted in
 * calendar order (MON→SUN, period 1→N). Designed for student/parent/teacher
 * consumption, not the admin list.
 *
 * Required query params:
 *   sectionId       ID of the section
 *   academicYearId  ID of the academic year
 *
 * Role access & scoping
 * ─────────────────────
 *  SUPER_ADMIN / SCHOOL_ADMIN / TEACHER
 *    Can view any section's timetable within their school scope.
 *
 *  PARENT
 *    Can only view timetables for sections where their linked students
 *    are enrolled. If none of their children are in the requested
 *    section → 403.
 *
 *  STUDENT  (placeholder — same logic as PARENT using own sectionId)
 *    Handled by the same check; future iteration will resolve from the
 *    student record directly.
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { getTimetableByClass } from '@/services/timetableService';
import Parent from '@/models/Parent';
import Student from '@/models/Student';

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { sectionId, academicYearId } = req.query;

  if (!sectionId || !academicYearId) {
    return res.status(400).json({ message: 'sectionId and academicYearId are required' });
  }

  // ── PARENT access check ────────────────────────────────────────────────────
  if (req.user.role === 'PARENT') {
    const parent = await Parent.findOne({ userId: req.user.sub }).lean();

    if (!parent || parent.linkedStudents.length === 0) {
      return res.status(403).json({
        message: 'You do not have access to this timetable',
        code: 'FORBIDDEN',
      });
    }

    // Verify at least one linked student is enrolled in the requested section
    const studentIds = parent.linkedStudents.map((l) => l.studentId);
    const enrolled = await Student.exists({ _id: { $in: studentIds }, sectionId });

    if (!enrolled) {
      return res.status(403).json({
        message: 'None of your linked students are enrolled in this section',
        code: 'FORBIDDEN',
      });
    }
  }

  // ── Resolve school scope ───────────────────────────────────────────────────
  const schoolFilter = getSchoolFilterAny(req.user, req.query);
  const schoolId = schoolFilter.schoolId ?? req.query.schoolId;

  if (!schoolId) {
    return res.status(400).json({ message: 'schoolId is required' });
  }

  const doc = await getTimetableByClass({ schoolId, academicYearId, sectionId });
  return res.status(200).json({ data: doc });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'PARENT')(handler))
);
