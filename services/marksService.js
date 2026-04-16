/**
 * services/marksService.js
 *
 * Business logic for marks entry and retrieval.
 *
 * Core operation: upsertMarksSheet
 * ─────────────────────────────────
 *  "Upsert" — create if it doesn't exist, replace entries if it does.
 *  This runs inside a transaction so:
 *    • A second concurrent submission for the same paper does not create a
 *      duplicate or cause a partial write.
 *    • If the teacher submits marks and the server crashes mid-write, the
 *      transaction rolls back — no partial entries are persisted.
 *
 * Supporting functions
 * ────────────────────
 *  listMarksSheets   — filtered list for an exam / section / subject
 *  getMarkSheetById  — single sheet with full populate
 *
 * Validation
 * ──────────
 *  1. The ExamSchedule must exist for the requested exam/class/section/subject.
 *     This also gives us totalMarks to validate individual scores against.
 *  2. Every entry's obtainedMarks must be ≤ totalMarks (unless isAbsent).
 *  3. The Exam must belong to this school.
 */
import mongoose from 'mongoose';
import MarksSheet from '@/models/MarksSheet';
import ExamSchedule from '@/models/ExamSchedule';
import Exam from '@/models/Exam';
import { withTransaction } from '@/lib/withTransaction';

// ─── Error factories ──────────────────────────────────────────────────────────

function notFound(msg = 'Marks sheet not found') {
  return Object.assign(new Error(msg), { status: 404 });
}
function badRequest(msg) {
  return Object.assign(new Error(msg), { status: 400 });
}

// ─── Populate specs ───────────────────────────────────────────────────────────

const SHEET_POPULATE = [
  { path: 'examId', select: 'name type startDate endDate' },
  { path: 'classId', select: 'name' },
  { path: 'sectionId', select: 'name' },
  { path: 'subjectId', select: 'name code' },
  { path: 'enteredBy', select: 'name email' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Return a clean entries array:
 *   - isAbsent = true  → clear obtainedMarks (null)
 *   - isAbsent = false → keep obtainedMarks (validated by caller)
 */
function normaliseEntries(entries) {
  return entries.map(({ studentId, obtainedMarks, isAbsent, note }) => ({
    studentId,
    isAbsent: !!isAbsent,
    obtainedMarks: isAbsent ? undefined : obtainedMarks,
    ...(note !== undefined && { note }),
  }));
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── List / Get ───────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Return all marks sheets matching an optional filter.
 *
 * Supported query params:
 *   examId, classId, sectionId, subjectId
 */
export async function listMarksSheets({ filter, query }) {
  const q = { ...filter };

  if (query.examId) q.examId = query.examId;
  if (query.classId) q.classId = query.classId;
  if (query.sectionId) q.sectionId = query.sectionId;
  if (query.subjectId) q.subjectId = query.subjectId;

  const data = await MarksSheet.find(q)
    .populate(SHEET_POPULATE)
    .select('-__v')
    .sort({ createdAt: -1 })
    .lean();

  return { data, total: data.length };
}

export async function getMarkSheetById({ id, filter }) {
  const doc = await MarksSheet.findOne({ _id: id, ...filter })
    .populate(SHEET_POPULATE)
    .select('-__v')
    .lean();
  if (!doc) throw notFound();
  return doc;
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── Upsert (create or update) ────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Create a new marks sheet or replace the entries on an existing one.
 *
 * Both paths run inside a MongoDB transaction so:
 *   • No duplicate sheets can be created concurrently.
 *   • A partial write never leaves the DB in an inconsistent state.
 *
 * Transaction flow
 * ────────────────
 *  1. Read existing sheet WITH session (snapshot isolation)
 *  2a. If found → update entries + enteredBy in-place, save with session
 *  2b. If not found → create with session
 *  3. Return the sheet _id (used for the post-commit populate read)
 *
 * Race condition
 * ──────────────
 *  Two concurrent POSTs for the same {examId, classId, sectionId, subjectId}:
 *    - Second request gets a WriteConflict on commit.
 *    - withTransaction retries the callback.
 *    - On retry the sheet already exists → path 2a (update).
 *
 * @param {{ schoolId: string, data: object, enteredBy: string }} opts
 */
export async function upsertMarksSheet({ schoolId, data, enteredBy }) {
  const { examId, classId, sectionId, subjectId, entries } = data;

  // ── Pre-transaction validation ────────────────────────────────────────────
  // These are read-only checks; running them before opening a session keeps
  // the transaction window as short as possible.

  // 1. Verify the exam belongs to this school.
  const exam = await Exam.findOne({ _id: examId, schoolId }).lean();
  if (!exam) throw notFound('Exam not found in this school');

  // 2. Verify the exam schedule exists for this class/section/subject.
  //    The schedule document gives us totalMarks to validate scores against.
  const schedule = await ExamSchedule.findOne({
    examId,
    classId,
    sectionId,
    subjectId,
    schoolId,
  }).lean();
  if (!schedule) {
    throw notFound(
      'No exam schedule found for this subject/section. ' +
        'Create an ExamSchedule before entering marks.'
    );
  }

  // 3. Validate every individual score.
  for (const entry of entries) {
    if (entry.isAbsent) continue; // absent entries have no score to validate

    if (entry.obtainedMarks === undefined || entry.obtainedMarks === null) continue;

    if (entry.obtainedMarks < 0) {
      throw badRequest(`obtainedMarks cannot be negative`);
    }
    if (entry.obtainedMarks > schedule.totalMarks) {
      throw badRequest(
        `obtainedMarks (${entry.obtainedMarks}) exceeds totalMarks (${schedule.totalMarks}) ` +
          `for subject ${schedule.subjectId}`
      );
    }
  }

  const cleanEntries = normaliseEntries(entries);

  // ── Transactional upsert ──────────────────────────────────────────────────
  let sheetId;

  await withTransaction(async (session) => {
    // Read with session so the check participates in the transaction snapshot.
    const existing = await MarksSheet.findOne({
      examId,
      classId,
      sectionId,
      subjectId,
    }).session(session);

    if (existing) {
      // UPDATE — replace the entries array and record who last edited.
      existing.entries = cleanEntries;
      existing.enteredBy = new mongoose.Types.ObjectId(enteredBy);
      await existing.save({ session });
      sheetId = existing._id;
    } else {
      // CREATE — insert a fresh marks sheet.
      // Array syntax is required when using sessions with Model.create().
      const [created] = await MarksSheet.create(
        [
          {
            schoolId,
            examId,
            classId,
            sectionId,
            subjectId,
            enteredBy,
            entries: cleanEntries,
          },
        ],
        { session }
      );
      sheetId = created._id;
    }
  });

  // ── Post-commit: return fully populated document ──────────────────────────
  return MarksSheet.findById(sheetId).populate(SHEET_POPULATE).select('-__v').lean();
}
