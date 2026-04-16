/**
 * services/noticeService.js
 *
 * Business logic for the Notices module.
 *
 * Audience visibility
 * ───────────────────
 *  buildViewerFilter(user, schoolId)
 *    Returns a Mongoose filter that restricts notices to those the caller
 *    is entitled to see.  Admins see everything; all other roles get an
 *    audience filter plus (for TEACHER / PARENT / STUDENT) a class/section
 *    targeting filter.
 *
 *  Class/section targeting semantics:
 *    - classId absent on a notice  → school-wide; visible to everyone in the audience
 *    - classId present             → visible only to users related to that class
 *    - sectionId additionally set  → further narrowed to that section
 *
 * Teacher posting rules
 * ─────────────────────
 *  validateTeacherCanPost(userId, schoolId, classId, sectionId)
 *    Teachers MUST supply a classId that appears in their assignedSubjects.
 *    If sectionId is also supplied, the class/section pair must match.
 *    Throws 403 on any violation.
 */
import Notice from '@/models/Notice';
import Teacher from '@/models/Teacher';
import Parent from '@/models/Parent';
import Student from '@/models/Student';
import { getPagination } from '@/lib/helpers';

// ─── Error factories ──────────────────────────────────────────────────────────

function notFound(msg = 'Notice not found') {
  return Object.assign(new Error(msg), { status: 404 });
}
function forbidden(msg) {
  return Object.assign(new Error(msg), { status: 403 });
}

// ─── Populate spec ────────────────────────────────────────────────────────────

const NOTICE_POPULATE = [
  { path: 'publishedBy', select: 'name email role' },
  { path: 'classId', select: 'name' },
  { path: 'sectionId', select: 'name' },
];

// ─── Audience → allowed audience values per role ──────────────────────────────

const ROLE_AUDIENCES = {
  SUPER_ADMIN: null, // null = no restriction (see all)
  SCHOOL_ADMIN: null,
  TEACHER: ['ALL', 'TEACHERS'],
  ACCOUNTANT: ['ALL', 'TEACHERS'],
  RECEPTION: ['ALL', 'TEACHERS'],
  PARENT: ['ALL', 'PARENTS'],
  STUDENT: ['ALL', 'STUDENTS'],
};

// ─── Viewer filter ────────────────────────────────────────────────────────────

/**
 * Build a MongoDB filter that restricts notices to those visible to `user`.
 * Must be called after connectDB() — it executes DB queries for non-admin roles.
 *
 * @param {{ role: string, sub: string }} user    decoded JWT payload
 * @param {string|null}                  schoolId  resolved school ID
 * @returns {Promise<object>}  ready filter fragment (merged with schoolFilter by caller)
 */
export async function buildViewerFilter(user, schoolId) {
  const allowedAudiences = ROLE_AUDIENCES[user.role];

  // Admins see everything in the school scope — no extra filter needed
  if (allowedAudiences === null) return {};

  const audienceFilter = { audience: { $in: allowedAudiences } };

  // ACCOUNTANT / RECEPTION are school-wide staff — no class/section constraint
  if (!['TEACHER', 'PARENT', 'STUDENT'].includes(user.role)) {
    return audienceFilter;
  }

  // ── Resolve which classIds / sectionIds the viewer is associated with ──────
  const classIds = [];
  const sectionIds = [];

  if (user.role === 'TEACHER') {
    const teacher = await Teacher.findOne({
      userId: user.sub,
      schoolId,
      isActive: true,
    })
      .select('assignedSubjects')
      .lean();

    for (const s of teacher?.assignedSubjects ?? []) {
      classIds.push(s.classId);
      sectionIds.push(s.sectionId);
    }
  } else if (user.role === 'PARENT') {
    const parent = await Parent.findOne({ userId: user.sub }).select('linkedStudents').lean();
    if (parent?.linkedStudents.length) {
      const students = await Student.find({
        _id: { $in: parent.linkedStudents.map((l) => l.studentId) },
        schoolId,
      })
        .select('classId sectionId')
        .lean();

      for (const s of students) {
        classIds.push(s.classId);
        sectionIds.push(s.sectionId);
      }
    }
  } else if (user.role === 'STUDENT') {
    const student = await Student.findOne({ userId: user.sub, schoolId })
      .select('classId sectionId')
      .lean();
    if (student) {
      classIds.push(student.classId);
      sectionIds.push(student.sectionId);
    }
  }

  // ── Build class/section targeting filter ──────────────────────────────────
  //
  //  A notice is visible when:
  //    - classId is absent/null (school-wide)  OR  classId is in the viewer's list
  //    - AND sectionId is absent/null           OR  sectionId is in the viewer's list
  //
  const classOr = [{ classId: null }, { classId: { $exists: false } }];
  if (classIds.length > 0) classOr.push({ classId: { $in: classIds } });

  const sectionOr = [{ sectionId: null }, { sectionId: { $exists: false } }];
  if (sectionIds.length > 0) sectionOr.push({ sectionId: { $in: sectionIds } });

  return {
    ...audienceFilter,
    $and: [{ $or: classOr }, { $or: sectionOr }],
  };
}

