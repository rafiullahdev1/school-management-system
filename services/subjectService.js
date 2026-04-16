/**
 * services/subjectService.js
 *
 * Business logic for Subject entities.
 *
 * Cross-school guard: verifies classId belongs to the same school.
 * List supports dual search (name OR code) and optional isOptional filter.
 */
import Subject from '@/models/Subject';
import Class from '@/models/Class';
import { getPagination, handleDuplicateKey } from '@/lib/helpers';

// ─── List ─────────────────────────────────────────────────────────────────────

export async function listSubjects({ filter, query }) {
  const { page, limit, skip } = getPagination(query);
  const q = { ...filter };

  // Dual-field search: name or code
  if (query.search) {
    q.$or = [
      { name: { $regex: query.search, $options: 'i' } },
      { code: { $regex: query.search, $options: 'i' } },
    ];
  }
  if (query.classId) {
    q.classId = query.classId;
  }
  // ?isOptional=true|false
  if (query.isOptional !== undefined) {
    q.isOptional = query.isOptional === 'true';
  }

  const [data, total] = await Promise.all([
    Subject.find(q)
      .populate('classId', 'name sortOrder')
      .sort({ classId: 1, name: 1 })
      .skip(skip)
      .limit(limit)
      .select('-__v')
      .lean(),
    Subject.countDocuments(q),
  ]);

  return { data, total, page, limit, pages: Math.ceil(total / limit) };
}

// ─── Create ───────────────────────────────────────────────────────────────────

export async function createSubject({ schoolId, data }) {
  // Class must exist and belong to the same school
  const cls = await Class.findOne({ _id: data.classId, schoolId }).lean();
  if (!cls) {
    const err = new Error('Class not found in this school');
    err.status = 404;
    throw err;
  }

  try {
    const doc = await Subject.create({ ...data, schoolId });
    const obj = doc.toObject();
    delete obj.__v;
    return obj;
  } catch (err) {
    handleDuplicateKey(err, 'A subject with this code already exists in this class');
    throw err;
  }
}

// ─── Get by ID ────────────────────────────────────────────────────────────────

export async function getSubjectById({ id, filter }) {
  const doc = await Subject.findOne({ _id: id, ...filter })
    .populate('classId', 'name sortOrder')
    .select('-__v')
    .lean();

  if (!doc) {
    const err = new Error('Subject not found');
    err.status = 404;
    throw err;
  }
  return doc;
}

// ─── Update ───────────────────────────────────────────────────────────────────

export async function updateSubject({ id, filter, data }) {
  let doc;
  try {
    doc = await Subject.findOneAndUpdate(
      { _id: id, ...filter },
      { $set: data },
      { new: true, runValidators: true }
    )
      .select('-__v')
      .lean();
  } catch (err) {
    handleDuplicateKey(err, 'A subject with this code already exists in this class');
    throw err;
  }

  if (!doc) {
    const err = new Error('Subject not found');
    err.status = 404;
    throw err;
  }
  return doc;
}

// ─── Delete ───────────────────────────────────────────────────────────────────

export async function deleteSubject({ id, filter }) {
  const doc = await Subject.findOne({ _id: id, ...filter }).lean();
  if (!doc) {
    const err = new Error('Subject not found');
    err.status = 404;
    throw err;
  }
  await Subject.deleteOne({ _id: id });
}
