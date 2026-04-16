/**
 * /api/teachers
 *
 * GET  — paginated list of teachers (admin only)
 * POST — create a teacher record (admin only)
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 *
 * School scoping
 * ──────────────
 *  SUPER_ADMIN  → optional ?schoolId= (GET) / required body.schoolId (POST)
 *  SCHOOL_ADMIN → always scoped to their JWT schoolId
 *
 * Query params (GET)
 * ──────────────────
 *  search     partial match on fullName, email, or employeeId
 *  isActive   true | false
 *  page       default 1
 *  limit      default 20, max 100
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter, resolveSchoolId } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, createTeacherSchema } from '@/validators/teacherValidator';
import { listTeachers, createTeacher } from '@/services/teacherService';

async function handler(req, res) {
  await connectDB();

  if (req.method === 'GET') {
    const filter = getSchoolFilter(req.user, req.query);
    const result = await listTeachers({ filter, query: req.query });
    return res.status(200).json(result);
  }

  if (req.method === 'POST') {
    const schoolId = resolveSchoolId(req.user, req.body);
    const data = validate(req.body, createTeacherSchema);
    const doc = await createTeacher({ schoolId, data });
    return res.status(201).json({ data: doc });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
