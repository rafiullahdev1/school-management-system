/**
 * services/academicYearService.js
 *
 * Business logic for AcademicYear entities.
 *
 * isActive invariant: at most one academic year per school is active.
 * When any year is set active (create or update), all others in that school
 * are flipped to false in a single updateMany call before the write.
 *
 * Delete guard: refuses deletion if Terms exist under this year.
 */
import AcademicYear from '@/models/AcademicYear';
import Term from '@/models/Term';
import { getPagination, handleDuplicateKey } from '@/lib/helpers';

// ─── List ─────────────────────────────────────────────────────────────────────

/**
 * @param {{ filter: object, query: object }} opts
 *   filter — school scope (from getSchoolFilter)
 *   query  — raw req.query for search / isActive / pagination
 */
export async function listAcademicYears({ filter, query }) {
  const { page, limit, skip } = getPagination(query);
  const q = { ...filter };

  if (query.search) {
    q.name = { $regex: query.search, $options: 'i' };
  }
  // ?isActive=true|false
  if (query.isActive !== undefined) {
    q.isActive = query.isActive === 'true';
  }

  const [data, total] = await Promise.all([
    AcademicYear.find(q).sort({ startDate: -1 }).skip(skip).limit(limit).select('-__v').lean(),
    AcademicYear.countDocuments(q),
  ]);

  return { data, total, page, limit, pages: Math.ceil(total / limit) };
}

// ─── Create ───────────────────────────────────────────────────────────────────

export async function createAcademicYear({ schoolId, data }) {
  // Enforce single-active invariant
  if (data.isActive) {
    await AcademicYear.updateMany({ schoolId, isActive: true }, { $set: { isActive: false } });
  }

  try {
    const doc = await AcademicYear.create({ ...data, schoolId });
    const obj = doc.toObject();
    delete obj.__v;
    return obj;
  } catch (err) {
    handleDuplicateKey(err, 'An academic year with this name already exists for this school');
    throw err;
  }
}

// ─── Get by ID ────────────────────────────────────────────────────────────────

export async function getAcademicYearById({ id, filter }) {
  const doc = await AcademicYear.findOne({ _id: id, ...filter })
    .select('-__v')
    .lean();
  if (!doc) {
    const err = new Error('Academic year not found');
    err.status = 404;
    throw err;
  }
  return doc;
}

// ─── Update ───────────────────────────────────────────────────────────────────

export async function updateAcademicYear({ id, filter, data }) {
  // If activating, deactivate all siblings first
  if (data.isActive) {
    const current = await AcademicYear.findOne({ _id: id, ...filter }).lean();
    if (!current) {
      const err = new Error('Academic year not found');
      err.status = 404;
      throw err;
    }
    await AcademicYear.updateMany(
      { schoolId: current.schoolId, isActive: true, _id: { $ne: id } },
      { $set: { isActive: false } }
    );
  }

  let doc;
  try {
    doc = await AcademicYear.findOneAndUpdate(
      { _id: id, ...filter },
      { $set: data },
      { new: true, runValidators: true }
    )
      .select('-__v')
      .lean();
  } catch (err) {
    handleDuplicateKey(err, 'An academic year with this name already exists for this school');
    throw err;
  }

  if (!doc) {
    const err = new Error('Academic year not found');
    err.status = 404;
    throw err;
  }

  return doc;
}

// ─── Delete ───────────────────────────────────────────────────────────────────

export async function deleteAcademicYear({ id, filter }) {
  const doc = await AcademicYear.findOne({ _id: id, ...filter }).lean();
  if (!doc) {
    const err = new Error('Academic year not found');
    err.status = 404;
    throw err;
  }

  // Referential integrity: block if terms exist
  const termCount = await Term.countDocuments({ academicYearId: id });
  if (termCount > 0) {
    const err = new Error(`Cannot delete — ${termCount} term(s) exist within this academic year`);
    err.status = 409;
    throw err;
  }

  await AcademicYear.deleteOne({ _id: id });
}
