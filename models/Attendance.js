/**
 * models/Attendance.js
 *
 * One document = the full attendance roster for a single class section on a
 * single calendar date.
 *
 * Design notes
 * ────────────
 *  One attendance record per section per date is enforced by the compound
 *  unique index { schoolId, classId, sectionId, date }.
 *
 *  date is stored as midnight UTC (normalised in the service layer) so that
 *  equality checks work correctly regardless of the client timezone. The
 *  compound unique index relies on this normalisation.
 *
 *  records[] embeds one entry per student. Storing them embedded (rather
 *  than a separate collection) keeps all attendance for a class day in a
 *  single document — one read for mark/query.
 *
 *  locked = true prevents further modifications by TEACHER role. Admins can
 *  bypass the lock. Once locked, daily attendance becomes part of the
 *  official record.
 *
 *  markedBy references the User (not Teacher) because reception or admins
 *  may also record attendance in some school configurations.
 */
import mongoose from 'mongoose';

export const ATTENDANCE_STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'LEAVE'];

// ─── Sub-schema: per-student record ───────────────────────────────────────────

const RecordSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'Student is required'],
    },
    status: {
      type: String,
      enum: {
        values: ATTENDANCE_STATUSES,
        message: 'Status must be PRESENT, ABSENT, LATE, or LEAVE',
      },
      required: [true, 'Status is required'],
      default: 'PRESENT',
    },
    /** Optional free-text note (e.g. "medical leave", "parent informed"). */
    note: {
      type: String,
      trim: true,
      maxlength: [200, 'Note must be 200 characters or fewer'],
    },
  },
  { _id: false }
);

// ─── Main schema ──────────────────────────────────────────────────────────────

const AttendanceSchema = new mongoose.Schema(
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
    /**
     * Stored as midnight UTC. Always normalised by the service layer before
     * writes or range queries so the unique index works correctly.
     */
    date: {
      type: Date,
      required: [true, 'Date is required'],
    },
    markedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Marked-by user is required'],
    },
    records: {
      type: [RecordSchema],
      default: [],
    },
    /**
     * When true, TEACHER role cannot modify this record.
     * Admins and SCHOOL_ADMIN can still update regardless.
     */
    locked: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────

/**
 * Prevent duplicate attendance for the same section on the same date.
 * Attempts to POST a duplicate are caught by handleDuplicateKey → 409.
 */
AttendanceSchema.index({ schoolId: 1, classId: 1, sectionId: 1, date: 1 }, { unique: true });

/**
 * Student-summary report: find all attendance documents containing a student.
 * Multikey index — one index entry per array element.
 */
AttendanceSchema.index({ schoolId: 1, 'records.studentId': 1, date: 1 });

/**
 * Teacher "my attendance" list — filter by markedBy quickly.
 */
AttendanceSchema.index({ schoolId: 1, markedBy: 1, date: -1 });

// ─── Model guard ──────────────────────────────────────────────────────────────
export default mongoose.models.Attendance ?? mongoose.model('Attendance', AttendanceSchema);
