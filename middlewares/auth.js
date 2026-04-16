/**
 * middlewares/auth.js
 *
 * Higher-order function that wraps a Next.js API handler with JWT access-token
 * verification and optional role-based access control.
 *
 * Usage:
 *   export default withAuth(handler)                       // any authenticated user
 *   export default withAuth(handler, ['SUPER_ADMIN'])      // role-restricted
 *   export default withAuth(handler, ['SCHOOL_ADMIN', 'TEACHER'])
 *
 * The decoded token payload is attached to `req.user`:
 *   { sub, role, schoolId, iat, exp }
 *
 * Error codes returned to the client:
 *   TOKEN_MISSING  — no Authorization header
 *   TOKEN_EXPIRED  — valid signature but past expiry (client should refresh)
 *   TOKEN_INVALID  — malformed or wrong signature
 *   FORBIDDEN      — valid token but insufficient role
 */
import { verifyAccessToken } from '@/lib/auth';

/**
 * @param {Function} handler         async (req, res) => void
 * @param {string[]} [allowedRoles]  if non-empty, only these roles may proceed
 */
export function withAuth(handler, allowedRoles = []) {
  return async (req, res) => {
    // ── 1. Extract token from Authorization header ──────────────────────────
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({
        message: 'Unauthorized — missing or malformed Authorization header',
        code: 'TOKEN_MISSING',
      });
    }

    const token = authHeader.slice(7); // strip "Bearer "

    // ── 2. Verify signature + expiry ────────────────────────────────────────
    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(401).json({
          message: 'Access token has expired',
          code: 'TOKEN_EXPIRED', // client interceptor listens for this code
        });
      }
      return res.status(401).json({
        message: 'Invalid access token',
        code: 'TOKEN_INVALID',
      });
    }

    // ── 3. Role-based access control ────────────────────────────────────────
    if (allowedRoles.length > 0 && !allowedRoles.includes(payload.role)) {
      return res.status(403).json({
        message: `Forbidden — required role(s): ${allowedRoles.join(', ')}`,
        code: 'FORBIDDEN',
      });
    }

    // ── 4. Attach decoded user to request and proceed ───────────────────────
    req.user = payload; // { sub, role, schoolId, iat, exp }
    return handler(req, res);
  };
}
