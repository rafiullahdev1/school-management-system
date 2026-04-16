/**
 * models/Upload.js
 *
 * Metadata record for every file uploaded through the system.
 *
 * Key design decisions
 * ────────────────────
 *  key             — provider-specific storage identifier:
 *                     local → "<schoolId>/<uuid>.<ext>"  (relative to uploads/ root)
 *                     s3    → "<schoolId>/<uuid>.<ext>"  (S3 object key)
 *                   Same format for both providers so migration is a data-only change.
 *
 *  url             — null for local provider (access via /api/files/:id which
 *                   streams the file after auth).
 *                   Set to CDN/object URL for S3 where direct access is fine.
 *
 *  linkedModel / linkedId / fieldName
 *                  — optional back-reference so the DELETE handler can
 *                   automatically clear the URL on the parent record
 *                   (e.g. student.photoUrl when the photo upload is deleted).
 *
 *  isDeleted       — soft-delete flag. Physical file removal is handled
 *                   separately by the /api/files/:id DELETE route.
 */
import mongoose from 'mongoose';

const OID = mongoose.Schema.Types.ObjectId;

const UploadSchema = new mongoose.Schema(
  {
    schoolId: { type: OID, ref: 'School', required: true, index: true },
    uploadedBy: { type: OID, ref: 'User', required: true },

    // ── Storage identity ──────────────────────────────────────────────────────
    /** Provider-specific identifier: relative path (local) or object key (S3) */
    key: { type: String, required: true },
    /**
     * Publicly accessible URL, or null for local-provider files.
     * Callers that need a URL for local files should use /api/files/:id.
     */
    url: { type: String, default: null },
    storageProvider: { type: String, enum: ['local', 's3'], required: true, default: 'local' },

    // ── File metadata ─────────────────────────────────────────────────────────
    originalName: { type: String, required: true, maxlength: 255 },
    mimeType: { type: String, required: true, maxlength: 100 },
    /** File size in bytes */
    size: { type: Number, required: true, min: 0 },

    // ── Optional back-reference to the owning record ──────────────────────────
    linkedModel: {
      type: String,
      enum: ['Student', 'Teacher', 'School', 'Notice', 'Payment', null],
      default: null,
    },
    linkedId: { type: OID, index: true, default: null },
    /**
     * Field name on the linked model that stores this file's URL.
     * Used by the DELETE handler to auto-clear the reference.
     * e.g. 'photoUrl', 'documents', 'logoUrl'
     */
    fieldName: { type: String, maxlength: 50, default: null },

    // ── Soft delete ───────────────────────────────────────────────────────────
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────

/** Active uploads for a school (admin dashboard, storage quota) */
UploadSchema.index({ schoolId: 1, isDeleted: 1 });

/** Back-reference lookup — find all uploads linked to a specific record */
UploadSchema.index({ linkedModel: 1, linkedId: 1 });

// ─── Model guard ──────────────────────────────────────────────────────────────
export default mongoose.models.Upload ?? mongoose.model('Upload', UploadSchema);
