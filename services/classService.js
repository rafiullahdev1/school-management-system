/**
 * services/classService.js
 *
 * Business logic for Class entities.
 *
 * Delete guard: refuses deletion if Sections or Subjects reference this class,
 * preventing orphaned records.
 */
import Class from '@/models/Class';
import Section from '@/models/Section';
import Subject from '@/models/Subject';
import { getPagination, handleDuplicateKey } from '@/lib/helpers';

// ─── List ─────────────────────────────────────────────────────────────────────

export async function listClasses({ filter, query }) {
  const { page, limit, skip } = getPagination(query);
  const q = { ...filter };

  if (query.search) {
    q.name = { $regex: query.search, $options: 'i' };
  }

  const [data, total] = await Promise.all([
    Class.find(q).sort({ sortOrder: 1, name: 1 }).skip(skip).limit(limit).select('-__v').lean(),
    Class.countDocuments(q),
  ]);

  return { data, total, page, limit, pages: Math.ceil(total / limit) };
}

// ─── Create ───────────────────────────────────────────────────────────────────

export async function createClass({ schoolId, data }) {
  try {
    const doc = await Class.create({ ...data, schoolId });
    const obj = doc.toObject();
    delete obj.__v;
    return obj;
  } catch (err) {
    handleDuplicateKey(err, 'A class with this name already exists in this school');
    throw err;
  }
}

// ─── Get by ID ────────────────────────────────────────────────────────────────

export async function getClassById({ id, filter }) {
  const doc = await Class.findOne({ _id: id, ...filter })
    .select('-__v')
    .lean();
  if (!doc) {
    const err = new Error('Class not found');
    err.status = 404;
    throw err;
  }
  return doc;
}

// ─── Update ───────────────────────────────────────────────────────────────────

export async function updateClass({ id, filter, data }) {
  let doc;
  try {
    doc = await Class.findOneAndUpdate(
      { _id: id, ...filter },
      { $set: data },
      { new: true, runValidators: true }
    )
      .select('-__v')
      .lean();
  } catch (err) {
    handleDuplicateKey(err, 'A class with this name already exists in this school');
    throw err;
  }

  if (!doc) {
    const err = new Error('Class not found');
    err.status = 404;
    throw err;
  }
  return doc;
}

// ─── Delete ───────────────────────────────────────────────────────────────────

export async function deleteClass({ id, filter }) {
  const doc = await Class.findOne({ _id: id, ...filter }).lean();
  if (!doc) {
    const err = new Error('Class not found');
    err.status = 404;
    throw err;
  }

  // Block if sections or subjects reference this class
  const [sectionCount, subjectCount] = await Promise.all([
    Section.countDocuments({ classId: id }),
    Subject.countDocuments({ classId: id }),
  ]);

  if (sectionCount > 0 || subjectCount > 0) {
    const err = new Error(
      `Cannot delete — class has ${sectionCount} section(s) and ${subjectCount} subject(s)`
    );
    err.status = 409;
    throw err;
  }

  await Class.deleteOne({ _id: id });
}
