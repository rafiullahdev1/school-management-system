/**
 * POST /api/auth/reset-password
 *
 * Validates the reset token and sets a new password.
 * Also clears the refresh-token cookie as a security measure — the user will
 * need to log in again with the new credentials.
 *
 * Body:    { token, password, confirmPassword }
 * Response 200: { ok: true }
 * Response 400: expired or invalid token | passwords don't match
 * Response 404: user not found
 */
import { connectDB } from '@/lib/db';
import User from '@/models/User';
import { verifyResetToken, hashPassword, clearRefreshCookie } from '@/lib/auth';
import { withErrorHandler } from '@/lib/helpers';
import { validate, resetSchema } from '@/validators/authValidator';

export default withErrorHandler(async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  // ── 1. Validate body ───────────────────────────────────────────────────────
  const { token, password } = validate(req.body, resetSchema);

  // ── 2. Verify reset token ──────────────────────────────────────────────────
  let payload;
  try {
    payload = verifyResetToken(token);
  } catch (err) {
    const msg =
      err.name === 'TokenExpiredError'
        ? 'This reset link has expired — please request a new one'
        : 'Invalid reset token';
    return res.status(400).json({ message: msg });
  }

  await connectDB();

  // ── 3. Find user ───────────────────────────────────────────────────────────
  const user = await User.findById(payload.sub);
  if (!user || !user.isActive) {
    return res.status(404).json({ message: 'User not found' });
  }

  // ── 4. Update password ─────────────────────────────────────────────────────
  user.passwordHash = await hashPassword(password);
  await user.save();

  // ── 5. Invalidate existing sessions by clearing the refresh cookie ─────────
  clearRefreshCookie(res);

  return res.status(200).json({ ok: true });
});
