/**
 * services/reportCardService.js
 *
 * Computes a structured report card data object for a single student + exam.
 * The PDF renderer (lib/reportCardPdf.js) consumes this output directly.
 *
 * Computation steps
 * ─────────────────
 *  1. Parallel fetch: student (with class/section populated) + exam
 *  2. Parallel fetch: school details, grade ranges, exam schedules for
 *     the student's section, marks sheets for that section + exam,
 *     attendance records during the exam window
 *  3. Build subject rows: join schedules → marks sheets → student entry
 *     → resolve grade from percentage
 *  4. Aggregate summary: total marks, obtained, overall %, overall grade
 *  5. Tally attendance during the exam date range
 *
 * Grade resolution
 * ────────────────
 *  If the school has a GradeScale with isDefault=true, it is used.
 *  Otherwise the built-in DEFAULT_RANGES constant is applied.
 *  Ranges are sorted descending by minPercentage; the first match wins.
 *
 * Return shape
 * ────────────
 *  { school, student, exam, subjects[], summary, attendance, gradeScale }
 *  See inline JSDoc for the full structure.
 */
import Student from '@/models/Student';
import School from '@/models/School';
import Exam from '@/models/Exam';
import ExamSchedule from '@/models/ExamSchedule';
import MarksSheet from '@/models/MarksSheet';
import Attendance from '@/models/Attendance';
import GradeScale from '@/models/GradeScale';

// ─── Built-in fallback grade scale ────────────────────────────────────────────

const DEFAULT_RANGES = [
  { minPercentage: 90, maxPercentage: 100, grade: 'A+', gradePoint: 4.0, remark: 'Outstanding' },
  { minPercentage: 80, maxPercentage: 89, grade: 'A', gradePoint: 3.7, remark: 'Excellent' },
  { minPercentage: 70, maxPercentage: 79, grade: 'B+', gradePoint: 3.3, remark: 'Very Good' },
  { minPercentage: 60, maxPercentage: 69, grade: 'B', gradePoint: 3.0, remark: 'Good' },
  { minPercentage: 50, maxPercentage: 59, grade: 'C+', gradePoint: 2.7, remark: 'Above Average' },
  { minPercentage: 40, maxPercentage: 49, grade: 'C', gradePoint: 2.3, remark: 'Average' },
  { minPercentage: 33, maxPercentage: 39, grade: 'D', gradePoint: 1.0, remark: 'Pass' },
  { minPercentage: 0, maxPercentage: 32, grade: 'F', gradePoint: 0.0, remark: 'Fail' },
];

// ─── Grade resolution ─────────────────────────────────────────────────────────

/**
 * Return the grade band that contains `percentage`.
 * Ranges are assumed to be sorted descending by minPercentage (highest first).
 *
 * @param {number}   percentage  0–100
 * @param {object[]} ranges      Sorted grade range array
 * @returns {object} Matched range object
 */
function resolveGrade(percentage, ranges) {
  const sorted = [...ranges].sort((a, b) => b.minPercentage - a.minPercentage);
  for (const r of sorted) {
    if (percentage >= r.minPercentage) return r;
  }
  return sorted[sorted.length - 1]; // floor — lowest band
}

/**
 * Fetch the school's default grade scale ranges, or fall back to the
 * built-in scale if none is configured.
 */
async function getGradeRanges(schoolId) {
  const scale = await GradeScale.findOne({ schoolId, isDefault: true }).lean();
  return scale ? scale.ranges : DEFAULT_RANGES;
}

// ─── Round to 2 decimal places ────────────────────────────────────────────────

