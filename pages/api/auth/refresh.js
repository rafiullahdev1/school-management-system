/**
 * POST /api/auth/refresh
 *
 * Issues a new access token using the refresh-token httpOnly cookie.
 * Called automatically by the Axios interceptor in lib/apiClient.js when
 * any request receives a 401 + { code: 'TOKEN_EXPIRED' } response.
 *
 * No body required — refresh token is read from the cookie.
 *
 * Response 200: { accessToken }
 * Response 401: missing / invalid / expired refresh token → clears cookie
 * Response 429: rate limit exceeded
 */
import { connectDB } from '@/lib/db';
import User from '@/models/User';
import {
  verifyRefreshToken,
  signAccessToken,
  clearRefreshCookie,
  REFRESH_COOKIE_NAME,
} from '@/lib/auth';
import { withErrorHandler } from '@/lib/helpers';
import { refreshRateLimiter } from '@/lib/rateLimit';

export default withErrorHandler(async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  // ── 0. Rate limiting ───────────────────────────────────────────────────────
  const blocked = refreshRateLimiter(req, res);
  if (blocked) return;

  // ── 1. Read refresh token from httpOnly cookie ─────────────────────────────
  const token = req.cookies[REFRESH_COOKIE_NAME];
  if (!token) {
    return res.status(401).json({
      message: 'No refresh token found',
      code: 'NO_REFRESH_TOKEN',
    });
  }

  // ── 2. Verify signature and expiry ────────────────────────────────────────
  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch (err) {
    // Clear the bad cookie so the browser doesn't keep sending it
    clearRefreshCookie(res);
    return res.status(401).json({
      message:
        err.name === 'TokenExpiredError'
          ? 'Refresh token has expired — please log in again'
          : 'Invalid refresh token',
      code: 'REFRESH_TOKEN_INVALID',
    });
  }

  // ── 3. Confirm user still exists and is active ────────────────────────────
  await connectDB();
  const user = await User.findById(payload.sub).lean();

  if (!user || !user.isActive) {
    clearRefreshCookie(res);
    return res.status(401).json({
      message: 'User not found or account deactivated',
      code: 'REFRESH_TOKEN_INVALID',
    });
  }

  // ── 4. Issue a fresh access token ─────────────────────────────────────────
  const accessToken = signAccessToken({
    sub: user._id.toString(),
    role: user.role,
    schoolId: user.schoolId?.toString() ?? null,
  });

  return res.status(200).json({ accessToken });
});
