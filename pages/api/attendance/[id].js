/**
 * /api/attendance/[id]
 *
 * GET    — fetch a single attendance record (with full records[] populated)
 * PATCH  — update records and/or locked flag
 * DELETE — hard delete (admin only)
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | TEACHER
 *
 * Role behaviour
 * ──────────────
 *  TEACHER
 *    GET  — can only retrieve records they personally created (markedBy filter).
 *    PATCH — same scope restriction; cannot change locked flag (stripped before
 *            calling service); cannot modify locked records (service throws 403).
 *    DELETE — not permitted (403 returned before service call).
 *
 *  SCHOOL_ADMIN / SUPER_ADMIN
 *    Full access. Can toggle locked flag via PATCH body { locked: true/false }.
 *    Can bypass the lock (bypassLock=true) to edit records on locked documents.
 *    Can DELETE any attendance record in their school scope.
 *
 * PATCH body: { records?: [...], locked?: boolean }
 *   At least one field required (enforced by validator).
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, updateAttendanceSchema } from '@/validators/attendanceValidator';
import {
  getAttendanceById,
  updateAttendance,
  deleteAttendance,
} from '@/services/attendanceService';

async function handler(req, res) {
  await connectDB();

  const { id } = req.query;

  const isAdmin = ['SUPER_ADMIN', 'SCHOOL_ADMIN'].includes(req.user.role);
  const schoolFilter = getSchoolFilterAny(req.user, req.query);

  // TEACHER is restricted to records they marked; admins see all in school
  const filter = { ...schoolFilter };
  if (!isAdmin) filter.markedBy = req.user.sub;

  // ── GET ────────────────────────────────────────────────────────────────────
  if (req.method === 'GET') {
    const doc = await getAttendanceById({ id, filter });
    return res.status(200).json({ data: doc });
  }

  // ── PATCH ──────────────────────────────────────────────────────────────────
  if (req.method === 'PATCH') {
    const body = validate(req.body, updateAttendanceSchema);

    // Strip the locked flag for non-admin callers
    const locked = isAdmin ? body.locked : undefined;

    const doc = await updateAttendance({
      id,
      filter,
      records: body.records,
      locked,
      bypassLock: isAdmin,
    });
    return res.status(200).json({ data: doc });
  }

  // ── DELETE ─────────────────────────────────────────────────────────────────
  if (req.method === 'DELETE') {
    if (!isAdmin) {
      return res.status(403).json({
        message: 'Only administrators can delete attendance records',
        code: 'FORBIDDEN',
      });
    }
    // Admin delete is scoped by school only — not restricted to own markedBy
    await deleteAttendance({ id, filter: schoolFilter });
    return res.status(200).json({ message: 'Attendance record deleted successfully' });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER')(handler))
);
