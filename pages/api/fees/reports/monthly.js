/**
 * GET /api/fees/reports/monthly
 *
 * Monthly financial summary for a billing month.
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT
 *
 * Required query params:
 *   month   YYYY-MM
 *
 * Response:
 * {
 *   month,
 *   invoiceSummary:    { invoiceCount, totalInvoiced, totalCollected, totalDue,
 *                        PAID, PARTIAL, DUE, OVERDUE },
 *   collectionSummary: { paymentCount, totalReceived, byMethod: { CASH, BANK, ONLINE } },
 *   collectionRate:    number | null   — % of invoiced amount collected
 * }
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { getMonthlyReport } from '@/services/paymentService';

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { month } = req.query;
  if (!month || !/^\d{4}-\d{2}$/.test(month)) {
    return res.status(400).json({ message: 'month is required (YYYY-MM)' });
  }

  const schoolFilter = getSchoolFilterAny(req.user, req.query);
  if (!schoolFilter.schoolId) {
    return res.status(400).json({ message: 'schoolId is required' });
  }

  const result = await getMonthlyReport({ schoolId: schoolFilter.schoolId, month });
  return res.status(200).json({ data: result });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT')(handler))
);
