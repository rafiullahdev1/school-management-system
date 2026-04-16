/**
 * GET /api/fees/challans/pdf
 *
 * Generate a printable fee challan sheet for a class/section.
 * Returns a PDF with 2 challans per page — one per student invoice.
 *
 * Query params
 * ────────────
 *  classId        required  — ObjectId of the class
 *  sectionId      optional  — restrict to one section
 *  month          optional* — YYYY-MM  (billing month)
 *  termId         optional* — ObjectId (term-based billing)
 *  academicYearId optional  — narrow to a specific year
 *
 *  * exactly one of month / termId is required
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import Invoice from '@/models/Invoice';
import Class from '@/models/Class';
import SchoolModel from '@/models/School';
import { generateChallanPDF } from '@/lib/challanPdf';

export const config = { api: { responseLimit: false } };

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { classId, sectionId, month, termId, academicYearId } = req.query;

  // ── Validate required params ────────────────────────────────────────────
  if (!classId) {
    return res.status(400).json({ message: 'classId is required' });
  }
  if (!month && !termId) {
    return res.status(400).json({ message: 'Either month or termId is required' });
  }

  // ── Resolve schoolId from the class itself (works for all roles) ────────
  const cls = await Class.findById(classId).select('schoolId name').lean();
  if (!cls) return res.status(404).json({ message: 'Class not found' });

  const schoolId = cls.schoolId.toString();

  // ── Build invoice filter ────────────────────────────────────────────────
  const filter = { schoolId, classId, isDeleted: false };
  if (sectionId) filter.sectionId = sectionId;
  if (month) filter.month = month;
  if (termId) filter.termId = termId;
  if (academicYearId) filter.academicYearId = academicYearId;

  // ── Query invoices with full student/class/section populate ─────────────
  const invoices = await Invoice.find(filter)
    .populate({ path: 'studentId', select: 'fullName admissionNo guardianContacts' })
    .populate({ path: 'classId', select: 'name' })
    .populate({ path: 'sectionId', select: 'name' })
    .populate({ path: 'termId', select: 'name' })
    .populate({ path: 'academicYearId', select: 'name' })
    .sort({ 'studentId.fullName': 1 })
    .lean();

  if (invoices.length === 0) {
    return res.status(404).json({
      message:
        'No invoices found for the selected filters. Generate invoices for this class first.',
    });
  }

  // ── Fetch school for the challan header ──────────────────────────────────
  const school = await SchoolModel.findById(schoolId)
    .select('name address contactPhone contactEmail')
    .lean();

  // ── Build challan data ───────────────────────────────────────────────────
  const challans = invoices.map((inv) => ({
    student: inv.studentId ?? {},
    classSection: [inv.classId?.name, inv.sectionId?.name].filter(Boolean).join(' – ') || '—',
    invoice: {
      month: inv.month,
      termName: inv.termId?.name,
      academicYear: inv.academicYearId?.name,
      dueDate: inv.dueDate,
      status: inv.status,
      netAmount: inv.netAmount,
      paidAmount: inv.paidAmount,
      dueAmount: inv.dueAmount,
      items: inv.items ?? [],
    },
  }));

  // ── Stream the PDF ───────────────────────────────────────────────────────
  const label = month ?? termId ?? 'export';
  const filename = `fee-challans-${label}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);

  generateChallanPDF({ school, challans }, res);
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT')(handler))
);
