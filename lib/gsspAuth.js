/**
 * lib/gsspAuth.js
 *
 * Higher-order function that wraps getServerSideProps with server-side
 * authentication and role-based access control for Next.js Pages Router.
 *
 * WHY dynamic imports instead of top-level imports?
 * ─────────────────────────────────────────────────
 * Next.js includes the top-level import statements of every module that a
 * page file imports — even if those imports are only used inside
 * getServerSideProps. This means mongoose, jsonwebtoken, and bcryptjs would
 * end up in the browser bundle, where they fail (Node.js-only APIs).
 *
 * Using dynamic import() inside the async function body ensures these modules
 * are never part of the client-side webpack bundle — they are only resolved
 * at runtime on the server.
 *
 * Usage
 * ─────
 *   // Any authenticated user, no role restriction:
 *   export const getServerSideProps = withAuthPage()();
 *
 *   // Restricted to one or more roles + extra data:
 *   export const getServerSideProps = withAuthPage({ roles: ['TEACHER'] })(
 *     async ({ user }) => ({ props: { stats: await loadStats(user.schoolId) } })
 *   );
 *
 * The injected `user` prop shape:
 *   { _id, name, email, role, schoolId, lastLogin }
 *   (all plain strings / null — safe for JSON serialisation)
 *
 * Options
 * ───────
 *   roles               string[]  Roles allowed. Empty = any authenticated role.
 *   redirectTo          string    Login URL  (default: '/auth/login')
 *   unauthorizedRedirect string   Wrong-role redirect (default: '/dashboard')
 */

/**
 * @param {{ roles?: string[], redirectTo?: string, unauthorizedRedirect?: string }} [options]
 * @returns {(gsspInner?: Function | null) => import('next').GetServerSideProps}
 */
export function withAuthPage({
  roles = [],
  redirectTo = '/auth/login',
  unauthorizedRedirect = '/dashboard',
} = {}) {
  return function wrap(gsspInner = null) {
    return async function getServerSideProps(context) {
      const { req, res, resolvedUrl } = context;

      // ── Dynamic imports (server-only) ─────────────────────────────────────
      // These Node.js modules must never appear in the client bundle.
      // dynamic import() inside an async function is the correct pattern.
      const [
        { verifyRefreshToken, clearRefreshCookie, REFRESH_COOKIE_NAME },
        { connectDB },
        { default: User },
      ] = await Promise.all([import('@/lib/auth'), import('@/lib/db'), import('@/models/User')]);

      // Encode current path so login page can redirect back after sign-in
      const loginUrl = `${redirectTo}?from=${encodeURIComponent(resolvedUrl)}`;

      // ── 1. Read refresh token from httpOnly cookie ────────────────────────
      const refreshToken = req.cookies[REFRESH_COOKIE_NAME];
      if (!refreshToken) {
        return { redirect: { destination: loginUrl, permanent: false } };
      }

      // ── 2. Verify refresh token (signature + expiry) ──────────────────────
      let tokenPayload;
      try {
        tokenPayload = verifyRefreshToken(refreshToken);
      } catch {
        // Expired or tampered — clear the bad cookie before redirecting
        clearRefreshCookie(res);
        return { redirect: { destination: loginUrl, permanent: false } };
      }

      // ── 3. Fetch current user from DB ─────────────────────────────────────
      await connectDB();
      const dbUser = await User.findById(tokenPayload.sub).lean();

      if (!dbUser || !dbUser.isActive) {
        clearRefreshCookie(res);
        return { redirect: { destination: loginUrl, permanent: false } };
      }

      // ── 4. Role-based access control ──────────────────────────────────────
      if (roles.length > 0 && !roles.includes(dbUser.role)) {
        return {
          redirect: { destination: unauthorizedRedirect, permanent: false },
        };
      }

      // ── 5. Serialise user (ObjectIds and Dates are not JSON-serialisable) ─
      const user = {
        _id: dbUser._id.toString(),
        name: dbUser.name,
        email: dbUser.email,
        role: dbUser.role,
        schoolId: dbUser.schoolId?.toString() ?? null,
        lastLogin: dbUser.lastLogin ? dbUser.lastLogin.toISOString() : null,
      };

      // ── 6. Run optional inner GSSP and merge props ────────────────────────
      if (gsspInner) {
        let innerResult;
        try {
          innerResult = await gsspInner({ ...context, user });
        } catch (err) {
          console.error('[withAuthPage] inner GSSP threw:', err);
          throw err;
        }

        // Let redirects and notFound fall through unchanged
        if ('redirect' in innerResult || 'notFound' in innerResult) {
          return innerResult;
        }

        return {
          ...innerResult,
          props: { ...(innerResult.props ?? {}), user },
        };
      }

      return { props: { user } };
    };
  };
}
