/**
 * /api/timetables
 *
 * GET  — paginated list (admin view; excludes entries array for brevity)
 * POST — create a new timetable for a section
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 *
 * School scoping
 * ──────────────
 *  SUPER_ADMIN  → optional ?schoolId=
 *  SCHOOL_ADMIN → always scoped to JWT schoolId
 *
 * Query params (GET)
 * ──────────────────
 *  academicYearId   filter
 *  classId          filter
 *  sectionId        filter
 *  page, limit
 *
 * Note: TEACHER / PARENT / STUDENT access is via the purpose-built
 * /by-class and /by-teacher endpoints, not this generic list.
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter, resolveSchoolId } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, createTimetableSchema } from '@/validators/timetableValidator';
import { listTimetables, createTimetable } from '@/services/timetableService';

async function handler(req, res) {
  await connectDB();

  if (req.method === 'GET') {
    const filter = getSchoolFilter(req.user, req.query);
    const result = await listTimetables({ filter, query: req.query });
    return res.status(200).json(result);
  }

  if (req.method === 'POST') {
    const schoolId = resolveSchoolId(req.user, req.body);
    const data = validate(req.body, createTimetableSchema);
    const doc = await createTimetable({ schoolId, data });
    return res.status(201).json({ data: doc });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
