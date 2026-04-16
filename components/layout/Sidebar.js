import Link from 'next/link';
import { useRouter } from 'next/router';

// ─── Nav definitions ──────────────────────────────────────────────────────────
// `roles` = which roles can see this item. Empty = all authenticated roles.

const ALL_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'PARENT'];
const ADMIN_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN'];
const ADMIN_TEACHER = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'];

const NAV_GROUPS = [
  {
    label: 'Main',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: HomeIcon, roles: ALL_ROLES },
      { href: '/schools', label: 'Schools', icon: SchoolIcon, roles: ['SUPER_ADMIN'] },
    ],
  },
  {
    label: 'Academic',
    items: [
      { href: '/students', label: 'Students', icon: UsersIcon, roles: ADMIN_ROLES },
      { href: '/teachers', label: 'Teachers', icon: AcademicCapIcon, roles: ADMIN_ROLES },
      {
        href: '/parents',
        label: 'Parents',
        icon: UserGroupIcon,
        roles: [...ADMIN_ROLES, 'RECEPTION'],
      },
      { href: '/classes', label: 'Classes', icon: BookOpenIcon, roles: ADMIN_ROLES },
      { href: '/attendance', label: 'Attendance', icon: ClipboardIcon, roles: ADMIN_TEACHER },
      { href: '/grades', label: 'Grades', icon: ChartBarIcon, roles: ADMIN_TEACHER },
      { href: '/timetable', label: 'Timetable', icon: CalendarIcon, roles: ALL_ROLES },
      { href: '/report-cards', label: 'Report Cards', icon: DocumentIcon, roles: ADMIN_TEACHER },
    ],
  },
  {
    label: 'Finance',
    items: [
      {
        href: '/fees',
        label: 'Fees',
        icon: CurrencyIcon,
        roles: [...ADMIN_ROLES, 'PARENT', 'ACCOUNTANT'],
      },
      {
        href: '/fee-plans',
        label: 'Fee Plans',
        icon: ClipboardIcon,
        roles: [...ADMIN_ROLES, 'ACCOUNTANT'],
      },
    ],
  },
  {
    label: 'Communication',
    items: [{ href: '/notices', label: 'Notices', icon: BellIcon, roles: ALL_ROLES }],
  },
  {
    label: 'System',
    items: [
      { href: '/academic-years', label: 'Academic Years', icon: CalendarIcon, roles: ADMIN_ROLES },
      { href: '/terms', label: 'Terms', icon: CalendarIcon, roles: ADMIN_ROLES },
      { href: '/exams', label: 'Exams', icon: DocumentIcon, roles: ADMIN_ROLES },
      { href: '/timetable/manage', label: 'Build Timetable', icon: TableIcon, roles: ADMIN_ROLES },
      { href: '/settings', label: 'Settings', icon: CogIcon, roles: ADMIN_ROLES },
    ],
  },
];

// ─── Role display labels ──────────────────────────────────────────────────────

const ROLE_LABELS = {
  SUPER_ADMIN: 'Super Admin',
  SCHOOL_ADMIN: 'School Admin',
  TEACHER: 'Teacher',
  PARENT: 'Parent',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function Sidebar({ open, onClose, user }) {
  const { pathname } = useRouter();
  const role = user?.role ?? '';

  // Only show items the current role is allowed to see
  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.roles || item.roles.includes(role)),
  })).filter((group) => group.items.length > 0);

  // Display name: prefer user.name, fall back to email prefix
  const displayName = user?.name || user?.email?.split('@')[0] || 'User';
  const initials = displayName
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      {/* Mobile overlay */}
      {open && (
        <div
          className="fixed inset-0 z-20 bg-black/40 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Sidebar panel */}
      <aside
        className={`
          fixed inset-y-0 left-0 z-30 flex w-64 flex-col bg-primary-900 text-white
          transform transition-transform duration-200 ease-in-out
          lg:static lg:translate-x-0
          ${open ? 'translate-x-0' : '-translate-x-full'}
        `}
      >
        {/* Logo */}
        <div className="flex h-16 items-center gap-3 px-5 border-b border-primary-700 shrink-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/20 font-bold text-lg">
            S
          </div>
          <span className="font-semibold text-sm leading-tight">
            School
            <br />
            <span className="text-primary-300 font-normal">Management</span>
          </span>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-6">
          {visibleGroups.map((group) => (
            <div key={group.label}>
              <p className="px-2 mb-1 text-xs font-semibold uppercase tracking-wider text-primary-400">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(item.href + '/');
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onClose}
                        className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors
                          ${
                            active
                              ? 'bg-white/15 text-white'
                              : 'text-primary-200 hover:bg-white/10 hover:text-white'
                          }`}
                      >
                        <item.icon className="h-4 w-4 shrink-0" />
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Bottom user info */}
        <div className="border-t border-primary-700 p-4">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-full bg-primary-600 flex items-center justify-center text-sm font-semibold shrink-0">
              {initials}
            </div>
            <div className="text-sm min-w-0">
              <p className="font-medium text-white truncate">{displayName}</p>
              <p className="text-primary-400 text-xs">{ROLE_LABELS[role] ?? role}</p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

/* ── Inline SVG icon helpers ─────────────────────────────────── */
function HomeIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 9.75L12 3l9 6.75V21H3V9.75z" />
    </svg>
  );
}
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
function BookOpenIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 6.5c1.5-1 3.5-1.5 6-1.5v13c-2.5 0-4.5.5-6 1.5-1.5-1-3.5-1.5-6-1.5V5c2.5 0 4.5.5 6 1.5z"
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
        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
      />
    </svg>
  );
}
function ChartBarIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 19V9m6 10V5M3 19h18" />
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
function UserGroupIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z"
      />
    </svg>
  );
}
function BellIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0"
      />
    </svg>
  );
}
function DocumentIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
      />
    </svg>
  );
}
function SchoolIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 21v-8.25M15.75 21v-8.25M8.25 21v-8.25M3 9l9-6 9 6m-1.5 12V10.332A48.36 48.36 0 0012 9.75c-2.551 0-5.056.2-7.5.582V21M3 21h18M12 6.75h.008v.008H12V6.75z"
      />
    </svg>
  );
}
function TableIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3 10h18M3 6h18M3 14h18M3 18h18M9 6v12M15 6v12"
      />
    </svg>
  );
}
