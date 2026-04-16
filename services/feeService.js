/**
 * services/feeService.js
 *
 * Business logic for FeePlan and Invoice management.
 *
 * Amount field invariant
 * ──────────────────────
 *  Every function that creates or updates an Invoice always recomputes
 *  totalAmount / discountAmount / netAmount from the items and discounts
 *  arrays.  dueAmount = netAmount − paidAmount is also recomputed on
 *  invoice update (but NOT on payment — paymentService handles that).
 *
 * Auto-generation
 * ───────────────
 *  generateInvoicesForClass() fetches all ACTIVE students in a class
 *  (optionally filtered to one section) and creates invoices using
 *  Promise.allSettled so one duplicate-key error doesn't abort the batch.
 *  11000 errors count as "skipped" (already exists); any other error is
 *  re-thrown after the batch.
 *
 * Uniqueness
 * ──────────
 *  Duplicate-invoice attempts (same student + period) are caught by the
 *  compound sparse unique indexes and surfaced as HTTP 409 by handleDuplicateKey.
 */
import FeePlan from '@/models/FeePlan';
import Invoice from '@/models/Invoice';
import Student from '@/models/Student';
import AcademicYear from '@/models/AcademicYear';
import Class from '@/models/Class';
import Section from '@/models/Section';
import { getPagination, handleDuplicateKey } from '@/lib/helpers';

// ─── Error factories ──────────────────────────────────────────────────────────

function notFound(msg) {
  return Object.assign(new Error(msg), { status: 404 });
}

// ─── Pure computation helpers (exported for reuse in paymentService) ──────────

/**
 * Recompute totalAmount, discountAmount, and netAmount from raw arrays.
 * netAmount is floored at 0 so over-discounting never produces a negative bill.
 */
export function computeInvoiceAmounts(items = [], discounts = []) {
  const totalAmount = items.reduce((s, i) => s + i.amount, 0);
  const discountAmount = discounts.reduce((s, d) => s + d.amount, 0);
  const netAmount = Math.max(0, totalAmount - discountAmount);
  return { totalAmount, discountAmount, netAmount };
}

/**
 * Derive invoice status from payment state and due date.
 * Called after every payment creation or invoice amount update.
 *
 * @param {number} paidAmount
 * @param {number} netAmount
 * @param {Date|null} dueDate
 * @returns {'PAID'|'PARTIAL'|'OVERDUE'|'DUE'}
 */
export function computeInvoiceStatus(paidAmount, netAmount, dueDate) {
  if (paidAmount >= netAmount) return 'PAID';
  if (paidAmount > 0) return 'PARTIAL';
  if (dueDate && new Date() > new Date(dueDate)) return 'OVERDUE';
  return 'DUE';
}

/** Convert "YYYY-MM-DD" to midnight UTC Date */
function normalizeDate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

// ─── Populate specs ───────────────────────────────────────────────────────────

const PLAN_POPULATE = [
  { path: 'academicYearId', select: 'name' },
  { path: 'classId', select: 'name sortOrder' },
];

const INVOICE_LIST_POPULATE = [
  { path: 'studentId', select: 'fullName admissionNo' },
  { path: 'academicYearId', select: 'name' },
  { path: 'classId', select: 'name' },
  { path: 'sectionId', select: 'name' },
];

const INVOICE_DETAIL_POPULATE = [
  ...INVOICE_LIST_POPULATE,
  { path: 'termId', select: 'name startDate endDate' },
  { path: 'feePlanId', select: 'name' },
];

// ═══════════════════════════════════════════════════════════════════════════════
// ─── FeePlan ──────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

export async function listFeePlans({ filter, query }) {
  const { page, limit, skip } = getPagination(query);
  const q = { ...filter };

  if (query.academicYearId) q.academicYearId = query.academicYearId;
  if (query.classId) q.classId = query.classId;
  if (query.isActive !== undefined) q.isActive = query.isActive === 'true';

  const [data, total] = await Promise.all([
    FeePlan.find(q)
      .populate(PLAN_POPULATE)
      .select('-__v')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    FeePlan.countDocuments(q),
  ]);

  return { data, total, page, limit, pages: Math.ceil(total / limit) };
}

export async function createFeePlan({ schoolId, data }) {
  const { academicYearId, classId, name, items, isActive } = data;

  // FK checks
  const [year, cls] = await Promise.all([
    AcademicYear.findOne({ _id: academicYearId, schoolId }).lean(),
    Class.findOne({ _id: classId, schoolId }).lean(),
  ]);
  if (!year) throw Object.assign(new Error('Academic year not found'), { status: 404 });
  if (!cls) throw Object.assign(new Error('Class not found'), { status: 404 });

  try {
    const doc = await FeePlan.create({ schoolId, academicYearId, classId, name, items, isActive });
    return FeePlan.findById(doc._id).populate(PLAN_POPULATE).select('-__v').lean();
  } catch (err) {
    handleDuplicateKey(err, `A fee plan named "${name}" already exists for this class and year`);
    throw err;
  }
}

