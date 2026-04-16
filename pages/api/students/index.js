/**
 * /api/students
 *
 * GET  — paginated list with search + filters
 * POST — enrol a new student
 *
 * Role access
 * ───────────
 *  GET:  SUPER_ADMIN | SCHOOL_ADMIN | RECEPTION | TEACHER | PARENT
 *  POST: SUPER_ADMIN | SCHOOL_ADMIN | RECEPTION
 *        (TEACHER / PARENT receive 403 on write attempts)
 *
 * School scoping
 * ──────────────
 *  SUPER_ADMIN   → optional ?schoolId= (GET) / required body.schoolId (POST)
 *  All others    → always scoped to their JWT schoolId
 *
 * Role filtering (GET)
 * ────────────────────
 *  PARENT        → further restricted to their linked students only
 *                  (via buildStudentFilter from lib/roleFilter.js)
 *
 * Query params (GET)
 * ──────────────────
 *  search         partial match on fullName or admissionNo
 *  status         ACTIVE | TRANSFERRED | ALUMNI | DROPPED
 *  gender         MALE | FEMALE | OTHER
 *  classId        filter to a specific class
 *  sectionId      filter to a specific section
 *  academicYearId filter to a specific academic year
 *  page           default 1
 *  limit          default 20, max 100
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny, resolveSchoolIdAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, createStudentSchema } from '@/validators/studentValidator';
import { listStudents, createStudent } from '@/services/studentService';
import { buildStudentFilter } from '@/lib/roleFilter';
import { logAudit, AUDIT_ACTIONS } from '@/lib/auditLog';

// Roles allowed to write (create/update/delete)
const WRITE_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'RECEPTION'];

async function handler(req, res) {
  await connectDB();

  if (req.method === 'GET') {
    const schoolFilter = getSchoolFilterAny(req.user, req.query);
    const roleFilter = await buildStudentFilter(req.user);
    const filter = { ...schoolFilter, ...roleFilter };
    const result = await listStudents({ filter, query: req.query });
    return res.status(200).json(result);
  }

  if (req.method === 'POST') {
    if (!WRITE_ROLES.includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
    }
    const schoolId = resolveSchoolIdAny(req.user, req.body);
    const data = validate(req.body, createStudentSchema);
    const doc = await createStudent({ schoolId, createdBy: req.user.sub, data });

    logAudit(req, {
      action: AUDIT_ACTIONS.STUDENT_CREATED,
      targetModel: 'Student',
      targetId: doc._id,
      schoolId,
      after: { admissionNo: doc.admissionNo, fullName: doc.fullName, status: doc.status },
    });

    return res.status(201).json({ data: doc });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'RECEPTION', 'TEACHER', 'PARENT')(handler))
);