function round2(n) {
  return Math.round(n * 100) / 100;
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── Main function ────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Compute the full report card data for one student in one exam.
 *
 * @param {{ studentId: string, examId: string, schoolId: string }} opts
 * @returns {Promise<ReportCardData>}
 */
export async function computeReportCard({ studentId, examId, schoolId }) {
  // ── Step 1: fetch student + exam in parallel ─────────────────────────────
  const [student, exam] = await Promise.all([
    Student.findOne({ _id: studentId, schoolId })
      .populate([
        { path: 'classId', select: 'name sortOrder' },
        { path: 'sectionId', select: 'name' },
        { path: 'academicYearId', select: 'name' },
      ])
      .lean(),
    Exam.findOne({ _id: examId, schoolId })
      .populate([
        { path: 'academicYearId', select: 'name startDate endDate' },
        { path: 'termId', select: 'name startDate endDate' },
      ])
      .lean(),
  ]);

  if (!student) {
    throw Object.assign(new Error('Student not found in this school'), { status: 404 });
  }
  if (!exam) {
    throw Object.assign(new Error('Exam not found in this school'), { status: 404 });
  }

  // Convenience strings for query filters
  const classIdStr = student.classId._id.toString();
  const sectionIdStr = student.sectionId._id.toString();

  // ── Step 2: parallel batch fetch ────────────────────────────────────────
  const [school, gradeRanges, schedules, markSheets, attendanceDocs] = await Promise.all([
    School.findById(schoolId).select('name code phone email address logoUrl').lean(),

    getGradeRanges(schoolId),

    // All exam papers for this section (sorted by exam date for display)
    ExamSchedule.find({ examId, classId: classIdStr, sectionId: sectionIdStr })
      .populate({ path: 'subjectId', select: 'name code isOptional' })
      .sort({ examDate: 1 })
      .lean(),

    // All marks sheets for this section (one per subject)
    MarksSheet.find({ examId, classId: classIdStr, sectionId: sectionIdStr }).lean(),

    // Attendance during the exam window for this student
    Attendance.find({
      schoolId,
      sectionId: sectionIdStr,
      'records.studentId': studentId,
      date: { $gte: exam.startDate, $lte: exam.endDate },
    })
      .select('date records')
      .lean(),
  ]);

  // ── Step 3: build a lookup map — subjectId → this student's marks entry ─
  const marksMap = new Map();
  for (const sheet of markSheets) {
    const entry = sheet.entries.find((e) => e.studentId.toString() === studentId.toString());
    if (entry) marksMap.set(sheet.subjectId.toString(), entry);
  }

  // ── Step 4: compute per-subject rows ─────────────────────────────────────
  let grandMaxMarks = 0;
  let grandObtainedMarks = 0;
  let subjectsTotal = schedules.length;
  let subjectsPassed = 0;

  const subjects = schedules.map((sch) => {
    const subjectKey = sch.subjectId._id.toString();
    const entry = marksMap.get(subjectKey);
    const { totalMarks, passingMarks } = sch;

    const isAbsent = entry?.isAbsent ?? false;
    const obtainedMarks = isAbsent ? null : (entry?.obtainedMarks ?? null);

    const percentage = obtainedMarks !== null ? round2((obtainedMarks / totalMarks) * 100) : null;

    const gradeInfo = percentage !== null ? resolveGrade(percentage, gradeRanges) : null;

    const isPassed = !isAbsent && obtainedMarks !== null && obtainedMarks >= passingMarks;

    // Only accumulate subjects with a numeric result
    if (!isAbsent && obtainedMarks !== null) {
      grandMaxMarks += totalMarks;
      grandObtainedMarks += obtainedMarks;
      if (isPassed) subjectsPassed++;
    }

    return {
      subject: sch.subjectId,
      examDate: sch.examDate,
      totalMarks,
      passingMarks,
      obtainedMarks,
      percentage,
      grade: isAbsent ? 'AB' : (gradeInfo?.grade ?? '—'),
      gradePoint: isAbsent ? null : (gradeInfo?.gradePoint ?? null),
      remark: isAbsent ? 'Absent' : (gradeInfo?.remark ?? '—'),
      isPassed,
      isAbsent,
      note: entry?.note ?? null,
    };
  });

  // ── Step 5: aggregate summary ────────────────────────────────────────────
  const overallPercentage =
    grandMaxMarks > 0 ? round2((grandObtainedMarks / grandMaxMarks) * 100) : null;

  const overallGradeInfo =
    overallPercentage !== null ? resolveGrade(overallPercentage, gradeRanges) : null;

  const summary = {
    totalMaxMarks: grandMaxMarks,
    totalObtainedMarks: grandObtainedMarks,
    overallPercentage,
    grade: overallGradeInfo?.grade ?? '—',
    gradePoint: overallGradeInfo?.gradePoint ?? null,
    remark: overallGradeInfo?.remark ?? '—',
    /** A student passes only if they passed every assessed subject */
    isPassed: subjectsPassed === subjectsTotal && subjectsTotal > 0,
    subjectsTotal,
    subjectsPassed,
  };

  // ── Step 6: tally attendance during exam period ──────────────────────────
  const attendance = { totalDays: 0, present: 0, absent: 0, late: 0, leave: 0 };

  for (const doc of attendanceDocs) {
    const rec = doc.records.find((r) => r.studentId.toString() === studentId.toString());
    if (!rec) continue;
    attendance.totalDays++;
    attendance[rec.status.toLowerCase()]++;
  }

  attendance.attendancePercentage =
    attendance.totalDays > 0
      ? round2(((attendance.present + attendance.late) / attendance.totalDays) * 100)
      : null;

  // ── Return assembled report card ─────────────────────────────────────────
  return {
    school,
    student,
    exam,
    subjects,
    summary,
    attendance,
    /** Passed through to the PDF renderer for the grade reference table */
    gradeScale: gradeRanges,
  };
}
