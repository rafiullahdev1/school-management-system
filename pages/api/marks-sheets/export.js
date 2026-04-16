/**
 * GET /api/marks-sheets/export
 *
 * Export marks sheet entries as a CSV file.
 *
 * Query params
 * ────────────
 *  schoolId  — required for SUPER_ADMIN; ignored for school-scoped roles
 *  examId    — optional ObjectId filter
 *  classId   — optional ObjectId filter
 *  sectionId — optional ObjectId filter
 *  subjectId — optional ObjectId filter
 *
 * Response 200  text/csv
 *   Content-Disposition: attachment; filename="marks-export-YYYY-MM-DD.csv"
 *   Body: CSV text
 *
 * CSV columns: exam, class, section, subject, admissionNo, studentName,
 *              obtainedMarks, totalMarks, passingMarks, isAbsent, note
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | TEACHER
 */

import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { exportMarks } from '@/services/exportService';

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const filter = getSchoolFilterAny(req.user, req.query);
  const csv = await exportMarks({ filter, query: req.query });

  const today = new Date().toISOString().slice(0, 10);
  const filename = `marks-export-${today}.csv`;

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.status(200).send(csv);
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER')(handler))
);
