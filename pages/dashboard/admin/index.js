/**
 * /dashboard/admin
 *
 * Admin dashboard — restricted to SUPER_ADMIN and SCHOOL_ADMIN.
 *
 * Auth strategy (Pages Router):
 *   getServerSideProps uses withAuthPage() which verifies the httpOnly refresh
 *   token cookie, looks up the user in DB, and role-checks. The inner function
 *   calls getAdminMetrics (shared with the API route) for zero duplication.
 *
 * Client-side refresh:
 *   The "Refresh" button calls GET /api/admin/metrics via apiClient.
 */
import { useState } from 'react';
import Link from 'next/link';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';
import { formatDate } from '@/utils';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const formatMoney = (n) =>
  Number(n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ─── Role badge colours ───────────────────────────────────────────────────────

const ROLE_COLOURS = {
  SUPER_ADMIN: 'bg-purple-100 text-purple-700',
  SCHOOL_ADMIN: 'bg-blue-100   text-blue-700',
  ACCOUNTANT: 'bg-yellow-100 text-yellow-700',
  TEACHER: 'bg-green-100  text-green-700',
  RECEPTION: 'bg-cyan-100   text-cyan-700',
  PARENT: 'bg-orange-100 text-orange-700',
  STUDENT: 'bg-gray-100   text-gray-600',
};

// ─── Page component ───────────────────────────────────────────────────────────

export default function AdminDashboardPage({ user, metrics: initialMetrics }) {
  const [metrics, setMetrics] = useState(initialMetrics);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');

  const isSuperAdmin = user.role === 'SUPER_ADMIN';
  const att = metrics.attendance?.today ?? {};
  const fees = metrics.fees ?? {};

  const handleRefresh = async () => {
    setRefreshing(true);
    setRefreshError('');
    try {
      const { data } = await apiClient.get('/admin/metrics');
      setMetrics(data);
    } catch {
      setRefreshError('Could not refresh metrics. Try again shortly.');
    } finally {
      setRefreshing(false);
    }
  };

  // ── Top stat cards ────────────────────────────────────────────────────────
  const topStats = [
    {
      label: 'Students',
      value: metrics.totalStudents ?? 0,
      sub: 'active enrolments',
      colour: 'bg-sky-50 text-sky-700 border-sky-100',
      icon: AcademicCapIcon,
    },
    {
      label: 'Teachers',
      value: metrics.totalTeachers ?? 0,
      sub: 'active staff',
      colour: 'bg-violet-50 text-violet-700 border-violet-100',
      icon: TeacherIcon,
    },
    {
      label: 'Present Today',
      value: att.presentPct != null ? `${att.presentPct}%` : '—',
      sub: `${att.PRESENT ?? 0} present of ${att.total ?? 0}`,
      colour: 'bg-green-50 text-green-700 border-green-100',
      icon: CheckIcon,
    },
    {
      label: 'Fee Collected Today',
      value: formatMoney(fees.collectedToday),
      sub: `${formatMoney(fees.collectedThisMonth)} this month`,
      colour: 'bg-emerald-50 text-emerald-700 border-emerald-100',
      icon: CurrencyIcon,
    },
    ...(isSuperAdmin
      ? [
          {
            label: 'Total Schools',
            value: metrics.totalSchools ?? 0,
            sub: 'on platform',
            colour: 'bg-purple-50 text-purple-700 border-purple-100',
            icon: BuildingIcon,
          },
        ]
      : []),
    {
      label: 'Total Users',
      value: metrics.totalUsers ?? 0,
      sub: `${metrics.activeUsers ?? 0} active`,
      colour: 'bg-blue-50 text-blue-700 border-blue-100',
      icon: UsersIcon,
    },
  ];

  return (
    <div>
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Admin Dashboard</h1>
          <p className="text-gray-500 text-sm mt-0.5">
            Welcome back, <span className="font-medium text-gray-700">{user.name}</span>
            {user.lastLogin && (
              <>
                {' '}
                · Last login{' '}
                {formatDate(user.lastLogin, { dateStyle: 'medium', timeStyle: 'short' })}
              </>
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

      {/* ── Top stat cards ─────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 mb-6">
        {topStats.map((s) => (
          <div key={s.label} className={`card border ${s.colour} flex items-start gap-3`}>
            <div className="p-1.5 rounded-lg bg-white/60 shrink-0">
              <s.icon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xl font-bold leading-tight truncate">{s.value}</p>
              <p className="text-xs font-medium uppercase tracking-wide leading-tight mt-0.5">
                {s.label}
              </p>
              <p className="text-xs opacity-70 mt-0.5 leading-tight truncate">{s.sub}</p>
            </div>
          </div>
        ))}
      </div>

      {/* ── Attendance today + Fee summary ─────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        {/* Attendance today */}
        <div className="card">
          <h2 className="font-semibold text-gray-800 mb-3">Today's Attendance</h2>
          {(att.total ?? 0) > 0 ? (
            <>
              <div className="flex h-3 rounded-full overflow-hidden mb-3 bg-gray-100">
                {att.PRESENT > 0 && (
                  <div
                    style={{ width: `${Math.round((att.PRESENT / att.total) * 100)}%` }}
                    className="bg-green-500"
                  />
                )}
                {att.LATE > 0 && (
                  <div
                    style={{ width: `${Math.round((att.LATE / att.total) * 100)}%` }}
                    className="bg-yellow-400"
                  />
                )}
                {att.LEAVE > 0 && (
                  <div
                    style={{ width: `${Math.round((att.LEAVE / att.total) * 100)}%` }}
                    className="bg-blue-400"
                  />
                )}
                {att.ABSENT > 0 && (
                  <div
                    style={{ width: `${Math.round((att.ABSENT / att.total) * 100)}%` }}
                    className="bg-red-400"
                  />
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: 'Present', count: att.PRESENT ?? 0, cls: 'bg-green-50  text-green-700' },
                  { label: 'Absent', count: att.ABSENT ?? 0, cls: 'bg-red-50    text-red-700' },
                  { label: 'Late', count: att.LATE ?? 0, cls: 'bg-yellow-50 text-yellow-700' },
                  { label: 'Leave', count: att.LEAVE ?? 0, cls: 'bg-blue-50   text-blue-700' },
                ].map((row) => (
                  <div
                    key={row.label}
                    className={`flex items-center justify-between rounded-lg px-3 py-2 ${row.cls}`}
                  >
                    <span className="text-xs font-medium">{row.label}</span>
                    <span className="font-bold text-sm">{row.count}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-gray-400">No attendance recorded today.</p>
          )}
        </div>

        {/* Fee summary */}
        <div className="card">
          <h2 className="font-semibold text-gray-800 mb-3">Fee Summary</h2>
          <dl className="space-y-3">
            {[
              {
                label: 'Collected Today',
                value: formatMoney(fees.collectedToday),
                cls: 'text-emerald-700',
              },
              {
                label: 'Collected This Month',
                value: formatMoney(fees.collectedThisMonth),
                cls: 'text-emerald-600',
              },
              {
                label: 'Overdue Invoices',
                value: fees.dueInvoicesCount ?? 0,
                cls: 'text-red-600',
              },
              {
                label: 'Total Amount Due',
                value: formatMoney(fees.totalDueAmount),
                cls: 'text-red-700 font-bold',
              },
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between border-b border-gray-50 pb-2 last:border-0 last:pb-0"
              >
                <dt className="text-sm text-gray-500">{row.label}</dt>
                <dd className={`text-sm font-semibold ${row.cls}`}>{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {/* ── Users by role + Recent registrations ───────────────────────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="card xl:col-span-1">
          <h2 className="font-semibold text-gray-800 mb-4">Users by Role</h2>
          <ul className="space-y-2">
            {Object.entries(metrics.usersByRole ?? {})
              .sort(([, a], [, b]) => b - a)
              .map(([role, count]) => (
                <li key={role} className="flex items-center justify-between">
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                      ROLE_COLOURS[role] ?? 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {role.replace(/_/g, ' ')}
                  </span>
                  <span className="text-sm font-bold text-gray-700">{count}</span>
                </li>
              ))}
            {Object.keys(metrics.usersByRole ?? {}).length === 0 && (
              <p className="text-sm text-gray-400">No users yet.</p>
            )}
          </ul>
        </div>

        <div className="card xl:col-span-2">
          <h2 className="font-semibold text-gray-800 mb-4">Recent Registrations</h2>
          {metrics.recentUsers?.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100">
                    <th className="text-left pb-2 font-medium text-gray-500">Name</th>
                    <th className="text-left pb-2 font-medium text-gray-500">Email</th>
                    <th className="text-left pb-2 font-medium text-gray-500">Role</th>
                    <th className="text-left pb-2 font-medium text-gray-500">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {metrics.recentUsers.map((u) => (
                    <tr key={u._id} className="hover:bg-gray-50 transition-colors">
                      <td className="py-2 font-medium text-gray-800">{u.name}</td>
                      <td className="py-2 text-gray-500">{u.email}</td>
                      <td className="py-2">
                        <span
                          className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                            ROLE_COLOURS[u.role] ?? 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {u.role.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-2 text-gray-400 text-xs">{formatDate(u.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-gray-400">No users registered yet.</p>
          )}
        </div>
      </div>

      {/* ── Quick-access module cards ──────────────────────────────────────── */}
      <h2 className="font-semibold text-gray-800 mt-8 mb-4">Manage</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[
          {
            title: 'User Management',
            desc: 'Add / edit students, teachers, parents',
            href: '#',
            icon: UsersIcon,
          },
          {
            title: 'Class Setup',
            desc: 'Create classes, assign teachers',
            href: '#',
            icon: AcademicCapIcon,
          },
          {
            title: 'Fee Management',
            desc: 'Invoices, payments, reports',
            href: '#',
            icon: CurrencyIcon,
          },
          {
            title: 'Timetable',
            desc: 'Build and publish timetables',
            href: '#',
            icon: CalendarIcon,
          },
          { title: 'Reports', desc: 'Academic & financial reports', href: '#', icon: ChartIcon },
          { title: 'Settings', desc: 'School info, terms, branding', href: '#', icon: CogIcon },
        ].map((item) => (
          <Link
            key={item.title}
            href={item.href}
            className="card flex items-start gap-4 hover:shadow-md transition-shadow"
          >
            <div className="p-2 rounded-lg bg-primary-50 text-primary-600 shrink-0">
              <item.icon className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-semibold text-gray-800 text-sm">{item.title}</h3>
              <p className="text-xs text-gray-500 mt-0.5">{item.desc}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

// ─── getServerSideProps ───────────────────────────────────────────────────────

export const getServerSideProps = withAuthPage({
  roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'],
})(async ({ user }) => {
  // Dynamic import keeps dashboardService (and its mongoose deps) out of the
  // client bundle — same reason gsspAuth uses dynamic imports.
  const { getAdminMetrics } = await import('@/services/dashboardService');
  const metrics = await getAdminMetrics(user.schoolId, user.role);
  return { props: { metrics } };
});

// ─── Inline SVG icons ─────────────────────────────────────────────────────────

function UsersIcon(p) {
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
function CheckIcon(p) {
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
function BuildingIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M2.25 21h19.5m-18-18v18m10.5-18v18m6-13.5V21M6.75 6.75h.75m-.75 3h.75m-.75 3h.75m3-6h.75m-.75 3h.75m-.75 3h.75M6.75 21v-3.375c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21M3 3h12m-.75 4.5H21m-3.75 3.75h.008v.008h-.008v-.008zm0 3h.008v.008h-.008v-.008zm0 3h.008v.008h-.008v-.008z"
      />
    </svg>
  );
}
function AcademicCapIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 14l9-5-9-5-9 5 9 5zm0 0v6m-4-3.5l4 2 4-2"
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
function ChartIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 19V9m6 10V5M3 19h18" />
    </svg>
  );
}
function CogIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M10.343 3.94c.09-.542.56-.94 1.11-.94h1.093c.55 0 1.02.398 1.11.94l.149.894c.07.424.384.764.78.93.398.164.855.142 1.205-.108l.737-.527a1.125 1.125 0 011.45.12l.773.774c.39.39.44 1.002.12 1.45l-.527.737c-.25.35-.272.806-.107 1.204.165.397.505.71.93.78l.893.15c.543.09.94.56.94 1.109v1.094c0 .55-.397 1.02-.94 1.11l-.893.149c-.425.07-.765.383-.93.78-.165.398-.143.854.107 1.204l.527.738c.32.447.269 1.06-.12 1.45l-.774.773a1.125 1.125 0 01-1.449.12l-.738-.527c-.35-.25-.806-.272-1.203-.107-.397.165-.71.505-.781.929l-.149.894c-.09.542-.56.94-1.11.94h-1.094c-.55 0-1.019-.398-1.11-.94l-.148-.894c-.071-.424-.384-.764-.781-.93-.398-.164-.854-.142-1.204.108l-.738.527c-.447.32-1.06.269-1.45-.12l-.773-.774a1.125 1.125 0 01-.12-1.45l.527-.737c.25-.35.273-.806.108-1.204-.165-.397-.505-.71-.93-.78l-.894-.15c-.542-.09-.94-.56-.94-1.109v-1.094c0-.55.398-1.02.94-1.11l.894-.149c.424-.07.765-.383.93-.78.165-.398.143-.854-.108-1.204l-.526-.738a1.125 1.125 0 01.12-1.45l.773-.773a1.125 1.125 0 011.45-.12l.737.527c.35.25.807.272 1.204.107.397-.165.71-.505.78-.929l.15-.894z"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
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
