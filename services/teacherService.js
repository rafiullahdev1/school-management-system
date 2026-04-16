/**
 * services/teacherService.js
 *
 * Business logic for Teacher records.
 *
 * Guards enforced
 * ───────────────
 *  userId        — when supplied, must reference a User with role=TEACHER in
 *                  the same school
 *  classTeacherOf— when supplied, must reference a Section in the same school
 *  assignSubjects— each classId / sectionId / subjectId is validated against
 *                  the school; sectionId must belong to its classId; subjectId
 *                  must belong to its classId
 *  email         — globally unique (MongoDB unique index); handleDuplicateKey
 *                  converts 11000 → 409
 *  employeeId    — unique per school; same duplicate-key handling
 */
import Teacher from '@/models/Teacher';
import User from '@/models/User';
import Class from '@/models/Class';
import Section from '@/models/Section';
import Subject from '@/models/Subject';
import { getPagination, handleDuplicateKey } from '@/lib/helpers';

// ─── Populate specs ───────────────────────────────────────────────────────────

/**
 * Light populate for list responses — omits the (potentially large)
 * assignedSubjects array to keep payloads small.
 */
const LIST_POPULATE = [
  { path: 'userId', select: 'name email role' },
  { path: 'classTeacherOf', select: 'name' },
];

/**
 * Full populate for single-record responses and after mutations.
 */
const DETAIL_POPULATE = [
  { path: 'userId', select: 'name email role' },
  {
    path: 'classTeacherOf',
    select: 'name capacity classId',
    populate: { path: 'classId', select: 'name sortOrder' },
  },
  { path: 'assignedSubjects.classId', select: 'name sortOrder' },
  { path: 'assignedSubjects.sectionId', select: 'name' },
  { path: 'assignedSubjects.subjectId', select: 'name code' },
];

// ─── Internal helpers ─────────────────────────────────────────────────────────

function notFound(msg = 'Teacher not found') {
  const err = new Error(msg);
  err.status = 404;
  return err;
}

function forbidden(msg = 'Forbidden') {
  const err = new Error(msg);
  err.status = 403;
  return err;
}

/**
 * Validate that a userId references an active TEACHER account in the school.
 */
async function assertUserId(userId, schoolId) {
  const user = await User.findOne({
    _id: userId,
    schoolId,
    role: 'TEACHER',
    isActive: true,
  }).lean();
  if (!user)
    throw Object.assign(new Error('Active TEACHER account not found in this school'), {
      status: 404,
    });
}

/**
 * Validate that a sectionId references a Section in the school.
 */
async function assertSection(sectionId, schoolId) {
  const doc = await Section.findOne({ _id: sectionId, schoolId }).lean();
  if (!doc) throw Object.assign(new Error('Section not found in this school'), { status: 404 });
}

// ─── List ─────────────────────────────────────────────────────────────────────

export async function listTeachers({ filter, query }) {
  const { page, limit, skip } = getPagination(query);
  const q = { ...filter, isDeleted: false };

  if (query.search) {
    q.$or = [
      { fullName: { $regex: query.search, $options: 'i' } },
      { email: { $regex: query.search, $options: 'i' } },
      { employeeId: { $regex: query.search, $options: 'i' } },
    ];
  }

  if (query.isActive !== undefined) {
    q.isActive = query.isActive === 'true';
  }

  const [data, total] = await Promise.all([
    Teacher.find(q)
      .populate(LIST_POPULATE)
      .sort({ fullName: 1 })
      .skip(skip)
      .limit(limit)
      .select('-__v -assignedSubjects')
      .lean(),
    Teacher.countDocuments(q),
  ]);

  return { data, total, page, limit, pages: Math.ceil(total / limit) };
}

// ─── Create ───────────────────────────────────────────────────────────────────

export async function createTeacher({ schoolId, data }) {
  if (data.userId) await assertUserId(data.userId, schoolId);
  if (data.classTeacherOf) await assertSection(data.classTeacherOf, schoolId);

  try {
    const doc = await Teacher.create({ ...data, schoolId });
    return Teacher.findById(doc._id).populate(DETAIL_POPULATE).select('-__v').lean();
  } catch (err) {
    handleDuplicateKey(err, resolveUniqueMessage(err));
    throw err;
  }
}

