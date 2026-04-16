/**
 * / (root)
 *
 * Server-side auth check:
 *   - Not authenticated → redirect to /auth/login
 *   - Authenticated     → redirect to the role-specific dashboard
 */
import { withAuthPage } from '@/lib/gsspAuth';

// Role → dashboard path mapping
function dashboardFor(role) {
  if (role === 'SUPER_ADMIN' || role === 'SCHOOL_ADMIN') return '/dashboard/admin';
  if (role === 'TEACHER') return '/dashboard/teacher';
  if (role === 'PARENT') return '/dashboard/parent';
  return '/dashboard/admin';
}

export const getServerSideProps = withAuthPage()(async ({ user }) => ({
  redirect: { destination: dashboardFor(user.role), permanent: false },
}));

// Never actually rendered — GSSP always redirects
export default function Home() {
  return null;
}
