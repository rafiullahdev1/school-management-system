/**
 * /api/classes
 *
 * GET  — paginated list  (search)
 * POST — create a new class
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, resolveSchoolId, getSchoolFilter } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, createClassSchema } from '@/validators/masterDataValidator';
import { listClasses, createClass } from '@/services/classService';

async function handler(req, res) {
  await connectDB();

  if (req.method === 'GET') {
    const filter = getSchoolFilter(req.user, req.query);
    const result = await listClasses({ filter, query: req.query });
    return res.status(200).json(result);
  }

  if (req.method === 'POST') {
    const schoolId = resolveSchoolId(req.user, req.body);
    const data = validate(req.body, createClassSchema);
    const doc = await createClass({ schoolId, data });
    return res.status(201).json({ data: doc });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
