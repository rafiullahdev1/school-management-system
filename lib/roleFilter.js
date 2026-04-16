/**
 * lib/roleFilter.js
 *
 * Role-aware helpers that restrict Student queries based on the requester's
 * role. Currently handles the PARENT role; STUDENT (own record) can be
 * added here in a future iteration.
 *
 * Two separate helpers are provided because the two query shapes differ:
 *
 *  buildStudentFilter(user)
 *    Returns a MongoDB filter object to be merged with the school-scope filter
 *    for LIST queries.  For PARENT → { _id: { $in: [...linkedIds] } }
 *    Spread-safe: spreading onto { schoolId } never creates conflicting keys.
 *
 *    Usage:
 *      const schoolFilter = getSchoolFilterAny(user, req.query);
 *      const roleFilter   = await buildStudentFilter(user);
 *      const filter = { ...schoolFilter, ...roleFilter };
 *      await listStudents({ filter, query });
 *
 *  assertStudentAccess(userId, studentId)
 *    Used for SINGLE-RESOURCE routes (GET /api/students/:id).
 *    Throws 403 if the PARENT user's linked-students list does not contain
 *    the requested ID. Does NOT return a filter object — the caller should
 *    still use the school-scope filter for the actual DB query.
 *
 *    Why not reuse buildStudentFilter here?
 *    Student.findOne({ _id: specificId, _id: { $in: [...] } }) has two _id
 *    conditions which is ambiguous. A point-in-time presence check is cleaner
 *    and produces a single readable DB read.
 */
import Parent from '@/models/Parent';

// ─── List filter ──────────────────────────────────────────────────────────────

/**
 * Returns an additional MongoDB filter to restrict a Student list query
 * based on the requester's role.
 *
 *  PARENT  → { _id: { $in: [linkedStudentIds] } }
 *  Others  → {}   (no additional restriction)
 *
 * When the PARENT has no parent record or no linked students the returned
 * filter `{ _id: { $in: [] } }` intentionally matches zero documents.
 *
 * @param {{ sub: string, role: string, schoolId: string|null }} user
 * @returns {Promise<object>}
 */
export async function buildStudentFilter(user) {
  if (user.role !== 'PARENT') return {};

  const parent = await Parent.findOne({ userId: user.sub }).lean();

  if (!parent || parent.linkedStudents.length === 0) {
    return { _id: { $in: [] } };
  }

  return { _id: { $in: parent.linkedStudents.map((l) => l.studentId) } };
}

// ─── Single-resource access assertion ────────────────────────────────────────

/**
 * Verifies that a PARENT user has access to a specific student.
 * Throws 403 (not 404) to avoid leaking whether the student exists at all.
 *
 * Only call this when `req.user.role === 'PARENT'`. Other roles bypass it.
 *
 * @param {string} userId     req.user.sub (the logged-in user's ID)
 * @param {string} studentId  the :id path parameter being requested
 * @throws {Error} status 403 if not linked
 */
export async function assertStudentAccess(userId, studentId) {
  const linked = await Parent.exists({
    userId,
    'linkedStudents.studentId': studentId,
  });

  if (!linked) {
    const err = new Error('You do not have access to this student');
    err.status = 403;
    throw err;
  }
}
