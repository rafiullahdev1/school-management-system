/**
 * models/Notice.js
 *
 * A school-wide or targeted announcement.
 *
 * Targeting
 * ─────────
 *  audience  — who can see the notice in principle:
 *              ALL       → every role in the school
 *              TEACHERS  → teaching / support staff
 *              PARENTS   → linked parent accounts
 *              STUDENTS  → student accounts
 *
 *  classId / sectionId (both optional) narrow the audience further:
 *    - Both absent  → school-wide for the chosen audience
 *    - classId only → all students/parents/teachers of that class
 *    - classId + sectionId → one specific section
 *    Setting sectionId without classId is not useful but not blocked at
 *    the model level; the service enforces logical consistency.
 *
 * Attachments
 * ───────────
 *  Stored as an array of URL strings.  Actual upload is handled externally
 *  (S3, CDN, etc.).  Max 10 attachments enforced by the validator.
 *
 * Indexes
 * ───────
 *  Primary read path: school → audience → newest first
 *  Class-targeted reads: school → classId
 *  "My notices" for teachers: school → publishedBy
 */
import mongoose from 'mongoose';

export const AUDIENCE_TYPES = ['ALL', 'TEACHERS', 'PARENTS', 'STUDENTS'];

const OID = mongoose.Schema.Types.ObjectId;

const NoticeSchema = new mongoose.Schema(
  {
    schoolId: { type: OID, ref: 'School', required: true, index: true },

    // ── Content ───────────────────────────────────────────────────────────────
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      maxlength: [200, 'Title must be 200 characters or fewer'],
    },
    message: {
      type: String,
      required: [true, 'Message is required'],
      trim: true,
      maxlength: [5000, 'Message must be 5000 characters or fewer'],
    },

    // ── Audience + targeting ──────────────────────────────────────────────────
    audience: {
      type: String,
      enum: { values: AUDIENCE_TYPES, message: 'Invalid audience type' },
      required: [true, 'Audience is required'],
      index: true,
    },

    /** Scope to a specific class; absent = school-wide */
    classId: { type: OID, ref: 'Class' },
    /** Further narrow to one section; only meaningful when classId is set */
    sectionId: { type: OID, ref: 'Section' },

    // ── Attachments ───────────────────────────────────────────────────────────
    attachments: { type: [String], default: [] },

    // ── Authorship ────────────────────────────────────────────────────────────
    publishedBy: {
      type: OID,
      ref: 'User',
      required: [true, 'Publisher is required'],
    },
    /** Allow back-dating; defaults to document creation time */
    publishedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────

/** Primary read path — school + audience, newest first */
NoticeSchema.index({ schoolId: 1, audience: 1, publishedAt: -1 });

/** Fetch all notices for a specific class (admin + teacher views) */
NoticeSchema.index({ schoolId: 1, classId: 1 });

/** "My notices" — teacher fetching their own posts */
NoticeSchema.index({ schoolId: 1, publishedBy: 1 });

// ─── Model guard ──────────────────────────────────────────────────────────────
export default mongoose.models.Notice ?? mongoose.model('Notice', NoticeSchema);
