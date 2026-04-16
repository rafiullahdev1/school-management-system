/**
 * GET /api/invoices/export
 *
 * Export fee dues as an Excel (XLSX) file.
 *
 * Query params
 * ────────────
 *  schoolId      — required for SUPER_ADMIN; ignored for school-scoped roles
 *  status        — optional  DUE | OVERDUE | PARTIAL | PAID | ALL
 *                  Default (when omitted): DUE, OVERDUE, and PARTIAL invoices
 *  academicYearId — optional ObjectId filter
 *  classId       — optional ObjectId filter
 *  sectionId     — optional ObjectId filter
 *  month         — optional string filter  (e.g. "2024-03")
 *
 * Response 200  application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
 *   Content-Disposition: attachment; filename="fee-dues-YYYY-MM-DD.xlsx"
 *   Body: XLSX workbook buffer
 *
 * XLSX sheet "Fee Dues" columns:
 *   Admission No, Student Name, Class, Section, Month/Term,
 *   Net Amount, Paid Amount, Due Amount, Status, Due Date, Notes
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT
 */

import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { exportFeeDues } from '@/services/exportService';

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const filter = getSchoolFilterAny(req.user, req.query);
  const buffer = await exportFeeDues({ filter, query: req.query });

  const today = new Date().toISOString().slice(0, 10);
  const filename = `fee-dues-${today}.xlsx`;

  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.status(200).send(buffer);
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT')(handler))
);
