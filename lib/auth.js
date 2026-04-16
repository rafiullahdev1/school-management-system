/**
 * lib/auth.js
 *
 * All authentication primitives in one place:
 *   • bcrypt password hashing / comparison
 *   • JWT signing / verification  (access 15m | refresh 7d | reset 1h)
 *   • httpOnly cookie helpers     (set / clear the refresh-token cookie)
 *
 * Environment variables required:
 *   JWT_ACCESS_SECRET   — secret for signing access tokens
 *   JWT_REFRESH_SECRET  — secret for signing refresh tokens
 *   JWT_RESET_SECRET    — secret for signing password-reset tokens
 */
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { serialize } from 'cookie';

// ─── Constants ────────────────────────────────────────────────────────────────

const BCRYPT_ROUNDS = 12;
export const REFRESH_COOKIE_NAME = 'sms_refresh';
const IS_PROD = process.env.NODE_ENV === 'production';

// ─── Private helper ───────────────────────────────────────────────────────────

/** Throw a clear error if a required env var is missing (fail-fast). */
function requireEnv(key) {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required environment variable: ${key}`);
  return value;
}

// ─── Password ─────────────────────────────────────────────────────────────────

/**
 * Hash a plain-text password using bcrypt.
 * @param {string} plain
 * @returns {Promise<string>} bcrypt hash
 */
export function hashPassword(plain) {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

/**
 * Compare a plain-text password against a stored bcrypt hash.
 * @param {string} plain
 * @param {string} hash
 * @returns {Promise<boolean>}
 */
export function comparePassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

// ─── Access token (15 minutes) ────────────────────────────────────────────────

/**
 * Sign a short-lived access token.
 *
 * Payload should include: { sub, role, schoolId }
 * Kept small — put only what middleware needs to authorise requests without a
 * DB round-trip.
 *
 * @param {object} payload
 * @returns {string} signed JWT
 */
export function signAccessToken(payload) {
  return jwt.sign(payload, requireEnv('JWT_ACCESS_SECRET'), { expiresIn: '15m' });
}

/**
 * Verify an access token.
 * Throws `JsonWebTokenError` or `TokenExpiredError` on failure — callers must
 * distinguish between the two to return the right HTTP status / error code.
 *
 * @param {string} token
 * @returns {object} decoded payload
 */
export function verifyAccessToken(token) {
  return jwt.verify(token, requireEnv('JWT_ACCESS_SECRET'));
}

// ─── Refresh token (7 days) ───────────────────────────────────────────────────

/**
 * Sign a long-lived refresh token.
 * Payload: { sub } — minimal by design, stored in httpOnly cookie only.
 *
 * @param {{ sub: string }} payload
 * @returns {string} signed JWT
 */
export function signRefreshToken(payload) {
  return jwt.sign(payload, requireEnv('JWT_REFRESH_SECRET'), { expiresIn: '7d' });
}

/**
 * Verify a refresh token.
 * @param {string} token
 * @returns {object} decoded payload
 */
export function verifyRefreshToken(token) {
  return jwt.verify(token, requireEnv('JWT_REFRESH_SECRET'));
}

// ─── Password-reset token (1 hour) ───────────────────────────────────────────

/**
 * Sign a one-time password-reset token.
 * Payload: { sub: userId }
 *
 * @param {{ sub: string }} payload
 * @returns {string} signed JWT
 */
export function signResetToken(payload) {
  return jwt.sign(payload, requireEnv('JWT_RESET_SECRET'), { expiresIn: '1h' });
}

/**
 * Verify a password-reset token.
 * @param {string} token
 * @returns {object} decoded payload
 */
export function verifyResetToken(token) {
  return jwt.verify(token, requireEnv('JWT_RESET_SECRET'));
}

// ─── Cookie helpers ───────────────────────────────────────────────────────────

/**
 * Write the refresh token into a httpOnly, Secure (prod), SameSite=Lax cookie.
 * The `path: '/'` is intentional — the cookie must be sent to /api/auth/refresh.
 *
 * @param {import('http').ServerResponse} res
 * @param {string} token
 */
export function setRefreshCookie(res, token) {
  res.setHeader(
    'Set-Cookie',
    serialize(REFRESH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: IS_PROD,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60, // 7 days in seconds
    })
  );
}

/**
 * Expire (clear) the refresh-token cookie.
 * Call this on logout or when a refresh token is found to be invalid.
 *
 * @param {import('http').ServerResponse} res
 */
export function clearRefreshCookie(res) {
  res.setHeader(
    'Set-Cookie',
    serialize(REFRESH_COOKIE_NAME, '', {
      httpOnly: true,
      secure: IS_PROD,
      sameSite: 'lax',
      path: '/',
      maxAge: 0, // immediate expiry
    })
  );
}
