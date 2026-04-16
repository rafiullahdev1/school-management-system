/**
 * services/sectionService.js
 *
 * Business logic for Section entities.
 *
 * Cross-school guard: verifies classId belongs to the same school before
 * creating a section — prevents data leakage across school tenants.
 */
import Section from '@/models/Section';
import Class from '@/models/Class';
import { getPagination, handleDuplicateKey } from '@/lib/helpers';

// ─── List ─────────────────────────────────────────────────────────────────────

export async function listSections({ filter, query }) {
  const { page, limit, skip } = getPagination(query);
  const q = { ...filter };

  if (query.search) {
    q.name = { $regex: query.search, $options: 'i' };
  }
  // ?classId=<id>  — filter to a specific class
  if (query.classId) {
    q.classId = query.classId;
  }

  const [data, total] = await Promise.all([
    Section.find(q)
      .populate('classId', 'name sortOrder')
      .sort({ classId: 1, name: 1 })
      .skip(skip)
      .limit(limit)
      .select('-__v')
      .lean(),
    Section.countDocuments(q),
  ]);

  return { data, total, page, limit, pages: Math.ceil(total / limit) };
}

// ─── Create ───────────────────────────────────────────────────────────────────

export async function createSection({ schoolId, data }) {
  // Class must exist and belong to the same school
  const cls = await Class.findOne({ _id: data.classId, schoolId }).lean();
  if (!cls) {
    const err = new Error('Class not found in this school');
    err.status = 404;
    throw err;
  }

  try {
    const doc = await Section.create({ ...data, schoolId });
    const obj = doc.toObject();
    delete obj.__v;
    return obj;
  } catch (err) {
    handleDuplicateKey(err, 'A section with this name already exists in this class');
    throw err;
  }
}

// ─── Get by ID ────────────────────────────────────────────────────────────────

export async function getSectionById({ id, filter }) {
  const doc = await Section.findOne({ _id: id, ...filter })
    .populate('classId', 'name sortOrder')
    .select('-__v')
    .lean();

  if (!doc) {
    const err = new Error('Section not found');
    err.status = 404;
    throw err;
  }
  return doc;
}

// ─── Update ───────────────────────────────────────────────────────────────────

export async function updateSection({ id, filter, data }) {
  let doc;
  try {
    doc = await Section.findOneAndUpdate(
      { _id: id, ...filter },
      { $set: data },
      { new: true, runValidators: true }
    )
      .select('-__v')
      .lean();
  } catch (err) {
    handleDuplicateKey(err, 'A section with this name already exists in this class');
    throw err;
  }

  if (!doc) {
    const err = new Error('Section not found');
    err.status = 404;
    throw err;
  }
  return doc;
}

// ─── Delete ───────────────────────────────────────────────────────────────────

export async function deleteSection({ id, filter }) {
  const doc = await Section.findOne({ _id: id, ...filter }).lean();
  if (!doc) {
    const err = new Error('Section not found');
    err.status = 404;
    throw err;
  }
  await Section.deleteOne({ _id: id });
}
