/**
 * /dashboard/teacher
 *
 * Teacher dashboard — restricted to TEACHER role.
 *
 * SSR data: getTeacherMetrics(user._id, user.schoolId)
 *   • assigned classes grouped by class/section
 *   • attendance pending today (classes not yet marked)
 *   • marks pending (exam schedules with no MarksSheet)
 *   • today's timetable entries sorted by periodIndex
 *
 * Client-side refresh: GET /api/teacher/metrics via apiClient
 */
import { useState } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';
import { formatDate } from '@/utils';

// ─── Day label ────────────────────────────────────────────────────────────────

const DAY_LABELS = {
  MON: 'Monday',
  TUE: 'Tuesday',
  WED: 'Wednesday',
  THU: 'Thursday',
  FRI: 'Friday',
  SAT: 'Saturday',
  SUN: 'Sunday',
};

// ─── Page component ───────────────────────────────────────────────────────────

export default function TeacherDashboardPage({ user, metrics: initialMetrics }) {
  const [metrics, setMetrics] = useState(initialMetrics);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');

  const {
    teacher,
    assignedClasses,
    attendancePendingToday,
    marksPending,
    todayTimetable,
    todayDay,
  } = metrics;

  const handleRefresh = async () => {
    setRefreshing(true);
    setRefreshError('');
    try {
      const { data } = await apiClient.get('/teacher/metrics');
      setMetrics(data);
    } catch {
      setRefreshError('Could not refresh metrics. Try again shortly.');
    } finally {
      setRefreshing(false);
    }
  };

  // ── If no teacher profile linked yet ─────────────────────────────────────
  if (!teacher) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Teacher Dashboard</h1>
        <div className="card text-center py-12">
          <TeacherIcon className="h-12 w-12 mx-auto text-gray-300 mb-3" />
          <p className="text-gray-500 text-sm">
            No teacher profile is linked to your account yet.
            <br />
            Please contact your school administrator.
          </p>
        </div>
      </div>
    );
  }

  // ── Stat cards ────────────────────────────────────────────────────────────
  const topStats = [
    {
      label: 'Assigned Classes',
      value: assignedClasses.length,
      sub: 'class/section pairs',
      colour: 'bg-sky-50 text-sky-700 border-sky-100',
      icon: ClassIcon,
    },
    {
      label: 'Attendance Pending',
      value: attendancePendingToday.length,
      sub: 'classes not marked today',
      colour:
        attendancePendingToday.length > 0
          ? 'bg-amber-50 text-amber-700 border-amber-100'
          : 'bg-green-50 text-green-700 border-green-100',
      icon: ClipboardIcon,
    },
    {
      label: 'Marks Pending',
      value: marksPending.length,
      sub: 'exam sheets not entered',
      colour:
        marksPending.length > 0
          ? 'bg-red-50 text-red-700 border-red-100'
          : 'bg-green-50 text-green-700 border-green-100',
      icon: PencilIcon,
    },
    {
      label: "Today's Classes",
      value: todayTimetable.length,
      sub: DAY_LABELS[todayDay] ?? todayDay,
      colour: 'bg-violet-50 text-violet-700 border-violet-100',
      icon: CalendarIcon,
    },
  ];

  return (
    <div>
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Teacher Dashboard</h1>
          <p className="text-gray-500 text-sm mt-0.5">
            Welcome, <span className="font-medium text-gray-700">{teacher.fullName}</span>
            {teacher.employeeId && (
              <span className="ml-2 text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">
                ID: {teacher.employeeId}
              </span>
            )}
          </p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="btn-secondary flex items-center gap-2 text-sm disabled:opacity-60"
        >
          <RefreshIcon className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {refreshError && (
        <div className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {refreshError}
        </div>
      )}

      {/* ── Stat cards ─────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {topStats.map((s) => (
          <div key={s.label} className={`card border ${s.colour} flex items-start gap-3`}>
            <div className="p-1.5 rounded-lg bg-white/60 shrink-0">
              <s.icon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-2xl font-bold leading-tight">{s.value}</p>
              <p className="text-xs font-medium uppercase tracking-wide mt-0.5">{s.label}</p>
              <p className="text-xs opacity-70 mt-0.5">{s.sub}</p>
            </div>
          </div>
        ))}
      </div>

      {/* ── Today's timetable ──────────────────────────────────────────────── */}
      <div className="card mb-6">
        <h2 className="font-semibold text-gray-800 mb-4">
          Today's Timetable
          <span className="ml-2 text-xs font-normal text-gray-400">
            {DAY_LABELS[todayDay] ?? todayDay}
          </span>
        </h2>
        {todayTimetable.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100">
                  <th className="text-left pb-2 font-medium text-gray-500 pr-4">Period</th>
                  <th className="text-left pb-2 font-medium text-gray-500 pr-4">Subject</th>
                  <th className="text-left pb-2 font-medium text-gray-500 pr-4">Class</th>
                  <th className="text-left pb-2 font-medium text-gray-500 pr-4">Section</th>
                  <th className="text-left pb-2 font-medium text-gray-500">Room</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {todayTimetable.map((slot, i) => (
                  <tr key={i} className="hover:bg-gray-50 transition-colors">
                    <td className="py-2 pr-4">
                      <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-primary-100 text-primary-700 text-xs font-bold">
                        {slot.periodIndex}
                      </span>
                    </td>
                    <td className="py-2 pr-4 font-medium text-gray-800">
                      {slot.subject?.name ?? '—'}
                    </td>
                    <td className="py-2 pr-4 text-gray-600">{slot.cls?.name ?? '—'}</td>
                    <td className="py-2 pr-4 text-gray-600">{slot.section?.name ?? '—'}</td>
                    <td className="py-2 text-gray-400">{slot.room ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-gray-400">No classes scheduled for today.</p>
        )}
      </div>

      {/* ── Pending tasks ──────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        {/* Attendance pending today */}
        <div className="card">
          <h2 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
            <ClipboardIcon className="h-4 w-4 text-amber-500" />
            Attendance Pending Today
            {attendancePendingToday.length > 0 && (
              <span className="ml-auto text-xs font-bold bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">
                {attendancePendingToday.length}
              </span>
            )}
          </h2>
          {attendancePendingToday.length > 0 ? (
            <ul className="space-y-2">
              {attendancePendingToday.map((c, i) => (
                <li
                  key={i}
                  className="flex items-center justify-between text-sm rounded-lg bg-amber-50 px-3 py-2"
                >
                  <span className="font-medium text-gray-800">
                    {c.classId?.name ?? 'Class'} — {c.sectionId?.name ?? 'Section'}
                  </span>
                  <span className="text-xs text-amber-600 font-medium">Not marked</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-gray-400 flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-green-400" />
              All attendance marked for today.
            </p>
          )}
        </div>

        {/* Marks pending */}
        <div className="card">
          <h2 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
            <PencilIcon className="h-4 w-4 text-red-500" />
            Marks Entry Pending
            {marksPending.length > 0 && (
              <span className="ml-auto text-xs font-bold bg-red-100 text-red-700 px-2 py-0.5 rounded-full">
                {marksPending.length}
              </span>
            )}
          </h2>
          {marksPending.length > 0 ? (
            <ul className="space-y-2">
              {marksPending.map((m, i) => (
                <li key={i} className="text-sm rounded-lg bg-red-50 px-3 py-2">
                  <div className="font-medium text-gray-800">
                    {m.examId?.name ?? 'Exam'}
                    {m.examId?.type && (
                      <span className="ml-1.5 text-xs text-gray-400">({m.examId.type})</span>
                    )}
                  </div>
                  <div className="text-gray-500 text-xs mt-0.5">
                    {m.subjectId?.name ?? 'Subject'} · {m.classId?.name ?? 'Class'}{' '}
                    {m.sectionId?.name ?? ''} · {m.examDate ? formatDate(m.examDate) : ''}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-gray-400 flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-green-400" />
              No marks pending entry.
            </p>
          )}
        </div>
      </div>

      {/* ── Assigned classes ───────────────────────────────────────────────── */}
      <div className="card">
        <h2 className="font-semibold text-gray-800 mb-4">Assigned Classes</h2>
        {assignedClasses.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {assignedClasses.map((c, i) => (
              <div key={i} className="rounded-lg border border-gray-100 bg-gray-50 px-4 py-3">
                <p className="font-semibold text-gray-800 text-sm">
                  {c.classId?.name ?? 'Class'} — {c.sectionId?.name ?? 'Section'}
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  {c.subjects
                    ?.map((s) => s?.name)
                    .filter(Boolean)
                    .join(', ') || 'No subjects'}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-gray-400">No classes assigned yet.</p>
        )}
      </div>
    </div>
  );
}

// ─── getServerSideProps ───────────────────────────────────────────────────────

export const getServerSideProps = withAuthPage({
  roles: ['TEACHER'],
})(async ({ user }) => {
  const { getTeacherMetrics } = await import('@/services/dashboardService');
  const metrics = await getTeacherMetrics(user._id, user.schoolId);
  return { props: { metrics } };
});

// ─── Inline SVG icons ─────────────────────────────────────────────────────────

function TeacherIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
      />
    </svg>
  );
}
function ClassIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25"
      />
    </svg>
  );
}
function ClipboardIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"
      />
    </svg>
  );
}
function PencilIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
      />
    </svg>
  );
}
function CalendarIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
      />
    </svg>
  );
}
function RefreshIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
      />
    </svg>
  );
}
