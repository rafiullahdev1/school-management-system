import { useRouter } from 'next/router';
import apiClient from '@/lib/apiClient';

const PAGE_TITLES = {
  '/dashboard': 'Dashboard',
  '/dashboard/admin': 'Admin Dashboard',
  '/dashboard/teacher': 'Teacher Dashboard',
  '/dashboard/parent': 'Parent Dashboard',
  '/students': 'Students',
  '/teachers': 'Teachers',
  '/classes': 'Classes',
  '/attendance': 'Attendance',
  '/grades': 'Grades',
  '/timetable': 'Timetable',
  '/fees': 'Fee Management',
  '/settings': 'Settings',
};

export default function Topbar({ onMenuClick, user }) {
  const router = useRouter();
  const title = PAGE_TITLES[router.pathname] ?? 'School Management';

  const displayName = user?.name || user?.email?.split('@')[0] || 'User';
  const initials = displayName
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleLogout = async () => {
    try {
      await apiClient.post('/auth/logout');
    } catch {
      // ignore — proceed with redirect regardless
    }
    router.replace('/auth/login');
  };

  return (
    <header className="flex h-16 items-center justify-between gap-4 border-b border-gray-200 bg-white px-4 sm:px-6 shrink-0">
      {/* Left: hamburger + title */}
      <div className="flex items-center gap-3">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-1.5 rounded-lg text-gray-500 hover:bg-gray-100"
          aria-label="Toggle sidebar"
        >
          <HamburgerIcon className="h-5 w-5" />
        </button>
        <h2 className="text-lg font-semibold text-gray-800">{title}</h2>
      </div>

      {/* Right: search + notifications + avatar + logout */}
      <div className="flex items-center gap-2">
        {/* Search */}
        <div className="hidden sm:flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-sm text-gray-400 w-48">
          <SearchIcon className="h-4 w-4 shrink-0" />
          <span>Search…</span>
        </div>

        {/* Notifications */}
        <button className="relative p-2 rounded-lg text-gray-500 hover:bg-gray-100">
          <BellIcon className="h-5 w-5" />
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-red-500" />
        </button>

        {/* Avatar + name */}
        <div className="flex items-center gap-2 rounded-lg px-2 py-1.5">
          <div className="h-7 w-7 rounded-full bg-primary-600 text-white flex items-center justify-center text-xs font-semibold">
            {initials}
          </div>
          <span className="hidden sm:block text-sm font-medium text-gray-700">{displayName}</span>
        </div>

        {/* Logout */}
        <button
          onClick={handleLogout}
          title="Sign out"
          className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-red-600 transition-colors"
        >
          <LogoutIcon className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}

/* ── Icons ────────────────────────────────────────────────────── */
function HamburgerIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}
function SearchIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M21 21l-4.35-4.35M17 11A6 6 0 115 11a6 6 0 0112 0z"
      />
    </svg>
  );
}
function BellIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 10-12 0v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
      />
    </svg>
  );
}
function LogoutIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
      />
    </svg>
  );
}
