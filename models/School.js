/**
 * models/School.js
 *
 * Represents a school tenant on the platform.
 *
 * SaaS fields
 * ───────────
 *  plan               — which pricing tier the school is on
 *  maxStudents        — seat limit enforced by the enrolment service
 *  subscriptionStatus — lifecycle state; TRIAL is the initial state
 *  trialEndsAt        — when the trial expires (null = not on trial)
 *
 * Settings sub-document
 * ─────────────────────
 *  currency           — ISO 4217 code used in all fee displays / PDFs
 *  gradingScaleId     — the GradeScale document used for report cards;
 *                       null = fall back to the reportCardService default
 *  attendanceRules    — configurable working days + late threshold
 *  invoiceSettings    — invoice number prefix, payment due window, tax %
 *
 * Contact fields
 * ──────────────
 *  contactEmail / contactPhone — renamed from the original email / phone so
 *  the purpose is unambiguous (school contact, not a login credential).
 *
 * Unchanged fields
 * ────────────────
 *  name, code, type, address, principal, logoUrl, isActive, establishedYear
 *
 * Model guard pattern:
 *   mongoose.models.School          — already registered (hot-reload / cached module)
 *   ?? mongoose.model(...)          — register for the first time
 */
import mongoose from 'mongoose';

const OID = mongoose.Schema.Types.ObjectId;

// ─── Sub-schema: embedded address ────────────────────────────────────────────

const AddressSchema = new mongoose.Schema(
  {
    street: { type: String, trim: true },
    city: { type: String, trim: true, required: [true, 'City is required'] },
    state: { type: String, trim: true },
    zip: { type: String, trim: true },
    country: { type: String, trim: true, default: 'US' },
  },
  { _id: false }
);

// ─── Sub-schema: attendance rules ────────────────────────────────────────────

const AttendanceRulesSchema = new mongoose.Schema(
  {
    /**
     * Days on which the school operates.
     * Used to skip non-working days in attendance reports.
     * Values match Timetable.entries[].dayOfWeek enum.
     */
    workingDays: {
      type: [String],
      enum: {
        values: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
        message: '{VALUE} is not a valid day code',
      },
      default: ['MON', 'TUE', 'WED', 'THU', 'FRI'],
    },
    /**
     * Number of minutes after the bell a student is considered LATE rather
     * than PRESENT.  0 = LATE marking disabled (PRESENT until absent).
     */
    lateThresholdMinutes: {
      type: Number,
      min: [0, 'Threshold cannot be negative'],
      default: 15,
    },
  },
  { _id: false }
);

// ─── Sub-schema: invoice settings ────────────────────────────────────────────

const InvoiceSettingsSchema = new mongoose.Schema(
  {
    /**
     * Prefix prepended to auto-generated invoice numbers.
     * Example: "INV" → invoice numbers like "INV-2024-001".
     */
    prefix: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [10, 'Prefix must be 10 characters or fewer'],
      default: 'INV',
    },
    /**
     * Number of calendar days after the invoice issue date that payment
     * becomes due.  Used when creating invoices without an explicit dueDate.
     */
    dueDaysAfterIssue: {
      type: Number,
      min: [0, 'Due days cannot be negative'],
      default: 30,
    },
    /**
     * Tax percentage applied to all invoices for this school.
     * 0 = tax-exempt.  Value is stored as a percentage, e.g. 7.5 = 7.5%.
     */
    taxPct: {
      type: Number,
      min: [0, 'Tax percentage cannot be negative'],
      max: [100, 'Tax percentage cannot exceed 100'],
      default: 0,
    },
  },
  { _id: false }
);

// ─── Sub-schema: school-level settings ───────────────────────────────────────

const SettingsSchema = new mongoose.Schema(
  {
    /**
     * ISO 4217 currency code used throughout the fees module and PDFs.
     * Example: "USD", "GBP", "NGN".
     */
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [3, 'Currency code must be exactly 3 characters'],
      default: 'USD',
    },

    /**
     * Reference to the GradeScale document used for generating report cards.
     * null = use the hardcoded fallback in reportCardService.DEFAULT_RANGES.
     */
    gradingScaleId: {
      type: OID,
      ref: 'GradeScale',
      default: null,
    },

    attendanceRules: {
      type: AttendanceRulesSchema,
      default: () => ({}),
    },

    invoiceSettings: {
      type: InvoiceSettingsSchema,
      default: () => ({}),
    },
  },
  { _id: false }
);

// ─── Main schema ─────────────────────────────────────────────────────────────

