/**
 * GET /api/teacher/metrics
 *
 * Dashboard metrics for the logged-in teacher.
 * Access: TEACHER
 *
 * Response 200:
 *  {
 *    teacher:               { _id, fullName, employeeId } | null,
 *    assignedClasses:       [{ classId, sectionId, subjects[] }],
 *    attendancePendingToday: [{ classId, sectionId }],
 *    marksPending:          [{ examId, classId, sectionId, subjectId, examDate, totalMarks }],
 *    todayTimetable:        [{ periodIndex, room, subject, cls, section }],
 *    todayDay:              'MON' | 'TUE' | …
 *  }
 *
 *  teacher === null means the User account has no linked Teacher profile yet.
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { getTeacherMetrics } from '@/services/dashboardService';

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }
  await connectDB();
  const { schoolId } = getSchoolFilterAny(req.user, req.query);
  if (!schoolId) return res.status(400).json({ message: 'schoolId is required' });

  const metrics = await getTeacherMetrics(req.user.sub, schoolId);
  return res.status(200).json(metrics);
}

export default withErrorHandler(requireAuth(requireRole('TEACHER')(handler)));
