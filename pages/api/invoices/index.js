/**
 * GET  /api/invoices  — paginated list of invoices
 * POST /api/invoices  — create a manual invoice
 *
 * Access:
 *   SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT  — full access
 *   PARENT  — sees invoices for their linked students only
 *   STUDENT — sees their own invoices only
 *
 * Query params (GET)
 * ──────────────────
 *  studentId, academicYearId, classId, sectionId,
 *  month (YYYY-MM), termId, status, page, limit
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny, resolveSchoolIdAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, createInvoiceSchema } from '@/validators/feeValidator';
import { listInvoices, createInvoice } from '@/services/feeService';
import Parent from '@/models/Parent';
import Student from '@/models/Student';

const MANAGE_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT'];

async function handler(req, res) {
  await connectDB();

  const { role } = req.user;
  const isManager = MANAGE_ROLES.includes(role);

  // ── GET ─────────────────────────────────────────────────────────────────────
  if (req.method === 'GET') {
    const schoolFilter = getSchoolFilterAny(req.user, req.query);
    const filter = { ...schoolFilter };

    if (role === 'PARENT') {
      const parent = await Parent.findOne({ userId: req.user.sub }).lean();
      if (!parent || parent.linkedStudents.length === 0) {
        return res.status(200).json({ data: [], total: 0, page: 1, limit: 20, pages: 0 });
      }
      const ids = parent.linkedStudents.map((l) => l.studentId);
      filter.studentId = { $in: ids };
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

    const result = await listInvoices({ filter, query: req.query });
    return res.status(200).json(result);
  }

  // ── POST ────────────────────────────────────────────────────────────────────
  if (req.method === 'POST') {
    if (!isManager) {
      return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
    }
    const schoolId = resolveSchoolIdAny(req.user, req.body);
    const data = validate(req.body, createInvoiceSchema);
    const doc = await createInvoice({ schoolId, data });
    return res.status(201).json({ data: doc });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(
  requireAuth(
    requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'PARENT', 'STUDENT')(handler)
  )
);
