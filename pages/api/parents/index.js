/**
 * /api/parents
 *
 * GET  — paginated list with search
 * POST — create a parent record
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | RECEPTION
 *
 * School scoping
 * ──────────────
 *  SUPER_ADMIN  → optional ?schoolId= (GET) / required body.schoolId (POST)
 *  Others       → always scoped to their JWT schoolId
 *
 * Query params (GET)
 * ──────────────────
 *  search   partial match on fullName, phone, or email
 *  page     default 1
 *  limit    default 20, max 100
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter, resolveSchoolId } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, createParentSchema } from '@/validators/parentValidator';
import { listParents, createParent } from '@/services/parentService';

async function handler(req, res) {
  await connectDB();

  if (req.method === 'GET') {
    const filter = getSchoolFilter(req.user, req.query);
    const result = await listParents({ filter, query: req.query });
    return res.status(200).json(result);
  }

  if (req.method === 'POST') {
    const schoolId = resolveSchoolId(req.user, req.body);
    const data = validate(req.body, createParentSchema);
    const doc = await createParent({ schoolId, data });
    return res.status(201).json({ data: doc });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'RECEPTION')(handler))
);
