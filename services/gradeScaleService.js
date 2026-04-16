/**
 * services/gradeScaleService.js
 *
 * CRUD for GradeScale documents.
 *
 * isDefault handling
 * ──────────────────
 *  Creating or updating a grade scale with isDefault: true must first
 *  clear the existing default for the school — the partial unique index
 *  { schoolId } WHERE isDefault=true prevents two defaults from coexisting.
 *
 *  The operation is NOT wrapped in a transaction (single-node dev setup),
 *  but the clear-then-set sequence is safe enough: if the set fails, the
 *  school is briefly left without a default (falls back to DEFAULT_RANGES
 *  in the report card service — no data loss).
 *
 *  Production deployments should wrap clearDefault + create/update in a
 *  MongoDB multi-document transaction.
 */
import GradeScale from '@/models/GradeScale';

function notFound(msg = 'Grade scale not found') {
  return Object.assign(new Error(msg), { status: 404 });
}

/** Unset the existing default for a school (before setting a new one). */
async function clearExistingDefault(schoolId, excludeId) {
  const q = { schoolId, isDefault: true };
  if (excludeId) q._id = { $ne: excludeId };
  await GradeScale.updateMany(q, { $set: { isDefault: false } });
}

// ─── CRUD ─────────────────────────────────────────────────────────────────────

export async function listGradeScales(filter) {
  return GradeScale.find(filter).sort({ isDefault: -1, name: 1 }).select('-__v').lean();
}

export async function createGradeScale({ schoolId, body }) {
  const { name, isDefault, ranges } = body;

  if (isDefault) {
    await clearExistingDefault(schoolId, null);
  }

  const doc = await GradeScale.create({ schoolId, name, isDefault, ranges });
  return GradeScale.findById(doc._id).select('-__v').lean();
}

export async function getGradeScaleById({ id, filter }) {
  const doc = await GradeScale.findOne({ _id: id, ...filter })
    .select('-__v')
    .lean();
  if (!doc) throw notFound();
  return doc;
}

export async function updateGradeScale({ id, filter, body }) {
  const existing = await GradeScale.findOne({ _id: id, ...filter }).lean();
  if (!existing) throw notFound();

  // If promoting this scale to default, clear the current default first
  if (body.isDefault === true && !existing.isDefault) {
    await clearExistingDefault(existing.schoolId.toString(), id);
  }

  const $set = {};
  if (body.name !== undefined) $set.name = body.name;
  if (body.isDefault !== undefined) $set.isDefault = body.isDefault;
  if (body.ranges !== undefined) $set.ranges = body.ranges;

  const doc = await GradeScale.findByIdAndUpdate(id, { $set }, { new: true, runValidators: true })
    .select('-__v')
    .lean();

  if (!doc) throw notFound();
  return doc;
}

export async function deleteGradeScale({ id, filter }) {
  const doc = await GradeScale.findOne({ _id: id, ...filter }).lean();
  if (!doc) throw notFound();

  // Prevent deleting the only grade scale for the school
  const count = await GradeScale.countDocuments({ schoolId: doc.schoolId });
  if (doc.isDefault && count > 1) {
    throw Object.assign(
      new Error(
        'Cannot delete the default grade scale while other scales exist. Set another scale as default first.'
      ),
      { status: 409 }
    );
  }

  await GradeScale.deleteOne({ _id: id });
}