const SchoolSchema = new mongoose.Schema(
  {
    // ── Identity ──────────────────────────────────────────────────────────────

    /** Human-readable school name */
    name: {
      type: String,
      required: [true, 'School name is required'],
      trim: true,
      maxlength: [200, 'Name must be 200 characters or fewer'],
    },

    /**
     * Short unique identifier used in API paths, reports, etc.
     * Stored uppercase. Example: "GREENWOOD" or "SCH001".
     */
    code: {
      type: String,
      required: [true, 'School code is required'],
      unique: true,
      uppercase: true,
      trim: true,
      match: [/^[A-Z0-9]{2,12}$/, 'Code must be 2–12 uppercase letters or digits'],
    },

    /** Curriculum / age-range classification */
    type: {
      type: String,
      enum: {
        values: ['primary', 'secondary', 'mixed'],
        message: '{VALUE} is not a valid school type',
      },
      default: 'mixed',
    },

    // ── Contact details ───────────────────────────────────────────────────────

    /**
     * Primary contact email for the school (administrative inbox).
     * Not a login credential — login email lives on the User model.
     * Renamed from the legacy `email` field.
     */
    contactEmail: {
      type: String,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email address'],
    },

    /**
     * Primary contact phone number for the school.
     * Renamed from the legacy `phone` field.
     */
    contactPhone: {
      type: String,
      trim: true,
    },

    address: {
      type: AddressSchema,
    },

    // ── Staff ─────────────────────────────────────────────────────────────────

    /**
     * Reference to the User who is the principal.
     * Populated on-demand — not embedded — so their details stay in sync.
     */
    principal: {
      type: OID,
      ref: 'User',
      default: null,
    },

    // ── Branding ──────────────────────────────────────────────────────────────

    logoUrl: {
      type: String,
      default: null,
    },

    // ── Status ────────────────────────────────────────────────────────────────

    isActive: {
      type: Boolean,
      default: true,
    },

    establishedYear: {
      type: Number,
      min: [1800, 'Established year seems too early'],
      max: [new Date().getFullYear(), 'Established year cannot be in the future'],
    },

    // ── SaaS / subscription ───────────────────────────────────────────────────

    /**
     * Pricing tier.
     *   FREE   — limited feature set, lower maxStudents
     *   BASIC  — standard features
     *   PRO    — full feature set + API access
     */
    plan: {
      type: String,
      enum: {
        values: ['FREE', 'BASIC', 'PRO'],
        message: 'plan must be FREE, BASIC, or PRO',
      },
      default: 'FREE',
    },

    /**
     * Maximum number of active students allowed under this plan.
     * 0 = unlimited (typical for PRO / manual overrides).
     * Enforced by studentService.createStudent — not by a DB constraint.
     */
    maxStudents: {
      type: Number,
      min: [0, 'maxStudents cannot be negative'],
      default: 0,
    },

    /**
     * Lifecycle state of the school's subscription.
     *   TRIAL     — within the free trial window
     *   ACTIVE    — paid and active
     *   SUSPENDED — payment failed; read-only access only
     *   CANCELLED — account closed
     */
    subscriptionStatus: {
      type: String,
      enum: {
        values: ['ACTIVE', 'TRIAL', 'SUSPENDED', 'CANCELLED'],
        message: 'subscriptionStatus must be ACTIVE, TRIAL, SUSPENDED, or CANCELLED',
      },
      default: 'TRIAL',
    },

    /**
     * Date/time when the free trial expires.
     * null if the school is on a paid plan or has no trial.
     * When trialEndsAt < now and subscriptionStatus === 'TRIAL', the school
     * should be flagged as SUSPENDED by a scheduled job (not done here).
     */
    trialEndsAt: {
      type: Date,
      default: null,
    },

    // ── Per-school configuration ──────────────────────────────────────────────

    /**
     * School-level settings applied across all modules.
     * Defaults are safe for a school that has never configured anything.
     */
    settings: {
      type: SettingsSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true, // adds createdAt, updatedAt automatically
  }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────

// `code` already has a unique index from the schema definition above.
// Text index for free-text search on name/code.
SchoolSchema.index({ name: 'text', code: 'text' });

// Operational queries: list active schools by plan / status.
SchoolSchema.index({ subscriptionStatus: 1, isActive: 1 });
SchoolSchema.index({ plan: 1 });

// ─── Model guard ─────────────────────────────────────────────────────────────
export default mongoose.models.School ?? mongoose.model('School', SchoolSchema);
