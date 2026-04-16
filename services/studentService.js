/**
 * services/studentService.js
 *
 * Business logic for Student records.
 *
 * Cross-school guards enforced on every write:
 *  - academicYearId must belong to the same school
 *  - classId must belong to the same school
 *  - sectionId must belong to the same school AND to the resolved classId
 *
 * On update the service resolves the "final" classId / sectionId (merging
 * incoming data with the existing document) before running the section
 * consistency check, so partial updates that only change classId or only
 * change sectionId are both handled correctly.
 */
import Student from '@/models/Student';
import AcademicYear from '@/models/AcademicYear';
import Class from '@/models/Class';
import Section from '@/models/Section';
import { getPagination, handleDuplicateKey } from '@/lib/helpers';
import { nextAdmissionNo } from '@/lib/admission';

// ─── Populate spec (shared across list / get / create / update) ───────────────

const POPULATE = [
  { path: 'academicYearId', select: 'name' },
  { path: 'classId', select: 'name' },
  { path: 'sectionId', select: 'name' },
  { path: 'createdBy', select: 'name email' },
];

// ─── Internal: validate FK references belong to the school ───────────────────

async function assertAcademicYear(academicYearId, schoolId) {
  const doc = await AcademicYear.findOne({ _id: academicYearId, schoolId }).lean();
  if (!doc) {
    const err = new Error('Academic year not found in this school');
    err.status = 404;
    throw err;
  }
}

async function assertClass(classId, schoolId) {
  const doc = await Class.findOne({ _id: classId, schoolId }).lean();
  if (!doc) {
    const err = new Error('Class not found in this school');
    err.status = 404;
    throw err;
  }
}

async function assertSection(sectionId, classId, schoolId) {
  const doc = await Section.findOne({ _id: sectionId, classId, schoolId }).lean();
  if (!doc) {
    const err = new Error('Section not found in this class');
    err.status = 404;
    throw err;
  }
}

// ─── List ─────────────────────────────────────────────────────────────────────

/**
 * @param {{ filter: object, query: object }} opts
 * filter — already-resolved school scope from the route
 * query  — raw req.query for search/filter/pagination params
 */
export async function listStudents({ filter, query }) {
  const { page, limit, skip } = getPagination(query);
  const q = { ...filter, isDeleted: false };

  // Full-text style search across fullName and admissionNo
  if (query.search) {
    q.$or = [
      { fullName: { $regex: query.search, $options: 'i' } },
      { admissionNo: { $regex: query.search, $options: 'i' } },
    ];
  }

  if (query.status) q.status = query.status;
  if (query.gender) q.gender = query.gender;
  if (query.classId) q.classId = query.classId;
  if (query.sectionId) q.sectionId = query.sectionId;
  if (query.academicYearId) q.academicYearId = query.academicYearId;

  const [data, total] = await Promise.all([
    Student.find(q)
      .populate(POPULATE)
      .sort({ fullName: 1 })
      .skip(skip)
      .limit(limit)
      .select('-__v')
      .lean(),
    Student.countDocuments(q),
  ]);

  return { data, total, page, limit, pages: Math.ceil(total / limit) };
}

// ─── Create ───────────────────────────────────────────────────────────────────

export async function createStudent({ schoolId, createdBy, data }) {
  // Validate all three FK references in parallel
  await Promise.all([
    assertAcademicYear(data.academicYearId, schoolId),
    assertClass(data.classId, schoolId),
  ]);
  // Section must match the classId too — run after class check
  await assertSection(data.sectionId, data.classId, schoolId);

  // Auto-generate admission number — atomic, never reuses a number even after soft-delete
  const admissionNo = await nextAdmissionNo(schoolId);

  try {
    const doc = await Student.create({ ...data, admissionNo, schoolId, createdBy });
    return Student.findById(doc._id).populate(POPULATE).select('-__v').lean();
  } catch (err) {
    handleDuplicateKey(err, 'A student with this admission number already exists in this school');
    throw err;
  }
}

// ─── Get by ID ────────────────────────────────────────────────────────────────

export async function getStudentById({ id, filter }) {
  const doc = await Student.findOne({ _id: id, ...filter, isDeleted: false })
    .populate(POPULATE)
    .select('-__v')
    .lean();

  if (!doc) {
    const err = new Error('Student not found');
    err.status = 404;
    throw err;
  }
  return doc;
}

// ─── Update ───────────────────────────────────────────────────────────────────

export async function updateStudent({ id, filter, data }) {
  // Fetch the current document first — we need it to resolve the final FK values
  const existing = await Student.findOne({ _id: id, ...filter }).lean();
  if (!existing) {
    const err = new Error('Student not found');
    err.status = 404;
    throw err;
  }

  const schoolId = existing.schoolId.toString();

  // ── Validate changed FK references ────────────────────────────────────────

  if (data.academicYearId) {
    await assertAcademicYear(data.academicYearId, schoolId);
  }

  // Determine the final classId and sectionId (new value, or keep existing)
  const finalClassId = data.classId ?? existing.classId.toString();
  const finalSectionId = data.sectionId ?? existing.sectionId.toString();

  const classChanging = data.classId && data.classId.toString() !== existing.classId.toString();
  const sectionChanging =
    data.sectionId && data.sectionId.toString() !== existing.sectionId.toString();

  if (classChanging) {
    await assertClass(data.classId, schoolId);
  }

  // Re-validate section whenever either class or section changes, because
  // moving to a new class invalidates the old sectionId.
  if (classChanging || sectionChanging) {
    await assertSection(finalSectionId, finalClassId, schoolId);
  }

  // ── Persist ───────────────────────────────────────────────────────────────

  let doc;
  try {
    doc = await Student.findOneAndUpdate(
      { _id: id, ...filter },
      { $set: data },
      { new: true, runValidators: true }
    )
      .populate(POPULATE)
      .select('-__v')
      .lean();
  } catch (err) {
    handleDuplicateKey(err, 'A student with this admission number already exists in this school');
    throw err;
  }

  if (!doc) {
    const err = new Error('Student not found');
    err.status = 404;
    throw err;
  }
  return doc;
}

// ─── Soft Delete ──────────────────────────────────────────────────────────────

export async function deleteStudent({ id, filter, deletedBy }) {
  const doc = await Student.findOne({ _id: id, ...filter, isDeleted: false }).lean();
  if (!doc) {
    const err = new Error('Student not found');
    err.status = 404;
    throw err;
  }
  await Student.findByIdAndUpdate(id, {
    $set: { isDeleted: true, deletedAt: new Date(), deletedBy: deletedBy ?? null },
  });
}

// ─── Restore ──────────────────────────────────────────────────────────────────

export async function restoreStudent({ id, filter }) {
  const doc = await Student.findOne({ _id: id, ...filter, isDeleted: true }).lean();
  if (!doc) {
    const err = new Error('Student not found or not deleted');
    err.status = 404;
    throw err;
  }
  const restored = await Student.findByIdAndUpdate(
    id,
    { $set: { isDeleted: false, deletedAt: null, deletedBy: null } },
    { new: true }
  )
    .populate(POPULATE)
    .select('-__v')
    .lean();
  return restored;
}
