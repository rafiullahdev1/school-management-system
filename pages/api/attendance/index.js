/**
 * /api/attendance
 *
 * GET  — paginated list of attendance records (records array omitted for brevity)
 * POST — create a new attendance roster for a class section on a given date
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | TEACHER
 *
 * Role behaviour
 * ──────────────
 *  TEACHER (GET)
 *    Sees only records they personally marked (markedBy === their userId).
 *
 *  TEACHER (POST)
 *    May only create attendance for a class/section they are assigned to.
 *    The Teacher record linked to req.user.sub must have a matching entry in
 *    assignedSubjects: [{ classId, sectionId }].
 *    Unassigned teachers receive 403.
 *
 *  SCHOOL_ADMIN / SUPER_ADMIN
 *    Can create and list any attendance within their school scope.
 *
 * Query params (GET)
 * ──────────────────
 *  date            YYYY-MM-DD
 *  academicYearId
 *  classId
 *  sectionId
 *  page, limit
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny, resolveSchoolIdAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, createAttendanceSchema } from '@/validators/attendanceValidator';
import { listAttendance, createAttendance } from '@/services/attendanceService';
import Teacher from '@/models/Teacher';

async function handler(req, res) {
  await connectDB();

  // ── GET ─────────────────────────────────────────────────────────────────────
  if (req.method === 'GET') {
    const schoolFilter = getSchoolFilterAny(req.user, req.query);
    const filter = { ...schoolFilter };

    // TEACHER sees only attendance they created
    if (req.user.role === 'TEACHER') {
      filter.markedBy = req.user.sub;
    }

    const result = await listAttendance({ filter, query: req.query });
    return res.status(200).json(result);
  }

  // ── POST ────────────────────────────────────────────────────────────────────
  if (req.method === 'POST') {
    const schoolId = resolveSchoolIdAny(req.user, req.body);
    const data = validate(req.body, createAttendanceSchema);

    // TEACHER: must be assigned to the requested class/section
    if (req.user.role === 'TEACHER') {
      const teacher = await Teacher.findOne({
        userId: req.user.sub,
        schoolId,
        isActive: true,
        assignedSubjects: {
          $elemMatch: { classId: data.classId, sectionId: data.sectionId },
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

    const doc = await createAttendance({ schoolId, markedBy: req.user.sub, data });
    return res.status(201).json({ data: doc });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER')(handler))
);
