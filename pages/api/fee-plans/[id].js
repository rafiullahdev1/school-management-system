/**
 * GET    /api/fee-plans/:id  — fetch a single fee plan
 * PATCH  /api/fee-plans/:id  — update name / items / isActive
 * DELETE /api/fee-plans/:id  — remove a fee plan
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny, resolveSchoolIdAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, updateFeePlanSchema } from '@/validators/feeValidator';
import { getFeePlanById, updateFeePlan, deleteFeePlan } from '@/services/feeService';

async function handler(req, res) {
  await connectDB();

  const { id } = req.query;
  const filter = getSchoolFilterAny(req.user, req.query);

  // ── GET ─────────────────────────────────────────────────────────────────────
  if (req.method === 'GET') {
    const doc = await getFeePlanById({ id, filter });
    return res.status(200).json({ data: doc });
  }

  // ── PATCH ───────────────────────────────────────────────────────────────────
  if (req.method === 'PATCH') {
    const data = validate(req.body, updateFeePlanSchema);
    const doc = await updateFeePlan({ id, filter, data });
    return res.status(200).json({ data: doc });
  }

  // ── DELETE ──────────────────────────────────────────────────────────────────
  if (req.method === 'DELETE') {
    await deleteFeePlan({ id, filter });
    return res.status(204).end();
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT')(handler))
);
