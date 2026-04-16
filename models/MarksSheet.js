/**
 * models/MarksSheet.js
 *
 * One document = the complete marks roster for a single subject paper
 * within an exam for a specific class section.
 *
 * Design notes
 * ────────────
 *  Parallel structure to Attendance: one sheet per subject per section per
 *  exam, with an embedded entries[] array (one entry per student).
 *
 *  obtainedMarks is optional — allows creating a sheet before all results
 *  are available, then filling marks in a later PATCH.
 *
 *  isAbsent = true → obtainedMarks is cleared by the service layer.
 *
 *  enteredBy references the User who last wrote the marks (teacher or admin).
 *
 *  Compound unique { examId, classId, sectionId, subjectId } prevents
 *  duplicate marks sheets — caught by handleDuplicateKey → 409.
 */
import mongoose from 'mongoose';

// ─── Sub-schema: per-student entry ────────────────────────────────────────────

const EntrySchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'Student is required'],
    },
    /** Null/absent when student was absent or marks not yet entered */
    obtainedMarks: {
      type: Number,
      min: [0, 'Obtained marks cannot be negative'],
    },
    isAbsent: {
      type: Boolean,
      default: false,
    },
    note: {
      type: String,
      trim: true,
      maxlength: [200, 'Note must be 200 characters or fewer'],
    },
  },
  { _id: false }
);

// ─── Main schema ──────────────────────────────────────────────────────────────

const MarksSheetSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'School is required'],
      index: true,
    },
    examId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Exam',
      required: [true, 'Exam is required'],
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
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: [true, 'Subject is required'],
    },
    /**
     * User who entered / last updated the marks.
     * References User (not Teacher) so admins can override without a
     * Teacher record.
     */
    enteredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'enteredBy is required'],
    },
    entries: {
      type: [EntrySchema],
      default: [],
    },
  },
  { timestamps: true }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────

/** Prevent duplicate marks sheet for the same paper */
MarksSheetSchema.index({ examId: 1, classId: 1, sectionId: 1, subjectId: 1 }, { unique: true });

/** List sheets for an exam — admin / teacher dashboard */
MarksSheetSchema.index({ schoolId: 1, examId: 1 });

/** Student result lookup — multikey index on the embedded array */
MarksSheetSchema.index({ schoolId: 1, 'entries.studentId': 1 });

/** Teacher's marks list — filter by enteredBy */
MarksSheetSchema.index({ schoolId: 1, enteredBy: 1 });

// ─── Model guard ──────────────────────────────────────────────────────────────
export default mongoose.models.MarksSheet ?? mongoose.model('MarksSheet', MarksSheetSchema);
