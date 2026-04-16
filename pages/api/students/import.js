/**
 * POST /api/students/import
 *
 * Bulk-import students from a CSV file.
 *
 * Content-Type: multipart/form-data
 * Field name:   file
 * Max size:     10 MB
 *
 * CSV format
 * ──────────
 *  First row must be a header row.  Column names are case-insensitive and
 *  spaces/underscores are ignored.
 *
 *  Required columns:
 *    admissionNo, fullName, dob, gender, academicYear, class, section
 *
 *  Optional columns:
 *    address, city, status,
 *    guardianName, guardianPhone, guardianRelation,
 *    guardian1Name, guardian1Phone, guardian1Relation,
 *    guardian2Name, guardian2Phone, guardian2Relation
 *
 *  dob formats: YYYY-MM-DD or DD/MM/YYYY
 *  gender:      MALE | FEMALE | OTHER (or M | F | O)
 *  status:      ACTIVE | TRANSFERRED | ALUMNI | DROPPED  (default: ACTIVE)
 *  academicYear / class / section  must exactly match existing names in this school.
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | RECEPTION
 *
 * Response 200:
 *   { data: { total, created, skipped, errors: [{ row, message }] } }
 *
 * Errors:
 *   400  — no file, missing required columns, or row limit exceeded
 *   413  — file exceeds 10 MB
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, resolveSchoolIdAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { createMemoryUploader } from '@/lib/upload';
import { parseCSV } from '@/lib/csv';
import { importStudents } from '@/services/importService';

// ── Disable Next.js body parser — multer reads the multipart stream ───────────
export const config = { api: { bodyParser: false } };

const uploader = createMemoryUploader({ field: 'file', maxSizeBytes: 10 * 1024 * 1024 });

async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  // ── 1. Parse the uploaded CSV file ─────────────────────────────────────────
  await uploader(req, res);

  if (!req.file) {
    return res.status(400).json({
      message:
        'No file provided. Send a multipart/form-data POST with a "file" field containing the CSV.',
    });
  }

  const rows = parseCSV(req.file.buffer);

  if (rows.length === 0) {
    return res.status(400).json({ message: 'CSV is empty or contains only a header row.' });
  }

  // ── 2. Resolve school and run the import ────────────────────────────────────
  const schoolId = resolveSchoolIdAny(req.user, req.body);

  const stats = await importStudents({
    schoolId,
    rows,
    createdBy: req.user.sub,
  });

  // Always return 200 — partial success is success.
  // The caller inspects stats.errors[] for row-level failures.
  return res.status(200).json({ data: stats });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'RECEPTION')(handler))
);
