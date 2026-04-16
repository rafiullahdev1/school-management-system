/**
 * models/Teacher.js
 *
 * Staff member who teaches subjects across one or more class/section pairs.
 *
 * Design notes
 * ────────────
 *  email         — required, globally unique (professional email; a teacher
 *                  won't legitimately appear in two schools with the same address)
 *
 *  employeeId    — unique per school via compound index { schoolId, employeeId }
 *
 *  userId        — optional link to the User auth account. When set, the TEACHER
 *                  role uses it to look up their own profile (GET /teachers/:id)
 *                  and their dashboard (GET /teachers/me/classes).
 *
 *  assignedSubjects — embedded array of { classId, sectionId, subjectId }.
 *                  Replaced atomically via PUT /teachers/:id/assign-subjects.
 *                  FK consistency (section belongs to class, subject belongs to
 *                  class) is enforced by the service layer.
 *
 *  classTeacherOf — optional ref to the Section this teacher is the form-teacher
 *                  of. Validated server-side to belong to the same school.
 */
import mongoose from 'mongoose';

// ─── Sub-schema: single subject assignment ────────────────────────────────────

const AssignedSubjectSchema = new mongoose.Schema(
  {
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Class',
      required: true,
    },
    sectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Section',
      required: true,
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: true,
    },
  },
  { _id: false }
);

// ─── Main schema ──────────────────────────────────────────────────────────────

const TeacherSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'School is required'],
      index: true,
    },

    /**
     * Link to the User login account.
     * Indexed for fast lookup when the TEACHER role resolves their own record.
     */
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },

    // ── Professional details ───────────────────────────────────────────────────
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
    email: {
      type: String,
      required: [true, 'Email is required'],
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email address'],
    },
    employeeId: {
      type: String,
      required: [true, 'Employee ID is required'],
      trim: true,
      maxlength: [30, 'Employee ID must be 30 characters or fewer'],
    },
    designation: {
      type: String,
      trim: true,
      maxlength: [100, 'Designation must be 100 characters or fewer'],
    },

    // ── Teaching assignments ───────────────────────────────────────────────────
    assignedSubjects: {
      type: [AssignedSubjectSchema],
      default: [],
    },

    /**
     * The section this teacher is the class/form teacher of.
     * Optional — at most one section per teacher.
     */
    classTeacherOf: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Section',
    },

    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },

    // ── Soft delete ───────────────────────────────────────────────────────────
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────

// Professional email is globally unique
TeacherSchema.index({ email: 1 }, { unique: true });

// Employee ID is unique within a school
TeacherSchema.index({ schoolId: 1, employeeId: 1 }, { unique: true });

// Fast lookup by auth account
TeacherSchema.index({ userId: 1 });

// Filter teachers by a specific class (admin queries, timetable)
TeacherSchema.index({ schoolId: 1, 'assignedSubjects.classId': 1 });

// Soft-delete filter
TeacherSchema.index({ schoolId: 1, isDeleted: 1 });

// ─── Model guard ──────────────────────────────────────────────────────────────
export default mongoose.models.Teacher ?? mongoose.model('Teacher', TeacherSchema);
