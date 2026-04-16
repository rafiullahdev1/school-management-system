/**
 * middlewares/requireTenant.js
 *
 * Higher-order function that combines JWT verification with automatic
 * school-tenant injection.  Every handler wrapped with requireTenant gets:
 *
 *   req.user     — decoded JWT payload  (set by requireAuth)
 *   req.schoolId — the scoped school ID (set by this middleware)
 *
 * Scoping rules
 * ─────────────
 *  Non-SUPER_ADMIN roles (SCHOOL_ADMIN, TEACHER, RECEPTION, PARENT, …)
 *    → req.schoolId = req.user.schoolId
 *    → 403 if the user has no schoolId in their token (should never happen
 *      in practice; guards against misconfigured accounts)
 *
 *  SUPER_ADMIN
 *    → req.schoolId = req.query.schoolId ?? req.body?.schoolId ?? null
 *    → null means "cross-school access" — the handler must decide what that
 *      means for the operation (e.g. return all schools, or require a body
 *      field before writing)
 *
 * Usage
 * ─────
 *   // Any tenant-scoped role:
 *   export default withErrorHandler(requireTenant(handler))
 *
 *   // Tenant-scoped + role-restricted:
 *   export default withErrorHandler(requireTenant(requireRole('SCHOOL_ADMIN')(handler)))
 *
 *   // Full chain with audit logging:
 *   export default withErrorHandler(requireTenant(requireRole('SCHOOL_ADMIN')(withAudit('ACTION')(handler))))
 *
 * Why not just use requireAuth + getSchoolFilterAny?
 * ──────────────────────────────────────────────────
 *  requireAuth + getSchoolFilterAny() works but requires the handler to
 *  call getSchoolFilterAny manually on every request.  requireTenant is a
 *  single declaration that guarantees req.schoolId is always present and
 *  correct, making handlers shorter and harder to mis-implement.
 */
import { requireAuth } from './requireAuth';

/**
 * Wraps a handler: verifies the JWT (via requireAuth), then resolves and
 * injects req.schoolId before calling the inner handler.
 *
 * @param {Function} handler  async (req, res) => void
 * @returns {import('next').NextApiHandler}
 */
export function requireTenant(handler) {
  return requireAuth(async (req, res) => {
    // ── Resolve schoolId from the verified user payload ──────────────────────
    if (req.user.role === 'SUPER_ADMIN') {
      // SUPER_ADMINs operate cross-school by default.
      // They may optionally scope themselves to a single school by passing
      // ?schoolId= (reads) or schoolId in the request body (writes).
      req.schoolId = req.query.schoolId ?? req.body?.schoolId ?? null;
    } else {
      // Every other role must belong to exactly one school.
      if (!req.user.schoolId) {
        return res.status(403).json({
          message: 'Your account is not assigned to a school',
          code: 'NO_SCHOOL_ASSIGNED',
        });
      }
      req.schoolId = req.user.schoolId;
    }

    // ── Pass to the inner handler ────────────────────────────────────────────
    return handler(req, res);
  });
}
