/**
 * __tests__/lib/helpers.test.js
 *
 * Unit tests for lib/helpers.js
 *
 * Focus areas
 * ───────────
 *  1. handleDuplicateKey  — the core mechanism that prevents duplicate attendance,
 *     invoices, and other uniquely-indexed documents from producing silent failures.
 *     This is the attendance duplicate-prevention test required by the hardening spec.
 *
 *  2. getPagination       — validates query-param parsing and clamping.
 *
 *  3. stripEmpty          — removes null/undefined keys before DB saves.
 *
 *  4. withErrorHandler    — integration-level: confirms it catches thrown errors
 *     and maps status codes correctly (including the 409 from handleDuplicateKey).
 */

import { handleDuplicateKey, getPagination, stripEmpty, withErrorHandler } from '@/lib/helpers';

// ─── handleDuplicateKey ──────────────────────────────────────────────────────
//
// This is the central guard that prevents duplicate attendance records.
// When Mongoose / MongoDB raises error code 11000 (duplicate key), the service
// calls handleDuplicateKey, which converts it to an Error with status:409 that
// withErrorHandler then serialises as HTTP 409 Conflict.

describe('handleDuplicateKey', () => {
  function makeDupError(keyPattern = { schoolId: 1 }) {
    return Object.assign(new Error('E11000 duplicate key error collection'), {
      code: 11000,
      keyPattern,
    });
  }

  it('throws an error with status 409 on a MongoDB duplicate key error', () => {
    const err = makeDupError({ schoolId_classId_sectionId_date: 1 });
    expect(() =>
      handleDuplicateKey(err, 'Attendance already recorded for this class and date')
    ).toThrow(expect.objectContaining({ status: 409 }));
  });

  it('uses the supplied human-readable message in the thrown error', () => {
    const err = makeDupError({ email: 1 });
    try {
      handleDuplicateKey(err, 'Email already in use');
      // Should not reach here
      fail('Expected handleDuplicateKey to throw');
    } catch (e) {
      expect(e.message).toBe('Email already in use');
      expect(e.status).toBe(409);
    }
  });

  it('generates a fallback message from keyPattern when no message supplied', () => {
    const err = makeDupError({ admissionNo: 1 });
    expect(() => handleDuplicateKey(err)).toThrow(expect.objectContaining({ status: 409 }));
  });

  it('does NOT throw for non-duplicate errors (e.g. network / validation)', () => {
    const networkErr = new Error('Network timeout');
    const validationErr = Object.assign(new Error('Validation failed'), { code: 12345 });
    expect(() => handleDuplicateKey(networkErr)).not.toThrow();
    expect(() => handleDuplicateKey(validationErr)).not.toThrow();
  });

  it('does NOT throw for errors without a code property', () => {
    const err = new Error('Plain error, no code');
    expect(() => handleDuplicateKey(err)).not.toThrow();
  });
});

// ─── Attendance duplicate scenario (integration) ──────────────────────────────
//
// Simulates the full stack when a teacher tries to submit attendance twice for
// the same class on the same date. The DB throws code 11000; the service calls
// handleDuplicateKey; withErrorHandler returns 409 to the client.

describe('Attendance duplicate prevention — end-to-end via withErrorHandler', () => {
  function makeDupError() {
    return Object.assign(new Error('E11000 duplicate key error: schoolId_classId_sectionId_date'), {
      code: 11000,
      keyPattern: { schoolId: 1, classId: 1, sectionId: 1, date: 1 },
    });
  }

  function makeRes() {
    const res = { _status: null, _body: null };
    res.status = jest.fn().mockImplementation((code) => {
      res._status = code;
      return res;
    });
    res.json = jest.fn().mockImplementation((body) => {
      res._body = body;
      return res;
    });
    return res;
  }

  it('returns HTTP 409 when an attendance record already exists for that class+date', async () => {
    // Simulate an attendance-creation handler that hits the unique index constraint
    const handler = withErrorHandler(async (_req, _res) => {
      // The service would call:
      //   await Attendance.create({...})
      //   handleDuplicateKey(err, 'Attendance already recorded ...')
      // We simulate that throwing behaviour directly:
      const dbErr = makeDupError();
      handleDuplicateKey(dbErr, 'Attendance already recorded for this class and date');
      throw dbErr; // not reached if handleDuplicateKey throws, but added for clarity
    });

    const req = { method: 'POST' };
    const res = makeRes();
    await handler(req, res);

    expect(res._status).toBe(409);
    expect(res._body).toMatchObject({
      message: 'Attendance already recorded for this class and date',
    });
  });

  it('returns HTTP 500 for unexpected (non-duplicate) database errors', async () => {
    const handler = withErrorHandler(async () => {
      throw new Error('Unexpected DB connection error');
    });

    const req = { method: 'POST' };
    const res = makeRes();
    await handler(req, res);

    expect(res._status).toBe(500);
  });
});

// ─── getPagination ────────────────────────────────────────────────────────────

describe('getPagination', () => {
  it('returns default page=1, limit=20, skip=0 when no params given', () => {
    expect(getPagination({})).toEqual({ page: 1, limit: 20, skip: 0 });
  });

  it('parses page and limit from query strings', () => {
    expect(getPagination({ page: '3', limit: '10' })).toEqual({
      page: 3,
      limit: 10,
      skip: 20,
    });
  });

  it('calculates skip correctly: skip = (page - 1) * limit', () => {
    expect(getPagination({ page: '5', limit: '15' })).toMatchObject({ skip: 60 });
  });

  it('clamps limit to maximum of 100', () => {
    expect(getPagination({ limit: '9999' })).toMatchObject({ limit: 100 });
  });

  it('clamps page to minimum of 1 when 0 or negative is supplied', () => {
    expect(getPagination({ page: '0' })).toMatchObject({ page: 1, skip: 0 });
    expect(getPagination({ page: '-5' })).toMatchObject({ page: 1, skip: 0 });
  });

  it('clamps limit to minimum of 1', () => {
    expect(getPagination({ limit: '0' })).toMatchObject({ limit: 1 });
  });

  it('ignores non-numeric query params (falls back to defaults)', () => {
    expect(getPagination({ page: 'abc', limit: 'xyz' })).toEqual({
      page: 1,
      limit: 20,
      skip: 0,
    });
  });
});

// ─── stripEmpty ───────────────────────────────────────────────────────────────

describe('stripEmpty', () => {
  it('removes null and undefined values', () => {
    expect(stripEmpty({ a: 1, b: null, c: undefined, d: 'keep' })).toEqual({ a: 1, d: 'keep' });
  });

  it('retains falsy-but-set values (false, 0, empty string)', () => {
    expect(stripEmpty({ a: false, b: 0, c: '', d: null })).toEqual({ a: false, b: 0, c: '' });
  });

  it('returns empty object for an all-null input', () => {
    expect(stripEmpty({ x: null, y: undefined })).toEqual({});
  });

  it('returns the same object structure when nothing to strip', () => {
    expect(stripEmpty({ a: 1, b: 'two' })).toEqual({ a: 1, b: 'two' });
  });
});
