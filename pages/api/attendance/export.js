/**
 * GET /api/attendance/export
 *
 * Export attendance records as a CSV file.
 *
 * Query params
 * ────────────
 *  schoolId      — required for SUPER_ADMIN; ignored for school-scoped roles
 *  classId       — optional ObjectId filter
 *  sectionId     — optional ObjectId filter
 *  academicYearId — optional ObjectId filter
 *  from          — optional YYYY-MM-DD  (inclusive lower bound on date)
 *  to            — optional YYYY-MM-DD  (inclusive upper bound on date)
 *
 * Response 200  application/octet-stream
 *   Content-Disposition: attachment; filename="attendance-export-YYYY-MM-DD.csv"
 *   Body: CSV text
 *
 * CSV columns: date, class, section, admissionNo, studentName, status, note
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | TEACHER
 */

import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { exportAttendance } from '@/services/exportService';

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const filter = getSchoolFilterAny(req.user, req.query);
  const csv = await exportAttendance({ filter, query: req.query });

  const today = new Date().toISOString().slice(0, 10);
  const filename = `attendance-export-${today}.csv`;

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.status(200).send(csv);
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER')(handler))
);
