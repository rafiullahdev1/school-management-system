/**
 * models/Parent.js
 *
 * A parent / guardian record linked to one or more Student records in the same
 * school. The optional `userId` ties this record to a login account (User
 * model) — when populated, the PARENT role user can query their linked
 * students via the role-filter helper.
 *
 * Design notes:
 *  - email is optional but unique PER SCHOOL when provided.
 *    Uniqueness is enforced with a compound sparse index
 *    { schoolId, email } so that documents without an email field are simply
 *    excluded from the index (multiple null-email parents are allowed).
 *    No `default: null` is set on the field — missing values are stored as
 *    absent (not null), which is required for sparse-index correctness.
 *
 *  - linkedStudents is an embedded array of { studentId, relationshipType }.
 *    Using _id: false keeps the sub-docs lean; the array is mutated via
 *    $push / $pull in the service layer.
 */
import mongoose from 'mongoose';

// ─── Sub-schema: linked student entry ─────────────────────────────────────────

const LinkedStudentSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
    },
    relationshipType: {
      type: String,
      required: true,
      trim: true,
      maxlength: [50, 'Relationship type must be 50 characters or fewer'],
    },
  },
  { _id: false }
);

// ─── Main schema ──────────────────────────────────────────────────────────────

const ParentSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'School is required'],
      index: true,
    },

    /**
     * Reference to the User login account for this parent.
     * Null when a parent record is created before an account is provisioned.
     * Indexed for fast lookup in roleFilter.js (PARENT role → linked students).
     */
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      // No default — null stored explicitly only when set
    },

    // ── Personal details ───────────────────────────────────────────────────────
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      maxlength: [150, 'Full name must be 150 characters or fewer'],
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      maxlength: [20, 'Phone must be 20 characters or fewer'],
    },
    /**
     * Optional, unique per school.
     * No `default` set — absent field excluded from sparse index.
     */
    email: {
      type: String,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email address'],
    },
    address: {
      type: String,
      trim: true,
      maxlength: [255, 'Address must be 255 characters or fewer'],
    },

    // ── Student links ─────────────────────────────────────────────────────────
    linkedStudents: {
      type: [LinkedStudentSchema],
      default: [],
    },

    // ── Soft delete ───────────────────────────────────────────────────────────
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────

/**
 * Enforce email uniqueness within a school.
 * sparse: true  → documents missing the email field are excluded from the index,
 *                 so multiple parents without emails don't violate the constraint.
 */
ParentSchema.index({ schoolId: 1, email: 1 }, { unique: true, sparse: true });

// Fast lookup by auth account — used in roleFilter.js
ParentSchema.index({ userId: 1 });

// Soft-delete filter
ParentSchema.index({ schoolId: 1, isDeleted: 1 });

// ─── Model guard ──────────────────────────────────────────────────────────────
export default mongoose.models.Parent ?? mongoose.model('Parent', ParentSchema);
