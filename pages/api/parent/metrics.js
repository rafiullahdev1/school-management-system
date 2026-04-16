/**
 * GET /api/parent/metrics
 *
 * Dashboard metrics for the logged-in parent.
 * Access: PARENT
 *
 * Response 200:
 *  {
 *    parent:   { fullName } | null,
 *    children: [{
 *      student:      { _id, fullName, admissionNo, classId, sectionId, status },
 *      feeDue:       { totalDue, invoiceCount },
 *      attendance:   { total, PRESENT, ABSENT, LATE, LEAVE, presentPct },
 *      latestResult: { examName, examType, subjectName, obtainedMarks } | null,
 *    }],
 *    summary: { totalChildren, totalFeeDue },
 *  }
 *
 *  parent === null means no Parent record is linked to this User account.
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { getParentMetrics } from '@/services/dashboardService';

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }
  await connectDB();
  const { schoolId } = getSchoolFilterAny(req.user, req.query);
  if (!schoolId) return res.status(400).json({ message: 'schoolId is required' });

  const metrics = await getParentMetrics(req.user.sub, schoolId);
  return res.status(200).json(metrics);
}

export default withErrorHandler(requireAuth(requireRole('PARENT')(handler)));
