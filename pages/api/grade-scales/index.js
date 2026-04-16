/**
 * /api/grade-scales
 *
 * GET  — list all grade scales for the school
 * POST — create a new grade scale
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 *
 * POST body:
 * {
 *   "name":      "Standard Scale",
 *   "isDefault": true,
 *   "ranges": [
 *     { "minPercentage": 90, "maxPercentage": 100, "grade": "A+",
 *       "gradePoint": 4.0, "remark": "Outstanding" },
 *     ...
 *   ]
 * }
 *
 * Setting isDefault: true on a new scale automatically un-sets any existing
 * default for the school (enforced by the partial unique index — a 409 means
 * the service needs to clear the old default first).
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter, resolveSchoolId } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, createGradeScaleSchema } from '@/validators/gradeScaleValidator';
import GradeScale from '@/models/GradeScale';
import { listGradeScales, createGradeScale } from '@/services/gradeScaleService';

async function handler(req, res) {
  await connectDB();

  if (req.method === 'GET') {
    const filter = getSchoolFilter(req.user, req.query);
    const data = await listGradeScales(filter);
    return res.status(200).json({ data });
  }

  if (req.method === 'POST') {
    const schoolId = resolveSchoolId(req.user, req.body);
    const body = validate(req.body, createGradeScaleSchema);
    const doc = await createGradeScale({ schoolId, body });
    return res.status(201).json({ data: doc });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
