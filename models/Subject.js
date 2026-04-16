/**
 * models/Subject.js
 *
 * A subject taught in a specific class (e.g. "Mathematics", code "MATH").
 * code is stored uppercase (Mongoose transform) and unique per class.
 * Constraints:
 *   • code is unique per class  { classId, code }
 */
import mongoose from 'mongoose';

const SubjectSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'School is required'],
      index: true,
    },
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Class',
      required: [true, 'Class is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Subject name is required'],
      trim: true,
      maxlength: [100, 'Name must be 100 characters or fewer'],
    },
    /** Short code used in timetables and transcripts (e.g. "MATH", "ENG"). */
    code: {
      type: String,
      required: [true, 'Subject code is required'],
      trim: true,
      uppercase: true, // Mongoose transforms on save
      maxlength: [20, 'Code must be 20 characters or fewer'],
    },
    isOptional: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

// Unique subject code within a class
SubjectSchema.index({ classId: 1, code: 1 }, { unique: true });

export default mongoose.models.Subject ?? mongoose.model('Subject', SubjectSchema);