// ─── Teacher posting guard ────────────────────────────────────────────────────

/**
 * Ensure a teacher is allowed to post to the given class (and optional section).
 * Throws 403 if:
 *   - classId is absent (teachers cannot post school-wide)
 *   - the teacher is not assigned to the given class
 *   - sectionId is set but the class/section pair isn't in their assignments
 */
export async function validateTeacherCanPost(userId, schoolId, classId, sectionId) {
  if (!classId) {
    throw forbidden('Teachers must target a specific class when posting a notice');
  }

  const teacher = await Teacher.findOne({
    userId,
    schoolId,
    isActive: true,
    'assignedSubjects.classId': classId,
  })
    .select('assignedSubjects')
    .lean();

  if (!teacher) {
    throw forbidden('You are not assigned to this class');
  }

  if (sectionId) {
    const hasSection = teacher.assignedSubjects.some(
      (s) => s.classId.toString() === classId && s.sectionId.toString() === sectionId
    );
    if (!hasSection) {
      throw forbidden('You are not assigned to this class/section');
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── CRUD ─────────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

export async function listNotices({ filter, query }) {
  const { page, limit, skip } = getPagination(query);

  const [data, total] = await Promise.all([
    Notice.find(filter)
      .populate(NOTICE_POPULATE)
      .select('-__v')
      .sort({ publishedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Notice.countDocuments(filter),
  ]);

  return { data, total, page, limit, pages: Math.ceil(total / limit) };
}

export async function createNotice({ schoolId, data, publishedBy }) {
  const { title, message, audience, classId, sectionId, attachments, publishedAt } = data;

  const doc = await Notice.create({
    schoolId,
    title,
    message,
    audience,
    classId: classId ?? undefined,
    sectionId: sectionId ?? undefined,
    attachments: attachments ?? [],
    publishedBy,
    publishedAt: publishedAt ? new Date(publishedAt) : new Date(),
  });

  return Notice.findById(doc._id).populate(NOTICE_POPULATE).select('-__v').lean();
}

export async function getNoticeById({ id, filter }) {
  const doc = await Notice.findOne({ _id: id, ...filter })
    .populate(NOTICE_POPULATE)
    .select('-__v')
    .lean();
  if (!doc) throw notFound();
  return doc;
}

export async function updateNotice({ id, filter, data }) {
  const existing = await Notice.findOne({ _id: id, ...filter }).lean();
  if (!existing) throw notFound();

  const $set = {};
  if (data.title !== undefined) $set.title = data.title;
  if (data.message !== undefined) $set.message = data.message;
  if (data.audience !== undefined) $set.audience = data.audience;
  if (data.attachments !== undefined) $set.attachments = data.attachments;

  // Allow unsetting classId / sectionId (null means remove targeting)
  if (data.classId !== undefined) $set.classId = data.classId ?? null;
  if (data.sectionId !== undefined) $set.sectionId = data.sectionId ?? null;

  const doc = await Notice.findByIdAndUpdate(id, { $set }, { new: true })
    .populate(NOTICE_POPULATE)
    .select('-__v')
    .lean();
  if (!doc) throw notFound();
  return doc;
}

export async function deleteNotice({ id, filter }) {
  const doc = await Notice.findOne({ _id: id, ...filter }).lean();
  if (!doc) throw notFound();
  await Notice.deleteOne({ _id: id });
}
