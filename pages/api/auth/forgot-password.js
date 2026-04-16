/**
 * POST /api/auth/forgot-password
 *
 * Generates a password-reset token for the given email address.
 *
 * Security note: always responds with 200 even when the email is not found so
 * that attackers cannot enumerate registered emails.
 *
 * In production: email the reset link via your transactional email provider.
 * In development: the token and URL are returned directly in the response body
 *   so you can test without an email server.
 *
 * Body:    { email }
 * Response 200: { ok: true, ...devFields? }
 */
import { connectDB } from '@/lib/db';
import User from '@/models/User';
import { signResetToken } from '@/lib/auth';
import { withErrorHandler } from '@/lib/helpers';
import { validate, forgotSchema } from '@/validators/authValidator';

const IS_DEV = process.env.NODE_ENV === 'development';

export default withErrorHandler(async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  const { email } = validate(req.body, forgotSchema);

  await connectDB();

  const user = await User.findOne({ email, isActive: true }).lean();

  // Always return the same shape — don't reveal whether the email exists
  if (!user) {
    return res.status(200).json({ ok: true });
  }

  // Sign a 1-hour reset token
  const resetToken = signResetToken({ sub: user._id.toString() });

  // ── TODO (production): send email with reset link ──────────────────────────
  // await sendResetEmail({
  //   to: user.email,
  //   name: user.name,
  //   resetUrl: `${process.env.NEXT_PUBLIC_APP_URL}/auth/reset?token=${resetToken}`,
  // });

  // Expose token in dev so you can test the full flow without an email server
  if (IS_DEV) {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
    return res.status(200).json({
      ok: true,
      // ⚠️  DEV ONLY — never expose tokens in production
      _dev: {
        resetToken,
        resetUrl: `${appUrl}/auth/reset?token=${resetToken}`,
      },
    });
  }

  return res.status(200).json({ ok: true });
});
