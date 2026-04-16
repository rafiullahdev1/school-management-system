/**
 * services/parentService.js
 *
 * Business logic for Parent records.
 *
 * Guards enforced:
 *  - userId, when supplied, must reference a User with role=PARENT in the
 *    same school — prevents accidentally linking admin accounts.
 *  - On linkStudent, the target student must belong to the same school as
 *    the parent — prevents cross-school data exposure.
 *  - Duplicate link attempts return 409.
 *  - Unlinking a student that isn't linked returns 404.
 *  - Email uniqueness per school is enforced at the DB level (compound sparse
 *    index); handleDuplicateKey converts the mongo error to a 409.
 */
import Parent from '@/models/Parent';
import User from '@/models/User';
import Student from '@/models/Student';
import { getPagination, handleDuplicateKey } from '@/lib/helpers';

// ─── Populate spec ────────────────────────────────────────────────────────────

const POPULATE = [
  { path: 'userId', select: 'name email role' },
  { path: 'linkedStudents.studentId', select: 'fullName admissionNo status classId' },
];

// ─── Internal helpers ─────────────────────────────────────────────────────────

function notFound(msg = 'Parent not found') {
  const err = new Error(msg);
  err.status = 404;
  return err;
}

// ─── List ─────────────────────────────────────────────────────────────────────

export async function listParents({ filter, query }) {
  const { page, limit, skip } = getPagination(query);
  const q = { ...filter, isDeleted: false };

  if (query.search) {
    q.$or = [
      { fullName: { $regex: query.search, $options: 'i' } },
      { phone: { $regex: query.search, $options: 'i' } },
      { email: { $regex: query.search, $options: 'i' } },
    ];
  }

  const [data, total] = await Promise.all([
    Parent.find(q)
      .populate(POPULATE)
      .sort({ fullName: 1 })
      .skip(skip)
      .limit(limit)
      .select('-__v')
      .lean(),
    Parent.countDocuments(q),
  ]);

  return { data, total, page, limit, pages: Math.ceil(total / limit) };
}

// ─── Create ───────────────────────────────────────────────────────────────────

export async function createParent({ schoolId, data }) {
  // When userId is provided, validate it points to an active PARENT user in
  // the same school — prevents linking admin accounts by accident.
  if (data.userId) {
    const user = await User.findOne({
      _id: data.userId,
      schoolId,
      role: 'PARENT',
      isActive: true,
    }).lean();

    if (!user) {
      const err = new Error('Active PARENT account not found in this school');
      err.status = 404;
      throw err;
    }
  }

  try {
    const doc = await Parent.create({ ...data, schoolId });
    return Parent.findById(doc._id).populate(POPULATE).select('-__v').lean();
  } catch (err) {
    handleDuplicateKey(err, 'A parent with this email already exists in this school');
    throw err;
  }
}

// ─── Get by ID ────────────────────────────────────────────────────────────────

export async function getParentById({ id, filter }) {
  const doc = await Parent.findOne({ _id: id, ...filter, isDeleted: false })
    .populate(POPULATE)
    .select('-__v')
    .lean();

  if (!doc) throw notFound();
  return doc;
}

// ─── Update ───────────────────────────────────────────────────────────────────

export async function updateParent({ id, filter, data }) {
  // Validate new userId the same way as on create
  if (data.userId) {
    const existing = await Parent.findOne({ _id: id, ...filter }).lean();
    if (!existing) throw notFound();

    const schoolId = existing.schoolId.toString();
    const user = await User.findOne({
      _id: data.userId,
      schoolId,
      role: 'PARENT',
      isActive: true,
    }).lean();

    if (!user) {
      const err = new Error('Active PARENT account not found in this school');
      err.status = 404;
      throw err;
    }
  }

  let doc;
  try {
    doc = await Parent.findOneAndUpdate(
      { _id: id, ...filter },
      { $set: data },
      { new: true, runValidators: true }
    )
      .populate(POPULATE)
      .select('-__v')
      .lean();
  } catch (err) {
    handleDuplicateKey(err, 'A parent with this email already exists in this school');
    throw err;
  }

  if (!doc) throw notFound();
  return doc;
}

// ─── Soft Delete ──────────────────────────────────────────────────────────────

export async function deleteParent({ id, filter, deletedBy }) {
  const doc = await Parent.findOne({ _id: id, ...filter, isDeleted: false }).lean();
  if (!doc) throw notFound();
  await Parent.findByIdAndUpdate(id, {
    $set: { isDeleted: true, deletedAt: new Date(), deletedBy: deletedBy ?? null },
  });
}

// ─── Restore ──────────────────────────────────────────────────────────────────

export async function restoreParent({ id, filter }) {
  const doc = await Parent.findOne({ _id: id, ...filter, isDeleted: true }).lean();
  if (!doc) throw notFound('Parent not found or not deleted');
  const restored = await Parent.findByIdAndUpdate(
    id,
    { $set: { isDeleted: false, deletedAt: null, deletedBy: null } },
    { new: true }
  )
    .populate(POPULATE)
    .select('-__v')
    .lean();
  return restored;
}

// ─── Link student ─────────────────────────────────────────────────────────────

export async function linkStudent({ id, filter, studentId, relationshipType }) {
  const parent = await Parent.findOne({ _id: id, ...filter }).lean();
  if (!parent) throw notFound();

  // Student must belong to the same school as the parent
  const student = await Student.findOne({
    _id: studentId,
    schoolId: parent.schoolId,
  }).lean();

  if (!student) {
    const err = new Error('Student not found in this school');
    err.status = 404;
    throw err;
  }

  // Idempotency guard — surface a clear error instead of a silent duplicate
  const alreadyLinked = parent.linkedStudents.some(
    (l) => l.studentId.toString() === studentId.toString()
  );
  if (alreadyLinked) {
    const err = new Error('Student is already linked to this parent');
    err.status = 409;
    throw err;
  }

  const doc = await Parent.findByIdAndUpdate(
    id,
    { $push: { linkedStudents: { studentId, relationshipType } } },
    { new: true }
  )
    .populate(POPULATE)
    .select('-__v')
    .lean();

  return doc;
}

// ─── Unlink student ───────────────────────────────────────────────────────────

export async function unlinkStudent({ id, filter, studentId }) {
  const parent = await Parent.findOne({ _id: id, ...filter }).lean();
  if (!parent) throw notFound();

  const isLinked = parent.linkedStudents.some(
    (l) => l.studentId.toString() === studentId.toString()
  );
  if (!isLinked) {
    const err = new Error('Student is not linked to this parent');
    err.status = 404;
    throw err;
  }

  const doc = await Parent.findByIdAndUpdate(
    id,
    { $pull: { linkedStudents: { studentId } } },
    { new: true }
  )
    .populate(POPULATE)
    .select('-__v')
    .lean();

  return doc;
}
