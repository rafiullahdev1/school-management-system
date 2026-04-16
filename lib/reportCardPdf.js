/**
 * lib/reportCardPdf.js
 *
 * Renders a report card to a pdfkit PDFDocument and pipes it to an
 * arbitrary writable stream (typically the HTTP response).
 *
 * Usage:
 *   import { generateReportCardPDF } from '@/lib/reportCardPdf';
 *   generateReportCardPDF(reportCardData, res);
 *
 * The function is synchronous from the caller's perspective — pdfkit
 * handles buffering internally.  The stream (res) ends when doc.end()
 * is called.
 *
 * Layout (A4 — 595 × 842 pt, 40 pt margins, content width = 515 pt)
 * ──────────────────────────────────────────────────────────────────
 *  1. Header band      — school name, contact
 *  2. Title band       — "REPORT CARD", exam name + type
 *  3. Student info     — 4-row × 2-column grid
 *  4. Marks table      — header row + one row per subject + summary row
 *  5. Attendance panel — 6-column mini-table
 *  6. Grade scale ref  — one column per grade band
 *  7. Footer           — result, date, 3 signature lines
 *
 * Fonts: built-in pdfkit fonts only (Helvetica, Helvetica-Bold).
 * No external font files required.
 */
import PDFDocument from 'pdfkit';

// ─── Constants ────────────────────────────────────────────────────────────────

const M = 40; // page margin
const PW = 595 - M * 2; // content width  (515 pt for A4)

const C = {
  navy: '#1e3a5f',
  navyLight: '#2563eb',
  tint: '#eff6ff',
  border: '#cbd5e1',
  text: '#1e293b',
  muted: '#64748b',
  rowAlt: '#f8fafc',
  green: '#15803d',
  red: '#dc2626',
  white: '#ffffff',
};

// ─── Column definitions for the marks table ───────────────────────────────────
// widths sum to 515 (= PW)
const MARKS_COLS = [
  { label: 'Subject', w: 155, align: 'left' },
  { label: 'Date', w: 65, align: 'center' },
  { label: 'Max', w: 40, align: 'center' },
  { label: 'Pass', w: 40, align: 'center' },
  { label: 'Obtained', w: 50, align: 'center' },
  { label: '%', w: 45, align: 'center' },
  { label: 'Grade', w: 40, align: 'center' },
  { label: 'Remark', w: 80, align: 'left' },
];

// ─── Formatting helpers ───────────────────────────────────────────────────────

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function fmtPct(n) {
  return n !== null && n !== undefined ? `${Number(n).toFixed(2)}%` : '—';
}

// ─── Drawing primitives ───────────────────────────────────────────────────────

/**
 * Draw a table cell: fill background, stroke border, render text.
 *
 * @param {PDFDocument} doc
 * @param {number} x
 * @param {number} y
 * @param {number} w       Cell width in points
 * @param {number} h       Cell height in points
 * @param {string} text    Cell content
 * @param {object} opts
 * @param {string} [opts.bg]          Background fill colour
 * @param {string} [opts.borderColor] Border colour (default C.border)
 * @param {string} [opts.textColor]   Text fill colour (default C.text)
 * @param {string} [opts.align]       'left' | 'center' | 'right'
 * @param {boolean}[opts.bold]        Use Helvetica-Bold
 * @param {number} [opts.size]        Font size in pt
 * @param {number} [opts.padX]        Horizontal text padding
 */
function cell(doc, x, y, w, h, text, opts = {}) {
  const {
    bg,
    borderColor = C.border,
    textColor = C.text,
    align = 'left',
    bold = false,
    size = 9,
    padX = 5,
  } = opts;

  // 1. Fill + border in one pass when bg is provided
  if (bg) {
    doc.rect(x, y, w, h).fillAndStroke(bg, borderColor);
  } else {
    doc.rect(x, y, w, h).strokeColor(borderColor).lineWidth(0.4).stroke();
  }

  // 2. Text — vertically centred within the cell
  const textY = y + Math.max(2, (h - size * 1.15) / 2);
  doc
    .fillColor(textColor)
    .font(bold ? 'Helvetica-Bold' : 'Helvetica')
    .fontSize(size)
    .text(String(text ?? '—'), x + padX, textY, {
      width: w - padX * 2,
      align,
      lineBreak: false,
    });
}

