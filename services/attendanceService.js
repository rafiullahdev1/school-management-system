/**
 * services/attendanceService.js
 *
 * Business logic for daily Attendance records.
 *
 * Key design decisions
 * ────────────────────
 *  Date normalisation
 *    All dates are stored and queried as midnight UTC. normalizeDate() converts
 *    a "YYYY-MM-DD" string to a JS Date at midnight UTC so the compound unique
 *    index { schoolId, classId, sectionId, date } works reliably regardless of
 *    the client timezone.
 *
 *  Lock semantics
 *    updateAttendance() accepts a bypassLock flag. Pass true for admin callers
 *    (SUPER_ADMIN / SCHOOL_ADMIN) to allow editing locked records; false for
 *    TEACHER — attempting to update a locked record returns 403.
 *
 *  Student enrolment check
 *    createAttendance and updateAttendance verify every studentId in the
 *    records array belongs to the specified section in one batch query.
 *
 *  Teacher assignment check
 *    Whether a teacher is assigned to the class/section is checked in the
 *    route handler (not here) so that error messages include HTTP 403 before
 *    the service is called.
 */
import Attendance from '@/models/Attendance';
import Student from '@/models/Student';
import { getPagination, handleDuplicateKey } from '@/lib/helpers';
import { withTransaction } from '@/lib/withTransaction';

// ─── Internal helpers ─────────────────────────────────────────────────────────

function notFound(msg = 'Attendance record not found') {
  return Object.assign(new Error(msg), { status: 404 });
}

function forbidden(msg) {
  return Object.assign(new Error(msg), { status: 403 });
}

/**
 * Convert a "YYYY-MM-DD" string to a JS Date at midnight UTC.
 * Throws 400 for malformed strings.
 */
function normalizeDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const err = new Error(`Invalid date format "${dateStr}". Use YYYY-MM-DD`);
    err.status = 400;
    throw err;
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

// ─── Populate specs ───────────────────────────────────────────────────────────

const DETAIL_POPULATE = [
  { path: 'academicYearId', select: 'name startDate endDate' },
  { path: 'classId', select: 'name sortOrder' },
  { path: 'sectionId', select: 'name' },
  { path: 'markedBy', select: 'name email' },
  { path: 'records.studentId', select: 'fullName admissionNo' },
];

const LIST_POPULATE = [
  { path: 'academicYearId', select: 'name' },
  { path: 'classId', select: 'name' },
  { path: 'sectionId', select: 'name' },
  { path: 'markedBy', select: 'name email' },
];

// ─── FK check ─────────────────────────────────────────────────────────────────

/**
 * Verify every studentId in records belongs to the requested section.
 * One batch DB read regardless of how many records are submitted.
 */
