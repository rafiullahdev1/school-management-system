/**
 * services/timetableService.js
 *
 * Business logic for Timetable records, including multi-document
 * collision detection.
 *
 * Validation pipeline (run before every create / update)
 * ──────────────────────────────────────────────────────
 *  1. checkSectionSlotDuplicates — no two entries share the same
 *     (dayOfWeek, periodIndex) within the same section's schedule.
 *
 *  2. validateSubjectsBatch — all subjectIds must belong to the
 *     timetable's classId (batch query).
 *
 *  3. validateTeachersBatch — all teacherIds must belong to the
 *     school and be active (batch query with deduplication).
 *
 *  4. checkCollisions — reads all OTHER timetables in the same
 *     { schoolId, academicYearId }, builds slot maps, and scans
 *     the incoming entries for:
 *       • teacher collision: same teacher in same (day, period)
 *       • room collision:    same room in same (day, period)
 *     Internal (within-batch) collisions are detected in the same
 *     pass because slot maps are populated as we iterate.
 *
 * Collision detection complexity
 * ───────────────────────────────
 *  O(T×E) DB read  where T = existing timetables, E = avg entries
 *  O(T×E + N) CPU  where N = incoming entries
 *  One query, no per-entry DB round-trips.
 */
import Timetable from '@/models/Timetable';
import AcademicYear from '@/models/AcademicYear';
import Class from '@/models/Class';
import Section from '@/models/Section';
import Subject from '@/models/Subject';
import Teacher from '@/models/Teacher';
import { getPagination, handleDuplicateKey } from '@/lib/helpers';
import { DAY_ORDER } from '@/validators/timetableValidator';

// ─── Populate specs ───────────────────────────────────────────────────────────

const POPULATE = [
  { path: 'academicYearId', select: 'name startDate endDate' },
  { path: 'classId', select: 'name sortOrder' },
  { path: 'sectionId', select: 'name capacity' },
  { path: 'entries.subjectId', select: 'name code isOptional' },
  { path: 'entries.teacherId', select: 'fullName employeeId' },
];

// ─── Internal error factories ─────────────────────────────────────────────────

