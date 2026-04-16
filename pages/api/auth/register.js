/**
 * POST /api/auth/register
 *
 * Creates a new user account.
 *
 * Security:
 *   - If no users exist (first-time setup), allows open registration so the
 *     first SUPER_ADMIN can be seeded without a chicken-and-egg problem.
 *   - Once any user exists, requires a valid SUPER_ADMIN JWT.
 *
 * Body: { name, email, password, role?, schoolId? }
 *
 * Response 201: { user }
 * Response 401: missing or invalid token (after first user)
 * Response 403: non-SUPER_ADMIN token
 * Response 409: email already registered
 */
import { connectDB } from '@/lib/db';
import User from '@/models/User';
import { hashPassword, verifyAccessToken } from '@/lib/auth';
import { withErrorHandler } from '@/lib/helpers';
import { validate, registerSchema } from '@/validators/authValidator';

export default withErrorHandler(async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  // ── 1. Validate input ──────────────────────────────────────────────────────
  const { name, email, password, role, schoolId } = validate(req.body, registerSchema);

  await connectDB();

  // ── 2. First-user bypass vs SUPER_ADMIN gate ───────────────────────────────
  const userCount = await User.countDocuments();

  if (userCount > 0) {
    // After the first user, only SUPER_ADMIN can register accounts
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({
        message: 'Unauthorized — only SUPER_ADMIN can register new users',
        code: 'TOKEN_MISSING',
      });
    }
    let decoded;
    try {
      decoded = verifyAccessToken(authHeader.slice(7));
    } catch {
      return res.status(401).json({ message: 'Invalid or expired token', code: 'TOKEN_INVALID' });
    }
    if (decoded.role !== 'SUPER_ADMIN') {
      return res
        .status(403)
        .json({ message: 'Forbidden — SUPER_ADMIN role required', code: 'FORBIDDEN' });
    }
  }

  // ── 3. Guard against duplicate emails ──────────────────────────────────────
  const existing = await User.findOne({ email }).lean();
  if (existing) {
    const err = new Error('An account with this email already exists');
    err.status = 409;
    throw err;
  }

  // ── 4. Hash and save ───────────────────────────────────────────────────────
  const passwordHash = await hashPassword(password);
  const user = await User.create({
    name,
    email,
    passwordHash,
    role,
    ...(schoolId && { schoolId }),
  });

  // ── 5. Respond — never return passwordHash ─────────────────────────────────
  return res.status(201).json({
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      schoolId: user.schoolId ?? null,
      createdAt: user.createdAt,
    },
  });
});
