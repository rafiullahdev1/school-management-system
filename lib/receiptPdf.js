/**
 * lib/receiptPdf.js
 *
 * Generates a professional fee payment receipt PDF using PDFKit.
 *
 * Layout (top → bottom)
 * ──────────────────────
 *  1. School header  — name · address · phone / email
 *  2. Navy divider + "FEE RECEIPT" title
 *  3. Receipt info bar (navy bg) — receipt no · date
 *  4. Student information grid (2-col)
 *     Reg No / Class–Section | Student Name / Billing Period | Father Name / Due Date
 *  5. Fee Details table — # · Fee Type · Description · Amount
 *  6. Payment Summary — total · prev paid · amount paid (highlighted) · balance due
 *  7. Payment meta — method · received by · notes
 *  8. Footer — status badge · authorised signature · footer note
 *
 * data shape
 * ──────────
 *  school   — { name, address?, contactPhone?, contactEmail? }
 *  student  — { fullName, admissionNo, guardianContacts?, classId?: { name }, sectionId?: { name } }
 *  invoice  — { month?, termId?: { name }, netAmount, paidAmount, dueAmount, status, dueDate, items? }
 *  payment  — { receiptNo, amount, method, receivedAt, receivedBy?: { name }, notes? }
 */
import PDFDocument from 'pdfkit';

// ─── Page geometry ────────────────────────────────────────────────────────────
const L = 40; // left margin
const R = 555; // right edge
const PW = 515; // printable width

// ─── Colour palette ───────────────────────────────────────────────────────────
const C = {
  navy: '#1a3a5c',
  navyLight: '#d4e4f7',
  divider: '#c5d0db',
  rowAlt: '#f7f9fb',
  label: '#555555',
  value: '#111111',
  green: '#15803d',
  greenBg: '#f0fdf4',
  red: '#b91c1c',
  tableHdr: '#edf2f7',
  gray: '#888888',
  lightGray: '#aaaaaa',
};

// ─── Status badge colours ─────────────────────────────────────────────────────
const STATUS_COLORS = {
  PAID: { bg: '#dcfce7', text: '#16a34a' },
  PARTIAL: { bg: '#dbeafe', text: '#1d4ed8' },
  DUE: { bg: '#fef3c7', text: '#b45309' },
  OVERDUE: { bg: '#fee2e2', text: '#b91c1c' },
  VOID: { bg: '#f3f4f6', text: '#6b7280' },
};

// ─── Formatters ───────────────────────────────────────────────────────────────

function fmt(n) {
  return typeof n === 'number'
    ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '—';
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function fmtDatetime(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  });
}

function getFatherName(guardianContacts = []) {
  if (!guardianContacts.length) return '—';
  const father = guardianContacts.find((c) => /father|dad|papa/i.test(c.relation ?? ''));
  return (father ?? guardianContacts[0])?.name ?? '—';
}

// ─── Drawing helpers ──────────────────────────────────────────────────────────

/** Horizontal rule — returns same y (does not advance). */
function hRule(doc, y, { color = C.divider, weight = 0.5 } = {}) {
  doc.moveTo(L, y).lineTo(R, y).strokeColor(color).lineWidth(weight).stroke();
}

/** Filled horizontal band — returns same y. */
function band(doc, y, h, color) {
  doc.rect(L, y, PW, h).fill(color);
}

// ─── Main export ──────────────────────────────────────────────────────────────

