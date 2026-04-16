/**
 * GET /api/timetables/by-teacher
 *
 * Returns all schedule slots for a specific teacher across every section in
 * the school, sorted by day (MON→SUN) then period. Designed for a teacher's
 * personal weekly timetable view.
 *
 * Required query params:
 *   teacherId       ID of the Teacher record
 *   academicYearId  ID of the academic year
 *
 * Response shape:
 * {
 *   "data": {
 *     "teacher":      { fullName, employeeId, designation },
 *     "academicYear": { name, startDate, endDate },
 *     "schedule": [
 *       { timetableId, class, section, dayOfWeek, periodIndex, subject, room }
 *     ]
 *   }
 * }
 *
 * Role access
 * ───────────
 *  SUPER_ADMIN / SCHOOL_ADMIN
 *    Can query any teacher's schedule within their school scope.
 *
 *  TEACHER
 *    Can only query their own schedule. The request's teacherId must match
 *    the Teacher record linked to their JWT (Teacher.userId === req.user.sub).
 *    Mismatched requests receive 403.
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { getTimetableByTeacher } from '@/services/timetableService';
import Teacher from '@/models/Teacher';

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { teacherId, academicYearId } = req.query;

  if (!teacherId || !academicYearId) {
    return res.status(400).json({ message: 'teacherId and academicYearId are required' });
  }

  // ── TEACHER own-record check ───────────────────────────────────────────────
  if (req.user.role === 'TEACHER') {
    // Find the Teacher document linked to this user account
    const myTeacher = await Teacher.findOne({
      userId: req.user.sub,
      schoolId: req.user.schoolId,
    })
      .select('_id')
      .lean();

    if (!myTeacher || myTeacher._id.toString() !== teacherId) {
      return res.status(403).json({
        message: 'You can only view your own timetable',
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

  const result = await getTimetableByTeacher({ schoolId, academicYearId, teacherId });
  return res.status(200).json({ data: result });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER')(handler))
);
