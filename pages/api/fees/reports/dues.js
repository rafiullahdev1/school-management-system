/**
 * GET /api/fees/reports/dues
 *
 * Paginated list of invoices with outstanding balances (dueAmount > 0).
 * Each invoice is annotated with a dynamic `isOverdue` flag based on current
 * date vs dueDate, regardless of the stored status field.
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT
 *
 * Optional query params:
 *   classId, sectionId, academicYearId, month (YYYY-MM), page, limit
 *
 * Response:
 * {
 *   data: [...invoices with isOverdue],
 *   total, page, limit, pages,
 *   totalDueAmount
 * }
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { getDuesReport } from '@/services/paymentService';

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const schoolFilter = getSchoolFilterAny(req.user, req.query);
  if (!schoolFilter.schoolId) {
    return res.status(400).json({ message: 'schoolId is required' });
  }

  const result = await getDuesReport({
    schoolId: schoolFilter.schoolId,
    query: req.query,
  });
  return res.status(200).json(result);
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT')(handler))
);
