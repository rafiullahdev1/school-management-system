/**
 * lib/challanPdf.js
 *
 * Generates a fee challan PDF — ONE student per A4 page.
 * All challans are in a single PDF so the operator prints once
 * and distributes the individual pages to students.
 *
 * Page layout (top → bottom)
 * ──────────────────────────
 *  1.  School header  (name · address · contact)
 *  2.  Thick navy divider + "FEE CHALLAN" title
 *  3.  Issue-date / Reg-no info bar
 *  4.  Student information grid  (4 rows, 2 columns)
 *  5.  Fee details table  (# · Fee Type · Description · Amount)
 *  6.  Amount-due highlight box
 *  7.  For Office Use section  (fixed near bottom — cashier fills this in)
 *  8.  Footer  (instruction + note)
 *
 * data shape
 * ──────────
 *  school   — { name, address?, contactPhone?, contactEmail? }
 *  challans — Array<{
 *    student:      { fullName, admissionNo, guardianContacts? },
 *    classSection: string,
 *    invoice:      { month?, termName?, dueDate, status,
 *                    netAmount, paidAmount, dueAmount, items? }
 *  }>
 */
import PDFDocument from 'pdfkit';

// ─── Page geometry ────────────────────────────────────────────────────────────
const L = 40; // left margin
const R = 555; // right edge  (595 − 40)
const PW = 515; // printable width

// Y anchors for sections that are fixed near the bottom regardless of content
const OFFICE_USE_MIN_Y = 618; // "For Office Use" never starts above this line
const FOOTER_Y = 756; // always at this fixed Y

// ─── Colour palette ───────────────────────────────────────────────────────────
const C = {
  navy: '#1a3a5c',
  navyLight: '#d4e4f7',
  navyBg: '#edf2f7',
  divider: '#c5d0db',
  label: '#555555',
  value: '#111111',
  green: '#15803d',
  greenBg: '#f0fdf4',
  red: '#b91c1c',
  redBg: '#fff5f5',
  gray: '#888888',
  lightGray: '#aaaaaa',
  rowAlt: '#f7f9fb',
  white: '#ffffff',
};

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

