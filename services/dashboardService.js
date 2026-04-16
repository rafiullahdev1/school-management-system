/**
 * services/dashboardService.js
 *
 * Data-assembly functions for the three dashboard pages.
 * Both the API route (client-side refresh) and getServerSideProps (SSR initial load)
 * call the same function so the data shape is always identical.
 *
 * All functions return plain, JSON-serialisable objects — ObjectIds and Dates
 * are converted via JSON.parse(JSON.stringify()) at the end of each function so
 * Next.js can safely pass the result as page props.
 *
 * ─── getAdminMetrics(schoolId, role) ────────────────────────────────────────
 *   totals: students, teachers, users
 *   attendance today: PRESENT / ABSENT / LATE / LEAVE counts + presentPct
 *   fees: collected today, collected this month, due invoices
 *   users by role + last 5 registrations
 *
 * ─── getTeacherMetrics(userId, schoolId) ─────────────────────────────────────
 *   teacher profile
 *   assignedClasses (grouped class/section + subjects)
 *   attendancePendingToday (pairs that have no Attendance doc today)
 *   marksPending (ExamSchedules without a MarksSheet)
 *   todayTimetable (entries for today's day-of-week sorted by periodIndex)
 *
 * ─── getParentMetrics(userId, schoolId) ──────────────────────────────────────
 *   per-child summary: attendance (last 30 days), fee due, latest exam result
 *   overall summary: totalChildren, totalFeeDue
 */
import mongoose from 'mongoose';
import User from '@/models/User';
import School from '@/models/School';
import Student from '@/models/Student';
import Teacher from '@/models/Teacher';
import Parent from '@/models/Parent';
import Attendance from '@/models/Attendance';
import Payment from '@/models/Payment';
import Invoice from '@/models/Invoice';
import Timetable from '@/models/Timetable';
import ExamSchedule from '@/models/ExamSchedule';
import MarksSheet from '@/models/MarksSheet';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Deep-serialise: ObjectId → hex string, Date → ISO string */
const ser = (data) => JSON.parse(JSON.stringify(data));

const round2 = (n) => Math.round((n ?? 0) * 100) / 100;

function oid(str) {
  return new mongoose.Types.ObjectId(str);
}

