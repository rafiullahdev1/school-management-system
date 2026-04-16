/**
 * models/Term.js
 *
 * A sub-period within an AcademicYear (e.g. "Term 1", "First Semester").
 * Constraints:
 *   • name is unique per academic year  { academicYearId, name }
 *   • Term dates must fall within parent academic-year dates (service-enforced)
 */
import mongoose from 'mongoose';

const TermSchema = new mongoose.Schema(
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
    name: {
      type: String,
      required: [true, 'Term name is required'],
      trim: true,
      maxlength: [50, 'Name must be 50 characters or fewer'],
    },
    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
    },
    endDate: {
      type: Date,
      required: [true, 'End date is required'],
    },
  },
  { timestamps: true }
);

// Unique term name within an academic year
TermSchema.index({ academicYearId: 1, name: 1 }, { unique: true });

export default mongoose.models.Term ?? mongoose.model('Term', TermSchema);
