/**
 * models/GradeScale.js
 *
 * Configurable grade mapping table.  Each school can define one or more
 * grade scales; exactly one may be flagged isDefault = true.
 *
 * Design notes
 * ────────────
 *  ranges[] — sorted descending by minPercentage in the service layer
 *  before resolving a grade.  The model does not enforce order so that
 *  ranges can be freely created and edited via the API.
 *
 *  isDefault — a partial unique index allows at most one default per
 *  school while permitting unlimited non-default scales.
 *
 *  Built-in fallback — if no GradeScale exists for a school, the
 *  reportCardService falls back to the hardcoded DEFAULT_RANGES constant.
 *  This means report cards work out-of-the-box without any configuration.
 *
 * Example range entry:
 *   { minPercentage: 90, maxPercentage: 100, grade: 'A+', gradePoint: 4.0, remark: 'Outstanding' }
 */
import mongoose from 'mongoose';

// ─── Sub-schema: one band in the scale ────────────────────────────────────────

const RangeSchema = new mongoose.Schema(
  {
    /** Lower bound (inclusive). Example: 80 means "≥ 80%" */
    minPercentage: {
      type: Number,
      required: [true, 'minPercentage is required'],
      min: [0, 'Cannot be negative'],
      max: [100, 'Cannot exceed 100'],
    },
    /** Upper bound (inclusive). Example: 89 means "≤ 89%" */
    maxPercentage: {
      type: Number,
      required: [true, 'maxPercentage is required'],
      min: [0, 'Cannot be negative'],
      max: [100, 'Cannot exceed 100'],
    },
    /** Letter grade displayed on reports. Example: "A+" */
    grade: {
      type: String,
      required: [true, 'Grade letter is required'],
      trim: true,
      maxlength: [5, 'Grade must be 5 characters or fewer'],
    },
    /** GPA-style numeric point. Example: 4.0 */
    gradePoint: {
      type: Number,
      required: [true, 'gradePoint is required'],
      min: 0,
      max: 10,
    },
    /** Short descriptive remark. Example: "Outstanding" */
    remark: {
      type: String,
      trim: true,
      maxlength: [50, 'Remark must be 50 characters or fewer'],
    },
  },
  { _id: false }
);

// ─── Main schema ──────────────────────────────────────────────────────────────

const GradeScaleSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'School is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Scale name is required'],
      trim: true,
      maxlength: [100, 'Name must be 100 characters or fewer'],
    },
    /**
     * When true this scale is used for report card generation.
     * A partial unique index on { schoolId } where isDefault === true
     * ensures at most one default per school.
     */
    isDefault: {
      type: Boolean,
      default: false,
    },
    ranges: {
      type: [RangeSchema],
      validate: {
        validator: (v) => Array.isArray(v) && v.length > 0,
        message: 'At least one grade range is required',
      },
    },
  },
  { timestamps: true }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────

/**
 * Partial unique index: only documents where isDefault === true are
 * included, so at most one default exists per school.
 * Multiple non-default scales (isDefault: false) are freely allowed.
 */
GradeScaleSchema.index(
  { schoolId: 1 },
  {
    unique: true,
    partialFilterExpression: { isDefault: true },
    name: 'one_default_grade_scale_per_school',
  }
);

/** List scales for a school */
GradeScaleSchema.index({ schoolId: 1, isDefault: 1 });

// ─── Model guard ──────────────────────────────────────────────────────────────
export default mongoose.models.GradeScale ?? mongoose.model('GradeScale', GradeScaleSchema);
