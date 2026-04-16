/**
 * GET /api/tenant-demo
 *
 * Reference implementation that demonstrates and verifies tenant isolation.
 * Not a production endpoint — safe to keep as a smoke-test route.
 *
 * What it proves
 * ──────────────
 *  1. requireTenant injects req.schoolId automatically.
 *  2. SCHOOL_ADMIN / TEACHER / RECEPTION always get their own school's data.
 *  3. SUPER_ADMIN sees all schools, or can scope via ?schoolId=.
 *  4. A user without a school assignment receives 403 before the handler runs.
 *  5. Cross-school leakage is impossible — every query is gated by schoolId.
 *
 * Response shape
 * ──────────────
 *  {
 *    tenantId:   string | null,   // the resolved schoolId (null for unscoped SUPER_ADMIN)
 *    role:       string,          // caller's role
 *    isSuperAdmin: boolean,
 *    school:     object | null,   // School doc when tenantId is set
 *    counts: {                    // document counts scoped to this tenant
 *      students:  number,
 *      teachers:  number,
 *      classes:   number,
 *    },
 *  }
 *
 * Role access: all authenticated roles
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler } from '@/lib/helpers';
import { requireTenant } from '@/middlewares/requireTenant';
import { requireRole } from '@/middlewares/requireRole';
import School from '@/models/School';
import Student from '@/models/Student';
import Teacher from '@/models/Teacher';
import Class from '@/models/Class';

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  const { schoolId, user } = req;
  const isSuperAdmin = user.role === 'SUPER_ADMIN';

  // ── Build the schoolId filter ────────────────────────────────────────────
  //
  // schoolId is already correctly resolved by requireTenant:
  //   • non-SUPER_ADMIN  → always their own school (string)
  //   • SUPER_ADMIN      → ?schoolId= param if provided, else null
  //
  // When schoolId is null (SUPER_ADMIN, no param) we intentionally return
  // aggregate counts across ALL schools so the demo is still informative.
  //
  const filter = schoolId ? { schoolId } : {};

  // ── Run queries in parallel ──────────────────────────────────────────────
  const [school, studentCount, teacherCount, classCount] = await Promise.all([
    // Fetch the school document only when scoped to a single tenant
    schoolId
      ? School.findById(schoolId).select('name code plan subscriptionStatus settings').lean()
      : null,

    Student.countDocuments(filter),
    Teacher.countDocuments(filter),
    Class.countDocuments(filter),
  ]);

  // ── Verify isolation: if the requested schoolId resolves to nothing, ──────
  // the school no longer exists or the user was forged.
  if (schoolId && !school) {
    return res.status(404).json({
      message: 'School not found or access denied',
      code: 'SCHOOL_NOT_FOUND',
    });
  }

  return res.status(200).json({
    tenantId: schoolId ?? null,
    role: user.role,
    isSuperAdmin,
    school,
    counts: {
      students: studentCount,
      teachers: teacherCount,
      classes: classCount,
    },
    // Isolation proof: these values are ONLY ever scoped to this tenant.
    // A SCHOOL_ADMIN from School A will never see School B's counts.
    _isolationNote: schoolId
      ? `All counts are scoped to schoolId: ${schoolId}`
      : 'SUPER_ADMIN unscoped view — counts span all schools',
  });
}

// ── Middleware chain ─────────────────────────────────────────────────────────
//
// requireTenant  → verifies JWT, injects req.schoolId
// requireRole    → allows all standard roles (SUPER_ADMIN down to STUDENT)
//
export default withErrorHandler(
  requireTenant(
    requireRole(
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'ACCOUNTANT',
      'TEACHER',
      'RECEPTION',
      'PARENT',
      'STUDENT'
    )(handler)
  )
);