async function validateStudentsEnrolled(records, { classId, sectionId, schoolId }) {
  const studentIds = records.map((r) => r.studentId);

  const found = await Student.find({
    _id: { $in: studentIds },
    sectionId,
    classId,
    schoolId,
  })
    .select('_id')
    .lean();

  if (found.length !== studentIds.length) {
    const foundSet = new Set(found.map((s) => s._id.toString()));
    const bad = studentIds.find((id) => !foundSet.has(id.toString()));
    const err = new Error(`Student ${bad} is not enrolled in this section`);
    err.status = 422;
    throw err;
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── CRUD ─────────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

export async function listAttendance({ filter, query }) {
  const { page, limit, skip } = getPagination(query);
  const q = { ...filter };

  if (query.date) q.date = normalizeDate(query.date);
  if (query.academicYearId) q.academicYearId = query.academicYearId;
  if (query.classId) q.classId = query.classId;
  if (query.sectionId) q.sectionId = query.sectionId;

  const [data, total] = await Promise.all([
    Attendance.find(q)
      .populate(LIST_POPULATE)
      // Omit the large records array from the list view; use GET /:id for detail
      .select('-records -__v')
      .sort({ date: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Attendance.countDocuments(q),
  ]);

  return { data, total, page, limit, pages: Math.ceil(total / limit) };
}

/**
 * Create a new attendance roster for a class section on a given date.
 *
 * Duplicate prevention via transaction
 * ─────────────────────────────────────
 *  The compound unique index {schoolId, classId, sectionId, date} already
 *  prevents duplicates at the DB level, but only surfaces the error AFTER
 *  the insert attempt.  The transaction adds an explicit check-then-insert
 *  pattern that:
 *    1. Detects the duplicate BEFORE writing (cleaner error message)
 *    2. Handles race conditions: if two requests arrive simultaneously,
 *       one gets a WriteConflict → withTransaction retries the callback →
 *       the duplicate is now visible → throws 409 (not a raw 11000).
 */
export async function createAttendance({ schoolId, markedBy, data }) {
  const { date, academicYearId, classId, sectionId, records } = data;

  const normalizedDate = normalizeDate(date);

  // Enrolment check runs outside the transaction — it is read-only and
  // we want this validation error surfaced before we even open a session.
  await validateStudentsEnrolled(records, { classId, sectionId, schoolId });

  let docId;

  await withTransaction(async (session) => {
    // 1. Check for an existing record inside the transaction snapshot.
    //    Any concurrent insert of the same key will cause a WriteConflict
    //    on this request, triggering a retry that detects the duplicate.
    const duplicate = await Attendance.findOne({
      schoolId,
      classId,
      sectionId,
      date: normalizedDate,
    })
      .session(session)
      .lean();

    if (duplicate) {
      const err = new Error('Attendance has already been marked for this section on this date');
      err.status = 409;
      throw err;
    }

    // 2. Create the attendance document inside the same transaction.
    //    Array syntax is required when passing a session.
    const [doc] = await Attendance.create(
      [
        {
          schoolId,
          academicYearId,
          classId,
          sectionId,
          date: normalizedDate,
          markedBy,
          records,
          locked: false,
        },
      ],
      { session }
    );

    docId = doc._id;
  });

  // Post-commit read — no session required.
  return Attendance.findById(docId).populate(DETAIL_POPULATE).select('-__v').lean();
}

export async function getAttendanceById({ id, filter }) {
  const doc = await Attendance.findOne({ _id: id, ...filter })
    .populate(DETAIL_POPULATE)
    .select('-__v')
    .lean();

  if (!doc) throw notFound();
  return doc;
}

export async function updateAttendance({ id, filter, records, locked, bypassLock }) {
  const existing = await Attendance.findOne({ _id: id, ...filter }).lean();
  if (!existing) throw notFound();

  if (existing.locked && !bypassLock) {
    throw forbidden(
      'This attendance record is locked and cannot be modified. Contact an administrator.'
    );
  }

  if (records) {
    await validateStudentsEnrolled(records, {
      classId: existing.classId.toString(),
      sectionId: existing.sectionId.toString(),
      schoolId: existing.schoolId.toString(),
    });
  }

  const $set = {};
  if (records !== undefined) $set.records = records;
  if (locked !== undefined) $set.locked = locked;

  if (Object.keys($set).length === 0) {
    // Nothing to update — return current document
    return getAttendanceById({ id, filter });
  }

  const doc = await Attendance.findByIdAndUpdate(id, { $set }, { new: true, runValidators: true })
    .populate(DETAIL_POPULATE)
    .select('-__v')
    .lean();

  if (!doc) throw notFound();
  return doc;
}

export async function deleteAttendance({ id, filter }) {
  const doc = await Attendance.findOne({ _id: id, ...filter }).lean();
  if (!doc) throw notFound();
  await Attendance.deleteOne({ _id: id });
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── Reports ──────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Per-student attendance summary across an optional date range.
 *
 * Response shape:
 *   { student, summary: { total, present, absent, late, leave }, records: [...] }
 *
 * @param {{ schoolId, studentId, from?, to? }} opts  from/to are YYYY-MM-DD
 */
export async function getStudentSummary({ schoolId, studentId, from, to }) {
  const student = await Student.findOne({ _id: studentId, schoolId })
    .select('fullName admissionNo classId sectionId status')
    .lean();

  if (!student) {
    throw Object.assign(new Error('Student not found in this school'), { status: 404 });
  }

  const dateFilter = {};
  if (from) dateFilter.$gte = normalizeDate(from);
  if (to) dateFilter.$lte = normalizeDate(to);

  const q = { schoolId, 'records.studentId': studentId };
  if (Object.keys(dateFilter).length) q.date = dateFilter;

  const docs = await Attendance.find(q)
    .populate([
      { path: 'classId', select: 'name' },
      { path: 'sectionId', select: 'name' },
    ])
    .select('date classId sectionId locked records')
    .sort({ date: 1 })
    .lean();

  const summary = { total: 0, present: 0, absent: 0, late: 0, leave: 0 };
  const records = [];

  for (const doc of docs) {
    const rec = doc.records.find((r) => r.studentId.toString() === studentId.toString());
    if (!rec) continue;

    summary.total++;
    summary[rec.status.toLowerCase()]++;

    records.push({
      date: doc.date,
      class: doc.classId,
      section: doc.sectionId,
      status: rec.status,
      note: rec.note ?? null,
      locked: doc.locked,
    });
  }

  return { student, summary, records };
}

/**
 * Full attendance report for a class section across an optional date range.
 * Returns all attendance documents with records fully populated.
 *
 * @param {{ schoolId, classId, sectionId, from?, to? }} opts  from/to YYYY-MM-DD
 */
export async function getClassReport({ schoolId, classId, sectionId, from, to }) {
  const dateFilter = {};
  if (from) dateFilter.$gte = normalizeDate(from);
  if (to) dateFilter.$lte = normalizeDate(to);

  const q = { schoolId, classId, sectionId };
  if (Object.keys(dateFilter).length) q.date = dateFilter;

  return Attendance.find(q).populate(DETAIL_POPULATE).select('-__v').sort({ date: 1 }).lean();
}
