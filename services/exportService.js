/**
 * services/exportService.js
 *
 * Data export functions for three report types:
 *
 *  exportAttendance({ filter, query })  → CSV string
 *  exportMarks({ filter, query })       → CSV string
 *  exportFeeDues({ filter, query })     → Buffer (XLSX)
 *
 * All three functions follow the same contract:
 *   filter — school-scoped base filter from getSchoolFilterAny()
 *   query  — raw req.query for additional narrowing params
 *
 * Attendance CSV
 * ──────────────
 *  Flattens Attendance.records[] — one row per student per day.
 *  Query params: classId, sectionId, academicYearId, from (YYYY-MM-DD), to (YYYY-MM-DD)
 *  Columns: date, class, section, admissionNo, studentName, status, note
 *
 * Marks CSV
 * ─────────
 *  Flattens MarksSheet.entries[] — one row per student per subject per exam.
 *  Joins ExamSchedule for totalMarks and passingMarks.
 *  Query params: examId, classId, sectionId, subjectId
 *  Columns: exam, class, section, subject, admissionNo, studentName,
 *           obtainedMarks, totalMarks, passingMarks, isAbsent, note
 *
 * Fee Dues XLSX
 * ─────────────
 *  One row per unpaid/overdue invoice.  Default filter: status DUE|OVERDUE|PARTIAL.
 *  Query params: status, academicYearId, classId, sectionId, month
 *  Sheet: "Fee Dues"
 *  Columns: Admission No, Student Name, Class, Section, Month/Term,
 *           Net Amount, Paid Amount, Due Amount, Status, Due Date, Notes
 */

import Attendance from '@/models/Attendance';
import MarksSheet from '@/models/MarksSheet';
import ExamSchedule from '@/models/ExamSchedule';
import Invoice from '@/models/Invoice';
import { buildCSV } from '@/lib/csv';
import * as XLSX from 'xlsx';

// ─── Attendance export ────────────────────────────────────────────────────────

const ATTENDANCE_COLS = [
  'date',
  'class',
  'section',
  'admissionNo',
  'studentName',
  'status',
  'note',
];

/**
 * @param {{ filter: object, query: object }} opts
 * @returns {Promise<string>} CSV string
 */
export async function exportAttendance({ filter, query }) {
  const q = { ...filter };

  if (query.classId) q.classId = query.classId;
  if (query.sectionId) q.sectionId = query.sectionId;
  if (query.academicYearId) q.academicYearId = query.academicYearId;

  // Date range — normalise to midnight UTC boundaries
  if (query.from || query.to) {
    q.date = {};
    if (query.from) q.date.$gte = new Date(`${query.from}T00:00:00.000Z`);
    if (query.to) q.date.$lte = new Date(`${query.to}T23:59:59.999Z`);
  }

  const docs = await Attendance.find(q)
    .populate({ path: 'classId', select: 'name' })
    .populate({ path: 'sectionId', select: 'name' })
    .populate({ path: 'records.studentId', select: 'fullName admissionNo' })
    .sort({ date: 1 })
    .lean();

  const rows = [];
  for (const doc of docs) {
    const date = doc.date.toISOString().slice(0, 10);
    const className = doc.classId?.name ?? '';
    const sectionName = doc.sectionId?.name ?? '';

    for (const rec of doc.records) {
      rows.push({
        date,
        class: className,
        section: sectionName,
        admissionNo: rec.studentId?.admissionNo ?? '',
        studentName: rec.studentId?.fullName ?? '',
        status: rec.status,
        note: rec.note ?? '',
      });
    }
  }

  return buildCSV(rows, ATTENDANCE_COLS);
}

// ─── Marks export ─────────────────────────────────────────────────────────────

const MARKS_COLS = [
  'exam',
  'class',
  'section',
  'subject',
  'admissionNo',
  'studentName',
  'obtainedMarks',
  'totalMarks',
  'passingMarks',
  'isAbsent',
  'note',
];

/**
 * @param {{ filter: object, query: object }} opts
 * @returns {Promise<string>} CSV string
 */
