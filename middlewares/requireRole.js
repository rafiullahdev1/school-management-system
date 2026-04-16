/**
 * middlewares/requireRole.js
 *
 * Composable role-check HOF for API routes.
 * Must be placed INSIDE requireAuth (i.e. requireAuth wraps it on the outside)
 * because it reads `req.user` which requireAuth sets.
 *
 * Accepts one or more allowed role strings as arguments.
 * Returns a function that takes a handler and returns a new handler.
 *
 * Usage
 * ─────
 *   import { requireAuth } from '@/middlewares/requireAuth';
 *   import { requireRole } from '@/middlewares/requireRole';
 *
 *   // Single role:
 *   export default requireAuth(requireRole('SUPER_ADMIN')(handler))
 *
 *   // Multiple roles (any one suffices):
 *   export default requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler))
 *
 *   // Full chain with error handler:
 *   export default withErrorHandler(
 *     requireAuth(requireRole('TEACHER', 'SCHOOL_ADMIN')(handler))
 *   )
 *
 * Why separate from requireAuth?
 * ───────────────────────────────
 * Some routes need auth but are open to all roles (e.g. /api/profile).
 * Others need a specific role subset. Keeping the two concerns separate
 * lets you compose exactly what each route needs without repetition.
 */

/**
 * @param {...string} roles  One or more allowed role names (from models/User.ROLES)
 * @returns {(handler: Function) => import('next').NextApiHandler}
 */
export function requireRole(...roles) {
  if (roles.length === 0) {
    throw new Error('requireRole: at least one role must be provided');
  }

  return function withRole(handler) {
    return async (req, res) => {
      // Guard: developer forgot to apply requireAuth first
      if (!req.user) {
        console.error(
          '[requireRole] req.user is not set. Did you forget to wrap with requireAuth?'
        );
        return res.status(500).json({
          message: 'Server configuration error',
          code: 'MIDDLEWARE_ORDER',
        });
      }

      if (!roles.includes(req.user.role)) {
        return res.status(403).json({
          message: `Forbidden — required role(s): ${roles.join(', ')}`,
          code: 'FORBIDDEN',
        });
      }

      return handler(req, res);
    };
  };
}
