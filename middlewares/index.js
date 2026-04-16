/**
 * middlewares/index.js
 *
 * Barrel export — import everything from one place:
 *
 *   import { requireAuth, requireRole, requireTenant, withAuth } from '@/middlewares';
 *
 * Composition reference
 * ─────────────────────
 *
 *  withErrorHandler  ← wraps all errors; always on the outside
 *    requireTenant   ← verifies JWT + injects req.schoolId
 *      requireRole   ← checks req.user.role against allowed roles
 *        handler     ← your route logic; has req.user and req.schoolId
 *
 * Example — SCHOOL_ADMIN-only tenant-scoped route:
 *   export default withErrorHandler(
 *     requireTenant(requireRole('SCHOOL_ADMIN')(handler))
 *   );
 *
 * Example — multi-role tenant-scoped route:
 *   export default withErrorHandler(
 *     requireTenant(requireRole('SCHOOL_ADMIN', 'TEACHER')(handler))
 *   );
 *
 * Example — auth only, no role check:
 *   export default withErrorHandler(requireAuth(handler));
 *
 * rbac.js utilities (assertRole, assertAnyRole, hasMinimumRole, assertMinimumRole)
 * are service-layer helpers — not exported here because they are not
 * middleware HOFs.  Import them directly from '@/middlewares/rbac'.
 */
export { requireAuth } from './requireAuth';
export { requireRole } from './requireRole';
export { requireTenant } from './requireTenant';
export { withAuth } from './auth';
