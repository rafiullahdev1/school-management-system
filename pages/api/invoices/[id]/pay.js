/**
 * POST /api/invoices/:id/pay
 *
 * Record a payment against an invoice.
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT
 *
 * Body:
 *   amount   required  — positive number, must not exceed dueAmount
 *   method   required  — "CASH" | "BANK" | "ONLINE"
 *   notes    optional  — max 500 chars
 *
 * Response 201: created Payment document (with invoice + student populated)
 *
 * Errors:
 *   404  — invoice not found
 *   409  — invoice already fully paid
 *   400  — payment amount exceeds due amount
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, createPaymentSchema } from '@/validators/feeValidator';
import { getInvoiceById } from '@/services/feeService';
import { createPayment } from '@/services/paymentService';
import { logAudit, AUDIT_ACTIONS } from '@/lib/auditLog';

async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { id: invoiceId } = req.query;
  const schoolFilter = getSchoolFilterAny(req.user, req.query);

  // Fetch invoice first to extract studentId and verify school scope
  const invoice = await getInvoiceById({ id: invoiceId, filter: schoolFilter });
  const schoolId = schoolFilter.schoolId ?? invoice.schoolId?.toString();
  const studentId = invoice.studentId?._id?.toString() ?? invoice.studentId?.toString();

  const data = validate(req.body, createPaymentSchema);

  const payment = await createPayment({
    schoolId,
    invoiceId,
    studentId,
    data,
    receivedBy: req.user.sub,
  });

  // Fire-and-forget: log after the transaction has committed.
  logAudit(req, {
    action: AUDIT_ACTIONS.PAYMENT_CREATED,
    targetModel: 'Payment',
    targetId: payment._id,
    schoolId,
    after: {
      invoiceId,
      studentId,
      amount: payment.amount,
      method: payment.method,
      receiptNo: payment.receiptNo,
    },
  });

  return res.status(201).json({ data: payment });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT')(handler))
);
