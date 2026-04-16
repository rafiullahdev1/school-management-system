/**
 * GET /api/payments  — paginated list of payments
 *
 * Access:
 *   SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT  — any payments in school scope
 *   PARENT  — payments for their linked students only
 *   STUDENT — their own payments only
 *
 * Query params
 * ────────────
 *  invoiceId
 *  studentId
 *  method       CASH | BANK | ONLINE
 *  page, limit
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { listPayments } from '@/services/paymentService';
import Parent from '@/models/Parent';
import Student from '@/models/Student';

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { role } = req.user;
  const schoolFilter = getSchoolFilterAny(req.user, req.query);
  const filter = { ...schoolFilter };

  if (role === 'PARENT') {
    const parent = await Parent.findOne({ userId: req.user.sub }).lean();
    if (!parent || parent.linkedStudents.length === 0) {
      return res.status(200).json({ data: [], total: 0, page: 1, limit: 20, pages: 0 });
    }
    filter.studentId = { $in: parent.linkedStudents.map((l) => l.studentId) };
  } else if (role === 'STUDENT') {
    const student = await Student.findOne({
      userId: req.user.sub,
      schoolId: schoolFilter.schoolId,
    })
      .select('_id')
      .lean();
    if (!student) {
      return res.status(200).json({ data: [], total: 0, page: 1, limit: 20, pages: 0 });
    }
    filter.studentId = student._id;
  }

  const result = await listPayments({ filter, query: req.query });
  return res.status(200).json(result);
}

export default withErrorHandler(
  requireAuth(
    requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'PARENT', 'STUDENT')(handler)
  )
);
