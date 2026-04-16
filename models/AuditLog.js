/**
 * models/AuditLog.js
 *
 * Immutable record of security-sensitive operations performed in the system.
 *
 * Design notes
 * ────────────
 *  Documents are NEVER updated — only created. The model exposes no
 *  instance methods that would allow mutation.
 *
 *  TTL index on `createdAt` auto-deletes records older than 1 year to bound
 *  collection growth. Increase AUDIT_LOG_TTL_DAYS env var if you need longer
 *  retention (requires a MongoDB index rebuild).
 *
 *  `before` and `after` store only the changed fields (not full documents)
 *  to keep payloads small and avoid storing PII unnecessarily.
 *
 *  Indexed fields:
 *    schoolId       — per-school audit queries
 *    actor.userId   — "what did this user do?" queries
 *    action         — "show me all PAYMENT_CREATED events" queries
 *    targetId       — "show me all changes to this document" queries
 *    createdAt      — time-range filtering + TTL
 *
 * Querying examples
 * ─────────────────
 *   // All role changes in the last 24 h
 *   AuditLog.find({ action: 'ROLE_CHANGED', createdAt: { $gte: oneDayAgo } })
 *
 *   // All events involving a specific student
 *   AuditLog.find({ targetId: studentId, targetModel: 'Student' })
 *
 *   // All actions by a specific user
 *   AuditLog.find({ 'actor.userId': userId }).sort({ createdAt: -1 })
 */
import mongoose from 'mongoose';

const OID = mongoose.Schema.Types.ObjectId;

// ─── TTL (default 1 year, overridable per deployment) ─────────────────────────

const TTL_SECONDS = parseInt(process.env.AUDIT_LOG_TTL_DAYS ?? '365', 10) * 24 * 60 * 60;

// ─── Schema ───────────────────────────────────────────────────────────────────

const AuditLogSchema = new mongoose.Schema(
  {
    schoolId: {
      type: OID,
      ref: 'School',
      index: true,
      // null for SUPER_ADMIN operations that span schools
    },

    // ── Who performed the action ──────────────────────────────────────────────
    actor: {
      userId: {
        type: OID,
        ref: 'User',
        required: true,
        index: true,
      },
      role: {
        type: String,
        trim: true,
      },
    },

    // ── What happened ─────────────────────────────────────────────────────────
    action: {
      type: String,
      required: true,
      trim: true,
      index: true,
      // e.g. 'STUDENT_UPDATED', 'PAYMENT_CREATED', 'ROLE_CHANGED'
    },

    // ── What was affected ─────────────────────────────────────────────────────
    targetModel: {
      type: String,
      trim: true,
      // e.g. 'Student', 'User', 'Invoice'
    },
    targetId: {
      type: OID,
      index: true,
    },

    // ── Change payload (only relevant fields, not full documents) ─────────────
    before: { type: mongoose.Schema.Types.Mixed },
    after: { type: mongoose.Schema.Types.Mixed },

    // ── Request metadata ──────────────────────────────────────────────────────
    ip: { type: String, trim: true },
    userAgent: { type: String, trim: true },
  },
  {
    // Only createdAt — AuditLog documents are never updated.
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    // Prevent accidental .save() calls from adding extra fields
    strict: true,
  }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────

// Compound index for the most common query pattern: school + time range
AuditLogSchema.index({ schoolId: 1, createdAt: -1 });

// Time-range queries without school filter (SUPER_ADMIN view)
AuditLogSchema.index({ action: 1, createdAt: -1 });

// TTL — auto-delete documents older than TTL_SECONDS
AuditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: TTL_SECONDS });

// ─── Model ────────────────────────────────────────────────────────────────────

// Mongoose caches models — guard against double-registration in Next.js hot-reload
export default mongoose.models.AuditLog ?? mongoose.model('AuditLog', AuditLogSchema);
