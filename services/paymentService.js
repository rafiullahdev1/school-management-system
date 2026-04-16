/**
 * services/paymentService.js
 *
 * Business logic for Payment recording and financial reports.
 *
 * Payment + invoice update
 * ────────────────────────
 *  createPayment() performs two sequential writes:
 *    1. Insert Payment document
 *    2. Update Invoice.paidAmount / dueAmount / status
 *  Without a MongoDB transaction (single-node dev setup), step 2 failing
 *  after step 1 leaves the Payment orphaned.  In production, wrap both
 *  operations in a session.withTransaction() call.
 *
 * Receipt number
 * ──────────────
 *  Format: "RCP-{YYYYMMDD}-{6 random uppercase alphanum chars}"
 *  Example: "RCP-20240115-A3K9P2"
 *  The unique index catches the (astronomically unlikely) collision and
 *  the caller retries with a new number.
 *
 * Reports
 * ───────
 *  getDailyReport   — payments received on a specific date
 *  getMonthlyReport — invoices for a billing month + payments collected
 *  getDuesReport    — unpaid invoices (with dynamic OVERDUE flag)
 *  getLedger        — combined debit/credit statement for one student
 */
import Payment from '@/models/Payment';
import Invoice from '@/models/Invoice';
import Student from '@/models/Student';
import { getPagination, handleDuplicateKey } from '@/lib/helpers';
import { computeInvoiceStatus } from '@/services/feeService';
import { withTransaction } from '@/lib/withTransaction';

// ─── Error factories ──────────────────────────────────────────────────────────

function notFound(msg = 'Payment not found') {
  return Object.assign(new Error(msg), { status: 404 });
}
function badRequest(msg) {
  return Object.assign(new Error(msg), { status: 400 });
}
function conflict(msg) {
  return Object.assign(new Error(msg), { status: 409 });
}

// ─── Receipt number generator ─────────────────────────────────────────────────

function generateReceiptNo() {
  const d = new Date();
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
  const rnd = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `RCP-${ymd}-${rnd}`;
}

// ─── Populate specs ───────────────────────────────────────────────────────────

const PAYMENT_POPULATE = [
  {
    path: 'invoiceId',
    select: 'month termId netAmount paidAmount dueAmount status dueDate classId sectionId items',
  },
  { path: 'studentId', select: 'fullName admissionNo guardianContacts' },
  { path: 'receivedBy', select: 'name email' },
];

// ─── Date helpers ─────────────────────────────────────────────────────────────

function dayBounds(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, d));
  const end = new Date(start.getTime() + 86_400_000);
  return { start, end };
}

