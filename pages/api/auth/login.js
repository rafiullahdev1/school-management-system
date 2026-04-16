/**
 * POST /api/auth/login
 *
 * Authenticates a user with email + password.
 *
 * On success:
 *   • Sets an httpOnly refresh-token cookie (7 days)
 *   • Returns a short-lived access token (15 min) in the response body
 *   • Writes a USER_LOGIN audit log entry (fire-and-forget)
 *
 * Body:    { email, password }
 * Response 200: { accessToken, user }
 * Response 401: invalid credentials
 * Response 403: account deactivated
 * Response 429: rate limit exceeded
 */
import { connectDB } from '@/lib/db';
import User from '@/models/User';
import { comparePassword, signAccessToken, signRefreshToken, setRefreshCookie } from '@/lib/auth';
import { withErrorHandler } from '@/lib/helpers';
import { validate, loginSchema } from '@/validators/authValidator';
import { loginRateLimiter } from '@/lib/rateLimit';
import { logAudit, AUDIT_ACTIONS } from '@/lib/auditLog';

export default withErrorHandler(async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  // ── 0. Rate limiting ───────────────────────────────────────────────────────
  // Returns true (and sends 429) when this IP has exceeded the login limit.
  const blocked = loginRateLimiter(req, res);
  if (blocked) return;

  // ── 1. Validate input ──────────────────────────────────────────────────────
  const { email, password } = validate(req.body, loginSchema);

  await connectDB();

  // ── 2. Find user (explicitly select passwordHash which is select:false) ────
  const user = await User.findOne({ email }).select('+passwordHash');

  // Use a generic message — never reveal whether the email exists
  const invalidErr = Object.assign(new Error('Invalid email or password'), { status: 401 });

  if (!user) throw invalidErr;

  // ── 3. Verify password ─────────────────────────────────────────────────────
  const valid = await comparePassword(password, user.passwordHash);
  if (!valid) throw invalidErr;

  // ── 4. Check account status ────────────────────────────────────────────────
  if (!user.isActive) {
    return res.status(403).json({ message: 'This account has been deactivated' });
  }

  // ── 5. Build token payloads ────────────────────────────────────────────────
  // Access token: contains role + schoolId so downstream middleware can
  // authorise requests without a DB query.
  const tokenPayload = {
    sub: user._id.toString(),
    role: user.role,
    schoolId: user.schoolId?.toString() ?? null,
  };

  const accessToken = signAccessToken(tokenPayload);
  const refreshToken = signRefreshToken({ sub: user._id.toString() });

  // ── 6. Persist refresh token in httpOnly cookie ────────────────────────────
  setRefreshCookie(res, refreshToken);

  // ── 7. Side-effects (fire-and-forget — never block the response) ───────────
  User.findByIdAndUpdate(user._id, { lastLogin: new Date() })
    .exec()
    .catch(() => {});

  // Audit: record who logged in, from which IP
  logAudit(req, {
    action: AUDIT_ACTIONS.USER_LOGIN,
    targetModel: 'User',
    targetId: user._id,
    schoolId: user.schoolId?.toString() ?? undefined,
    actor: { userId: user._id.toString(), role: user.role },
  });

  // ── 8. Respond ─────────────────────────────────────────────────────────────
  return res.status(200).json({
    accessToken,
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      schoolId: user.schoolId ?? null,
    },
  });
});
