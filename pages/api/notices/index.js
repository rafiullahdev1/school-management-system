/**
 * GET  /api/notices  — paginated list of notices visible to the caller
 * POST /api/notices  — publish a new notice
 *
 * ── Who can POST ──────────────────────────────────────────────────────────────
 *  SUPER_ADMIN / SCHOOL_ADMIN  any notice, any audience, school-wide or targeted
 *  TEACHER                     must include classId from their assignedSubjects;
 *                              cannot post school-wide (no classId) notices
 *  PARENT / STUDENT            read-only — POST returns 403
 *
 * ── Who can GET ───────────────────────────────────────────────────────────────
 *  All authenticated users for the school.
 *  Audience and class/section filtering is applied automatically via
 *  buildViewerFilter() — callers only see notices they are entitled to see.
 *
 * Query params (GET)
 * ──────────────────
 *  audience    ALL | TEACHERS | PARENTS | STUDENTS
 *  classId
 *  page, limit
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny, resolveSchoolIdAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, createNoticeSchema } from '@/validators/noticeValidator';
import {
  listNotices,
  createNotice,
  buildViewerFilter,
  validateTeacherCanPost,
} from '@/services/noticeService';

const POST_ALLOWED = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'];

async function handler(req, res) {
  await connectDB();

  const { role } = req.user;
  const schoolFilter = getSchoolFilterAny(req.user, req.query);

  // schoolId is required for audience-scoped viewer filter
  if (!schoolFilter.schoolId) {
    return res.status(400).json({ message: 'schoolId is required' });
  }

  // ── GET ─────────────────────────────────────────────────────────────────────
  if (req.method === 'GET') {
    const viewerFilter = await buildViewerFilter(req.user, schoolFilter.schoolId);
    const filter = { ...schoolFilter, ...viewerFilter };

    // Optional explicit filters on top of the audience filter
    if (req.query.audience) filter.audience = req.query.audience;
    if (req.query.classId) filter.classId = req.query.classId;

    const result = await listNotices({ filter, query: req.query });
    return res.status(200).json(result);
  }

  // ── POST ────────────────────────────────────────────────────────────────────
  if (req.method === 'POST') {
    if (!POST_ALLOWED.includes(role)) {
      return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
    }

    const schoolId = resolveSchoolIdAny(req.user, req.body);
    const data = validate(req.body, createNoticeSchema);

    // Teacher must target one of their assigned classes
    if (role === 'TEACHER') {
      await validateTeacherCanPost(req.user.sub, schoolId, data.classId, data.sectionId);
    }

    const doc = await createNotice({ schoolId, data, publishedBy: req.user.sub });
    return res.status(201).json({ data: doc });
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
