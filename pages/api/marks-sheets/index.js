/**
 * /api/marks-sheets
 *
 * GET  — list marks sheets scoped to this school (filter by examId / classId /
 *         sectionId / subjectId via query params)
 * POST — create-or-update a marks sheet for one subject paper (transactional)
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * This route is the reference example for MongoDB transaction usage.
 * The POST handler delegates to marksService.upsertMarksSheet() which wraps
 * all DB writes in a session.withTransaction() call via lib/withTransaction.js.
 *
 * What the transaction guarantees
 * ────────────────────────────────
 *  1. No duplicate MarksSheet documents — the check-then-create is atomic.
 *  2. Concurrent submissions for the same paper:
 *       - Second request → WriteConflict → retry → reads updated doc → updates it.
 *  3. Partial writes are impossible — if save() throws after create() succeeds,
 *     the entire transaction rolls back.
 *
 * Role access
 * ───────────
 *  GET:  SUPER_ADMIN | SCHOOL_ADMIN | TEACHER
 *  POST: SUPER_ADMIN | SCHOOL_ADMIN | TEACHER
 *        (TEACHER can only submit marks for their own assigned sections;
 *         this check is done below before calling the service)
 *
 * Body (POST)
 * ───────────
 *  examId     string   required
 *  classId    string   required
 *  sectionId  string   required
 *  subjectId  string   required
 *  entries    array    required  — [{ studentId, obtainedMarks?, isAbsent?, note? }]
 *
 * Errors
 * ──────
 *  400  — validation error (bad ObjectId, score > totalMarks, etc.)
 *  403  — teacher not assigned to the requested class/section
 *  404  — exam or exam schedule not found
 *  405  — method not allowed
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny, resolveSchoolIdAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, upsertMarksSheetSchema } from '@/validators/marksValidator';
import { listMarksSheets, upsertMarksSheet } from '@/services/marksService';
import Teacher from '@/models/Teacher';
import MarksSheet from '@/models/MarksSheet';
import { logAudit, AUDIT_ACTIONS } from '@/lib/auditLog';

async function handler(req, res) {
  await connectDB();

  // ── GET ────────────────────────────────────────────────────────────────────
  if (req.method === 'GET') {
    const schoolFilter = getSchoolFilterAny(req.user, req.query);
    const result = await listMarksSheets({ filter: schoolFilter, query: req.query });
    return res.status(200).json(result);
  }

  // ── POST (upsert) ──────────────────────────────────────────────────────────
  if (req.method === 'POST') {
    const schoolId = resolveSchoolIdAny(req.user, req.body);
    const data = validate(req.body, upsertMarksSheetSchema);

    // TEACHER: verify they are assigned to the requested class/section.
    // This gate runs before the transaction is opened so the 403 is fast.
    if (req.user.role === 'TEACHER') {
      const teacher = await Teacher.findOne({
        userId: req.user.sub,
        schoolId,
        isActive: true,
        assignedSubjects: {
          $elemMatch: { classId: data.classId, sectionId: data.sectionId },
        },
      })
        .select('_id')
        .lean();

      if (!teacher) {
        return res.status(403).json({
          message: 'You are not assigned to this class/section',
          code: 'FORBIDDEN',
        });
      }
    }

    // Determine create vs update BEFORE the upsert so we can set the right
    // audit action. One fast indexed read — the upsert itself is transactional.
    const existingSheet = await MarksSheet.findOne({
      examId: data.examId,
      classId: data.classId,
      sectionId: data.sectionId,
      subjectId: data.subjectId,
    })
      .select('_id')
      .lean();
    const isNew = !existingSheet;

    // Delegate to the transactional service function.
    const sheet = await upsertMarksSheet({
      schoolId,
      data,
      enteredBy: req.user.sub,
    });

    logAudit(req, {
      action: isNew ? AUDIT_ACTIONS.MARKS_CREATED : AUDIT_ACTIONS.MARKS_UPDATED,
      targetModel: 'MarksSheet',
      targetId: sheet._id,
      schoolId,
      after: {
        examId: data.examId,
        classId: data.classId,
        sectionId: data.sectionId,
        subjectId: data.subjectId,
        entryCount: data.entries.length,
      },
    });

    return res.status(201).json({ data: sheet });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER')(handler))
);
