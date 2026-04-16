/**
 * models/FeePlan.js
 *
 * A fee plan is the canonical fee structure for a class in an academic year.
 * When invoices are auto-generated, each student in that class gets a copy
 * of these line items.  Changes to the plan do NOT retroactively modify
 * previously generated invoices.
 *
 * Design notes
 * ────────────
 *  feeType is a free-text label (e.g. "Tuition", "Bus", "Lab Fee").
 *  Schools define their own fee categories — no enum constraint here.
 *
 *  Compound unique { schoolId, academicYearId, classId, name } — a class
 *  can have at most one plan with a given name per year.  Multiple plans per
 *  class per year are allowed (e.g. "Standard", "Scholarship").
 */
import mongoose from 'mongoose';

// ─── Sub-schema: one fee line item ────────────────────────────────────────────

const FeeItemSchema = new mongoose.Schema(
  {
    feeType: {
      type: String,
      required: [true, 'Fee type is required'],
      trim: true,
      maxlength: [80, 'Fee type must be 80 characters or fewer'],
    },
    description: { type: String, trim: true, maxlength: 200 },
    amount: {
      type: Number,
      required: [true, 'Amount is required'],
      min: [0, 'Amount cannot be negative'],
    },
  },
  { _id: false }
);

// ─── Main schema ──────────────────────────────────────────────────────────────

const FeePlanSchema = new mongoose.Schema(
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
    name: {
      type: String,
      required: [true, 'Plan name is required'],
      trim: true,
      maxlength: [150, 'Name must be 150 characters or fewer'],
    },
    items: {
      type: [FeeItemSchema],
      validate: {
        validator: (v) => Array.isArray(v) && v.length > 0,
        message: 'At least one fee item is required',
      },
    },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────

FeePlanSchema.index({ schoolId: 1, academicYearId: 1, classId: 1, name: 1 }, { unique: true });
FeePlanSchema.index({ schoolId: 1, academicYearId: 1 });
FeePlanSchema.index({ schoolId: 1, classId: 1 });

// ─── Model guard ──────────────────────────────────────────────────────────────
export default mongoose.models.FeePlan ?? mongoose.model('FeePlan', FeePlanSchema);
