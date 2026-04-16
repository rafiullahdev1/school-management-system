/**
 * GET /api/teachers/me/classes
 *
 * Teacher dashboard endpoint. Returns the authenticated teacher's profile
 * together with their subject assignments grouped by class and section.
 *
 * This endpoint resolves the teacher by matching the JWT's `sub` (userId)
 * against Teacher.userId — no :id param needed.
 *
 * Response shape:
 * {
 *   teacher:        { fullName, email, employeeId, designation, isActive, ... },
 *   classTeacherOf: Section (populated with classId) | null,
 *   assignments: [
 *     {
 *       class:    { _id, name, sortOrder },
 *       sections: [
 *         {
 *           section:  { _id, name, capacity },
 *           subjects: [{ _id, name, code, isOptional }]
 *         }
 *       ]
 *     }
 *   ]
 * }
 *
 * Access: TEACHER only
 * (Admins wanting to preview a teacher's view should use GET /api/teachers/:id)
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { getMyClasses } from '@/services/teacherService';

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const result = await getMyClasses({
    userId: req.user.sub,
    schoolId: req.user.schoolId,
  });

  return res.status(200).json(result);
}

export default withErrorHandler(requireAuth(requireRole('TEACHER')(handler)));
