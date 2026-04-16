/**
 * GET /api/attendance/student-summary
 *
 * Returns an attendance summary (totals + per-day list) for a single student
 * across an optional date range.
 *
 * Required query params:
 *   studentId   ID of the Student record
 *
 * Optional query params:
 *   from        YYYY-MM-DD (inclusive lower bound)
 *   to          YYYY-MM-DD (inclusive upper bound)
 *
 * Response shape:
 * {
 *   "data": {
 *     "student":  { fullName, admissionNo, classId, sectionId, status },
 *     "summary":  { total, present, absent, late, leave },
 *     "records":  [{ date, class, section, status, note, locked }]
 *   }
 * }
 *
 * Role access
 * ───────────
 *  SUPER_ADMIN / SCHOOL_ADMIN
 *    Can query any student within their school scope.
 *
 *  TEACHER
 *    Can query any student within their school (advisory/reporting use).
 *
 *  PARENT
 *    Can only query students in their linkedStudents list.
 *    Requests for unlinked students receive 403.
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { getStudentSummary } from '@/services/attendanceService';
import Parent from '@/models/Parent';

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { studentId, from, to } = req.query;

  if (!studentId) {
    return res.status(400).json({ message: 'studentId is required' });
  }

  // ── PARENT access check ────────────────────────────────────────────────────
  if (req.user.role === 'PARENT') {
    const parent = await Parent.findOne({ userId: req.user.sub }).lean();

    if (!parent || parent.linkedStudents.length === 0) {
      return res.status(403).json({
        message: "You do not have access to this student's attendance",
        code: 'FORBIDDEN',
      });
    }

    const isLinked = parent.linkedStudents.some((l) => l.studentId.toString() === studentId);

    if (!isLinked) {
      return res.status(403).json({
        message: 'This student is not linked to your account',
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

  const result = await getStudentSummary({ schoolId, studentId, from, to });
  return res.status(200).json({ data: result });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'PARENT')(handler))
);