function today() {
  return new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getFatherName(contacts = []) {
  if (!contacts?.length) return '—';
  const f = contacts.find((c) => /father|dad|papa/i.test(c.relation ?? ''));
  return (f ?? contacts[0])?.name ?? '—';
}

// ─── Drawing primitives ───────────────────────────────────────────────────────

function hLine(doc, y, { color = C.divider, weight = 0.5, x = L, w = PW } = {}) {
  doc
    .moveTo(x, y)
    .lineTo(x + w, y)
    .strokeColor(color)
    .lineWidth(weight)
    .stroke();
}

function sectionLabel(doc, text, y) {
  doc
    .font('Helvetica-Bold')
    .fontSize(10)
    .fillColor(C.navy)
    .text(text, L, y, { characterSpacing: 0.8 });
  const lineY = y + 14;
  hLine(doc, lineY, { color: C.navy, weight: 0.8 });
  return lineY + 8; // returns new y after heading
}

// ─── Single full-page challan ─────────────────────────────────────────────────

function drawChallan(doc, school, challan) {
  const { student, classSection, invoice } = challan;
  let y = 40;

  // ═══════════════════════════════════════════════════════════════════════════
  // 1.  SCHOOL HEADER
  // ═══════════════════════════════════════════════════════════════════════════

  doc
    .font('Helvetica-Bold')
    .fontSize(22)
    .fillColor(C.navy)
    .text(school?.name ?? 'School', L, y, { align: 'center', width: PW });
  y += 30;

  const addr = school?.address;
  const addrLine = addr
    ? [addr.street, addr.city, addr.state, addr.zip].filter(Boolean).join(', ')
    : null;
  if (addrLine) {
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor(C.gray)
      .text(addrLine, L, y, { align: 'center', width: PW });
    y += 15;
  }

  const contactLine = [
    school?.contactPhone ? `Tel: ${school.contactPhone}` : null,
    school?.contactEmail ?? null,
  ]
    .filter(Boolean)
    .join('   |   ');
  if (contactLine) {
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor(C.gray)
      .text(contactLine, L, y, { align: 'center', width: PW });
    y += 15;
  }

  // Thick navy rule
  y += 4;
  doc.rect(L, y, PW, 2.5).fill(C.navy);
  y += 10;

  // ═══════════════════════════════════════════════════════════════════════════
  // 2.  TITLE
  // ═══════════════════════════════════════════════════════════════════════════

  doc
    .font('Helvetica-Bold')
    .fontSize(15)
    .fillColor(C.navy)
    .text('FEE CHALLAN', L, y, { align: 'center', width: PW, characterSpacing: 3 });
  y += 26;

  // ═══════════════════════════════════════════════════════════════════════════
  // 3.  INFO BAR  — issue date (left) · reg no (right)
  // ═══════════════════════════════════════════════════════════════════════════

  const BAR_H = 30;
  doc.rect(L, y, PW, BAR_H).fill(C.navy);
  doc
    .font('Helvetica-Bold')
    .fontSize(10)
    .fillColor(C.white)
    .text(`Issue Date:  ${today()}`, L + 12, y + 9, { width: PW / 2 - 12 });
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor(C.navyLight)
    .text(`Reg. No:  ${student?.admissionNo ?? '—'}`, L + PW / 2, y + 9, {
      width: PW / 2 - 12,
      align: 'right',
    });
  y += BAR_H + 18;

  // ═══════════════════════════════════════════════════════════════════════════
  // 4.  STUDENT INFORMATION  (2-column grid, 4 rows)
  // ═══════════════════════════════════════════════════════════════════════════

  y = sectionLabel(doc, 'STUDENT INFORMATION', y);

  const halfW = PW / 2;
  const LBL_W = 112;
  const ROW_H = 27;

  const lLbl = L + 8,
    lVal = L + 8 + LBL_W;
  const rLbl = L + halfW + 8,
    rVal = L + halfW + 8 + LBL_W;
  const lVW = halfW - 8 - LBL_W - 6;
  const rVW = halfW - 8 - LBL_W - 8;

  const period = invoice?.month ?? invoice?.termName ?? '—';
  const sc = STATUS_COLORS[invoice?.status] ?? STATUS_COLORS.VOID;

  const infoRows = [
    [
      'Student Name',
      student?.fullName ?? '—',
      "Father's Name",
      getFatherName(student?.guardianContacts),
    ],
    ['Class / Section', classSection, 'Registration No', student?.admissionNo ?? '—'],
    ['Billing Period', period, 'Due Date', fmtDate(invoice?.dueDate)],
    ['Academic Year', invoice?.academicYear ?? '—', 'Status', invoice?.status ?? '—'],
  ];

  infoRows.forEach((row, i) => {
    const bg = i % 2 === 0 ? C.rowAlt : C.white;
    doc.rect(L, y, PW, ROW_H).fill(bg);

    // vertical separator
    doc
      .moveTo(L + halfW, y)
      .lineTo(L + halfW, y + ROW_H)
      .strokeColor(C.divider)
      .lineWidth(0.4)
      .stroke();

    // left cell
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor(C.label)
      .text(row[0], lLbl, y + 9, { width: LBL_W });
    // Status cell gets a colour badge
    if (row[0] === 'Status') {
      const bW = 68,
        bH = 17;
      doc.rect(lVal, y + 5, bW, bH).fill(sc.bg);
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor(sc.text)
        .text(row[1], lVal, y + 9, { width: bW, align: 'center' });
    } else {
      doc
        .font('Helvetica')
        .fontSize(10)
        .fillColor(C.value)
        .text(row[1], lVal, y + 9, { width: lVW, ellipsis: true });
    }

    // right cell
    if (row[2]) {
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor(C.label)
        .text(row[2], rLbl, y + 9, { width: LBL_W });
      // Status badge on right side
      if (row[2] === 'Status') {
        const bW = 68,
          bH = 17;
        doc.rect(rVal, y + 5, bW, bH).fill(sc.bg);
        doc
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .fillColor(sc.text)
          .text(row[3], rVal, y + 9, { width: bW, align: 'center' });
      } else {
        doc
          .font('Helvetica')
          .fontSize(10)
          .fillColor(C.value)
          .text(row[3], rVal, y + 9, { width: rVW, ellipsis: true });
      }
    }

    y += ROW_H;
  });

  hLine(doc, y, { color: C.divider });
  y += 18;

  // ═══════════════════════════════════════════════════════════════════════════
  // 5.  FEE DETAILS TABLE
  // ═══════════════════════════════════════════════════════════════════════════

  y = sectionLabel(doc, 'FEE DETAILS', y);

  const cSr = L + 10;
  const cType = L + 32;
  const cDesc = L + 188;
  const cAmt = R - 10;

  // Table header
  const TH = 24;
  doc.rect(L, y, PW, TH).fill(C.navyBg);
  hLine(doc, y, { color: C.navy, weight: 0.6 });
  doc.font('Helvetica-Bold').fontSize(9).fillColor(C.navy);
  doc.text('#', cSr, y + 8, { width: 20 });
  doc.text('Fee Type', cType, y + 8, { width: 152 });
  doc.text('Description', cDesc, y + 8, { width: 240 });
  doc.text('Amount', cAmt, y + 8, { width: 80, align: 'right' });
  y += TH;
  hLine(doc, y, { color: C.navy, weight: 0.6 });

  // Fee rows — cap at 8 to always leave room for the bottom sections
  const items = Array.isArray(invoice?.items) ? invoice.items : [];
  const MAX = 8;
  const visible = items.slice(0, MAX);
  const extra = items.length - MAX;
  const IR = 23;

  if (!items.length) {
    doc.rect(L, y, PW, IR).fill(C.white);
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor(C.gray)
      .text('No fee breakdown available.', cType, y + 7, { width: PW - 32 });
    y += IR;
  } else {
    visible.forEach((item, i) => {
      doc.rect(L, y, PW, IR).fill(i % 2 === 0 ? C.white : C.rowAlt);
      doc.font('Helvetica').fontSize(10).fillColor(C.value);
      doc.text(String(i + 1), cSr, y + 7, { width: 20 });
      doc.text(item.feeType ?? '—', cType, y + 7, { width: 152 });
      doc.text(item.description ?? '—', cDesc, y + 7, { width: 240 });
      doc.text(fmt(item.amount), cAmt, y + 7, { width: 80, align: 'right' });
      y += IR;
    });
    if (extra > 0) {
      doc.rect(L, y, PW, IR).fill(C.rowAlt);
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor(C.gray)
        .text(`… and ${extra} more item(s)`, cType, y + 7, { width: PW - 32 });
      y += IR;
    }
  }

  // Total row
  hLine(doc, y, { color: C.divider });
  const TR = 26;
  doc.rect(L, y, PW, TR).fill(C.navyBg);
  doc
    .font('Helvetica-Bold')
    .fontSize(10)
    .fillColor(C.navy)
    .text('TOTAL FEES', cDesc, y + 8, { width: 240, align: 'right' });
  doc
    .font('Helvetica-Bold')
    .fontSize(11)
    .fillColor(C.navy)
    .text(fmt(invoice?.netAmount), cAmt, y + 7, { width: 80, align: 'right' });
  y += TR + 16;

  // ═══════════════════════════════════════════════════════════════════════════
  // 6.  AMOUNT DUE HIGHLIGHT
  // ═══════════════════════════════════════════════════════════════════════════

  const dueAmt = invoice?.dueAmount ?? 0;
  const dueColor = dueAmt > 0 ? C.red : C.green;
  const dueBg = dueAmt > 0 ? C.redBg : C.greenBg;

  const HL_H = 46;
  doc.rect(L, y, PW, HL_H).fill(dueBg);
  doc.rect(L, y, 5, HL_H).fill(dueColor); // left accent bar

  doc
    .font('Helvetica-Bold')
    .fontSize(11)
    .fillColor(dueColor)
    .text('AMOUNT DUE', L + 14, y + 8, { width: 200 });
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor(C.label)
    .text(
      `Total: ${fmt(invoice?.netAmount)}   Paid: ${fmt(invoice?.paidAmount ?? 0)}`,
      L + 14,
      y + 24,
      { width: 240 }
    );
  doc
    .font('Helvetica-Bold')
    .fontSize(20)
    .fillColor(dueColor)
    .text(fmt(dueAmt), cAmt, y + 11, { width: 80, align: 'right' });
  y += HL_H;

  // ═══════════════════════════════════════════════════════════════════════════
  // 7.  FOR OFFICE USE  — fixed near bottom of page
  // ═══════════════════════════════════════════════════════════════════════════

  const offY = Math.max(OFFICE_USE_MIN_Y, y + 16);

  // Dashed outer border
  doc
    .rect(L, offY, PW, 92)
    .dash(4, { space: 3 })
    .strokeColor(C.divider)
    .lineWidth(0.8)
    .stroke()
    .undash();

  doc
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .fillColor(C.label)
    .text('FOR OFFICE USE ONLY', L + 10, offY + 8, { characterSpacing: 0.8 });

  // Three write-in lines on row 1
  const segW = (PW - 40) / 3;
  const row1Y = offY + 36;
  const row2Y = offY + 66;

  [
    { label: 'Cash Received', x: L + 10 },
    { label: 'Date', x: L + 10 + segW + 10 },
    { label: 'Signature', x: L + 10 + (segW + 10) * 2 },
  ].forEach(({ label, x }) => {
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(C.label)
      .text(label, x, row1Y - 13, { width: segW });
    hLine(doc, row1Y, { color: C.divider, weight: 0.7, x, w: segW });
  });

  // Row 2
  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor(C.label)
    .text('Received By', L + 10, row2Y - 13, { width: segW });
  hLine(doc, row2Y, { color: C.divider, weight: 0.7, x: L + 10, w: segW });

  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor(C.label)
    .text('Official Stamp', L + 10 + (segW + 10) * 2, row2Y - 13, { width: segW });

  // ═══════════════════════════════════════════════════════════════════════════
  // 8.  FOOTER  (always at fixed Y)
  // ═══════════════════════════════════════════════════════════════════════════

  doc.rect(L, FOOTER_Y, PW, 1.5).fill(C.navy);

  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor(C.gray)
    .text(
      `Please pay by ${fmtDate(invoice?.dueDate)}.  Present this challan at the school accounts office.`,
      L,
      FOOTER_Y + 8,
      { align: 'center', width: PW }
    );
  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor(C.lightGray)
    .text('Generated by School Management System', L, FOOTER_Y + 21, {
      align: 'center',
      width: PW,
    });
}

// ─── Public export ────────────────────────────────────────────────────────────

/**
 * Stream a fee challan PDF into `outputStream`.
 * One A4 page per student — all in a single PDF for batch printing.
 *
 * @param {{ school: object, challans: Array }} data
 * @param {import('stream').Writable} outputStream
 */
export function generateChallanPDF({ school, challans }, outputStream) {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 40, bottom: 40, left: 40, right: 40 },
    info: {
      Title: 'Fee Challans',
      Author: school?.name ?? 'School',
    },
    autoFirstPage: true,
  });
  doc.pipe(outputStream);

  challans.forEach((challan, idx) => {
    if (idx > 0) doc.addPage(); // page break between every student
    drawChallan(doc, school, challan);
  });

  doc.end();
}
