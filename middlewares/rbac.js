/**
 * middlewares/rbac.js
 *
 * Role-Based Access Control utilities for use inside business-logic layers
 * (services, handlers) where a throw-based API is more ergonomic than an HOF.
 *
 * For API-route middleware wrapping, use requireAuth + requireRole instead.
 *
 * Hierarchy (higher = more privileged):
 *   SUPER_ADMIN  7   platform-wide administrator
 *   SCHOOL_ADMIN 6   manages a single school
 *   ACCOUNTANT   5   fee & finance access
 *   TEACHER      4   classroom access
 *   RECEPTION    3   front-desk operations
 *   PARENT       2   read-only, linked to students
 *   STUDENT      1   own data only
 */

const ROLE_HIERARCHY = {
  SUPER_ADMIN: 7,
  SCHOOL_ADMIN: 6,
  ACCOUNTANT: 5,
  TEACHER: 4,
  RECEPTION: 3,
  PARENT: 2,
  STUDENT: 1,
};

/**
 * Throw a 403 error unless the user has exactly the required role.
 * @param {{ role: string }|null} user
 * @param {string} required
 */
export function assertRole(user, required) {
  if (!user || user.role !== required) {
    const err = new Error(`Forbidden — ${required} role required`);
    err.status = 403;
    throw err;
  }
}

/**
 * Throw a 403 error unless the user has one of the allowed roles.
 * @param {{ role: string }|null} user
 * @param {string[]} roles
 */
export function assertAnyRole(user, roles) {
  if (!user || !roles.includes(user.role)) {
    const err = new Error(`Forbidden — one of [${roles.join(', ')}] required`);
    err.status = 403;
    throw err;
  }
}

/**
 * Return true if the user's role is at or above the minimum in the hierarchy.
 * Useful for "at least TEACHER" style checks.
 *
 * @param {{ role: string }|null} user
 * @param {string} minimum  e.g. 'TEACHER'
 * @returns {boolean}
 */
export function hasMinimumRole(user, minimum) {
  const userLevel = ROLE_HIERARCHY[user?.role] ?? 0;
  const minLevel = ROLE_HIERARCHY[minimum] ?? 0;
  return userLevel >= minLevel;
}

/**
 * Throw a 403 error if the user's role is below the minimum.
 * @param {{ role: string }|null} user
 * @param {string} minimum
 */
export function assertMinimumRole(user, minimum) {
  if (!hasMinimumRole(user, minimum)) {
    const err = new Error(`Forbidden — minimum role '${minimum}' required`);
    err.status = 403;
    throw err;
  }
}
