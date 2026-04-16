/**
 * middlewares/requireAuth.js
 *
 * Verifies the JWT access token on API requests and attaches the decoded
 * payload to `req.user`. Does NOT check roles — compose with requireRole
 * for that.
 *
 * Usage
 * ─────
 *   // Any authenticated user:
 *   export default requireAuth(handler)
 *
 *   // Authenticated + role-restricted (compose with requireRole):
 *   export default requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler))
 *
 *   // With error handler on the outside:
 *   export default withErrorHandler(requireAuth(requireRole('TEACHER')(handler)))
 *
 * req.user shape (decoded token payload):
 *   { sub: string, role: string, schoolId: string|null, iat: number, exp: number }
 *
 * Error codes (used by the Axios interceptor in lib/apiClient.js):
 *   TOKEN_MISSING  — no Authorization header / not Bearer
 *   TOKEN_EXPIRED  — valid signature but exp < now  → client should refresh
 *   TOKEN_INVALID  — bad signature / malformed
 */
import { verifyAccessToken } from '@/lib/auth';

/**
 * @param {(req: import('next').NextApiRequest & { user: object }, res: import('next').NextApiResponse) => void} handler
 * @returns {import('next').NextApiHandler}
 */
export function requireAuth(handler) {
  return async (req, res) => {
    // ── 1. Extract token ────────────────────────────────────────────────────
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({
        message: 'Unauthorized — missing or malformed Authorization header',
        code: 'TOKEN_MISSING',
      });
    }

    const token = authHeader.slice(7); // strip "Bearer "

    // ── 2. Verify ───────────────────────────────────────────────────────────
    try {
      req.user = verifyAccessToken(token);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(401).json({
          message: 'Access token has expired',
          code: 'TOKEN_EXPIRED', // Axios interceptor retries with refreshed token
        });
      }
      return res.status(401).json({
        message: 'Invalid access token',
        code: 'TOKEN_INVALID',
      });
    }

    // ── 3. Pass through ─────────────────────────────────────────────────────
    return handler(req, res);
  };
}
