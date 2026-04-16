/**
 * models/AcademicYear.js
 *
 * Represents a school's academic year (e.g. "2024-2025").
 * Constraints:
 *   • name is unique per school  { schoolId, name }
 *   • Only one isActive year is enforced in the service layer, not here,
 *     so that a DB-level flag flip is always atomic.
 */
import mongoose from 'mongoose';

const AcademicYearSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'School is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Academic year name is required'],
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
    /** Only one academic year per school should be active at a time.
     *  Enforced in academicYearService (updateMany before create/patch). */
    isActive: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

// Unique name within a school
AcademicYearSchema.index({ schoolId: 1, name: 1 }, { unique: true });

export default mongoose.models.AcademicYear ?? mongoose.model('AcademicYear', AcademicYearSchema);