export async function exportMarks({ filter, query }) {
  const q = { ...filter };

  if (query.examId) q.examId = query.examId;
  if (query.classId) q.classId = query.classId;
  if (query.sectionId) q.sectionId = query.sectionId;
  if (query.subjectId) q.subjectId = query.subjectId;

  const sheets = await MarksSheet.find(q)
    .populate({ path: 'examId', select: 'name' })
    .populate({ path: 'classId', select: 'name' })
    .populate({ path: 'sectionId', select: 'name' })
    .populate({ path: 'subjectId', select: 'name' })
    .populate({ path: 'entries.studentId', select: 'fullName admissionNo' })
    .lean();

  if (sheets.length === 0) return buildCSV([], MARKS_COLS);

  // ── Batch-fetch totalMarks / passingMarks from ExamSchedule ───────────────
  // Build the query using all unique examId + classId pairs found in the sheets
  const examIds = [...new Set(sheets.map((s) => (s.examId?._id ?? s.examId).toString()))];
  const classIds = [...new Set(sheets.map((s) => (s.classId?._id ?? s.classId).toString()))];

  const schedules = await ExamSchedule.find({
    examId: { $in: examIds },
    classId: { $in: classIds },
  })
    .select('examId classId sectionId subjectId totalMarks passingMarks')
    .lean();

  // Key: examId:classId:sectionId:subjectId  → { totalMarks, passingMarks }
  const schedMap = new Map(
    schedules.map((s) => [
      `${s.examId}:${s.classId}:${s.sectionId}:${s.subjectId}`,
      { totalMarks: s.totalMarks, passingMarks: s.passingMarks },
    ])
  );

  const rows = [];
  for (const sheet of sheets) {
    const examId = (sheet.examId?._id ?? sheet.examId).toString();
    const classId = (sheet.classId?._id ?? sheet.classId).toString();
    const sectionId = (sheet.sectionId?._id ?? sheet.sectionId).toString();
    const subjectId = (sheet.subjectId?._id ?? sheet.subjectId).toString();

    const sched = schedMap.get(`${examId}:${classId}:${sectionId}:${subjectId}`) ?? {};

    for (const entry of sheet.entries) {
      rows.push({
        exam: sheet.examId?.name ?? '',
        class: sheet.classId?.name ?? '',
        section: sheet.sectionId?.name ?? '',
        subject: sheet.subjectId?.name ?? '',
        admissionNo: entry.studentId?.admissionNo ?? '',
        studentName: entry.studentId?.fullName ?? '',
        obtainedMarks: entry.isAbsent ? '' : (entry.obtainedMarks ?? ''),
        totalMarks: sched.totalMarks ?? '',
        passingMarks: sched.passingMarks ?? '',
        isAbsent: entry.isAbsent ? 'YES' : 'NO',
        note: entry.note ?? '',
      });
    }
  }

  return buildCSV(rows, MARKS_COLS);
}

// ─── Fee dues export (XLSX) ───────────────────────────────────────────────────

/**
 * @param {{ filter: object, query: object }} opts
 * @returns {Promise<Buffer>} XLSX workbook buffer
 */
export async function exportFeeDues({ filter, query }) {
  const q = { ...filter, isDeleted: false };

  // Default to unpaid/overdue invoices; caller can override with ?status=ALL
  if (query.status && query.status !== 'ALL') {
    q.status = query.status;
  } else if (!query.status) {
    q.status = { $in: ['DUE', 'OVERDUE', 'PARTIAL'] };
  }

  if (query.academicYearId) q.academicYearId = query.academicYearId;
  if (query.classId) q.classId = query.classId;
  if (query.sectionId) q.sectionId = query.sectionId;
  if (query.month) q.month = query.month;

  const invoices = await Invoice.find(q)
    .populate({ path: 'studentId', select: 'fullName admissionNo' })
    .populate({ path: 'classId', select: 'name' })
    .populate({ path: 'sectionId', select: 'name' })
    .sort({ dueDate: 1, 'studentId.fullName': 1 })
    .lean();

  // ── Build worksheet data ───────────────────────────────────────────────────
  const wsData = invoices.map((inv) => ({
    'Admission No': inv.studentId?.admissionNo ?? '',
    'Student Name': inv.studentId?.fullName ?? '',
    Class: inv.classId?.name ?? '',
    Section: inv.sectionId?.name ?? '',
    'Month/Term': inv.month ?? (inv.termId ? String(inv.termId) : ''),
    'Net Amount': inv.netAmount ?? 0,
    'Paid Amount': inv.paidAmount ?? 0,
    'Due Amount': inv.dueAmount ?? 0,
    Status: inv.status ?? '',
    'Due Date': inv.dueDate ? inv.dueDate.toISOString().slice(0, 10) : '',
    Notes: inv.notes ?? '',
  }));

  const ws = XLSX.utils.json_to_sheet(wsData.length > 0 ? wsData : [{}]);

  // Column widths (characters)
  ws['!cols'] = [
    { wch: 15 }, // Admission No
    { wch: 28 }, // Student Name
    { wch: 14 }, // Class
    { wch: 10 }, // Section
    { wch: 12 }, // Month/Term
    { wch: 12 }, // Net Amount
    { wch: 12 }, // Paid Amount
    { wch: 12 }, // Due Amount
    { wch: 10 }, // Status
    { wch: 12 }, // Due Date
    { wch: 30 }, // Notes
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Fee Dues');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}
