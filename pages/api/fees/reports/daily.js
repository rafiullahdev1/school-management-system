/**
 * GET /api/fees/reports/daily
 *
 * Daily fee collection report for a single calendar date.
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT
 *
 * Required query params:
 *   date   YYYY-MM-DD
 *
 * Response:
 * {
 *   date,
 *   summary: { totalAmount, count, byMethod: { CASH, BANK, ONLINE } },
 *   payments: [ ...populated payment docs ]
 * }
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { getDailyReport } from '@/services/paymentService';

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { date } = req.query;
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ message: 'date is required (YYYY-MM-DD)' });
  }

  const schoolFilter = getSchoolFilterAny(req.user, req.query);
  if (!schoolFilter.schoolId) {
    return res.status(400).json({ message: 'schoolId is required' });
  }

  const result = await getDailyReport({ schoolId: schoolFilter.schoolId, date });
  return res.status(200).json({ data: result });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT')(handler))
);