// ─── Get by ID ────────────────────────────────────────────────────────────────

/**
 * filter may include `userId` when the caller is a TEACHER restricting to
 * their own record — Teacher.findOne({ _id, schoolId, userId }) returns null
 * if the id doesn't belong to them, producing a clean 404.
 */
export async function getTeacherById({ id, filter }) {
  const doc = await Teacher.findOne({ _id: id, ...filter, isDeleted: false })
    .populate(DETAIL_POPULATE)
    .select('-__v')
    .lean();

  if (!doc) throw notFound();
  return doc;
}

// ─── Update ───────────────────────────────────────────────────────────────────

export async function updateTeacher({ id, filter, data }) {
  const existing = await Teacher.findOne({ _id: id, ...filter }).lean();
  if (!existing) throw notFound();

  const schoolId = existing.schoolId.toString();
  if (data.userId) await assertUserId(data.userId, schoolId);
  if (data.classTeacherOf) await assertSection(data.classTeacherOf, schoolId);

  let doc;
  try {
    doc = await Teacher.findOneAndUpdate(
      { _id: id, ...filter },
      { $set: data },
      { new: true, runValidators: true }
    )
      .populate(DETAIL_POPULATE)
      .select('-__v')
      .lean();
  } catch (err) {
    handleDuplicateKey(err, resolveUniqueMessage(err));
    throw err;
  }

  if (!doc) throw notFound();
  return doc;
}

// ─── Soft Delete ──────────────────────────────────────────────────────────────

export async function deleteTeacher({ id, filter, deletedBy }) {
  const doc = await Teacher.findOne({ _id: id, ...filter, isDeleted: false }).lean();
  if (!doc) throw notFound();
  await Teacher.findByIdAndUpdate(id, {
    $set: { isDeleted: true, deletedAt: new Date(), deletedBy: deletedBy ?? null },
  });
}

// ─── Restore ──────────────────────────────────────────────────────────────────

export async function restoreTeacher({ id, filter }) {
  const doc = await Teacher.findOne({ _id: id, ...filter, isDeleted: true }).lean();
  if (!doc) throw notFound('Teacher not found or not deleted');
  const restored = await Teacher.findByIdAndUpdate(
    id,
    { $set: { isDeleted: false, deletedAt: null, deletedBy: null } },
    { new: true }
  )
    .populate(DETAIL_POPULATE)
    .select('-__v')
    .lean();
  return restored;
}

// ─── Assign subjects ──────────────────────────────────────────────────────────

/**
 * Atomically replaces the teacher's entire assignedSubjects array.
 * Passing an empty array clears all assignments.
 *
 * Validation order:
 *  1. Deduplicate classIds → batch-validate all against school
 *  2. Validate each sectionId belongs to its stated classId (in school)
 *  3. Validate each subjectId belongs to its stated classId (in school)
 */
export async function assignSubjects({ id, filter, subjects }) {
  const teacher = await Teacher.findOne({ _id: id, ...filter }).lean();
  if (!teacher) throw notFound();

  const schoolId = teacher.schoolId.toString();

  if (subjects.length > 0) {
    // ── 1. Validate all unique classIds in one query ────────────────────────
    const uniqueClassIds = [...new Set(subjects.map((s) => s.classId))];
    const foundClasses = await Class.find({ _id: { $in: uniqueClassIds }, schoolId }).lean();

    if (foundClasses.length !== uniqueClassIds.length) {
      const foundSet = new Set(foundClasses.map((c) => c._id.toString()));
      const badId = uniqueClassIds.find((cid) => !foundSet.has(cid));
      const err = new Error(`Class ${badId} not found in this school`);
      err.status = 404;
      throw err;
    }

    // ── 2. Validate sections (each must belong to its classId) ──────────────
    const sectionDocs = await Promise.all(
      subjects.map((s) =>
        Section.findOne({ _id: s.sectionId, classId: s.classId, schoolId }).lean()
      )
    );
    const badSection = subjects.find((_, i) => !sectionDocs[i]);
    if (badSection) {
      const err = new Error(
        `Section ${badSection.sectionId} not found in class ${badSection.classId}`
      );
      err.status = 404;
      throw err;
    }

    // ── 3. Validate subjects (each must belong to its classId) ──────────────
    const subjectDocs = await Promise.all(
      subjects.map((s) =>
        Subject.findOne({ _id: s.subjectId, classId: s.classId, schoolId }).lean()
      )
    );
    const badSubject = subjects.find((_, i) => !subjectDocs[i]);
    if (badSubject) {
      const err = new Error(
        `Subject ${badSubject.subjectId} not found in class ${badSubject.classId}`
      );
      err.status = 404;
      throw err;
    }
  }

  const doc = await Teacher.findByIdAndUpdate(
    id,
    { $set: { assignedSubjects: subjects } },
    { new: true, runValidators: true }
  )
    .populate(DETAIL_POPULATE)
    .select('-__v')
    .lean();

  return doc;
}

