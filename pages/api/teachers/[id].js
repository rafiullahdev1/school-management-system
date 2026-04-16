/**
 * /api/teachers/[id]
 *
 * GET    — fetch one teacher (fully populated with assigned subjects)
 * PATCH  — partial update
 * DELETE — hard delete
 *
 * Role access
 * ───────────
 *  GET:          SUPER_ADMIN | SCHOOL_ADMIN | TEACHER (own record only)
 *  PATCH/DELETE: SUPER_ADMIN | SCHOOL_ADMIN
 *
 * Own-record enforcement for TEACHER
 * ────────────────────────────────────
 * When role=TEACHER, `userId: req.user.sub` is added to the Mongoose filter.
 * Teacher.findOne({ _id: id, schoolId: ..., userId: userId }) returns null
 * if the :id belongs to a different teacher — producing a transparent 404
 * rather than a 403 (avoids confirming the record exists).
 *
 * Note: this requires the Teacher record to have userId populated. If a
 * TEACHER's record has no userId set they will receive a 404 until an admin
 * links their account via PATCH.
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, updateTeacherSchema } from '@/validators/teacherValidator';
import {
  getTeacherById,
  updateTeacher,
  deleteTeacher,
  restoreTeacher,
} from '@/services/teacherService';

const ADMIN_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN'];

async function handler(req, res) {
  await connectDB();

  const { id } = req.query;

  // Base school-scope filter
  const filter = getSchoolFilter(req.user, req.query);

  // TEACHER can only access their own record — scope by userId
  if (req.user.role === 'TEACHER') {
    filter.userId = req.user.sub;
  }

  if (req.method === 'GET') {
    const doc = await getTeacherById({ id, filter });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'PATCH') {
    if (!ADMIN_ROLES.includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
    }
    const data = validate(req.body, updateTeacherSchema);
    const doc = await updateTeacher({ id, filter, data });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'DELETE') {
    if (!ADMIN_ROLES.includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
    }
    await deleteTeacher({ id, filter, deletedBy: req.user.sub });
    return res.status(200).json({ message: 'Teacher deleted successfully' });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER')(handler))
);