export async function getFeePlanById({ id, filter }) {
  const doc = await FeePlan.findOne({ _id: id, ...filter })
    .populate(PLAN_POPULATE)
    .select('-__v')
    .lean();
  if (!doc) throw notFound('Fee plan not found');
  return doc;
}

export async function updateFeePlan({ id, filter, data }) {
  const existing = await FeePlan.findOne({ _id: id, ...filter }).lean();
  if (!existing) throw notFound('Fee plan not found');

  const $set = {};
  if (data.name !== undefined) $set.name = data.name;
  if (data.items !== undefined) $set.items = data.items;
  if (data.isActive !== undefined) $set.isActive = data.isActive;

  try {
    const doc = await FeePlan.findByIdAndUpdate(id, { $set }, { new: true, runValidators: true })
      .populate(PLAN_POPULATE)
      .select('-__v')
      .lean();
    if (!doc) throw notFound('Fee plan not found');
    return doc;
  } catch (err) {
    handleDuplicateKey(err, `A fee plan with this name already exists for this class and year`);
    throw err;
  }
}

export async function deleteFeePlan({ id, filter }) {
  const doc = await FeePlan.findOne({ _id: id, ...filter }).lean();
  if (!doc) throw notFound('Fee plan not found');
  await FeePlan.deleteOne({ _id: id });
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── Invoice ──────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

export async function listInvoices({ filter, query }) {
  const { page, limit, skip } = getPagination(query);
  const q = { ...filter, isDeleted: false };

  if (query.studentId) q.studentId = query.studentId;
  if (query.academicYearId) q.academicYearId = query.academicYearId;
  if (query.classId) q.classId = query.classId;
  if (query.sectionId) q.sectionId = query.sectionId;
  if (query.month) q.month = query.month;
  if (query.termId) q.termId = query.termId;
  if (query.status) q.status = query.status;

  const [data, total] = await Promise.all([
    Invoice.find(q)
      .populate(INVOICE_LIST_POPULATE)
      .select('-items -discounts -__v') // omit line items from list
      .sort({ dueDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Invoice.countDocuments(q),
  ]);

  return { data, total, page, limit, pages: Math.ceil(total / limit) };
}

export async function createInvoice({ schoolId, data }) {
  const {
    studentId,
    academicYearId,
    classId,
    sectionId,
    month,
    termId,
    dueDate,
    items,
    discounts,
    notes,
  } = data;

  const { totalAmount, discountAmount, netAmount } = computeInvoiceAmounts(items, discounts);
  const parsedDueDate = normalizeDate(dueDate);
  const status = computeInvoiceStatus(0, netAmount, parsedDueDate);

  try {
    const doc = await Invoice.create({
      schoolId,
      studentId,
      academicYearId,
      classId,
      sectionId,
      month,
      termId: termId ?? undefined,
      dueDate: parsedDueDate,
      items,
      discounts,
      totalAmount,
      discountAmount,
      netAmount,
      paidAmount: 0,
      dueAmount: netAmount,
      status,
      notes,
    });
    return Invoice.findById(doc._id).populate(INVOICE_DETAIL_POPULATE).select('-__v').lean();
  } catch (err) {
    handleDuplicateKey(err, 'An invoice for this student and period already exists');
    throw err;
  }
}

export async function getInvoiceById({ id, filter }) {
  const doc = await Invoice.findOne({ _id: id, ...filter, isDeleted: false })
    .populate(INVOICE_DETAIL_POPULATE)
    .select('-__v')
    .lean();
  if (!doc) throw notFound('Invoice not found');
  return doc;
}

export async function updateInvoice({ id, filter, data }) {
  const existing = await Invoice.findOne({ _id: id, ...filter }).lean();
  if (!existing) throw notFound('Invoice not found');

  if (existing.status === 'PAID') {
    throw Object.assign(new Error('Cannot modify a fully paid invoice'), { status: 409 });
  }

  const newItems = data.items ?? existing.items;
  const newDiscounts = data.discounts ?? existing.discounts;
  const { totalAmount, discountAmount, netAmount } = computeInvoiceAmounts(newItems, newDiscounts);

  const parsedDueDate = data.dueDate ? normalizeDate(data.dueDate) : existing.dueDate;
  const newDueAmount = Math.max(0, netAmount - existing.paidAmount);
  const newStatus = computeInvoiceStatus(existing.paidAmount, netAmount, parsedDueDate);

  const $set = {
    totalAmount,
    discountAmount,
    netAmount,
    dueAmount: newDueAmount,
    status: newStatus,
    dueDate: parsedDueDate,
  };
  if (data.items !== undefined) $set.items = newItems;
  if (data.discounts !== undefined) $set.discounts = newDiscounts;
  if (data.notes !== undefined) $set.notes = data.notes;

  const doc = await Invoice.findByIdAndUpdate(id, { $set }, { new: true })
    .populate(INVOICE_DETAIL_POPULATE)
    .select('-__v')
    .lean();
  if (!doc) throw notFound('Invoice not found');
  return doc;
}

export async function deleteInvoice({ id, filter, deletedBy }) {
  const existing = await Invoice.findOne({ _id: id, ...filter, isDeleted: false }).lean();
  if (!existing) throw notFound('Invoice not found');
  if (existing.paidAmount > 0) {
    throw Object.assign(
      new Error('Cannot delete an invoice that has payments recorded against it'),
      { status: 409 }
    );
  }
  await Invoice.findByIdAndUpdate(id, {
    $set: { isDeleted: true, deletedAt: new Date(), deletedBy: deletedBy ?? null },
  });
}

export async function restoreInvoice({ id, filter }) {
  const existing = await Invoice.findOne({ _id: id, ...filter, isDeleted: true }).lean();
  if (!existing) throw notFound('Invoice not found or not deleted');
  const doc = await Invoice.findByIdAndUpdate(
    id,
    { $set: { isDeleted: false, deletedAt: null, deletedBy: null } },
    { new: true }
  )
    .populate(INVOICE_DETAIL_POPULATE)
    .select('-__v')
    .lean();
  return doc;
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── Auto-generate invoices ───────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Create one invoice per ACTIVE student in a class (optionally one section)
 * using a fee plan's items as the line items.
 *
 * Already-existing invoices for the same period are silently skipped
 * (11000 duplicate key → counted as "skipped").
 *
 * @returns {{ total, created, skipped, errors }}
 */
export async function generateInvoicesForClass({
  schoolId,
  feePlanId,
  month,
  termId,
  dueDate,
  sectionId,
}) {
  // 1. Fetch the fee plan (validates it belongs to this school)
  const plan = await FeePlan.findOne({ _id: feePlanId, schoolId, isActive: true }).lean();
  if (!plan) throw notFound('Fee plan not found or inactive');

  // 2. Find all active students in the target class
  const studentQuery = {
    schoolId,
    classId: plan.classId,
    academicYearId: plan.academicYearId,
    status: 'ACTIVE',
  };
  if (sectionId) studentQuery.sectionId = sectionId;

  const students = await Student.find(studentQuery).select('_id sectionId').lean();

  if (students.length === 0) {
    return { total: 0, created: 0, skipped: 0, errors: 0 };
  }

  // 3. Pre-compute amounts (same for every student from this plan)
  const { totalAmount, discountAmount, netAmount } = computeInvoiceAmounts(plan.items, []);
  const parsedDueDate = normalizeDate(dueDate);
  const status = computeInvoiceStatus(0, netAmount, parsedDueDate);

  // 4. Attempt to create one invoice per student
  const results = await Promise.allSettled(
    students.map((s) =>
      Invoice.create({
        schoolId,
        studentId: s._id,
        academicYearId: plan.academicYearId,
        classId: plan.classId,
        sectionId: s.sectionId,
        month: month ?? undefined,
        termId: termId ?? undefined,
        feePlanId: plan._id,
        dueDate: parsedDueDate,
        items: plan.items.map((i) => ({ ...i })), // shallow copy
        discounts: [],
        totalAmount,
        discountAmount,
        netAmount,
        paidAmount: 0,
        dueAmount: netAmount,
        status,
      })
    )
  );

  let created = 0,
    skipped = 0,
    errors = 0;
  const errorMessages = [];

  for (const r of results) {
    if (r.status === 'fulfilled') {
      created++;
    } else if (r.reason?.code === 11000) {
      skipped++; // already exists — not an error
    } else {
      errors++;
      errorMessages.push(r.reason?.message ?? 'Unknown error');
    }
  }

  if (errors > 0) {
    const err = new Error(`Generation completed with ${errors} error(s): ${errorMessages[0]}`);
    err.status = 207; // Multi-status
    err.meta = { total: students.length, created, skipped, errors };
    throw err;
  }

  return { total: students.length, created, skipped, errors: 0 };
}