// ─── My classes (teacher dashboard) ──────────────────────────────────────────

/**
 * Returns the teacher's own profile together with their assignments grouped
 * by class → section → subjects. Designed for the teacher dashboard.
 *
 * Response shape:
 * {
 *   teacher:       { ...teacherFields (no assignedSubjects array) },
 *   classTeacherOf: Section | null,
 *   assignments: [
 *     {
 *       class:    Class,
 *       sections: [{ section: Section, subjects: Subject[] }]
 *     }
 *   ]
 * }
 *
 * @param {{ userId: string, schoolId: string }} opts
 */
export async function getMyClasses({ userId, schoolId }) {
  const teacher = await Teacher.findOne({ userId, schoolId })
    .populate([
      { path: 'userId', select: 'name email' },
      {
        path: 'classTeacherOf',
        select: 'name capacity classId',
        populate: { path: 'classId', select: 'name sortOrder' },
      },
      { path: 'assignedSubjects.classId', select: 'name sortOrder' },
      { path: 'assignedSubjects.sectionId', select: 'name capacity' },
      { path: 'assignedSubjects.subjectId', select: 'name code isOptional' },
    ])
    .select('-__v')
    .lean();

  if (!teacher) {
    throw Object.assign(new Error('Teacher profile not found for this account'), { status: 404 });
  }

  // ── Group assignedSubjects: class → section → [subjects] ─────────────────
  const classMap = new Map();

  for (const a of teacher.assignedSubjects) {
    // Guard: skip entries where populate returned null (deleted refs)
    if (!a.classId || !a.sectionId || !a.subjectId) continue;

    const classKey = a.classId._id.toString();
    if (!classMap.has(classKey)) {
      classMap.set(classKey, { class: a.classId, sectionMap: new Map() });
    }

    const { sectionMap } = classMap.get(classKey);
    const sectionKey = a.sectionId._id.toString();
    if (!sectionMap.has(sectionKey)) {
      sectionMap.set(sectionKey, { section: a.sectionId, subjects: [] });
    }

    sectionMap.get(sectionKey).subjects.push(a.subjectId);
  }

  // Sort classes by sortOrder, then convert Maps to arrays
  const assignments = [...classMap.values()]
    .sort((a, b) => (a.class.sortOrder ?? 0) - (b.class.sortOrder ?? 0))
    .map(({ class: cls, sectionMap }) => ({
      class: cls,
      sections: [...sectionMap.values()],
    }));

  // Return teacher fields without the raw assignedSubjects array
  const { assignedSubjects: _, ...teacherFields } = teacher;

  return {
    teacher: teacherFields,
    classTeacherOf: teacher.classTeacherOf ?? null,
    assignments,
  };
}

// ─── Internal: resolve duplicate-key message ──────────────────────────────────

function resolveUniqueMessage(err) {
  if (err.code !== 11000) return undefined;
  const key = Object.keys(err.keyPattern ?? {})[0] ?? '';
  if (key === 'email') return 'A teacher with this email already exists';
  if (key.includes('employeeId'))
    return 'A teacher with this employee ID already exists in this school';
  return undefined;
}