function monthBounds(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end = new Date(Date.UTC(y, m, 1)); // exclusive
  return { start, end };
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── Payment CRUD ─────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

export async function listPayments({ filter, query }) {
  const { page, limit, skip } = getPagination(query);
  const q = { ...filter };

  if (query.invoiceId) q.invoiceId = query.invoiceId;
  if (query.studentId) q.studentId = query.studentId;
  if (query.method) q.method = query.method;

  const [data, total] = await Promise.all([
    Payment.find(q)
      .populate(PAYMENT_POPULATE)
      .select('-__v')
      .sort({ receivedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(q),
  ]);

  return { data, total, page, limit, pages: Math.ceil(total / limit) };
}

export async function getPaymentById({ id, filter }) {
  const doc = await Payment.findOne({ _id: id, ...filter })
    .populate(PAYMENT_POPULATE)
    .select('-__v')
    .lean();
  if (!doc) throw notFound();
  return doc;
}

/**
 * Record a payment against an invoice.
 *
 * All three writes (Payment create + Invoice paidAmount + Invoice status)
 * run inside a single MongoDB transaction so they either all commit or all
 * roll back. This prevents a corrupted state where a Payment exists but the
 * matching Invoice still shows the old balance.
 *
 * Race-condition safety
 * ─────────────────────
 *  The invoice is re-read with the session INSIDE the transaction (snapshot
 *  isolation). If two payments are submitted concurrently:
 *    - The second transaction gets a WriteConflict on commit → withTransaction
 *      retries the callback → re-reads the updated invoice → fails validation
 *      (amount > dueAmount or status === 'PAID') → throws 400/409.
 *
 * @param {{ schoolId, invoiceId, studentId, data, receivedBy }} opts
 */
export async function createPayment({ schoolId, invoiceId, studentId, data, receivedBy }) {
  const { amount, method, notes } = data;

  // ── Pre-flight validation (outside transaction — fast read-only checks) ───
  // These are re-checked inside the transaction against the locked snapshot.
  const invoice = await Invoice.findOne({ _id: invoiceId, schoolId }).lean();
  if (!invoice) throw notFound('Invoice not found');
  if (!invoice.studentId.equals(studentId)) {
    throw Object.assign(new Error('Student does not match the invoice'), { status: 403 });
  }
  if (invoice.status === 'PAID') throw conflict('This invoice is already fully paid');
  if (amount > invoice.dueAmount + 0.001) {
    throw badRequest(`Payment amount (${amount}) exceeds the due amount (${invoice.dueAmount})`);
  }

  // ── Transactional write ───────────────────────────────────────────────────
  let receiptNo = generateReceiptNo();
  let paymentId;

  await withTransaction(async (session) => {
    // 1. Re-read the invoice inside the transaction.
    //    This read participates in the transaction snapshot so we're
    //    protected against concurrent updates between our pre-flight check
    //    and this write.
    const current = await Invoice.findOne({ _id: invoiceId, schoolId }).session(session).lean();

    if (!current) throw notFound('Invoice not found');
    if (current.status === 'PAID') throw conflict('This invoice is already fully paid');
    if (amount > current.dueAmount + 0.001) {
      throw badRequest(
        `Payment amount (${amount}) exceeds the current due amount (${current.dueAmount})`
      );
    }

    // 2. Create the Payment document.
    //    Array syntax is required when passing a session to Model.create().
    let created;
    try {
      [created] = await Payment.create(
        [
          {
            schoolId,
            invoiceId,
            studentId,
            amount,
            method,
            receiptNo,
            receivedBy,
            receivedAt: new Date(),
            notes,
          },
        ],
        { session }
      );
    } catch (err) {
      if (err.code === 11000) {
        // Receipt number collision (astronomically unlikely) — regenerate once.
        receiptNo = generateReceiptNo();
        [created] = await Payment.create(
          [
            {
              schoolId,
              invoiceId,
              studentId,
              amount,
              method,
              receiptNo,
              receivedBy,
              receivedAt: new Date(),
              notes,
            },
          ],
          { session }
        );
      } else {
        throw err;
      }
    }

    // 3. Update invoice amounts and status — same transaction, same session.
    const newPaidAmount = Math.round((current.paidAmount + amount) * 100) / 100;
    const newDueAmount = Math.max(0, Math.round((current.netAmount - newPaidAmount) * 100) / 100);
    const newStatus = computeInvoiceStatus(newPaidAmount, current.netAmount, current.dueDate);

    await Invoice.findByIdAndUpdate(
      invoiceId,
      { $set: { paidAmount: newPaidAmount, dueAmount: newDueAmount, status: newStatus } },
      { session }
    );

    paymentId = created._id;
  });

  // ── Post-commit: fetch the full populated document ────────────────────────
  // The transaction has committed; this read does not need a session.
  return Payment.findById(paymentId).populate(PAYMENT_POPULATE).select('-__v').lean();
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── Reports ──────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Daily collection report for a single calendar date (YYYY-MM-DD).
 * Returns a payment-by-payment list plus a summary broken down by method.
 */
export async function getDailyReport({ schoolId, date }) {
  const { start, end } = dayBounds(date);

  const payments = await Payment.find({
    schoolId,
    receivedAt: { $gte: start, $lt: end },
  })
    .populate([
      { path: 'studentId', select: 'fullName admissionNo' },
      { path: 'invoiceId', select: 'month termId classId sectionId' },
      { path: 'receivedBy', select: 'name' },
    ])
    .sort({ receivedAt: 1 })
    .lean();

  const summary = {
    totalAmount: 0,
    count: payments.length,
    byMethod: { CASH: 0, BANK: 0, ONLINE: 0 },
  };
  for (const p of payments) {
    summary.totalAmount += p.amount;
    summary.byMethod[p.method] += p.amount;
  }
  summary.totalAmount = Math.round(summary.totalAmount * 100) / 100;

  return { date, summary, payments };
}

/**
 * Monthly financial summary (billing month = "YYYY-MM").
 *
 * invoiceSummary — statistics on invoices issued for that billing month
 * collectionSummary — payments received during the calendar month
 */
export async function getMonthlyReport({ schoolId, month }) {
  const { start: mStart, end: mEnd } = monthBounds(month);

  const [invoices, payments] = await Promise.all([
    Invoice.find({ schoolId, month }).lean(),
    Payment.find({ schoolId, receivedAt: { $gte: mStart, $lt: mEnd } }).lean(),
  ]);

  const invoiceSummary = invoices.reduce(
    (acc, inv) => {
      acc.totalInvoiced += inv.netAmount;
      acc.totalCollected += inv.paidAmount;
      acc.totalDue += inv.dueAmount;
      acc[inv.status] = (acc[inv.status] ?? 0) + 1;
      acc.invoiceCount++;
      return acc;
    },
    {
      invoiceCount: 0,
      totalInvoiced: 0,
      totalCollected: 0,
      totalDue: 0,
      PAID: 0,
      PARTIAL: 0,
      DUE: 0,
      OVERDUE: 0,
    }
  );

  const collectionSummary = payments.reduce(
    (acc, p) => {
      acc.totalReceived += p.amount;
      acc.byMethod[p.method] += p.amount;
      acc.paymentCount++;
      return acc;
    },
    { paymentCount: 0, totalReceived: 0, byMethod: { CASH: 0, BANK: 0, ONLINE: 0 } }
  );

  // Round
  ['totalInvoiced', 'totalCollected', 'totalDue'].forEach((k) => {
    invoiceSummary[k] = Math.round(invoiceSummary[k] * 100) / 100;
  });
  collectionSummary.totalReceived = Math.round(collectionSummary.totalReceived * 100) / 100;

  const collectionRate =
    invoiceSummary.totalInvoiced > 0
      ? Math.round((invoiceSummary.totalCollected / invoiceSummary.totalInvoiced) * 10000) / 100
      : null;

  return { month, invoiceSummary, collectionSummary, collectionRate };
}

/**
 * Dues report — all invoices with outstanding balances.
 * OVERDUE flag is computed dynamically (dueDate < now) regardless of the
 * stored status field so stale records are correctly classified.
 *
 * @param {{ schoolId, query: { classId?, sectionId?, academicYearId?,
 *            month?, status?, page?, limit? } }} opts
 */
export async function getDuesReport({ schoolId, query }) {
  const { page, limit, skip } = getPagination(query);
  const now = new Date();

  const q = { schoolId, dueAmount: { $gt: 0 } };
  if (query.classId) q.classId = query.classId;
  if (query.sectionId) q.sectionId = query.sectionId;
  if (query.academicYearId) q.academicYearId = query.academicYearId;
  if (query.month) q.month = query.month;

  const [data, total] = await Promise.all([
    Invoice.find(q)
      .populate([
        { path: 'studentId', select: 'fullName admissionNo' },
        { path: 'classId', select: 'name' },
        { path: 'sectionId', select: 'name' },
        { path: 'academicYearId', select: 'name' },
      ])
      .select('-items -discounts -__v')
      .sort({ dueDate: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Invoice.countDocuments(q),
  ]);

  // Compute dynamic OVERDUE flag — more accurate than stored status
  const totalDue = data.reduce((s, inv) => {
    inv.isOverdue = !!(inv.dueDate && inv.dueDate < now);
    return s + inv.dueAmount;
  }, 0);

  return {
    data,
    total,
    page,
    limit,
    pages: Math.ceil(total / limit),
    totalDueAmount: Math.round(totalDue * 100) / 100,
  };
}

/**
 * Student ledger — chronological debit/credit statement for one student.
 *
 * Debits  = invoices (netAmount charged)
 * Credits = payments made
 * Balance runs from oldest to newest; positive balance = amount still owed.
 */
export async function getLedger({ schoolId, studentId }) {
  const student = await Student.findOne({ _id: studentId, schoolId })
    .select('fullName admissionNo classId sectionId')
    .lean();

  if (!student) {
    throw Object.assign(new Error('Student not found in this school'), { status: 404 });
  }

  const [invoices, payments] = await Promise.all([
    Invoice.find({ schoolId, studentId })
      .populate([
        { path: 'classId', select: 'name' },
        { path: 'sectionId', select: 'name' },
        { path: 'termId', select: 'name' },
      ])
      .sort({ dueDate: 1 })
      .lean(),
    Payment.find({ schoolId, studentId })
      .populate({ path: 'receivedBy', select: 'name' })
      .sort({ receivedAt: 1 })
      .lean(),
  ]);

  // Build unified ledger entries sorted by date
  const entries = [
    ...invoices.map((inv) => ({
      date: inv.dueDate ?? inv.createdAt,
      type: 'INVOICE',
      description: inv.month
        ? `Invoice – ${inv.month}`
        : `Invoice – ${inv.termId?.name ?? inv._id}`,
      debit: inv.netAmount,
      credit: 0,
      ref: inv._id,
      status: inv.status,
    })),
    ...payments.map((p) => ({
      date: p.receivedAt,
      type: 'PAYMENT',
      description: `Receipt #${p.receiptNo} (${p.method})`,
      debit: 0,
      credit: p.amount,
      ref: p._id,
      receiptNo: p.receiptNo,
    })),
  ].sort((a, b) => new Date(a.date) - new Date(b.date));

  // Running balance
  let balance = 0;
  for (const e of entries) {
    balance = Math.round((balance + e.debit - e.credit) * 100) / 100;
    e.balance = balance;
  }

  const totalInvoiced = invoices.reduce((s, i) => s + i.netAmount, 0);
  const totalPaid = payments.reduce((s, p) => s + p.amount, 0);

  return {
    student,
    summary: {
      totalInvoiced: Math.round(totalInvoiced * 100) / 100,
      totalPaid: Math.round(totalPaid * 100) / 100,
      balance: Math.round((totalInvoiced - totalPaid) * 100) / 100,
    },
    entries,
  };
}
