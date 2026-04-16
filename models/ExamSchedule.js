/**
 * models/ExamSchedule.js
 *
 * One document = a single subject's paper within an exam for a specific
 * class section.  Stores when the paper is held and its marks breakdown.
 *
 * Design notes
 * ────────────
 *  schoolId is denormalised (copied from Exam at create time) so we can
 *  run efficient school-scoped queries without joining through Exam.
 *
 *  passingMarks <= totalMarks is validated in the service layer so the
 *  check runs for both create (Mongoose create) and update
 *  (findByIdAndUpdate where schema validators don't have the full context).
 *
 *  Compound unique { examId, classId, sectionId, subjectId } — one
 *  schedule entry per subject per section per exam.
 */
import mongoose from 'mongoose';

const ExamScheduleSchema = new mongoose.Schema(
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
    /** Midnight UTC — the date this subject's paper is held */
    examDate: {
      type: Date,
      required: [true, 'Exam date is required'],
    },
    totalMarks: {
      type: Number,
      required: [true, 'Total marks is required'],
      min: [1, 'Total marks must be at least 1'],
      max: [1000, 'Total marks cannot exceed 1000'],
    },
    passingMarks: {
      type: Number,
      required: [true, 'Passing marks is required'],
      min: [0, 'Passing marks cannot be negative'],
      max: [1000, 'Passing marks cannot exceed 1000'],
    },
  },
  { timestamps: true }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────

/** One schedule per exam/class/section/subject combination */
ExamScheduleSchema.index({ examId: 1, classId: 1, sectionId: 1, subjectId: 1 }, { unique: true });

/** List all schedules for an exam */
ExamScheduleSchema.index({ schoolId: 1, examId: 1 });

/** Report card: find schedules for a student's section */
ExamScheduleSchema.index({ schoolId: 1, classId: 1, sectionId: 1 });

// ─── Model guard ──────────────────────────────────────────────────────────────
export default mongoose.models.ExamSchedule ?? mongoose.model('ExamSchedule', ExamScheduleSchema);
