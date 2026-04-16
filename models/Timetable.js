/**
 * models/Timetable.js
 *
 * One document = the full weekly schedule for a single class section within
 * one academic year. entries[] holds every scheduled slot across all days.
 *
 * Design notes
 * ────────────
 *  One timetable per section per academic year is enforced by the compound
 *  unique index { schoolId, academicYearId, sectionId }.
 *
 *  entries[].room is optional — schools that don't track room assignments can
 *  omit it. Room-collision checks only run when the field is present.
 *
 *  Collision guarantees (teacher + room) are NOT enforced by DB indexes
 *  because they span multiple documents. They are enforced exclusively by the
 *  service layer (timetableService.js) which reads all sibling timetables
 *  before each write.
 *
 *  dayOfWeek uses short string codes (MON–SUN) rather than numbers for
 *  readability in API responses and front-end rendering.
 */
import mongoose from 'mongoose';

// ─── Sub-schema: a single scheduled period ────────────────────────────────────

const EntrySchema = new mongoose.Schema(
  {
    dayOfWeek: {
      type: String,
      required: [true, 'Day of week is required'],
      enum: {
        values: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
        message: 'dayOfWeek must be MON, TUE, WED, THU, FRI, SAT, or SUN',
      },
    },
    /**
     * 1-based period number within the day (period 1 = first period of the day).
     */
    periodIndex: {
      type: Number,
      required: [true, 'Period index is required'],
      min: [1, 'Period index must be at least 1'],
      max: [20, 'Period index cannot exceed 20'],
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: [true, 'Subject is required'],
    },
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Teacher',
      required: [true, 'Teacher is required'],
    },
    /**
     * Optional room / classroom identifier (e.g. "Room 101", "Lab A").
     * When present, room-collision detection is applied.
     */
    room: {
      type: String,
      trim: true,
      maxlength: [50, 'Room must be 50 characters or fewer'],
    },
  },
  { _id: false }
);

// ─── Main schema ──────────────────────────────────────────────────────────────

const TimetableSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'School is required'],
      index: true,
    },
    academicYearId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicYear',
      required: [true, 'Academic year is required'],
      index: true,
    },
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Class',
      required: [true, 'Class is required'],
    },
    sectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Section',
      required: [true, 'Section is required'],
    },
    entries: {
      type: [EntrySchema],
      default: [],
    },
  },
  { timestamps: true }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────

/**
 * Enforce one timetable per section per academic year.
 * Attempting to POST a duplicate returns MongoDB error 11000 → 409.
 */
TimetableSchema.index({ schoolId: 1, academicYearId: 1, sectionId: 1 }, { unique: true });

/**
 * Used by GET /by-teacher to find all timetables containing a specific teacher.
 */
TimetableSchema.index({ schoolId: 1, academicYearId: 1, 'entries.teacherId': 1 });

/**
 * Used by GET /by-class — direct classId+sectionId lookup.
 */
TimetableSchema.index({ schoolId: 1, classId: 1, sectionId: 1 });

// ─── Model guard ──────────────────────────────────────────────────────────────
export default mongoose.models.Timetable ?? mongoose.model('Timetable', TimetableSchema);
