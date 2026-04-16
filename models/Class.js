/**
 * models/Class.js
 *
 * A grade/class level in a school (e.g. "Grade 1", "Form 2", "JSS 1").
 * sortOrder controls the display order in lists (ascending = youngest first).
 * Constraints:
 *   • name is unique per school  { schoolId, name }
 */
import mongoose from 'mongoose';

const ClassSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'School is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Class name is required'],
      trim: true,
      maxlength: [80, 'Name must be 80 characters or fewer'],
    },
    /** Display order — lower numbers appear first. */
    sortOrder: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true }
);

// Unique class name within a school
ClassSchema.index({ schoolId: 1, name: 1 }, { unique: true });

export default mongoose.models.Class ?? mongoose.model('Class', ClassSchema);
