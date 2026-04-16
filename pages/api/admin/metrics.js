/**
 * GET /api/admin/metrics
 *
 * Summary metrics for the admin dashboard.
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 *
 * Response 200:
 *  {
 *    totalStudents, totalTeachers,
 *    attendance: { today: { PRESENT, ABSENT, LATE, LEAVE, total, presentPct } },
 *    fees: { collectedToday, collectedThisMonth, dueInvoicesCount, totalDueAmount },
 *    totalUsers, activeUsers, inactiveUsers,
 *    usersByRole, totalSchools?, recentUsers[]
 *  }
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { getAdminMetrics } from '@/services/dashboardService';

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }
  await connectDB();
  const metrics = await getAdminMetrics(req.user.schoolId, req.user.role);
  return res.status(200).json(metrics);
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
