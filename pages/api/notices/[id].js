/**
 * GET    /api/notices/:id  — fetch a single notice
 * PATCH  /api/notices/:id  — update title / message / audience / targeting
 * DELETE /api/notices/:id  — remove a notice
 *
 * ── Ownership rules ───────────────────────────────────────────────────────────
 *  SUPER_ADMIN / SCHOOL_ADMIN  can PATCH / DELETE any notice in the school
 *  TEACHER                     can PATCH / DELETE only their own notices
 *  PARENT / STUDENT            GET only; PATCH / DELETE returns 403
 *
 * ── GET access ────────────────────────────────────────────────────────────────
 *  The viewer filter (audience + class/section targeting) is applied so that
 *  a user cannot fetch a notice they would not see in the list.
 *
 * ── TEACHER re-targeting ──────────────────────────────────────────────────────
 *  If a TEACHER updates the classId of their own notice, the new classId must
 *  still be one of their assigned classes.  A PATCH that changes classId to a
 *  class they are not assigned to is rejected with 403.
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, updateNoticeSchema } from '@/validators/noticeValidator';
import {
  getNoticeById,
  updateNotice,
  deleteNotice,
  buildViewerFilter,
  validateTeacherCanPost,
} from '@/services/noticeService';
import Notice from '@/models/Notice';

const ADMIN_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN'];
const WRITE_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'];

async function handler(req, res) {
  await connectDB();

  const { id } = req.query;
  const { role } = req.user;
  const schoolFilter = getSchoolFilterAny(req.user, req.query);

  // ── GET ─────────────────────────────────────────────────────────────────────
  if (req.method === 'GET') {
    // Apply audience + targeting filter so callers can't fetch notices they
    // are not entitled to see by guessing IDs
    const viewerFilter = await buildViewerFilter(req.user, schoolFilter.schoolId);
    const filter = { ...schoolFilter, ...viewerFilter };
    const doc = await getNoticeById({ id, filter });
    return res.status(200).json({ data: doc });
  }

  // ── PATCH ───────────────────────────────────────────────────────────────────
  if (req.method === 'PATCH') {
    if (!WRITE_ROLES.includes(role)) {
      return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
    }

    // Fetch the notice (school-scoped only — no viewer filter for ownership check)
    const notice = await Notice.findOne({ _id: id, ...schoolFilter }).lean();
    if (!notice) {
      return res.status(404).json({ message: 'Notice not found' });
    }

    // Non-admin: may only edit their own notices
    if (!ADMIN_ROLES.includes(role) && notice.publishedBy.toString() !== req.user.sub) {
      return res.status(403).json({
        message: 'You can only edit your own notices',
        code: 'FORBIDDEN',
      });
    }

    const data = validate(req.body, updateNoticeSchema);

    // TEACHER: if classId is being changed, validate the new assignment
    if (role === 'TEACHER' && data.classId !== undefined) {
      const newClassId = data.classId ?? null;
      const newSectionId =
        data.sectionId !== undefined ? data.sectionId : notice.sectionId?.toString();

      await validateTeacherCanPost(
        req.user.sub,
        schoolFilter.schoolId,
        newClassId,
        newSectionId ?? undefined
      );
    }

    const doc = await updateNotice({ id, filter: schoolFilter, data });
    return res.status(200).json({ data: doc });
  }

  // ── DELETE ──────────────────────────────────────────────────────────────────
  if (req.method === 'DELETE') {
    if (!WRITE_ROLES.includes(role)) {
      return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
    }

    const notice = await Notice.findOne({ _id: id, ...schoolFilter }).lean();
    if (!notice) {
      return res.status(404).json({ message: 'Notice not found' });
    }

    // Non-admin: may only delete their own notices
    if (!ADMIN_ROLES.includes(role) && notice.publishedBy.toString() !== req.user.sub) {
      return res.status(403).json({
        message: 'You can only delete your own notices',
        code: 'FORBIDDEN',
      });
    }

    await deleteNotice({ id, filter: schoolFilter });
    return res.status(204).end();
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(
  requireAuth(
    requireRole(
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'TEACHER',
      'ACCOUNTANT',
      'RECEPTION',
      'PARENT',
      'STUDENT'
    )(handler)
  )
);
