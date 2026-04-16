/**
 * /dashboard
 *
 * Authenticated catch-all: redirect to the role-specific dashboard.
 * Unauthenticated users are redirected to /auth/login by withAuthPage.
 */
import { withAuthPage } from '@/lib/gsspAuth';

function dashboardFor(role) {
  if (role === 'SUPER_ADMIN' || role === 'SCHOOL_ADMIN') return '/dashboard/admin';
  if (role === 'TEACHER') return '/dashboard/teacher';
  if (role === 'PARENT') return '/dashboard/parent';
  return '/dashboard/admin';
}

export const getServerSideProps = withAuthPage()(async ({ user }) => ({
  redirect: { destination: dashboardFor(user.role), permanent: false },
}));

export default function DashboardRedirect() {
  return null;
}
