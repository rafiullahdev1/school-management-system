/**
 * lib/roles.js
 *
 * Plain-JS list of all user roles.
 * Kept separate from models/User.js so it can be safely imported by
 * client-side code (validators, UI) without pulling in mongoose.
 */

/** @type {readonly string[]} */
export const ROLES = Object.freeze([
  'SUPER_ADMIN', // platform-level administrator
  'SCHOOL_ADMIN', // manages a single school
  'ACCOUNTANT', // fee management within a school
  'TEACHER', // classroom-level access
  'PARENT', // read-only, linked to students
  'STUDENT', // own profile + grades
  'RECEPTION', // front-desk staff
]);
