/**
 * GET /api/fees/reports/ledger
 *
 * Chronological debit/credit statement for one student.
 *   Debits  = invoices (netAmount charged)
 *   Credits = payments made
 *   Each entry carries a running balance (positive = amount still owed).
 *
 * Access:
 *   SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT  — any student in school scope
 *   PARENT  — only for their linked students
 *   STUDENT — only their own ledger
 *
 * Required query param:
 *   studentId
 *
 * Response:
 * {
 *   data: {
 *     student: { fullName, admissionNo, classId, sectionId },
 *     summary: { totalInvoiced, totalPaid, balance },
 *     entries: [{ date, type, description, debit, credit, balance, ref }]
 *   }
 * }
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { getLedger } from '@/services/paymentService';
import Parent from '@/models/Parent';
import Student from '@/models/Student';

const MANAGE_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT'];

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { studentId } = req.query;
  if (!studentId) {
    return res.status(400).json({ message: 'studentId is required' });
  }

  const { role } = req.user;
  const schoolFilter = getSchoolFilterAny(req.user, req.query);
  if (!schoolFilter.schoolId) {
    return res.status(400).json({ message: 'schoolId is required' });
  }

  // ── Role-based access check ────────────────────────────────────────────────
  if (!MANAGE_ROLES.includes(role)) {
    if (role === 'PARENT') {
      const parent = await Parent.findOne({ userId: req.user.sub }).lean();
      const isLinked = parent?.linkedStudents.some((l) => l.studentId.toString() === studentId);
      if (!isLinked) {
        return res.status(403).json({
          message: 'This student is not linked to your account',
          code: 'FORBIDDEN',
        });
      }
    } else if (role === 'STUDENT') {
      const student = await Student.findOne({
        userId: req.user.sub,
        schoolId: schoolFilter.schoolId,
      })
        .select('_id')
        .lean();
      if (!student || student._id.toString() !== studentId) {
        return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
      }
    }
  }

  const result = await getLedger({ schoolId: schoolFilter.schoolId, studentId });
  return res.status(200).json({ data: result });
}

export default withErrorHandler(
  requireAuth(
    requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'PARENT', 'STUDENT')(handler)
  )
);
