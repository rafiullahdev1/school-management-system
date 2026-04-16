/**
 * lib/rateLimit.js
 *
 * In-memory sliding-window rate limiter for Next.js API routes.
 *
 * ⚠  Limitations
 * ──────────────
 *  • State is per-process — does NOT work across multiple Node.js instances
 *    (e.g. PM2 cluster, multi-pod k8s). For multi-instance production use,
 *    replace the store with a Redis-backed implementation (e.g. `rate-limiter-flexible`
 *    with a Redis client) and set REDIS_URL in your environment.
 *  • In serverless / edge runtimes the store resets on each cold start — this
 *    is fine for development; replace with a persistent store for production.
 *
 * Usage
 * ─────
 *   import { loginRateLimiter } from '@/lib/rateLimit';
 *
 *   // Inside your handler (before any DB call):
 *   const blocked = loginRateLimiter(req, res);
 *   if (blocked) return;   // response already sent
 *
 * Pre-configured limiters
 * ───────────────────────
 *   loginRateLimiter   — 10 attempts / 15 min per IP
 *   refreshRateLimiter — 30 attempts / 5 min per IP
 */

// ─── Internal store ───────────────────────────────────────────────────────────

/** @type {Map<string, { count: number, resetAt: number }>} */
const store = new Map();

// Periodic cleanup so the Map doesn't grow unboundedly in long-lived processes.
// Runs every 10 minutes; noop if the store is already empty.
if (typeof setInterval !== 'undefined') {
  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of store) {
      if (now > entry.resetAt) store.delete(key);
    }
  }, 10 * 60_000).unref?.(); // .unref() keeps the event loop from being held open
}

// ─── Factory ──────────────────────────────────────────────────────────────────

/**
 * Create a rate-limiter middleware function.
 *
 * @param {object}  opts
 * @param {number}  opts.windowMs   Time window in milliseconds (default 15 min)
 * @param {number}  opts.max        Max requests per window per IP (default 10)
 * @param {string}  [opts.message]  Error message sent when limit exceeded
 * @param {string}  [opts.keyPrefix] Optional prefix to namespace the store keys
 *
 * @returns {(req: import('next').NextApiRequest, res: import('next').NextApiResponse) => boolean}
 *   Returns `true` if the request was blocked (response already sent),
 *   `false`/`null` when the request is allowed through.
 */
export function createRateLimiter({
  windowMs = 15 * 60_000,
  max = 10,
  message = 'Too many requests. Please try again later.',
  keyPrefix = '',
} = {}) {
  return function rateLimitMiddleware(req, res) {
    // ── Resolve client IP ──────────────────────────────────────────────────
    const ip =
      req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
      req.socket?.remoteAddress ||
      'unknown';

    const key = `${keyPrefix}${ip}`;
    const now = Date.now();

    // ── Sliding-window counter ─────────────────────────────────────────────
    const entry = store.get(key);

    if (!entry || now > entry.resetAt) {
      // First request in this window — start a new entry
      store.set(key, { count: 1, resetAt: now + windowMs });
      res.setHeader('X-RateLimit-Limit', String(max));
      res.setHeader('X-RateLimit-Remaining', String(max - 1));
      return false; // allowed
    }

    entry.count += 1;

    if (entry.count > max) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      res.setHeader('X-RateLimit-Limit', String(max));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({ message, code: 'RATE_LIMITED' });
      return true; // blocked
    }

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(max - entry.count));
    return false; // allowed
  };
}

// ─── Pre-configured limiters ──────────────────────────────────────────────────

/**
 * Auth login limiter — 10 attempts / 15 min per IP.
 * Env-var overrides allow tuning without code changes.
 */
export const loginRateLimiter = createRateLimiter({
  windowMs: parseInt(process.env.RATE_LIMIT_LOGIN_WINDOW_MS ?? String(15 * 60_000), 10),
  max: parseInt(process.env.RATE_LIMIT_LOGIN_MAX ?? '10', 10),
  message: 'Too many login attempts. Please try again in a few minutes.',
  keyPrefix: 'login:',
});

/**
 * Token refresh limiter — 30 attempts / 5 min per IP.
 * Refresh is called automatically by the Axios interceptor so the limit is
 * deliberately higher than the login limiter.
 */
export const refreshRateLimiter = createRateLimiter({
  windowMs: parseInt(process.env.RATE_LIMIT_REFRESH_WINDOW_MS ?? String(5 * 60_000), 10),
  max: parseInt(process.env.RATE_LIMIT_REFRESH_MAX ?? '30', 10),
  message: 'Too many refresh attempts. Please log in again.',
  keyPrefix: 'refresh:',
});
