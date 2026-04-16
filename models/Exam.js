/**
 * models/Exam.js
 *
 * An Exam represents a named examination event within an academic year
 * (e.g. "Unit Test 1", "Mid-Term", "Final"). Each exam can span multiple
 * days; individual subject dates are stored on ExamSchedule.
 *
 * Design notes
 * ────────────
 *  termId is optional — some schools don't structure exams by term.
 *
 *  Uniqueness: one exam name per school per academic year.
 *  If the same school runs "Unit Test 1" twice in a year, they should
 *  use names like "Unit Test 1 (Term 1)".
 */
import mongoose from 'mongoose';

export const EXAM_TYPES = /** @type {const} */ (['UNIT', 'MID', 'FINAL']);

const ExamSchema = new mongoose.Schema(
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
    /** Optional — link exam to a specific term */
    termId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Term',
    },
    name: {
      type: String,
      required: [true, 'Exam name is required'],
      trim: true,
      maxlength: [150, 'Name must be 150 characters or fewer'],
    },
    type: {
      type: String,
      enum: { values: EXAM_TYPES, message: 'Type must be UNIT, MID, or FINAL' },
      required: [true, 'Exam type is required'],
    },
    /** First day of the exam window (inclusive) */
    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
    },
    /** Last day of the exam window (inclusive) */
    endDate: {
      type: Date,
      required: [true, 'End date is required'],
    },
  },
  { timestamps: true }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────

/** One exam name per school per academic year */
ExamSchema.index({ schoolId: 1, academicYearId: 1, name: 1 }, { unique: true });

/** List exams by academic year */
ExamSchema.index({ schoolId: 1, academicYearId: 1 });

/** Optionally filter by term */
ExamSchema.index({ schoolId: 1, termId: 1 });

// ─── Model guard ──────────────────────────────────────────────────────────────
export default mongoose.models.Exam ?? mongoose.model('Exam', ExamSchema);