/**
 * Draw a full-width horizontal rule.
 * Returns the new Y position after the rule + a small gap.
 */
function hRule(doc, y, color = C.border, gap = 6) {
  doc
    .strokeColor(color)
    .lineWidth(0.5)
    .moveTo(M, y)
    .lineTo(M + PW, y)
    .stroke();
  return y + gap;
}

/**
 * Check whether the remaining vertical space is less than `needed` and
 * add a new page if so, resetting y to the top margin.
 */
function ensureSpace(doc, y, needed) {
  if (y + needed > 842 - M) {
    doc.addPage();
    return M;
  }
  return y;
}

// ─── Section renderers ────────────────────────────────────────────────────────

function drawHeader(doc, data, y) {
  // Navy school-name band
  doc.rect(M, y, PW, 44).fill(C.navy);
  doc
    .fillColor(C.white)
    .font('Helvetica-Bold')
    .fontSize(18)
    .text(data.school?.name ?? 'School', M, y + 8, { width: PW, align: 'center' });
  y += 44;

  // Contact line
  const parts = [data.school?.phone, data.school?.email, data.school?.address?.city].filter(
    Boolean
  );

  doc
    .fillColor(C.muted)
    .font('Helvetica')
    .fontSize(8)
    .text(parts.join('  ·  '), M, y + 4, { width: PW, align: 'center' });
  y += 18;

  // "REPORT CARD" title band
  doc.rect(M, y, PW, 26).fillAndStroke(C.tint, C.border);
  doc
    .fillColor(C.navy)
    .font('Helvetica-Bold')
    .fontSize(13)
    .text('REPORT CARD', M, y + 7, { width: PW, align: 'center' });
  y += 26;

  // Exam subtitle
  const subtitle = `${data.exam.name}  ·  ${data.exam.type}  ·  ${fmtDate(data.exam.startDate)} – ${fmtDate(data.exam.endDate)}`;
  doc
    .fillColor(C.muted)
    .font('Helvetica')
    .fontSize(8)
    .text(subtitle, M, y + 3, { width: PW, align: 'center' });
  y += 16;

  return y + 8;
}

function drawStudentInfo(doc, data, y) {
  const LABEL_W = 80;
  const VAL_W = 150;
  const ROW_H = 22;

  const rows = [
    ['Student Name', data.student.fullName, 'Class', data.student.classId?.name ?? '—'],
    ['Admission No', data.student.admissionNo, 'Section', data.student.sectionId?.name ?? '—'],
    [
      'Academic Year',
      data.exam.academicYearId?.name ?? '—',
      'Term',
      data.exam.termId?.name ?? 'N/A',
    ],
    ['Date of Birth', fmtDate(data.student.dob), 'Gender', data.student.gender ?? '—'],
  ];

  rows.forEach((row, i) => {
    const ry = y + i * ROW_H;
    const bg = i % 2 === 0 ? C.white : C.rowAlt;

    // Left pair
    cell(doc, M, ry, LABEL_W, ROW_H, row[0], { bg, bold: true, size: 8, textColor: C.muted });
    cell(doc, M + LABEL_W, ry, VAL_W, ROW_H, row[1], { bg, size: 9 });

    // Right pair (symmetrical, starts at midpoint)
    const midX = M + LABEL_W + VAL_W + 5;
    const rightValW = PW - LABEL_W - VAL_W - LABEL_W - 5;
    cell(doc, midX, ry, LABEL_W, ROW_H, row[2], { bg, bold: true, size: 8, textColor: C.muted });
    cell(doc, midX + LABEL_W, ry, rightValW, ROW_H, row[3], { bg, size: 9 });
  });

  return y + rows.length * ROW_H + 10;
}

