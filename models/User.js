/**
 * models/User.js
 *
 * Server-only Mongoose model for users.
 * ROLES is re-exported from lib/roles.js (a client-safe plain-JS file) so that
 * validators and UI components can import ROLES without pulling in mongoose.
 */
import mongoose from 'mongoose';
import { ROLES } from '@/lib/roles';

// Re-export so existing server-side code that imports ROLES from here still works.
export { ROLES };

// ─── Schema ───────────────────────────────────────────────────────────────────

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [120, 'Name must be 120 characters or fewer'],
    },

    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email address'],
    },

    /**
     * Bcrypt hash of the user's password.
     * `select: false` ensures it is NEVER returned in queries unless
     * explicitly requested with `.select('+passwordHash')`.
     */
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required'],
      select: false,
    },

    role: {
      type: String,
      enum: { values: ROLES, message: '{VALUE} is not a valid role' },
      default: 'STUDENT',
    },

    /**
     * The school this user belongs to.
     * Null for SUPER_ADMINs who manage the whole platform.
     */
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      default: null,
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    /** Set on every successful login. */
    lastLogin: {
      type: Date,
      default: null,
    },

    /**
     * Stores the JWT reset token (hashed) so it can be invalidated once used.
     * Both fields are `select: false` — never leaked in regular queries.
     */
    passwordResetToken: {
      type: String,
      select: false,
      default: null,
    },
    passwordResetExpires: {
      type: Date,
      select: false,
      default: null,
    },
  },
  {
    timestamps: true, // createdAt, updatedAt
  }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────
// email already has a unique index from the schema definition.
// Add a compound index for common admin queries (active users by school).
UserSchema.index({ schoolId: 1, role: 1 });

// ─── Model guard ──────────────────────────────────────────────────────────────
export default mongoose.models.User ?? mongoose.model('User', UserSchema);