export function generateReceiptPDF(data, outputStream) {
  const { school, student, invoice, payment } = data;

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 40, bottom: 40, left: 40, right: 40 },
    info: {
      Title: `Fee Receipt – ${payment.receiptNo}`,
      Author: school?.name ?? 'School',
    },
    autoFirstPage: true,
  });
  doc.pipe(outputStream);

  let y = 40;

  // ══════════════════════════════════════════════════════════════════════════
  // 1.  SCHOOL HEADER
  // ══════════════════════════════════════════════════════════════════════════

  // School name
  doc
    .font('Helvetica-Bold')
    .fontSize(22)
    .fillColor(C.navy)
    .text(school?.name ?? 'School', L, y, { align: 'center', width: PW });
  y += 30;

  // Address
  const addr = school?.address;
  const addrParts = addr ? [addr.street, addr.city, addr.state, addr.zip].filter(Boolean) : [];
  if (addrParts.length) {
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#666666')
      .text(addrParts.join(', '), L, y, { align: 'center', width: PW });
    y += 13;
  }

  // Phone | Email
  const contact = [
    school?.contactPhone ? `Tel: ${school.contactPhone}` : null,
    school?.contactEmail ?? null,
  ]
    .filter(Boolean)
    .join('   |   ');
  if (contact) {
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#666666')
      .text(contact, L, y, { align: 'center', width: PW });
    y += 13;
  }

  // Thick navy divider
  y += 4;
  doc.rect(L, y, PW, 2.5).fill(C.navy);
  y += 8;

  // Title
  doc
    .font('Helvetica-Bold')
    .fontSize(14)
    .fillColor(C.navy)
    .text('FEE RECEIPT', L, y, { align: 'center', width: PW, characterSpacing: 2 });
  y += 24;

  // ══════════════════════════════════════════════════════════════════════════
  // 2.  RECEIPT INFO BAR
  // ══════════════════════════════════════════════════════════════════════════

  const BAR_H = 28;
  band(doc, y, BAR_H, C.navy);

  doc
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .fillColor('#ffffff')
    .text(`Receipt No:  ${payment.receiptNo}`, L + 10, y + 9, { width: PW / 2 - 10 });
  doc
    .font('Helvetica')
    .fontSize(9.5)
    .fillColor(C.navyLight)
    .text(`Date:  ${fmtDatetime(payment.receivedAt)}`, L + PW / 2, y + 9, {
      width: PW / 2 - 10,
      align: 'right',
    });
  y += BAR_H + 14;

  // ══════════════════════════════════════════════════════════════════════════
  // 3.  STUDENT INFORMATION
  // ══════════════════════════════════════════════════════════════════════════

  doc.font('Helvetica-Bold').fontSize(10).fillColor(C.navy).text('STUDENT INFORMATION', L, y);
  y += 13;
  hRule(doc, y, { color: C.navy, weight: 0.8 });
  y += 6;

  // Derived values
  const classSection =
    [student?.classId?.name, student?.sectionId?.name].filter(Boolean).join(' – ') || '—';
  const fatherName = getFatherName(student?.guardianContacts);
  const periodLabel = invoice?.month ?? invoice?.termId?.name ?? '—';

  // Grid: 2 columns, each half of PW
  // Left label x=L+8, label width=102, value x=L+114, value width=133
  // Right label x=L+267, label width=102, value x=L+373, value width=134
  const HALF = PW / 2;
  const LBL_W = 102;
  const COL_GAP = 10;
  const lLbl = L + 8;
  const lVal = L + 114;
  const rLbl = L + HALF + COL_GAP;
  const rVal = L + HALF + COL_GAP + LBL_W + 4;
  const lValW = HALF - 114 - 4;
  const rValW = HALF - LBL_W - COL_GAP - 12;
  const ROW_H = 23;

  const infoRows = [
    ['Registration No', student?.admissionNo ?? '—', 'Class / Section', classSection],
    ['Student Name', student?.fullName ?? '—', 'Billing Period', periodLabel],
    ["Father's Name", fatherName, 'Due Date', fmtDate(invoice?.dueDate)],
  ];

  infoRows.forEach((row, i) => {
    const bg = i % 2 === 0 ? '#f7f9fb' : '#ffffff';
    band(doc, y, ROW_H, bg);

    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor(C.label)
      .text(row[0], lLbl, y + 6, { width: LBL_W });
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor(C.value)
      .text(row[1], lVal, y + 6, { width: lValW });

    // vertical separator
    doc
      .moveTo(L + HALF, y)
      .lineTo(L + HALF, y + ROW_H)
      .strokeColor(C.divider)
      .lineWidth(0.4)
      .stroke();

    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor(C.label)
      .text(row[2], rLbl, y + 6, { width: LBL_W });
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor(C.value)
      .text(row[3], rVal, y + 6, { width: rValW });

    y += ROW_H;
  });

  hRule(doc, y, { color: C.divider });
  y += 16;

  // ══════════════════════════════════════════════════════════════════════════
  // 4.  FEE DETAILS TABLE
  // ══════════════════════════════════════════════════════════════════════════

  doc.font('Helvetica-Bold').fontSize(10).fillColor(C.navy).text('FEE DETAILS', L, y);
  y += 13;

  // Column x positions
  const COL_SR = L + 8; // width 22
  const COL_TYPE = L + 36; // width 130
  const COL_DESC = L + 174; // width 215
  const COL_AMT = R - 8; // right-aligned, width 80

  // Table header
  const TH_H = 22;
  band(doc, y, TH_H, C.tableHdr);
  hRule(doc, y, { color: C.navy, weight: 0.6 });

  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(C.navy);
  doc.text('#', COL_SR, y + 7, { width: 22 });
  doc.text('Fee Type', COL_TYPE, y + 7, { width: 130 });
  doc.text('Description', COL_DESC, y + 7, { width: 215 });
  doc.text('Amount', COL_AMT, y + 7, { width: 80, align: 'right' });
  y += TH_H;
  hRule(doc, y, { color: C.navy, weight: 0.6 });
  y += 1;

  // Fee line items
  const items = Array.isArray(invoice?.items) ? invoice.items : [];

  if (items.length === 0) {
    band(doc, y, 22, '#ffffff');
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#999999')
      .text('No itemised breakdown available.', COL_SR, y + 6, { width: PW - 20 });
    y += 22;
  } else {
    items.forEach((item, i) => {
      const ITEM_H = 21;
      band(doc, y, ITEM_H, i % 2 === 0 ? '#ffffff' : C.rowAlt);
      doc.font('Helvetica').fontSize(9).fillColor(C.value);
      doc.text(String(i + 1), COL_SR, y + 5, { width: 22 });
      doc.text(item.feeType ?? '—', COL_TYPE, y + 5, { width: 130 });
      doc.text(item.description ?? '—', COL_DESC, y + 5, { width: 215 });
      doc.text(fmt(item.amount), COL_AMT, y + 5, { width: 80, align: 'right' });
      y += ITEM_H;
    });
  }

  // Total row
  hRule(doc, y, { color: C.divider });
  y += 1;
  const TOT_H = 24;
  band(doc, y, TOT_H, C.tableHdr);
  doc
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .fillColor(C.navy)
    .text('Total Fees', COL_DESC, y + 7, { width: 215, align: 'right' });
  doc
    .font('Helvetica-Bold')
    .fontSize(10)
    .fillColor(C.navy)
    .text(fmt(invoice?.netAmount), COL_AMT, y + 7, { width: 80, align: 'right' });
  y += TOT_H + 16;

  // ══════════════════════════════════════════════════════════════════════════
  // 5.  PAYMENT SUMMARY
  // ══════════════════════════════════════════════════════════════════════════

  doc.font('Helvetica-Bold').fontSize(10).fillColor(C.navy).text('PAYMENT SUMMARY', L, y);
  y += 13;
  hRule(doc, y, { color: C.navy, weight: 0.8 });
  y += 10;

  // Amount paid before this receipt
  const paidBefore = Math.max(
    0,
    Math.round(((invoice?.paidAmount ?? 0) - payment.amount) * 100) / 100
  );

  // Summary label/value helper
  function summaryRow(label, value, { bold = false, color = C.value } = {}) {
    const font = bold ? 'Helvetica-Bold' : 'Helvetica';
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor(C.label)
      .text(label, L + 8, y, { width: 240 });
    doc
      .font(font)
      .fontSize(9)
      .fillColor(color)
      .text(value, R - 88, y, { width: 80, align: 'right' });
    y += 17;
  }

  summaryRow('Total Fee Amount', fmt(invoice?.netAmount));
  summaryRow('Previously Paid', fmt(paidBefore));

  // Amount Paid highlight band
  const HL_H = 32;
  band(doc, y, HL_H, C.greenBg);
  doc.rect(L, y, 4, HL_H).fill(C.green); // left accent bar
  doc
    .font('Helvetica-Bold')
    .fontSize(10)
    .fillColor(C.green)
    .text('Amount Paid This Receipt', L + 12, y + 10, { width: 240 });
  doc
    .font('Helvetica-Bold')
    .fontSize(12)
    .fillColor(C.green)
    .text(fmt(payment.amount), R - 88, y + 9, { width: 80, align: 'right' });
  y += HL_H + 6;

  // Balance Due
  const dueAmt = invoice?.dueAmount ?? 0;
  const dueColor = dueAmt > 0 ? C.red : C.green;
  doc
    .font('Helvetica-Bold')
    .fontSize(9)
    .fillColor(C.label)
    .text('Balance Due', L + 8, y, { width: 240 });
  doc
    .font('Helvetica-Bold')
    .fontSize(9)
    .fillColor(dueColor)
    .text(fmt(dueAmt), R - 88, y, { width: 80, align: 'right' });
  y += 17;

  hRule(doc, y, { color: C.divider });
  y += 10;

  // Payment meta rows
  const metaRows = [
    ['Payment Method', payment.method ?? '—'],
    ['Received By', payment.receivedBy?.name ?? '—'],
  ];
  if (payment.notes) metaRows.push(['Notes', payment.notes]);

  metaRows.forEach(([label, value]) => {
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor(C.label)
      .text(label, L + 8, y, { width: 120 });
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor(C.value)
      .text(value, L + 134, y, { width: PW - 142 });
    y += 16;
  });

  y += 10;

  // ══════════════════════════════════════════════════════════════════════════
  // 6.  FOOTER  —  status badge + signature + note
  // ══════════════════════════════════════════════════════════════════════════

  // Status badge
  const sc = STATUS_COLORS[invoice?.status] ?? STATUS_COLORS.VOID;
  const BADGE_W = 90;
  const BADGE_H = 20;
  doc.rect(L, y, BADGE_W, BADGE_H).fill(sc.bg);
  doc
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .fillColor(sc.text)
    .text(`Status: ${invoice?.status ?? '—'}`, L + 4, y + 5, {
      width: BADGE_W - 8,
      align: 'center',
    });

  // Authorised signature line (right side)
  const SIG_X = R - 190;
  doc
    .moveTo(SIG_X, y + BADGE_H)
    .lineTo(R, y + BADGE_H)
    .strokeColor(C.divider)
    .lineWidth(0.8)
    .stroke();
  doc
    .font('Helvetica')
    .fontSize(7.5)
    .fillColor(C.label)
    .text('Authorised Signature', SIG_X, y + BADGE_H + 4, {
      width: 190,
      align: 'center',
    });

  y += BADGE_H + 22;

  // Bottom navy bar
  doc.rect(L, y, PW, 1.5).fill(C.navy);
  y += 10;

  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor(C.gray)
    .text('This is a computer-generated receipt and does not require a physical signature.', L, y, {
      align: 'center',
      width: PW,
    });
  y += 12;
  doc
    .font('Helvetica')
    .fontSize(7.5)
    .fillColor(C.lightGray)
    .text('Generated by School Management System', L, y, { align: 'center', width: PW });

  doc.end();
}
