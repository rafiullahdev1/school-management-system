/**
 * models/Invoice.js
 *
 * A fee invoice issued to one student for one billing period.
 *
 * Billing period is either:
 *   month  — "YYYY-MM" string (monthly billing)
 *   termId — ObjectId reference to a Term (term-based billing)
 * Exactly one must be set; enforced by the service layer.
 *
 * Computed amount fields
 * ──────────────────────
 *  All four amount fields are stored (not virtual) so MongoDB aggregation
 *  queries in the reports service can use them directly without $project
 *  arithmetic on every document.
 *
 *   totalAmount    = Σ items[].amount
 *   discountAmount = Σ discounts[].amount
 *   netAmount      = totalAmount − discountAmount  (floored at 0)
 *   paidAmount     = Σ payments recorded against this invoice
 *   dueAmount      = netAmount − paidAmount
 *
 *  They are kept in sync by the feeService (on create/update) and
 *  paymentService (on payment recording).
 *
 * Unique indexes
 * ──────────────
 *  Two sparse compound indexes prevent duplicate invoices:
 *    { schoolId, studentId, academicYearId, month  } — monthly
 *    { schoolId, studentId, academicYearId, termId } — term-based
 *  The sparse option excludes documents where the indexed field is absent,
 *  so a student can have both a monthly and a term invoice without conflict.
 */
import mongoose from 'mongoose';

export const INVOICE_STATUSES = ['PAID', 'PARTIAL', 'DUE', 'OVERDUE'];

const OID = mongoose.Schema.Types.ObjectId;

// ─── Sub-schemas ──────────────────────────────────────────────────────────────

const LineItemSchema = new mongoose.Schema(
  {
    feeType: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 200 },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const DiscountSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true, maxlength: 100 },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

// ─── Main schema ──────────────────────────────────────────────────────────────

const InvoiceSchema = new mongoose.Schema(
  {
    schoolId: { type: OID, ref: 'School', required: true, index: true },
    studentId: { type: OID, ref: 'Student', required: true },
    academicYearId: { type: OID, ref: 'AcademicYear', required: true },
    classId: { type: OID, ref: 'Class', required: true },
    sectionId: { type: OID, ref: 'Section', required: true },

    // ── Billing period (exactly one must be set) ───────────────────────────
    /** "YYYY-MM" for monthly billing  */
    month: {
      type: String,
      trim: true,
      match: [/^\d{4}-\d{2}$/, 'month must be in YYYY-MM format'],
    },
    /** Term reference for term-based billing */
    termId: { type: OID, ref: 'Term' },

    /** Source plan — set when auto-generated; null for manual invoices */
    feePlanId: { type: OID, ref: 'FeePlan' },

    // ── Line items ─────────────────────────────────────────────────────────
    items: { type: [LineItemSchema], default: [] },
    discounts: { type: [DiscountSchema], default: [] },

    // ── Amounts (all stored, kept in sync by services) ─────────────────────
    totalAmount: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    netAmount: { type: Number, required: true, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },
    dueAmount: { type: Number, required: true, min: 0 },

    // ── Status ─────────────────────────────────────────────────────────────
    status: {
      type: String,
      enum: { values: INVOICE_STATUSES, message: 'Invalid invoice status' },
      default: 'DUE',
      index: true,
    },
    dueDate: { type: Date },
    notes: { type: String, trim: true, maxlength: 500 },

    // ── Soft delete ───────────────────────────────────────────────────────────
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: OID, ref: 'User', default: null },
  },
  { timestamps: true }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────

/** One monthly invoice per student per academic year */
InvoiceSchema.index(
  { schoolId: 1, studentId: 1, academicYearId: 1, month: 1 },
  { unique: true, sparse: true }
);

/** One term invoice per student per academic year */
InvoiceSchema.index(
  { schoolId: 1, studentId: 1, academicYearId: 1, termId: 1 },
  { unique: true, sparse: true }
);

/** Dues report — filter unpaid invoices, sorted by due date */
InvoiceSchema.index({ schoolId: 1, status: 1, dueDate: 1 });

/** Class-level fee queries (admin dashboard) */
InvoiceSchema.index({ schoolId: 1, classId: 1, sectionId: 1 });

/** Student ledger — all invoices for a student */
InvoiceSchema.index({ schoolId: 1, studentId: 1, createdAt: -1 });

/** Monthly financial report — invoices by billing month */
InvoiceSchema.index({ schoolId: 1, month: 1 });

/** Academic year roll-up */
InvoiceSchema.index({ schoolId: 1, academicYearId: 1 });

/** Soft-delete filter */
InvoiceSchema.index({ schoolId: 1, isDeleted: 1 });

// ─── Model guard ──────────────────────────────────────────────────────────────
export default mongoose.models.Invoice ?? mongoose.model('Invoice', InvoiceSchema);
