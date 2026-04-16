/**
 * GET  /api/fee-plans  — paginated list of fee plans
 * POST /api/fee-plans  — create a new fee plan
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT
 *
 * Query params (GET)
 * ──────────────────
 *  academicYearId
 *  classId
 *  isActive        "true" | "false"
 *  page, limit
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny, resolveSchoolIdAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, createFeePlanSchema } from '@/validators/feeValidator';
import { listFeePlans, createFeePlan } from '@/services/feeService';

async function handler(req, res) {
  await connectDB();

  // ── GET ─────────────────────────────────────────────────────────────────────
  if (req.method === 'GET') {
    const filter = getSchoolFilterAny(req.user, req.query);
    const result = await listFeePlans({ filter, query: req.query });
    return res.status(200).json(result);
  }

  // ── POST ────────────────────────────────────────────────────────────────────
  if (req.method === 'POST') {
    const schoolId = resolveSchoolIdAny(req.user, req.body);
    const data = validate(req.body, createFeePlanSchema);
    const doc = await createFeePlan({ schoolId, data });
    return res.status(201).json({ data: doc });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT')(handler))
);
