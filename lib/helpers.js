/**
 * General-purpose helpers shared across the app.
 */

// ─── API error handler ────────────────────────────────────────────────────────

/**
 * Wraps an async API route handler and catches all errors automatically.
 * Forwards validation `details` (from Zod) when present.
 *
 * @param {Function} fn  async (req, res) => void
 */
export function withErrorHandler(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      console.error('[API Error]', err);
      const status = err.status ?? err.statusCode ?? 500;
      res.status(status).json({
        message: err.message || 'Internal server error',
        // Include Zod field errors when present (set by validate() helper)
        ...(err.details && { details: err.details }),
      });
    }
  };
}

// ─── Pagination ───────────────────────────────────────────────────────────────

/**
 * Build a MongoDB-compatible pagination object from query params.
 * @param {{ page?: string, limit?: string }} query
 */
export function getPagination(query) {
  const page = Math.max(1, parseInt(query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit) || 20));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

// ─── Object utilities ─────────────────────────────────────────────────────────

/**
 * Remove undefined / null keys from an object (useful before DB saves).
 * @param {object} obj
 */
export function stripEmpty(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v != null));
}

// ─── Multi-tenant school scoping ──────────────────────────────────────────────

/**
 * Resolve the schoolId that a write operation should use.
 *
 * Rules:
 *   SCHOOL_ADMIN  → always their own school (from JWT); body.schoolId is ignored
 *   SUPER_ADMIN   → must supply schoolId in the request body
 *
 * Throws 403 if SCHOOL_ADMIN has no school assigned.
 * Throws 400 if SUPER_ADMIN omits schoolId.
 *
 * @param {{ role: string, schoolId?: string|null }} user  decoded JWT payload
 * @param {object} [body]  parsed request body
 * @returns {string} resolved schoolId
 */
export function resolveSchoolId(user, body = {}) {
  if (user.role === 'SCHOOL_ADMIN') {
    if (!user.schoolId) {
      const err = new Error('Your account is not assigned to a school');
      err.status = 403;
      throw err;
    }
    return user.schoolId;
  }

  // SUPER_ADMIN: schoolId must be explicitly provided in the body
  if (!body.schoolId) {
    const err = new Error('schoolId is required for SUPER_ADMIN operations');
    err.status = 400;
    throw err;
  }
  return body.schoolId;
}

/**
 * Build a Mongoose filter object that scopes a query to the correct school(s).
 *
 * Rules:
 *   SCHOOL_ADMIN  → always filter by their school
 *   SUPER_ADMIN   → optionally filter by ?schoolId= query param; omit for all
 *
 * Throws 403 if SCHOOL_ADMIN has no school assigned.
 *
 * @param {{ role: string, schoolId?: string|null }} user
 * @param {object} [query]  req.query object
 * @returns {{ schoolId?: string }}
 */
export function getSchoolFilter(user, query = {}) {
  if (user.role === 'SCHOOL_ADMIN') {
    if (!user.schoolId) {
      const err = new Error('Your account is not assigned to a school');
      err.status = 403;
      throw err;
    }
    return { schoolId: user.schoolId };
  }

  // SUPER_ADMIN: respect optional ?schoolId= param, but allow unscoped access
  return query.schoolId ? { schoolId: query.schoolId } : {};
}

/**
 * Like getSchoolFilter but scopes ANY non-SUPER_ADMIN role to their own school.
 * Use this for endpoints that allow roles beyond SCHOOL_ADMIN (e.g. RECEPTION,
 * TEACHER) to read records — those roles carry schoolId in their JWT just like
 * SCHOOL_ADMIN does, so they should always be school-scoped.
 *
 * @param {{ role: string, schoolId?: string|null }} user
 * @param {object} [query]  req.query object
 * @returns {{ schoolId?: string }}
 */
export function getSchoolFilterAny(user, query = {}) {
  if (user.role === 'SUPER_ADMIN') {
    return query.schoolId ? { schoolId: query.schoolId } : {};
  }
  if (!user.schoolId) {
    const err = new Error('Your account is not assigned to a school');
    err.status = 403;
    throw err;
  }
  return { schoolId: user.schoolId };
}

/**
 * Like resolveSchoolId but accepts any school-assigned role beyond SCHOOL_ADMIN.
 * SUPER_ADMIN must still supply schoolId in the request body.
 * All other roles use their JWT schoolId.
 *
 * @param {{ role: string, schoolId?: string|null }} user
 * @param {object} [body]  parsed request body
 * @returns {string} resolved schoolId
 */
export function resolveSchoolIdAny(user, body = {}) {
  if (user.role === 'SUPER_ADMIN') {
    if (!body.schoolId) {
      const err = new Error('schoolId is required for SUPER_ADMIN operations');
      err.status = 400;
      throw err;
    }
    return body.schoolId;
  }
  if (!user.schoolId) {
    const err = new Error('Your account is not assigned to a school');
    err.status = 403;
    throw err;
  }
  return user.schoolId;
}

// ─── MongoDB error utilities ──────────────────────────────────────────────────

/**
 * If `err` is a MongoDB duplicate-key error (code 11000), throw a 409 with
 * a friendly message. Otherwise do nothing — the caller is responsible for
 * re-throwing the original error.
 *
 * Usage (inside a try/catch around a create/update):
 *   } catch (err) {
 *     handleDuplicateKey(err, 'A record with this name already exists');
 *     throw err;  // re-throw non-duplicate errors
 *   }
 *
 * @param {Error & { code?: number, keyPattern?: object }} err
 * @param {string} [message]  human-readable message (optional)
 */
export function handleDuplicateKey(err, message) {
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern ?? {})[0] ?? 'field';
    const e = new Error(message ?? `Duplicate value for '${field}'`);
    e.status = 409;
    throw e;
  }
}
