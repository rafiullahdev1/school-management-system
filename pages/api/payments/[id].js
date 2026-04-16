/**
 * GET /api/payments/:id  — fetch a single payment with invoice + student
 *
 * Access:
 *   SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT  — any payment in school scope
 *   PARENT  — only payments for their linked students
 *   STUDENT — only their own payment
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { getPaymentById } from '@/services/paymentService';
import Parent from '@/models/Parent';
import Student from '@/models/Student';

const MANAGE_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT'];

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { id } = req.query;
  const { role } = req.user;
  const schoolFilter = getSchoolFilterAny(req.user, req.query);

  const doc = await getPaymentById({ id, filter: schoolFilter });

  if (!MANAGE_ROLES.includes(role)) {
    // PARENT: verify student is linked
    if (role === 'PARENT') {
      const parent = await Parent.findOne({ userId: req.user.sub }).lean();
      const isLinked = parent?.linkedStudents.some(
        (l) => l.studentId.toString() === doc.studentId?.toString()
      );
      if (!isLinked) {
        return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
      }
    }

    // STUDENT: verify it's their own payment
    if (role === 'STUDENT') {
      const student = await Student.findOne({
        userId: req.user.sub,
        schoolId: schoolFilter.schoolId,
      })
        .select('_id')
        .lean();
      if (!student || student._id.toString() !== doc.studentId?.toString()) {
        return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
      }
    }
  }

  return res.status(200).json({ data: doc });
}

export default withErrorHandler(
  requireAuth(
    requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'PARENT', 'STUDENT')(handler)
  )
);
