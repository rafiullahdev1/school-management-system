/**
 * models/Student.js
 *
 * Core student record for a school.
 *
 * Key design decisions:
 *  - admissionNo is unique per school via compound index { schoolId, admissionNo }
 *  - guardianContacts is an embedded array (no separate collection) since contacts
 *    have no identity outside the student record
 *  - academicYearId / classId / sectionId are refs kept as ObjectIds; the service
 *    layer validates cross-school consistency
 *  - documents[] stores URL strings; actual upload is handled externally (S3, CDN, etc.)
 *  - createdBy records the user who registered the student (admin/reception)
 */
import mongoose from 'mongoose';

// ─── Sub-schema: guardian contact ─────────────────────────────────────────────

const GuardianContactSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, required: true, trim: true, maxlength: 20 },
    relation: { type: String, required: true, trim: true, maxlength: 50 },
  },
  { _id: false }
);

// ─── Main schema ──────────────────────────────────────────────────────────────

const StudentSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'School is required'],
      index: true,
    },

    // ── Identity ──────────────────────────────────────────────────────────────
    admissionNo: {
      type: String,
      required: [true, 'Admission number is required'],
      trim: true,
      maxlength: [30, 'Admission number must be 30 characters or fewer'],
    },
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      maxlength: [150, 'Full name must be 150 characters or fewer'],
    },
    dob: {
      type: Date,
      required: [true, 'Date of birth is required'],
    },
    gender: {
      type: String,
      required: [true, 'Gender is required'],
      enum: {
        values: ['MALE', 'FEMALE', 'OTHER'],
        message: 'Gender must be MALE, FEMALE, or OTHER',
      },
    },
    photoUrl: {
      type: String,
      trim: true,
    },

    // ── Contact / Location ────────────────────────────────────────────────────
    address: {
      type: String,
      trim: true,
      maxlength: [255, 'Address must be 255 characters or fewer'],
    },
    city: {
      type: String,
      trim: true,
      maxlength: [100, 'City must be 100 characters or fewer'],
    },
    guardianContacts: {
      type: [GuardianContactSchema],
      default: [],
    },

    // ── Academic placement ────────────────────────────────────────────────────
    academicYearId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicYear',
      required: [true, 'Academic year is required'],
      index: true,
    },
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Class',
      required: [true, 'Class is required'],
      index: true,
    },
    sectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Section',
      required: [true, 'Section is required'],
      index: true,
    },

    // ── Status & documents ────────────────────────────────────────────────────
    status: {
      type: String,
      enum: {
        values: ['ACTIVE', 'TRANSFERRED', 'ALUMNI', 'DROPPED'],
        message: 'Status must be ACTIVE, TRANSFERRED, ALUMNI, or DROPPED',
      },
      default: 'ACTIVE',
      index: true,
    },
    documents: {
      type: [String],
      default: [],
    },

    /**
     * Optional link to a User login account for this student.
     * Set when a student self-service account is provisioned.
     * Used by routes that allow STUDENT role to view their own data.
     */
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },

    // ── Audit ─────────────────────────────────────────────────────────────────
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Created-by user is required'],
    },

    // ── Soft delete ───────────────────────────────────────────────────────────
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────

// Primary uniqueness constraint — admissionNo is unique within a school
StudentSchema.index({ schoolId: 1, admissionNo: 1 }, { unique: true });

// Common query patterns
StudentSchema.index({ schoolId: 1, academicYearId: 1 });
StudentSchema.index({ schoolId: 1, classId: 1 });
StudentSchema.index({ schoolId: 1, sectionId: 1 });
StudentSchema.index({ schoolId: 1, status: 1 });

// Case-insensitive text search across name + admissionNo
StudentSchema.index({ fullName: 'text', admissionNo: 'text' });

// Soft-delete filter — used on every list/get query
StudentSchema.index({ schoolId: 1, isDeleted: 1 });

// ─── Model guard (hot-reload safe) ────────────────────────────────────────────
export default mongoose.models.Student ?? mongoose.model('Student', StudentSchema);
