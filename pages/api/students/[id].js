/**
 * /api/students/[id]
 *
 * GET    — fetch one student (fully populated)
 * PATCH  — partial update
 * DELETE — hard delete
 *
 * Role access
 * ───────────
 *  GET:          SUPER_ADMIN | SCHOOL_ADMIN | RECEPTION | TEACHER | PARENT
 *  PATCH/DELETE: SUPER_ADMIN | SCHOOL_ADMIN | RECEPTION
 *                (TEACHER / PARENT receive 403 on write attempts)
 *
 * PARENT filtering
 * ────────────────
 *  For GET requests by a PARENT user, assertStudentAccess() verifies the
 *  requested student is in their linkedStudents list before the DB query runs.
 *
 * Audit logging
 * ─────────────
 *  PATCH  → STUDENT_UPDATED  with before/after limited to changed fields only.
 *  DELETE → STUDENT_DELETED  with before = key identity fields.
 *  Both are fire-and-forget: logAudit() is NOT awaited so the response is
 *  never delayed by an audit write failure.
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, updateStudentSchema } from '@/validators/studentValidator';
import { getStudentById, updateStudent, deleteStudent } from '@/services/studentService';
import { assertStudentAccess } from '@/lib/roleFilter';
import { logAudit, AUDIT_ACTIONS } from '@/lib/auditLog';

const WRITE_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'RECEPTION'];

async function handler(req, res) {
  await connectDB();

  const { id } = req.query;
  const filter = getSchoolFilterAny(req.user, req.query);

  // ── GET ──────────────────────────────────────────────────────────────────────
  if (req.method === 'GET') {
    if (req.user.role === 'PARENT') {
      await assertStudentAccess(req.user.sub, id);
    }
    const doc = await getStudentById({ id, filter });
    return res.status(200).json({ data: doc });
  }

  // ── PATCH ─────────────────────────────────────────────────────────────────────
  if (req.method === 'PATCH') {
    if (!WRITE_ROLES.includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
    }

    const data = validate(req.body, updateStudentSchema);

    // ── Capture before-state for the audit diff ──────────────────────────────
    // Fetch only what we'll actually change so the audit entry is a focused
    // diff rather than a full document snapshot.
    const existing = await getStudentById({ id, filter });

    // before: only the keys present in the validated update payload
    const changedKeys = Object.keys(data);
    const before = Object.fromEntries(changedKeys.map((k) => [k, existing[k] ?? null]));

    // ── Perform the update ───────────────────────────────────────────────────
    const doc = await updateStudent({ id, filter, data });

    // after: same keys, taken from the freshly updated document
    const after = Object.fromEntries(changedKeys.map((k) => [k, doc[k] ?? null]));

    // ── Fire-and-forget audit log ────────────────────────────────────────────
    // logAudit() catches its own errors — this will never reject or throw.
    logAudit(req, {
      action: AUDIT_ACTIONS.STUDENT_UPDATED,
      targetModel: 'Student',
      targetId: doc._id,
      schoolId: doc.schoolId?.toString() ?? undefined,
      before,
      after,
    });

    return res.status(200).json({ data: doc });
  }

  // ── DELETE ───────────────────────────────────────────────────────────────────
  if (req.method === 'DELETE') {
    if (!WRITE_ROLES.includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
    }

    // Capture identity fields before the record is gone.
    const existing = await getStudentById({ id, filter });

    await deleteStudent({ id, filter, deletedBy: req.user.sub });

    // Log key identity fields so the record remains traceable after deletion.
    logAudit(req, {
      action: AUDIT_ACTIONS.STUDENT_DELETED,
      targetModel: 'Student',
      targetId: existing._id,
      schoolId: existing.schoolId?.toString() ?? undefined,
      before: {
        admissionNo: existing.admissionNo,
        fullName: existing.fullName,
        status: existing.status,
        classId: existing.classId,
        sectionId: existing.sectionId,
      },
      after: null,
    });

    return res.status(200).json({ message: 'Student deleted successfully' });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'RECEPTION', 'TEACHER', 'PARENT')(handler))
);
