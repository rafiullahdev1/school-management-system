/**
 * lib/apiResponse.js
 *
 * Thin helpers that produce consistent JSON envelopes for API routes.
 * All existing routes continue to work — adoption is opt-in.
 *
 * Envelope shapes
 * ───────────────
 *   Success:   { data, ...(meta && { meta }) }
 *   Error:     { message, code?, details? }
 *
 * Usage
 * ─────
 *   import { ok, created, noContent, notFound, conflict } from '@/lib/apiResponse';
 *
 *   ok(res, { data: doc })               → 200 { data: doc }
 *   created(res, { data: newDoc })       → 201 { data: newDoc }
 *   noContent(res)                       → 204 (empty body)
 *   notFound(res, 'Student not found')   → 404 { message }
 *   conflict(res, 'Duplicate invoice')   → 409 { message, code: 'CONFLICT' }
 *   tooMany(res, 60)                     → 429 + Retry-After header
 */

// ─── Success responses ────────────────────────────────────────────────────────

/**
 * 200 OK — generic success.
 * @param {import('next').NextApiResponse} res
 * @param {*} payload  Already-shaped response body (no extra wrapping).
 * @param {number} [status=200]
 */
export const ok = (res, payload, status = 200) => res.status(status).json(payload);

/**
 * 201 Created — resource successfully created.
 * @param {import('next').NextApiResponse} res
 * @param {*} payload
 */
export const created = (res, payload) => res.status(201).json(payload);

/**
 * 204 No Content — success with no body (e.g. DELETE).
 * @param {import('next').NextApiResponse} res
 */
export const noContent = (res) => res.status(204).end();

// ─── Client error responses ───────────────────────────────────────────────────

/**
 * 400 Bad Request.
 * @param {import('next').NextApiResponse} res
 * @param {string} message
 * @param {*} [details]  Zod field-level errors or similar.
 */
export const badRequest = (res, message = 'Bad request', details) =>
  res.status(400).json({ message, ...(details && { details }) });

/**
 * 401 Unauthorized.
 * @param {import('next').NextApiResponse} res
 * @param {string} message
 * @param {string} [code]  Machine-readable error code for the client.
 */
export const unauthorized = (res, message = 'Unauthorized', code) =>
  res.status(401).json({ message, ...(code && { code }) });

/**
 * 403 Forbidden.
 * @param {import('next').NextApiResponse} res
 * @param {string} [message]
 */
export const forbidden = (res, message = 'Forbidden') =>
  res.status(403).json({ message, code: 'FORBIDDEN' });

/**
 * 404 Not Found.
 * @param {import('next').NextApiResponse} res
 * @param {string} [message]
 */
export const notFound = (res, message = 'Not found') => res.status(404).json({ message });

/**
 * 409 Conflict — duplicate resource or state conflict.
 * @param {import('next').NextApiResponse} res
 * @param {string} message
 */
export const conflict = (res, message = 'Conflict') =>
  res.status(409).json({ message, code: 'CONFLICT' });

/**
 * 422 Unprocessable Entity — semantically invalid request.
 * @param {import('next').NextApiResponse} res
 * @param {string} message
 * @param {*} [details]
 */
export const unprocessable = (res, message = 'Validation error', details) =>
  res.status(422).json({ message, ...(details && { details }) });

/**
 * 429 Too Many Requests — rate limit exceeded.
 * Sets the Retry-After header automatically.
 * @param {import('next').NextApiResponse} res
 * @param {number} retryAfterSeconds  Seconds until the window resets.
 */
export const tooMany = (res, retryAfterSeconds = 60) => {
  res.setHeader('Retry-After', String(retryAfterSeconds));
  res
    .status(429)
    .json({ message: 'Too many requests. Please try again later.', code: 'RATE_LIMITED' });
};

// ─── Server error responses ───────────────────────────────────────────────────

/**
 * 500 Internal Server Error.
 * @param {import('next').NextApiResponse} res
 * @param {string} [message]
 */
export const serverError = (res, message = 'Internal server error') =>
  res.status(500).json({ message });