function conflict(msg) {
  return Object.assign(new Error(msg), { status: 409 });
}
function notFound(msg = 'Timetable not found') {
  return Object.assign(new Error(msg), { status: 404 });
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── Validation pipeline ──────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Step 1 — Ensure no two entries in the incoming array claim the same
 * (dayOfWeek, periodIndex) slot for this section.
 */
function checkSectionSlotDuplicates(entries) {
  const seen = new Set();
  for (const e of entries) {
    const key = `${e.dayOfWeek}:${e.periodIndex}`;
    if (seen.has(key)) {
      throw conflict(
        `Duplicate slot in timetable: ${e.dayOfWeek} period ${e.periodIndex} appears more than once`
      );
    }
    seen.add(key);
  }
}

/**
 * Step 2 — All subjectIds must belong to the specified classId.
 * One batch query; O(1) DB reads regardless of entry count.
 */
async function validateSubjectsBatch(entries, classId, schoolId) {
  const uniqueSubjectIds = [...new Set(entries.map((e) => e.subjectId))];

  const found = await Subject.find({
    _id: { $in: uniqueSubjectIds },
    classId,
    schoolId,
  })
    .select('_id')
    .lean();

  if (found.length !== uniqueSubjectIds.length) {
    const foundSet = new Set(found.map((s) => s._id.toString()));
    const bad = uniqueSubjectIds.find((id) => !foundSet.has(id));
    throw Object.assign(new Error(`Subject ${bad} does not belong to this class`), { status: 404 });
  }
}

/**
 * Step 3 — All teacherIds must reference active Teacher records in the school.
 * Deduplicates before querying.
 */
async function validateTeachersBatch(entries, schoolId) {
  const uniqueTeacherIds = [...new Set(entries.map((e) => e.teacherId))];

  const found = await Teacher.find({
    _id: { $in: uniqueTeacherIds },
    schoolId,
    isActive: true,
  })
    .select('_id')
    .lean();

  if (found.length !== uniqueTeacherIds.length) {
    const foundSet = new Set(found.map((t) => t._id.toString()));
    const bad = uniqueTeacherIds.find((id) => !foundSet.has(id));
    throw Object.assign(new Error(`Teacher ${bad} not found or inactive in this school`), {
      status: 404,
    });
  }
}

/**
 * Step 4 — Detect teacher and room collisions across the entire school
 * for the given academic year.
 *
 * Algorithm:
 *  a. Fetch all existing timetables in { schoolId, academicYearId }
 *     excluding the timetable being updated (excludeId).
 *  b. Build Map<teacherKey, sectionId> and Map<roomKey, sectionId>
 *     from their entries.
 *  c. Scan incoming entries one by one:
 *     - Check teacher key → throw on collision
 *     - Check room key (if room present) → throw on collision
 *     - Add both keys to the maps so subsequent entries in the same
 *       batch are checked against previously-seen incoming entries
 *       (handles within-batch self-collisions).
 *
 * @param {object[]} entries        Incoming entries to validate
 * @param {string}   schoolId
 * @param {string}   academicYearId
 * @param {string}   [excludeId]    Timetable _id to exclude (own document on update)
 */
async function checkCollisions({ entries, schoolId, academicYearId, excludeId }) {
  const query = { schoolId, academicYearId };
  if (excludeId) query._id = { $ne: excludeId };

  const existing = await Timetable.find(query)
    .select('sectionId entries.teacherId entries.dayOfWeek entries.periodIndex entries.room')
    .lean();

  // Build collision maps from existing timetables
  const teacherSlots = new Map(); // `${teacherId}:${day}:${period}` → sectionId label
  const roomSlots = new Map(); // `${room_lower}:${day}:${period}` → sectionId label

  for (const tt of existing) {
    const label = tt.sectionId.toString();
    for (const e of tt.entries) {
      teacherSlots.set(`${e.teacherId}:${e.dayOfWeek}:${e.periodIndex}`, label);
      if (e.room) {
        roomSlots.set(`${e.room.toLowerCase()}:${e.dayOfWeek}:${e.periodIndex}`, label);
      }
    }
  }

  // Check incoming entries sequentially, also catching within-batch duplicates
  for (const e of entries) {
    const teacherKey = `${e.teacherId}:${e.dayOfWeek}:${e.periodIndex}`;
    if (teacherSlots.has(teacherKey)) {
      throw conflict(
        `Teacher collision on ${e.dayOfWeek} period ${e.periodIndex}: ` +
          `teacher is already scheduled in another section`
      );
    }

    if (e.room) {
      const roomKey = `${e.room.toLowerCase()}:${e.dayOfWeek}:${e.periodIndex}`;
      if (roomSlots.has(roomKey)) {
        throw conflict(
          `Room collision on ${e.dayOfWeek} period ${e.periodIndex}: ` +
            `room "${e.room}" is already booked`
        );
      }
      roomSlots.set(roomKey, 'incoming');
    }

    // Mark as seen for self-collision detection within this batch
    teacherSlots.set(teacherKey, 'incoming');
  }
}

/**
 * Orchestrates the full validation pipeline.
 * Called before both create and update.
 */
async function validateEntries({ entries, classId, schoolId, academicYearId, excludeId }) {
  if (entries.length === 0) return; // empty timetable is valid
  checkSectionSlotDuplicates(entries);
  await validateSubjectsBatch(entries, classId, schoolId);
  await validateTeachersBatch(entries, schoolId);
  await checkCollisions({ entries, schoolId, academicYearId, excludeId });
}

// ─── Validate top-level FK references ────────────────────────────────────────

async function assertAcademicYear(academicYearId, schoolId) {
  const doc = await AcademicYear.findOne({ _id: academicYearId, schoolId }).lean();
  if (!doc)
    throw Object.assign(new Error('Academic year not found in this school'), { status: 404 });
}

async function assertClassSection(classId, sectionId, schoolId) {
  const [cls, sec] = await Promise.all([
    Class.findOne({ _id: classId, schoolId }).lean(),
    Section.findOne({ _id: sectionId, classId, schoolId }).lean(),
  ]);
  if (!cls) throw Object.assign(new Error('Class not found in this school'), { status: 404 });
  if (!sec)
    throw Object.assign(new Error('Section not found in this class/school'), { status: 404 });
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── CRUD ─────────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

export async function listTimetables({ filter, query }) {
  const { page, limit, skip } = getPagination(query);
  const q = { ...filter };

  if (query.academicYearId) q.academicYearId = query.academicYearId;
  if (query.classId) q.classId = query.classId;
  if (query.sectionId) q.sectionId = query.sectionId;

  const [data, total] = await Promise.all([
    Timetable.find(q)
      .populate([
        { path: 'academicYearId', select: 'name' },
        { path: 'classId', select: 'name' },
        { path: 'sectionId', select: 'name' },
      ])
      // Omit entries array from list — use GET /:id for full detail
      .select('-entries -__v')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Timetable.countDocuments(q),
  ]);

  return { data, total, page, limit, pages: Math.ceil(total / limit) };
}

export async function createTimetable({ schoolId, data }) {
  const { academicYearId, classId, sectionId, entries } = data;

  await assertAcademicYear(academicYearId, schoolId);
  await assertClassSection(classId, sectionId, schoolId);
  await validateEntries({ entries, classId, schoolId, academicYearId });

  try {
    const doc = await Timetable.create({ schoolId, academicYearId, classId, sectionId, entries });
    return Timetable.findById(doc._id).populate(POPULATE).select('-__v').lean();
  } catch (err) {
    handleDuplicateKey(err, 'A timetable for this section already exists in this academic year');
    throw err;
  }
}

export async function getTimetableById({ id, filter }) {
  const doc = await Timetable.findOne({ _id: id, ...filter })
    .populate(POPULATE)
    .select('-__v')
    .lean();

  if (!doc) throw notFound();
  return doc;
}

export async function updateTimetable({ id, filter, entries }) {
  const existing = await Timetable.findOne({ _id: id, ...filter }).lean();
  if (!existing) throw notFound();

  const { schoolId, academicYearId, classId } = existing;

  await validateEntries({
    entries,
    classId: classId.toString(),
    schoolId: schoolId.toString(),
    academicYearId: academicYearId.toString(),
    excludeId: id,
  });

  const doc = await Timetable.findByIdAndUpdate(
    id,
    { $set: { entries } },
    { new: true, runValidators: true }
  )
    .populate(POPULATE)
    .select('-__v')
    .lean();

  if (!doc) throw notFound();
  return doc;
}

export async function deleteTimetable({ id, filter }) {
  const doc = await Timetable.findOne({ _id: id, ...filter }).lean();
  if (!doc) throw notFound();
  await Timetable.deleteOne({ _id: id });
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── Specialized read views ───────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Returns the full timetable for a specific section + academic year.
 * Entries are sorted by day order then by periodIndex for display.
 *
 * @param {{ schoolId, academicYearId, sectionId }} opts
 */
export async function getTimetableByClass({ schoolId, academicYearId, sectionId }) {
  const doc = await Timetable.findOne({ schoolId, academicYearId, sectionId })
    .populate(POPULATE)
    .select('-__v')
    .lean();

  if (!doc) throw notFound('No timetable found for this section and academic year');

  doc.entries = sortEntries(doc.entries);
  return doc;
}

/**
 * Returns a flat, sorted list of all schedule slots for a specific teacher
 * across all sections in the same school + academic year.
 *
 * Response shape:
 *   { teacher, academicYear, schedule: [{ class, section, dayOfWeek,
 *     periodIndex, subject, room, timetableId }] }
 *
 * @param {{ schoolId, academicYearId, teacherId }} opts
 */
export async function getTimetableByTeacher({ schoolId, academicYearId, teacherId }) {
  // Verify teacher exists in this school
  const teacher = await Teacher.findOne({ _id: teacherId, schoolId, isActive: true })
    .select('fullName employeeId designation')
    .lean();
  if (!teacher) throw Object.assign(new Error('Teacher not found in this school'), { status: 404 });

  const academicYear = await AcademicYear.findOne({ _id: academicYearId, schoolId })
    .select('name startDate endDate')
    .lean();
  if (!academicYear) throw Object.assign(new Error('Academic year not found'), { status: 404 });

  // Find all timetables in this school+year that have entries for this teacher
  const timetables = await Timetable.find({
    schoolId,
    academicYearId,
    'entries.teacherId': teacherId,
  })
    .populate([
      { path: 'classId', select: 'name sortOrder' },
      { path: 'sectionId', select: 'name' },
      { path: 'entries.subjectId', select: 'name code' },
    ])
    .select('-__v')
    .lean();

  // Flatten to a single list of slots, keeping only entries for this teacher
  const schedule = [];
  for (const tt of timetables) {
    for (const e of tt.entries) {
      if (e.teacherId.toString() !== teacherId.toString()) continue;
      schedule.push({
        timetableId: tt._id,
        class: tt.classId,
        section: tt.sectionId,
        dayOfWeek: e.dayOfWeek,
        periodIndex: e.periodIndex,
        subject: e.subjectId,
        room: e.room ?? null,
      });
    }
  }

  // Sort by canonical day order then period index
  schedule.sort((a, b) => {
    const dayDiff = (DAY_ORDER[a.dayOfWeek] ?? 0) - (DAY_ORDER[b.dayOfWeek] ?? 0);
    return dayDiff !== 0 ? dayDiff : a.periodIndex - b.periodIndex;
  });

  return { teacher, academicYear, schedule };
}

// ─── Internal sort helper ─────────────────────────────────────────────────────

function sortEntries(entries) {
  return [...entries].sort((a, b) => {
    const dayDiff = (DAY_ORDER[a.dayOfWeek] ?? 0) - (DAY_ORDER[b.dayOfWeek] ?? 0);
    return dayDiff !== 0 ? dayDiff : a.periodIndex - b.periodIndex;
  });
}
