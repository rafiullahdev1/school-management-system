/**
 * /dashboard/parent
 *
 * Parent dashboard — restricted to PARENT role.
 *
 * SSR data: getParentMetrics(user._id, user.schoolId)
 *   • per-child: fee due, attendance (last 30 days), latest exam result
 *   • summary: totalChildren, totalFeeDue
 *
 * Client-side refresh: GET /api/parent/metrics via apiClient
 */
import { useState } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const formatMoney = (n) =>
  Number(n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Attendance % → colour tokens */
function attColour(pct) {
  if (pct == null) return 'bg-gray-100 text-gray-500';
  if (pct >= 75) return 'bg-green-100 text-green-700';
  if (pct >= 50) return 'bg-yellow-100 text-yellow-700';
  return 'bg-red-100 text-red-700';
}

// ─── Page component ───────────────────────────────────────────────────────────

export default function ParentDashboardPage({ user, metrics: initialMetrics }) {
  const [metrics, setMetrics] = useState(initialMetrics);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');

  const { parent, children, summary } = metrics;

  const handleRefresh = async () => {
    setRefreshing(true);
    setRefreshError('');
    try {
      const { data } = await apiClient.get('/parent/metrics');
      setMetrics(data);
    } catch {
      setRefreshError('Could not refresh. Try again shortly.');
    } finally {
      setRefreshing(false);
    }
  };

  // ── No parent profile linked ──────────────────────────────────────────────
  if (!parent) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Parent Dashboard</h1>
        <div className="card text-center py-12">
          <FamilyIcon className="h-12 w-12 mx-auto text-gray-300 mb-3" />
          <p className="text-gray-500 text-sm">
            No parent profile is linked to your account yet.
            <br />
            Please contact your school administrator.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Parent Dashboard</h1>
          <p className="text-gray-500 text-sm mt-0.5">
            Welcome, <span className="font-medium text-gray-700">{parent.fullName}</span>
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

      {/* ── Summary stat cards ─────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-4 mb-6">
        <div className="card border bg-sky-50 text-sky-700 border-sky-100 flex items-start gap-3">
          <div className="p-1.5 rounded-lg bg-white/60 shrink-0">
            <FamilyIcon className="h-4 w-4" />
          </div>
          <div>
            <p className="text-2xl font-bold leading-tight">{summary.totalChildren}</p>
            <p className="text-xs font-medium uppercase tracking-wide mt-0.5">Children</p>
            <p className="text-xs opacity-70 mt-0.5">linked students</p>
          </div>
        </div>
        <div className="card border bg-emerald-50 text-emerald-700 border-emerald-100 flex items-start gap-3">
          <div className="p-1.5 rounded-lg bg-white/60 shrink-0">
            <CurrencyIcon className="h-4 w-4" />
          </div>
          <div>
            <p className="text-2xl font-bold leading-tight">{formatMoney(summary.totalFeeDue)}</p>
            <p className="text-xs font-medium uppercase tracking-wide mt-0.5">Total Fee Due</p>
            <p className="text-xs opacity-70 mt-0.5">across all children</p>
          </div>
        </div>
      </div>

      {/* ── Per-child cards ────────────────────────────────────────────────── */}
      {children.length === 0 ? (
        <div className="card text-center py-10">
          <p className="text-sm text-gray-400">No children linked to your account yet.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {children.map((child) => {
            const { student, feeDue, attendance, latestResult } = child;
            return (
              <div key={student._id} className="card flex flex-col gap-4">
                {/* ── Student header ────────────────────────────────────── */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-gray-900">{student.fullName}</h3>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {student.classId?.name ?? '—'} · {student.sectionId?.name ?? '—'}
                    </p>
                    {student.admissionNo && (
                      <p className="text-xs text-gray-400">Adm: {student.admissionNo}</p>
                    )}
                  </div>
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                      student.status === 'ACTIVE'
                        ? 'bg-green-100 text-green-700'
                        : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {student.status}
                  </span>
                </div>

                {/* ── Badges row ────────────────────────────────────────── */}
                <div className="flex flex-wrap gap-2">
                  {/* Fee due badge */}
                  <div
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                      feeDue.totalDue > 0 ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'
                    }`}
                  >
                    <CurrencyIcon className="h-3.5 w-3.5" />
                    {feeDue.totalDue > 0 ? (
                      <span>
                        Due: <strong>{formatMoney(feeDue.totalDue)}</strong>
                        <span className="opacity-70 ml-1">
                          ({feeDue.invoiceCount} invoice{feeDue.invoiceCount !== 1 ? 's' : ''})
                        </span>
                      </span>
                    ) : (
                      <span>No fees due</span>
                    )}
                  </div>

                  {/* Attendance badge */}
                  <div
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${attColour(attendance.presentPct)}`}
                  >
                    <AttendanceIcon className="h-3.5 w-3.5" />
                    {attendance.presentPct != null ? (
                      <span>
                        Attendance: <strong>{attendance.presentPct}%</strong>
                        <span className="opacity-70 ml-1">(30 days)</span>
                      </span>
                    ) : (
                      <span>No attendance data</span>
                    )}
                  </div>
                </div>

                {/* ── Attendance breakdown ──────────────────────────────── */}
                {attendance.total > 0 && (
                  <div className="flex h-2 rounded-full overflow-hidden bg-gray-100">
                    {attendance.PRESENT > 0 && (
                      <div
                        style={{
                          width: `${Math.round((attendance.PRESENT / attendance.total) * 100)}%`,
                        }}
                        className="bg-green-500"
                      />
                    )}
                    {attendance.LATE > 0 && (
                      <div
                        style={{
                          width: `${Math.round((attendance.LATE / attendance.total) * 100)}%`,
                        }}
                        className="bg-yellow-400"
                      />
                    )}
                    {attendance.LEAVE > 0 && (
                      <div
                        style={{
                          width: `${Math.round((attendance.LEAVE / attendance.total) * 100)}%`,
                        }}
                        className="bg-blue-400"
                      />
                    )}
                    {attendance.ABSENT > 0 && (
                      <div
                        style={{
                          width: `${Math.round((attendance.ABSENT / attendance.total) * 100)}%`,
                        }}
                        className="bg-red-400"
                      />
                    )}
                  </div>
                )}

                {/* ── Latest result ─────────────────────────────────────── */}
                <div className="border-t border-gray-50 pt-3">
                  <p className="text-xs text-gray-400 mb-1.5 font-medium uppercase tracking-wide">
                    Latest Result
                  </p>
                  {latestResult ? (
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-gray-800 truncate">
                          {latestResult.subjectName}
                        </p>
                        <p className="text-xs text-gray-400 truncate">
                          {latestResult.examName}
                          {latestResult.examType && ` · ${latestResult.examType}`}
                        </p>
                      </div>
                      <span className="shrink-0 text-lg font-bold text-gray-800">
                        {latestResult.obtainedMarks}
                      </span>
                    </div>
                  ) : (
                    <p className="text-sm text-gray-400">No results yet.</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── getServerSideProps ───────────────────────────────────────────────────────

export const getServerSideProps = withAuthPage({
  roles: ['PARENT'],
})(async ({ user }) => {
  const { getParentMetrics } = await import('@/services/dashboardService');
  const metrics = await getParentMetrics(user._id, user.schoolId);
  return { props: { metrics } };
});

// ─── Inline SVG icons ─────────────────────────────────────────────────────────

function FamilyIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M17 21v-2a4 4 0 00-8 0v2M12 11a4 4 0 100-8 4 4 0 000 8zm6 0a3 3 0 100-6 3 3 0 000 6zM6 11a3 3 0 100-6 3 3 0 000 6z"
      />
    </svg>
  );
}
function CurrencyIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 8c-2.21 0-4 1.343-4 3s1.79 3 4 3 4 1.343 4 3-1.79 3-4 3m0-18v3m0 15v3"
      />
    </svg>
  );
}
function AttendanceIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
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
