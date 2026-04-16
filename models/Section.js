/**
 * models/Section.js
 *
 * A division of a Class (e.g. "Grade 1A", "Form 2 Blue").
 * capacity = maximum number of students that can be enrolled.
 * Constraints:
 *   • name is unique per class  { classId, name }
 */
import mongoose from 'mongoose';

const SectionSchema = new mongoose.Schema(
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
      required: [true, 'Section name is required'],
      trim: true,
      maxlength: [20, 'Name must be 20 characters or fewer'],
    },
    capacity: {
      type: Number,
      required: [true, 'Capacity is required'],
      min: [1, 'Capacity must be at least 1'],
      max: [500, 'Capacity cannot exceed 500'],
    },
  },
  { timestamps: true }
);

// Unique section name within a class
SectionSchema.index({ classId: 1, name: 1 }, { unique: true });

export default mongoose.models.Section ?? mongoose.model('Section', SectionSchema);