function drawMarksTable(doc, data, startY) {
  let y = startY;
  const THEAD_H = 22;
  const ROW_H = 20;
  const SUM_H = 22;

  // ── Column header row ───────────────────────────────────────────────────
  doc.rect(M, y, PW, THEAD_H).fill(C.navy);
  let cx = M;
  MARKS_COLS.forEach((col) => {
    doc
      .fillColor(C.white)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(col.label, cx + 5, y + (THEAD_H - 8) / 2 + 1, {
        width: col.w - 10,
        align: col.align,
        lineBreak: false,
      });
    // column divider
    doc
      .strokeColor(C.white)
      .lineWidth(0.3)
      .moveTo(cx + col.w, y)
      .lineTo(cx + col.w, y + THEAD_H)
      .stroke();
    cx += col.w;
  });
  y += THEAD_H;

  // ── Data rows ───────────────────────────────────────────────────────────
  data.subjects.forEach((s, i) => {
    y = ensureSpace(doc, y, ROW_H + 80);

    const bg = i % 2 === 0 ? C.white : C.rowAlt;
    const gradeColor = s.isAbsent ? C.muted : s.isPassed ? C.green : C.red;

    const vals = [
      s.subject?.name ?? '—',
      fmtDate(s.examDate),
      s.totalMarks,
      s.passingMarks,
      s.isAbsent ? 'AB' : (s.obtainedMarks ?? '—'),
      fmtPct(s.percentage),
      s.grade,
      s.remark,
    ];

    cx = M;
    vals.forEach((val, j) => {
      const col = MARKS_COLS[j];
      const isGrade = j === 6;
      cell(doc, cx, y, col.w, ROW_H, String(val ?? '—'), {
        bg,
        align: col.align,
        size: 9,
        textColor: isGrade ? gradeColor : C.text,
        bold: isGrade,
      });
      cx += col.w;
    });
    y += ROW_H;
  });

  // ── Summary row ─────────────────────────────────────────────────────────
  y = ensureSpace(doc, y, SUM_H + 60);
  doc.rect(M, y, PW, SUM_H).fillAndStroke(C.tint, C.border);

  const gradeColor = data.summary.isPassed ? C.green : C.red;
  const summaryVals = [
    'TOTAL / OVERALL',
    '',
    data.summary.totalMaxMarks,
    '',
    data.summary.totalObtainedMarks,
    fmtPct(data.summary.overallPercentage),
    data.summary.grade,
    data.summary.remark,
  ];

  cx = M;
  summaryVals.forEach((val, j) => {
    const col = MARKS_COLS[j];
    const isGrade = j === 6;
    const isLabel = j === 0;
    doc
      .fillColor(isGrade ? gradeColor : C.navy)
      .font(isLabel || isGrade ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(9)
      .text(String(val ?? ''), cx + 5, y + (SUM_H - 9) / 2 + 1, {
        width: col.w - 10,
        align: col.align,
        lineBreak: false,
      });
    // cell border
    doc.rect(cx, y, col.w, SUM_H).strokeColor(C.border).lineWidth(0.4).stroke();
    cx += col.w;
  });

  return y + SUM_H + 12;
}

function drawAttendance(doc, data, y) {
  y = ensureSpace(doc, y, 60);

  doc
    .fillColor(C.navy)
    .font('Helvetica-Bold')
    .fontSize(10)
    .text('Attendance During Exam Period', M, y);
  y += 15;

  const att = data.attendance;
  const ATT_COLS = [
    { label: 'Total Days', val: att.totalDays },
    { label: 'Present', val: att.present },
    { label: 'Absent', val: att.absent },
    { label: 'Late', val: att.late },
    { label: 'Leave', val: att.leave },
    { label: 'Att. %', val: fmtPct(att.attendancePercentage) },
  ];

  const ATT_W = Math.floor(PW / ATT_COLS.length);
  const ATT_H = 20;

  // Header
  ATT_COLS.forEach((col, i) => {
    cell(doc, M + i * ATT_W, y, ATT_W, ATT_H, col.label, {
      bg: C.navy,
      textColor: C.white,
      bold: true,
      size: 8,
      align: 'center',
    });
  });
  y += ATT_H;

  // Values
  ATT_COLS.forEach((col, i) => {
    const attColor = col.label === 'Absent' && att.absent > 0 ? C.red : C.text;
    cell(doc, M + i * ATT_W, y, ATT_W, ATT_H, String(col.val ?? '—'), {
      bg: C.white,
      textColor: attColor,
      bold: true,
      size: 10,
      align: 'center',
    });
  });

  return y + ATT_H + 12;
}

function drawGradeScale(doc, data, y) {
  const sorted = [...data.gradeScale].sort((a, b) => b.minPercentage - a.minPercentage);
  y = ensureSpace(doc, y, 70);

  doc.fillColor(C.navy).font('Helvetica-Bold').fontSize(9).text('Grade Scale Reference', M, y);
  y += 14;

  const GRADE_W = Math.floor(PW / sorted.length);
  const GRADE_H = 18;

  // Grade letter row
  sorted.forEach((r, i) => {
    cell(doc, M + i * GRADE_W, y, GRADE_W, GRADE_H, r.grade, {
      bg: C.navy,
      textColor: C.white,
      bold: true,
      size: 9,
      align: 'center',
    });
  });
  y += GRADE_H;

  // Percentage range row
  sorted.forEach((r, i) => {
    cell(doc, M + i * GRADE_W, y, GRADE_W, GRADE_H, `${r.minPercentage}–${r.maxPercentage}%`, {
      bg: C.rowAlt,
      size: 7,
      align: 'center',
    });
  });
  y += GRADE_H;

  // Remark row
  sorted.forEach((r, i) => {
    cell(doc, M + i * GRADE_W, y, GRADE_W, GRADE_H, r.remark ?? '', {
      bg: C.white,
      size: 7,
      align: 'center',
    });
  });

  return y + GRADE_H + 12;
}

function drawFooter(doc, data, y) {
  // Push footer to near the bottom of the page if there's room
  const FOOTER_HEIGHT = 70;
  if (y + FOOTER_HEIGHT < 842 - M) {
    y = 842 - M - FOOTER_HEIGHT;
  }

  hRule(doc, y);
  y += 6;

  // Result + date line
  const resultText = data.summary.isPassed ? 'PASS' : 'FAIL';
  const resultColor = data.summary.isPassed ? C.green : C.red;

  doc.fillColor(resultColor).font('Helvetica-Bold').fontSize(9);
  doc.text(`Result: ${resultText}`, M, y);

  doc.fillColor(C.muted).font('Helvetica').fontSize(8);
  doc.text(
    `Overall Grade: ${data.summary.grade}  (${fmtPct(data.summary.overallPercentage)})  ·  ${data.summary.remark}`,
    M,
    y,
    { width: PW, align: 'center' }
  );
  doc.text(`Generated: ${fmtDate(new Date())}`, M, y, { width: PW, align: 'right' });
  y += 20;

  // Signature lines
  const sigW = Math.floor((PW - 60) / 3);
  const labels = ['Class Teacher', 'Principal', 'Parent / Guardian'];

  labels.forEach((label, i) => {
    const sx = M + i * (sigW + 30);
    doc
      .strokeColor(C.border)
      .lineWidth(0.5)
      .moveTo(sx, y + 18)
      .lineTo(sx + sigW, y + 18)
      .stroke();
    doc
      .fillColor(C.muted)
      .font('Helvetica')
      .fontSize(8)
      .text(label, sx, y + 22, { width: sigW, align: 'center' });
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── Main export ──────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Build the report card PDF and pipe it to `outputStream`.
 * The stream is ended when the PDF is complete.
 *
 * @param {object} data          Output from computeReportCard()
 * @param {import('stream').Writable} outputStream  HTTP response or file stream
 */
export function generateReportCardPDF(data, outputStream) {
  const doc = new PDFDocument({
    size: 'A4',
    margin: M,
    bufferPages: true,
    info: {
      Title: `Report Card – ${data.student.fullName}`,
      Author: data.school?.name ?? 'School Management System',
      Subject: `${data.exam.name} – ${data.exam.type}`,
    },
  });

  doc.pipe(outputStream);

  let y = M;
  y = drawHeader(doc, data, y);
  y = drawStudentInfo(doc, data, y);
  y = drawMarksTable(doc, data, y);
  y = drawAttendance(doc, data, y);
  y = drawGradeScale(doc, data, y);
  drawFooter(doc, data, y);

  doc.end();
}
