/**
 * /api/academic-years
 *
 * GET  — paginated list  (search, isActive filter)
 * POST — create a new academic year
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 * schoolId resolution:
 *   SCHOOL_ADMIN  → taken from JWT (cannot be overridden)
 *   SUPER_ADMIN   → must supply schoolId in request body
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, resolveSchoolId, getSchoolFilter } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, createAcademicYearSchema } from '@/validators/masterDataValidator';
import { listAcademicYears, createAcademicYear } from '@/services/academicYearService';

async function handler(req, res) {
  await connectDB();

  if (req.method === 'GET') {
    const filter = getSchoolFilter(req.user, req.query);
    const result = await listAcademicYears({ filter, query: req.query });
    return res.status(200).json(result);
  }

  if (req.method === 'POST') {
    const schoolId = resolveSchoolId(req.user, req.body);
    const data = validate(req.body, createAcademicYearSchema);
    const doc = await createAcademicYear({ schoolId, data });
    return res.status(201).json({ data: doc });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
