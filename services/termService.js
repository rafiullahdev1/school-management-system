/**
 * services/termService.js
 *
 * Business logic for Term entities.
 *
 * Extra invariants enforced here (not in schema):
 *   • The referenced academicYear must belong to the same school
 *   • Term start/end dates must fall within the parent academic year's range
 *
 * populate('academicYearId') on list/getById so callers get the year's name
 * without a second round-trip.
 */
import Term from '@/models/Term';
import AcademicYear from '@/models/AcademicYear';
import { getPagination, handleDuplicateKey } from '@/lib/helpers';

// ─── List ─────────────────────────────────────────────────────────────────────

export async function listTerms({ filter, query }) {
  const { page, limit, skip } = getPagination(query);
  const q = { ...filter };

  if (query.search) {
    q.name = { $regex: query.search, $options: 'i' };
  }
  // ?academicYearId=<id>  — filter to a specific year
  if (query.academicYearId) {
    q.academicYearId = query.academicYearId;
  }

  const [data, total] = await Promise.all([
    Term.find(q)
      .populate('academicYearId', 'name isActive startDate endDate')
      .sort({ 'academicYearId.startDate': -1, startDate: 1 })
      .skip(skip)
      .limit(limit)
      .select('-__v')
      .lean(),
    Term.countDocuments(q),
  ]);

  return { data, total, page, limit, pages: Math.ceil(total / limit) };
}

// ─── Create ───────────────────────────────────────────────────────────────────

export async function createTerm({ schoolId, data }) {
  // 1. Academic year must exist and belong to the same school
  const academicYear = await AcademicYear.findOne({
    _id: data.academicYearId,
    schoolId,
  }).lean();

  if (!academicYear) {
    const err = new Error('Academic year not found in this school');
    err.status = 404;
    throw err;
  }

  // 2. Term dates must fall within the academic year
  if (data.startDate < academicYear.startDate || data.endDate > academicYear.endDate) {
    const err = new Error(
      'Term dates must fall within the academic year dates ' +
        `(${academicYear.startDate.toISOString().slice(0, 10)} – ` +
        `${academicYear.endDate.toISOString().slice(0, 10)})`
    );
    err.status = 400;
    throw err;
  }

  try {
    const doc = await Term.create({ ...data, schoolId });
    const obj = doc.toObject();
    delete obj.__v;
    return obj;
  } catch (err) {
    handleDuplicateKey(err, 'A term with this name already exists in this academic year');
    throw err;
  }
}

// ─── Get by ID ────────────────────────────────────────────────────────────────

export async function getTermById({ id, filter }) {
  const doc = await Term.findOne({ _id: id, ...filter })
    .populate('academicYearId', 'name isActive startDate endDate')
    .select('-__v')
    .lean();

  if (!doc) {
    const err = new Error('Term not found');
    err.status = 404;
    throw err;
  }
  return doc;
}

// ─── Update ───────────────────────────────────────────────────────────────────

export async function updateTerm({ id, filter, data }) {
  // If dates are being updated, re-validate against the parent academic year
  if (data.startDate || data.endDate) {
    const current = await Term.findOne({ _id: id, ...filter }).lean();
    if (!current) {
      const err = new Error('Term not found');
      err.status = 404;
      throw err;
    }

    const academicYear = await AcademicYear.findById(current.academicYearId).lean();
    if (academicYear) {
      const newStart = data.startDate ?? current.startDate;
      const newEnd = data.endDate ?? current.endDate;
      if (newStart < academicYear.startDate || newEnd > academicYear.endDate) {
        const err = new Error(
          'Term dates must fall within the academic year dates ' +
            `(${academicYear.startDate.toISOString().slice(0, 10)} – ` +
            `${academicYear.endDate.toISOString().slice(0, 10)})`
        );
        err.status = 400;
        throw err;
      }
    }
  }

  let doc;
  try {
    doc = await Term.findOneAndUpdate(
      { _id: id, ...filter },
      { $set: data },
      { new: true, runValidators: true }
    )
      .select('-__v')
      .lean();
  } catch (err) {
    handleDuplicateKey(err, 'A term with this name already exists in this academic year');
    throw err;
  }

  if (!doc) {
    const err = new Error('Term not found');
    err.status = 404;
    throw err;
  }
  return doc;
}

// ─── Delete ───────────────────────────────────────────────────────────────────

export async function deleteTerm({ id, filter }) {
  const doc = await Term.findOne({ _id: id, ...filter }).lean();
  if (!doc) {
    const err = new Error('Term not found');
    err.status = 404;
    throw err;
  }
  await Term.deleteOne({ _id: id });
}
