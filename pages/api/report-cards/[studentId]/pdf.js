/**
 * GET /api/report-cards/:studentId/pdf?examId=
 *
 * Streams a PDF report card directly to the HTTP response.
 *
 * All heavy computation (DB queries, grade resolution) happens before the
 * first byte is written so that errors produce a proper JSON 4xx/5xx
 * response rather than a corrupted PDF stream.
 *
 * Required query params:
 *   examId      ID of the Exam record
 *
 * Optional query params:
 *   schoolId    Required for SUPER_ADMIN (otherwise inferred from JWT)
 *
 * Role access
 * ───────────
 *  SUPER_ADMIN / SCHOOL_ADMIN / TEACHER
 *    Can generate report cards for any student within their school scope.
 *
 *  PARENT
 *    Can only generate report cards for students linked to their account.
 *    Unlinked student IDs → 403.
 *
 * Response headers (on success)
 *   Content-Type:        application/pdf
 *   Content-Disposition: attachment; filename="report-card-<name>-<exam>.pdf"
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { computeReportCard } from '@/services/reportCardService';
import { generateReportCardPDF } from '@/lib/reportCardPdf';
import Parent from '@/models/Parent';

/** Disable the default Next.js response body limit for streaming PDFs */
export const config = {
  api: { responseLimit: false },
};

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { studentId } = req.query;
  const { examId } = req.query;

  if (!examId) {
    return res.status(400).json({ message: 'examId query param is required' });
  }

  // ── Resolve school scope ───────────────────────────────────────────────────
  const schoolFilter = getSchoolFilterAny(req.user, req.query);
  const schoolId = schoolFilter.schoolId ?? req.query.schoolId;

  if (!schoolId) {
    return res.status(400).json({ message: 'schoolId is required for SUPER_ADMIN' });
  }

  // ── PARENT access check ────────────────────────────────────────────────────
  if (req.user.role === 'PARENT') {
    const parent = await Parent.findOne({ userId: req.user.sub }).lean();

    const isLinked = parent?.linkedStudents?.some((l) => l.studentId.toString() === studentId);

    if (!isLinked) {
      return res.status(403).json({
        message: 'You can only generate report cards for your linked students',
        code: 'FORBIDDEN',
      });
    }
  }

  // ── Compute report card data (may throw 404/422 — caught by withErrorHandler) ─
  const data = await computeReportCard({ studentId, examId, schoolId });

  // ── Build safe filename ────────────────────────────────────────────────────
  const safeName = (data.student.fullName ?? 'Student').replace(/\s+/g, '_');
  const safeExam = (data.exam.name ?? 'Exam').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `report-card_${safeName}_${safeExam}.pdf`;

  // ── Stream PDF response ────────────────────────────────────────────────────
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  generateReportCardPDF(data, res);
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'PARENT')(handler))
);
