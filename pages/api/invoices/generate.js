/**
 * POST /api/invoices/generate
 *
 * Auto-generate one invoice per ACTIVE student in a class using a fee plan.
 * Already-existing invoices for the same period are silently skipped.
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT
 *
 * Body:
 *   feePlanId   required  — active fee plan to use
 *   month       optional* — YYYY-MM (monthly billing)
 *   termId      optional* — term ObjectId (term-based billing)
 *   dueDate     required  — YYYY-MM-DD
 *   sectionId   optional  — limit to one section; omit for all sections
 *
 * * exactly one of month / termId is required
 *
 * Response:
 *   { total, created, skipped, errors }
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, resolveSchoolIdAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, generateInvoicesSchema } from '@/validators/feeValidator';
import { generateInvoicesForClass } from '@/services/feeService';

async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const schoolId = resolveSchoolIdAny(req.user, req.body);
  const data = validate(req.body, generateInvoicesSchema);

  const result = await generateInvoicesForClass({ schoolId, ...data });

  // 207 Multi-Status is thrown by the service when some invoices failed;
  // success returns 200 (creation batch rather than a single resource).
  return res.status(200).json({ data: result });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT')(handler))
);