/** Today's UTC midnight + exclusive end (next midnight) */
function todayBounds() {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

/** Current month UTC start + exclusive end */
function monthBounds() {
  const now = new Date();
  return {
    start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
    end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
  };
}

/** Short day-of-week code matching the Timetable model (UTC) */
function todayDayCode() {
  return ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][new Date().getUTCDay()];
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── Admin metrics ────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * @param {string|null} schoolId   The school's string ObjectId (null for SUPER_ADMIN)
 * @param {'SUPER_ADMIN'|'SCHOOL_ADMIN'} role
 */
export async function getAdminMetrics(schoolId, role) {
  const { start: todayStart, end: todayEnd } = todayBounds();
  const { start: monthStart, end: monthEnd } = monthBounds();

  // find/countDocuments auto-cast strings; aggregate needs explicit ObjectId
  const findFilter = role === 'SCHOOL_ADMIN' && schoolId ? { schoolId } : {};
  const aggMatch = role === 'SCHOOL_ADMIN' && schoolId ? { schoolId: oid(schoolId) } : {};

  const [
    totalStudents,
    totalTeachers,
    attendanceAgg,
    paymentAgg,
    dueAgg,
    totalUsers,
    activeUsers,
    usersByRoleAgg,
    totalSchools,
    recentUsers,
  ] = await Promise.all([
    Student.countDocuments({ ...findFilter, status: 'ACTIVE' }),
    Teacher.countDocuments({ ...findFilter, isActive: true }),

    Attendance.aggregate([
      { $match: { ...aggMatch, date: { $gte: todayStart, $lt: todayEnd } } },
      { $unwind: '$records' },
      { $group: { _id: '$records.status', count: { $sum: 1 } } },
    ]),

    Payment.aggregate([
      { $match: { ...aggMatch, receivedAt: { $gte: monthStart, $lt: monthEnd } } },
      {
        $group: {
          _id: null,
          collectedMonth: { $sum: '$amount' },
          collectedToday: {
            $sum: {
              $cond: [
                {
                  $and: [{ $gte: ['$receivedAt', todayStart] }, { $lt: ['$receivedAt', todayEnd] }],
                },
                '$amount',
                0,
              ],
            },
          },
        },
      },
    ]),

    Invoice.aggregate([
      { $match: { ...aggMatch, dueAmount: { $gt: 0 } } },
      { $group: { _id: null, count: { $sum: 1 }, totalDue: { $sum: '$dueAmount' } } },
    ]),

    User.countDocuments(findFilter),
    User.countDocuments({ ...findFilter, isActive: true }),
    User.aggregate([
      { $match: aggMatch },
      { $group: { _id: '$role', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    role === 'SUPER_ADMIN' ? School.countDocuments() : Promise.resolve(null),
    User.find(findFilter)
      .sort({ createdAt: -1 })
      .limit(5)
      .select('name email role createdAt isActive')
      .lean(),
  ]);

  const attMap = attendanceAgg.reduce((a, { _id, count }) => {
    a[_id] = count;
    return a;
  }, {});
  const attTotal = Object.values(attMap).reduce((s, c) => s + c, 0);
  const feeRow = paymentAgg[0] ?? { collectedMonth: 0, collectedToday: 0 };
  const dueRow = dueAgg[0] ?? { count: 0, totalDue: 0 };
  const byRole = usersByRoleAgg.reduce((a, { _id, count }) => {
    a[_id] = count;
    return a;
  }, {});

  return ser({
    totalStudents,
    totalTeachers,
    attendance: {
      today: {
        PRESENT: attMap.PRESENT ?? 0,
        ABSENT: attMap.ABSENT ?? 0,
        LATE: attMap.LATE ?? 0,
        LEAVE: attMap.LEAVE ?? 0,
        total: attTotal,
        presentPct: attTotal > 0 ? Math.round(((attMap.PRESENT ?? 0) / attTotal) * 100) : null,
      },
    },
    fees: {
      collectedToday: round2(feeRow.collectedToday),
      collectedThisMonth: round2(feeRow.collectedMonth),
      dueInvoicesCount: dueRow.count,
      totalDueAmount: round2(dueRow.totalDue),
    },
    totalUsers,
    activeUsers,
    inactiveUsers: totalUsers - activeUsers,
    usersByRole: byRole,
    ...(totalSchools !== null && { totalSchools }),
    recentUsers: recentUsers.map((u) => ({
      _id: u._id.toString(),
      name: u.name,
      email: u.email,
      role: u.role,
      isActive: u.isActive,
      createdAt: u.createdAt.toISOString(),
    })),
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── Teacher metrics ──────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * @param {string} userId    User._id string (from JWT sub or GSSP user._id)
 * @param {string} schoolId
 */
export async function getTeacherMetrics(userId, schoolId) {
  const { start: todayStart, end: todayEnd } = todayBounds();
  const todayDay = todayDayCode();

  const teacher = await Teacher.findOne({ userId, schoolId })
    .populate('assignedSubjects.classId', 'name')
    .populate('assignedSubjects.sectionId', 'name')
    .populate('assignedSubjects.subjectId', 'name')
    .lean();

  if (!teacher) {
    return {
      teacher: null,
      assignedClasses: [],
      attendancePendingToday: [],
      marksPending: [],
      todayTimetable: [],
      todayDay,
    };
  }

  // ── Group assigned subjects by class/section ─────────────────────────────
  const classMap = new Map();
  for (const s of teacher.assignedSubjects) {
    if (!s.classId || !s.sectionId || !s.subjectId) continue;
    const key = `${s.classId._id}-${s.sectionId._id}`;
    if (!classMap.has(key)) {
      classMap.set(key, { classId: s.classId, sectionId: s.sectionId, subjects: [] });
    }
    classMap.get(key).subjects.push(s.subjectId);
  }
  const assignedClasses = Array.from(classMap.values());
  const pairQueries = assignedClasses.map((c) => ({
    classId: c.classId._id,
    sectionId: c.sectionId._id,
  }));
  const subjectQueries = teacher.assignedSubjects
    .filter((s) => s.classId && s.sectionId && s.subjectId)
    .map((s) => ({
      classId: s.classId._id,
      sectionId: s.sectionId._id,
      subjectId: s.subjectId._id,
    }));

  // ── Parallel queries ──────────────────────────────────────────────────────
  const [todayAttDone, schedules, timetables] = await Promise.all([
    pairQueries.length > 0
      ? Attendance.find({
          schoolId,
          date: { $gte: todayStart, $lt: todayEnd },
          $or: pairQueries,
        })
          .select('classId sectionId')
          .lean()
      : [],

    subjectQueries.length > 0
      ? ExamSchedule.find({ schoolId, $or: subjectQueries })
          .populate('examId', 'name type')
          .populate('classId', 'name')
          .populate('sectionId', 'name')
          .populate('subjectId', 'name')
          .lean()
      : [],

    Timetable.find({ schoolId, 'entries.teacherId': teacher._id })
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('entries.subjectId', 'name')
      .lean(),
  ]);

  // ── Attendance pending today ──────────────────────────────────────────────
  const doneSet = new Set(todayAttDone.map((a) => `${a.classId}-${a.sectionId}`));
  const attendancePendingToday = assignedClasses.filter(
    (c) => !doneSet.has(`${c.classId._id}-${c.sectionId._id}`)
  );

  // ── Marks pending ─────────────────────────────────────────────────────────
  const sheets =
    schedules.length > 0
      ? await MarksSheet.find({
          schoolId,
          $or: schedules.map((s) => ({
            examId: s.examId._id,
            classId: s.classId._id,
            sectionId: s.sectionId._id,
            subjectId: s.subjectId._id,
          })),
        })
          .select('examId classId sectionId subjectId')
          .lean()
      : [];

  const sheetSet = new Set(
    sheets.map((m) => `${m.examId}-${m.classId}-${m.sectionId}-${m.subjectId}`)
  );
  const marksPending = schedules.filter(
    (s) => !sheetSet.has(`${s.examId._id}-${s.classId._id}-${s.sectionId._id}-${s.subjectId._id}`)
  );

  // ── Today's timetable for this teacher ───────────────────────────────────
  const teacherIdStr = teacher._id.toString();
  const todaySlots = [];
  for (const tt of timetables) {
    for (const entry of tt.entries) {
      if (entry.dayOfWeek === todayDay && entry.teacherId?.toString() === teacherIdStr) {
        todaySlots.push({
          periodIndex: entry.periodIndex,
          room: entry.room ?? null,
          subject: entry.subjectId,
          cls: tt.classId,
          section: tt.sectionId,
        });
      }
    }
  }
  todaySlots.sort((a, b) => a.periodIndex - b.periodIndex);

  return ser({
    teacher: { _id: teacher._id, fullName: teacher.fullName, employeeId: teacher.employeeId },
    assignedClasses,
    attendancePendingToday,
    marksPending,
    todayTimetable: todaySlots,
    todayDay,
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── Parent metrics ───────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * @param {string} userId
 * @param {string} schoolId
 */
export async function getParentMetrics(userId, schoolId) {
  const parent = await Parent.findOne({ userId }).lean();

  if (!parent) {
    return { parent: null, children: [], summary: { totalChildren: 0, totalFeeDue: 0 } };
  }

  if (parent.linkedStudents.length === 0) {
    return {
      parent: ser({ fullName: parent.fullName }),
      children: [],
      summary: { totalChildren: 0, totalFeeDue: 0 },
    };
  }

  const studentIds = parent.linkedStudents.map((l) => l.studentId);
  const thirtyAgo = new Date(Date.now() - 30 * 86_400_000);

  const [students, feeSummaryAgg, attDocs, recentSheets] = await Promise.all([
    Student.find({ _id: { $in: studentIds }, schoolId })
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .select('fullName admissionNo classId sectionId status')
      .lean(),

    Invoice.aggregate([
      {
        $match: {
          studentId: {
            $in: studentIds.map((id) =>
              mongoose.Types.ObjectId.isValid(id) ? id : oid(id.toString())
            ),
          },
          schoolId: oid(schoolId),
          dueAmount: { $gt: 0 },
        },
      },
      { $group: { _id: '$studentId', totalDue: { $sum: '$dueAmount' }, count: { $sum: 1 } } },
    ]),

    Attendance.find({
      schoolId,
      'records.studentId': { $in: studentIds },
      date: { $gte: thirtyAgo },
    })
      .select('records')
      .lean(),

    MarksSheet.find({ schoolId, 'entries.studentId': { $in: studentIds } })
      .populate('examId', 'name type')
      .populate('subjectId', 'name')
      .sort({ createdAt: -1 })
      .limit(students.length * 5 || 20)
      .lean(),
  ]);

  // Build lookup maps
  const feeMap = feeSummaryAgg.reduce((m, row) => {
    m[row._id.toString()] = { totalDue: round2(row.totalDue), invoiceCount: row.count };
    return m;
  }, {});

  const studentIdSet = new Set(studentIds.map((id) => id.toString()));
  const attMap = {};
  for (const doc of attDocs) {
    for (const rec of doc.records) {
      const sid = rec.studentId.toString();
      if (!studentIdSet.has(sid)) continue;
      if (!attMap[sid]) attMap[sid] = { total: 0, PRESENT: 0, ABSENT: 0, LATE: 0, LEAVE: 0 };
      attMap[sid].total++;
      attMap[sid][rec.status] = (attMap[sid][rec.status] ?? 0) + 1;
    }
  }

  // Most-recent result per student (first valid mark found, sheets are newest-first)
  const resultMap = {};
  for (const sheet of recentSheets) {
    for (const entry of sheet.entries) {
      const sid = entry.studentId.toString();
      if (!studentIdSet.has(sid) || resultMap[sid]) continue;
      if (entry.isAbsent || entry.obtainedMarks == null) continue;
      resultMap[sid] = {
        examName: sheet.examId?.name ?? 'Exam',
        examType: sheet.examId?.type ?? '',
        subjectName: sheet.subjectId?.name ?? 'Subject',
        obtainedMarks: entry.obtainedMarks,
      };
    }
  }

  const children = students.map((s) => {
    const sid = s._id.toString();
    const att = attMap[sid] ?? { total: 0, PRESENT: 0, ABSENT: 0, LATE: 0, LEAVE: 0 };
    return {
      student: s,
      feeDue: feeMap[sid] ?? { totalDue: 0, invoiceCount: 0 },
      attendance: {
        ...att,
        presentPct: att.total > 0 ? Math.round((att.PRESENT / att.total) * 100) : null,
      },
      latestResult: resultMap[sid] ?? null,
    };
  });

  const totalFeeDue = children.reduce((s, c) => s + c.feeDue.totalDue, 0);

  return ser({
    parent: { fullName: parent.fullName },
    children,
    summary: { totalChildren: children.length, totalFeeDue: round2(totalFeeDue) },
  });
}
