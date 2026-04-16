/**
 * GET /api/attendance/class-report
 *
 * Returns all daily attendance documents for a specific class section within
 * an optional date range. Each document includes the full records[] array with
 * student names populated — suitable for generating a monthly/term register.
 *
 * Required query params:
 *   classId     ID of the Class record
 *   sectionId   ID of the Section record
 *
 * Optional query params:
 *   from        YYYY-MM-DD (inclusive lower bound)
 *   to          YYYY-MM-DD (inclusive upper bound)
 *
 * Response shape:
 * {
 *   "data": [
 *     {
 *       "_id", "date", "classId", "sectionId", "markedBy",
 *       "locked", "records": [{ studentId, status, note }]
 *     }
 *   ]
 * }
 *
 * Role access
 * ───────────
 *  SUPER_ADMIN / SCHOOL_ADMIN
 *    Can query any section's report within their school scope.
 *
 *  TEACHER
 *    Can only pull the report for a section they are assigned to.
 *    If the teacher is not in assignedSubjects for this classId+sectionId,
 *    they receive 403.
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { getClassReport } from '@/services/attendanceService';
import Teacher from '@/models/Teacher';

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { classId, sectionId, from, to } = req.query;

  if (!classId || !sectionId) {
    return res.status(400).json({ message: 'classId and sectionId are required' });
  }

  // ── Resolve school scope ───────────────────────────────────────────────────
  const schoolFilter = getSchoolFilterAny(req.user, req.query);
  const schoolId = schoolFilter.schoolId ?? req.query.schoolId;

  if (!schoolId) {
    return res.status(400).json({ message: 'schoolId is required' });
  }

  // ── TEACHER access check ───────────────────────────────────────────────────
  if (req.user.role === 'TEACHER') {
    const teacher = await Teacher.findOne({
      userId: req.user.sub,
      schoolId,
      isActive: true,
      assignedSubjects: {
        $elemMatch: { classId, sectionId },
      },
    })
      .select('_id')
      .lean();

    if (!teacher) {
      return res.status(403).json({
        message: 'You are not assigned to this class/section',
        code: 'FORBIDDEN',
      });
    }
  }

  const data = await getClassReport({ schoolId, classId, sectionId, from, to });
  return res.status(200).json({ data });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER')(handler))
);
