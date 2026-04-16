/**
 * GET    /api/invoices/:id  — fetch invoice with line items
 * PATCH  /api/invoices/:id  — update items / discounts / dueDate / notes
 * DELETE /api/invoices/:id  — delete (blocked if payments exist)
 *
 * Access:
 *   SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT  — full CRUD
 *   PARENT  — GET only, only for linked students
 *   STUDENT — GET only, only their own invoice
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, updateInvoiceSchema } from '@/validators/feeValidator';
import {
  getInvoiceById,
  updateInvoice,
  deleteInvoice,
  restoreInvoice,
} from '@/services/feeService';
import Parent from '@/models/Parent';
import Student from '@/models/Student';
import { logAudit, AUDIT_ACTIONS } from '@/lib/auditLog';

const MANAGE_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT'];

async function handler(req, res) {
  await connectDB();

  const { id } = req.query;
  const { role } = req.user;
  const isManager = MANAGE_ROLES.includes(role);
  const schoolFilter = getSchoolFilterAny(req.user, req.query);

  // ── GET ─────────────────────────────────────────────────────────────────────
  if (req.method === 'GET') {
    const doc = await getInvoiceById({ id, filter: schoolFilter });

    // PARENT: may only view invoices for their linked students
    if (role === 'PARENT') {
      const parent = await Parent.findOne({ userId: req.user.sub }).lean();
      const isLinked = parent?.linkedStudents.some(
        (l) => l.studentId.toString() === doc.studentId?.toString()
      );
      if (!isLinked) {
        return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
      }
    }

    // STUDENT: may only view their own invoice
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

    return res.status(200).json({ data: doc });
  }

  // ── PATCH ───────────────────────────────────────────────────────────────────
  if (req.method === 'PATCH') {
    if (!isManager) {
      return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
    }
    const data = validate(req.body, updateInvoiceSchema);

    // Capture status/amounts before the update so the audit diff is meaningful.
    const existing = await getInvoiceById({ id, filter: schoolFilter });
    const doc = await updateInvoice({ id, filter: schoolFilter, data });

    logAudit(req, {
      action: AUDIT_ACTIONS.INVOICE_UPDATED,
      targetModel: 'Invoice',
      targetId: doc._id,
      schoolId: doc.schoolId?.toString() ?? undefined,
      before: {
        status: existing.status,
        netAmount: existing.netAmount,
        dueAmount: existing.dueAmount,
        dueDate: existing.dueDate,
      },
      after: {
        status: doc.status,
        netAmount: doc.netAmount,
        dueAmount: doc.dueAmount,
        dueDate: doc.dueDate,
      },
    });

    return res.status(200).json({ data: doc });
  }

  // ── DELETE ──────────────────────────────────────────────────────────────────
  if (req.method === 'DELETE') {
    if (!isManager) {
      return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
    }

    // Capture identity before deletion so the audit entry remains traceable.
    const existing = await getInvoiceById({ id, filter: schoolFilter });
    await deleteInvoice({ id, filter: schoolFilter, deletedBy: req.user.sub });

    logAudit(req, {
      action: AUDIT_ACTIONS.INVOICE_VOIDED,
      targetModel: 'Invoice',
      targetId: existing._id,
      schoolId: existing.schoolId?.toString() ?? undefined,
      before: {
        studentId: existing.studentId,
        netAmount: existing.netAmount,
        paidAmount: existing.paidAmount,
        status: existing.status,
        month: existing.month ?? null,
      },
      after: null,
    });

    return res.status(204).end();
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(
  requireAuth(
    requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'PARENT', 'STUDENT')(handler)
  )
);
