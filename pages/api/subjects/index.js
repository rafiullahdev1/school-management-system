/**
 * /api/subjects
 *
 * GET  — paginated list  (search on name|code, classId, isOptional filter)
 * POST — create a new subject
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, resolveSchoolId, getSchoolFilter } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, createSubjectSchema } from '@/validators/masterDataValidator';
import { listSubjects, createSubject } from '@/services/subjectService';

async function handler(req, res) {
  await connectDB();

  if (req.method === 'GET') {
    const filter = getSchoolFilter(req.user, req.query);
    const result = await listSubjects({ filter, query: req.query });
    return res.status(200).json(result);
  }

  if (req.method === 'POST') {
    const schoolId = resolveSchoolId(req.user, req.body);
    const data = validate(req.body, createSubjectSchema);
    const doc = await createSubject({ schoolId, data });
    return res.status(201).json({ data: doc });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
