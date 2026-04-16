/**
 * GET /api/fees/receipts/:paymentId/pdf
 *
 * Stream a payment receipt PDF.
 *
 * Access:
 *   SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT  — any receipt in school scope
 *   PARENT  — only receipts for their linked students
 *   STUDENT — only their own receipts
 *
 * Strategy: compute all data first (errors produce JSON), then stream PDF.
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { getPaymentById } from '@/services/paymentService';
import { generateReceiptPDF } from '@/lib/receiptPdf';
import Parent from '@/models/Parent';
import Student from '@/models/Student';
import SchoolModel from '@/models/School';

// Disable Next.js body size limit — we're streaming a PDF
export const config = { api: { responseLimit: false } };

const MANAGE_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT'];

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { paymentId } = req.query;
  const { role } = req.user;
  const schoolFilter = getSchoolFilterAny(req.user, req.query);

  // 1. Fetch payment with all populated fields
  const payment = await getPaymentById({ id: paymentId, filter: schoolFilter });

  // 2. Role-based access guard
  if (!MANAGE_ROLES.includes(role)) {
    if (role === 'PARENT') {
      const parent = await Parent.findOne({ userId: req.user.sub }).lean();
      const isLinked = parent?.linkedStudents.some(
        (l) => l.studentId.toString() === payment.studentId?.toString()
      );
      if (!isLinked) {
        return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
      }
    }

    if (role === 'STUDENT') {
      const student = await Student.findOne({
        userId: req.user.sub,
        schoolId: schoolFilter.schoolId,
      })
        .select('_id')
        .lean();
      if (!student || student._id.toString() !== payment.studentId?.toString()) {
        return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
      }
    }
  }

  // 3. Fetch school details for the PDF header
  const schoolId = payment.schoolId ?? schoolFilter.schoolId;
  const school = schoolId
    ? await SchoolModel.findById(schoolId).select('name address contactPhone contactEmail').lean()
    : null;

  // 4. Extract student + invoice from populated payment
  const paymentStudent = payment.studentId ?? {};
  const invoice = payment.invoiceId ?? {};

  // 5. Enrich student with populated class + section names
  const studentFull = paymentStudent._id
    ? await Student.findById(paymentStudent._id)
        .select('classId sectionId')
        .populate([
          { path: 'classId', select: 'name' },
          { path: 'sectionId', select: 'name' },
        ])
        .lean()
    : null;

  const student = {
    ...paymentStudent,
    classId: studentFull?.classId ?? null,
    sectionId: studentFull?.sectionId ?? null,
  };

  // 6. Stream the PDF
  const filename = `receipt-${payment.receiptNo}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);

  generateReceiptPDF({ school, student, invoice, payment }, res);
}

export default withErrorHandler(
  requireAuth(
    requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'PARENT', 'STUDENT')(handler)
  )
);
