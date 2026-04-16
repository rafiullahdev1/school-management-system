/**
 * POST /api/auth/logout
 *
 * Expires the refresh-token cookie.
 * The client is responsible for discarding its in-memory access token.
 *
 * No body required.
 * Response 200: { ok: true }
 */
import { clearRefreshCookie } from '@/lib/auth';
import { withErrorHandler } from '@/lib/helpers';

export default withErrorHandler(async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  clearRefreshCookie(res);

  return res.status(200).json({ ok: true });
});
