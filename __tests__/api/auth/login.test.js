/**
 * __tests__/api/auth/login.test.js
 *
 * Tests for POST /api/auth/login
 *
 * Strategy
 * ────────
 *  • Import the handler (default export) directly and call it with mock
 *    req/res objects — no HTTP server needed.
 *  • Mock all external dependencies (DB, models, JWT helpers) so tests are
 *    fully deterministic and fast.
 *  • The real withErrorHandler and the real Zod validator run unmodified,
 *    which means we're testing real error-handling paths too.
 */

// ─── Module mocks (hoisted before imports) ────────────────────────────────────

jest.mock('@/lib/db', () => ({
  connectDB: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/lib/rateLimit', () => ({
  loginRateLimiter: jest.fn().mockReturnValue(false), // false = not blocked
}));

jest.mock('@/lib/auditLog', () => ({
  logAudit: jest.fn(),
}));

// Mongoose User model — mock the query chain: User.findOne().select()
const mockSelect = jest.fn();
const mockFindOne = jest.fn().mockReturnValue({ select: mockSelect });
const mockFindByIdAndUpdate = jest.fn().mockReturnValue({
  exec: jest.fn().mockResolvedValue(null),
});
jest.mock('@/models/User', () => ({
  __esModule: true,
  default: {
    findOne: mockFindOne,
    findByIdAndUpdate: mockFindByIdAndUpdate,
  },
}));

jest.mock('@/lib/auth', () => ({
  comparePassword: jest.fn(),
  signAccessToken: jest.fn().mockReturnValue('mock-access-token'),
  signRefreshToken: jest.fn().mockReturnValue('mock-refresh-token'),
  setRefreshCookie: jest.fn(),
}));

// ─── Imports (after mocks) ────────────────────────────────────────────────────

import handler from '@/pages/api/auth/login';
import { comparePassword } from '@/lib/auth';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeReq(overrides = {}) {
  return {
    method: 'POST',
    body: {},
    headers: {},
    cookies: {},
    socket: { remoteAddress: '127.0.0.1' },
    ...overrides,
  };
}

function makeRes() {
  const res = {
    _status: 200,
    _body: null,
    status: jest.fn().mockImplementation(function (code) {
      this._status = code;
      return this;
    }),
    json: jest.fn().mockImplementation(function (body) {
      this._body = body;
      return this;
    }),
    setHeader: jest.fn().mockReturnThis(),
    end: jest.fn().mockReturnThis(),
  };
  // Make status() return the same res object (chaining)
  res.status = res.status.bind(res);
  res.json = res.json.bind(res);
  return res;
}

/** A realistic Mongoose user document stub */
const ACTIVE_USER = {
  _id: { toString: () => 'user-abc-123' },
  name: 'Ada Lovelace',
  email: 'ada@school.test',
  role: 'TEACHER',
  schoolId: { toString: () => 'school-xyz-456' },
  isActive: true,
  passwordHash: '$2b$12$fakehash',
};

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('POST /api/auth/login', () => {
  // ── Method guard ──────────────────────────────────────────────────────────

  it('returns 405 for non-POST requests', async () => {
    const req = makeReq({ method: 'GET' });
    const res = makeRes();
    await handler(req, res);
    expect(res._status).toBe(405);
    expect(res._body).toMatchObject({ message: 'Method not allowed' });
  });

  // ── Input validation ──────────────────────────────────────────────────────

  it('returns 4xx when body is empty', async () => {
    const req = makeReq({ body: {} });
    const res = makeRes();
    await handler(req, res);
    // Zod validation failure → withErrorHandler maps it to a 4xx (usually 400)
    expect(res._status).toBeGreaterThanOrEqual(400);
    expect(res._status).toBeLessThan(500);
  });

  it('returns 4xx when email is malformed', async () => {
    const req = makeReq({ body: { email: 'not-an-email', password: 'secret123' } });
    const res = makeRes();
    await handler(req, res);
    expect(res._status).toBeGreaterThanOrEqual(400);
    expect(res._status).toBeLessThan(500);
  });

  // ── Authentication failures ───────────────────────────────────────────────

  it('returns 401 when user does not exist', async () => {
    mockSelect.mockResolvedValueOnce(null); // User not found
    const req = makeReq({ body: { email: 'nobody@school.test', password: 'password' } });
    const res = makeRes();
    await handler(req, res);
    expect(res._status).toBe(401);
    expect(res._body).toMatchObject({ message: expect.stringContaining('Invalid') });
  });

  it('returns 401 when password is incorrect', async () => {
    mockSelect.mockResolvedValueOnce(ACTIVE_USER);
    comparePassword.mockResolvedValueOnce(false); // wrong password
    const req = makeReq({ body: { email: 'ada@school.test', password: 'wrongpassword' } });
    const res = makeRes();
    await handler(req, res);
    expect(res._status).toBe(401);
    expect(res._body).toMatchObject({ message: expect.stringContaining('Invalid') });
  });

  it('returns 403 when account is deactivated', async () => {
    mockSelect.mockResolvedValueOnce({ ...ACTIVE_USER, isActive: false });
    comparePassword.mockResolvedValueOnce(true);
    const req = makeReq({ body: { email: 'ada@school.test', password: 'correct' } });
    const res = makeRes();
    await handler(req, res);
    expect(res._status).toBe(403);
    expect(res._body).toMatchObject({ message: expect.stringContaining('deactivated') });
  });

  // ── Successful login ──────────────────────────────────────────────────────

  it('returns 200 with accessToken and user on valid credentials', async () => {
    mockSelect.mockResolvedValueOnce(ACTIVE_USER);
    comparePassword.mockResolvedValueOnce(true);
    const req = makeReq({ body: { email: 'ada@school.test', password: 'correct' } });
    const res = makeRes();
    await handler(req, res);
    expect(res._status).toBe(200);
    expect(res._body).toMatchObject({
      accessToken: 'mock-access-token',
      user: expect.objectContaining({
        email: 'ada@school.test',
        role: 'TEACHER',
      }),
    });
  });

  it('does NOT return passwordHash in the response body', async () => {
    mockSelect.mockResolvedValueOnce(ACTIVE_USER);
    comparePassword.mockResolvedValueOnce(true);
    const req = makeReq({ body: { email: 'ada@school.test', password: 'correct' } });
    const res = makeRes();
    await handler(req, res);
    expect(JSON.stringify(res._body)).not.toContain('passwordHash');
    expect(JSON.stringify(res._body)).not.toContain('fakehash');
  });

  // ── Rate limiter integration ──────────────────────────────────────────────

  it('returns 429 when the rate limiter blocks the request', async () => {
    const { loginRateLimiter } = require('@/lib/rateLimit');
    // Simulate the rate limiter sending a 429 response and returning true (blocked)
    loginRateLimiter.mockImplementationOnce((_req, res) => {
      res.status(429).json({ message: 'Too many login attempts.', code: 'RATE_LIMITED' });
      return true;
    });
    const req = makeReq({ body: { email: 'ada@school.test', password: 'correct' } });
    const res = makeRes();
    await handler(req, res);
    expect(res._status).toBe(429);
    expect(res._body).toMatchObject({ code: 'RATE_LIMITED' });
  });
});
