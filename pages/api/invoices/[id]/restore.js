/**
 * POST /api/invoices/:id/restore
 *
 * Restore a soft-deleted invoice.
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT
 *
 * Response 200: restored Invoice document (fully populated)
 *
 * Errors:
 *   404 — invoice not found or not currently soft-deleted
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { restoreInvoice } from '@/services/feeService';

async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { id } = req.query;
  const filter = getSchoolFilterAny(req.user, req.query);

  const doc = await restoreInvoice({ id, filter });
  return res.status(200).json({ data: doc });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT')(handler))
);
