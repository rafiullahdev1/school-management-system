/**
 * GET  /api/schools — paginated list
 * POST /api/schools — create a new school (SUPER_ADMIN only)
 */
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import School from '@/models/School';
import { withErrorHandler, getPagination } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';

// ─── Validation schema ────────────────────────────────────────────────────────

const createSchoolSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(200),
  code: z
    .string()
    .trim()
    .min(2)
    .max(12)
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,12}$/, 'Code must be 2–12 uppercase letters or digits'),
  type: z.enum(['primary', 'secondary', 'mixed']).default('mixed'),
  contactEmail: z.string().trim().email('Invalid email').optional().or(z.literal('')),
  contactPhone: z.string().trim().max(20).optional().or(z.literal('')),
  address: z
    .object({
      street: z.string().trim().optional(),
      city: z.string().trim().min(1, 'City is required'),
      state: z.string().trim().optional(),
      zip: z.string().trim().optional(),
      country: z.string().trim().optional(),
    })
    .optional(),
});

// ─── Handler ──────────────────────────────────────────────────────────────────

async function handler(req, res) {
  await connectDB();

  // ── GET: paginated list ────────────────────────────────────────────────────
  if (req.method === 'GET') {
    const { search, type, active } = req.query;
    const { page, limit, skip } = getPagination(req.query);

    const filter = {};

    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { code: { $regex: search, $options: 'i' } },
      ];
    }

    if (type) filter.type = type;

    if (active === 'all') {
      // no filter
    } else if (active === 'false') {
      filter.isActive = false;
    } else {
      filter.isActive = true;
    }

    const [data, total] = await Promise.all([
      School.find(filter).sort({ name: 1 }).skip(skip).limit(limit).select('-__v').lean(),
      School.countDocuments(filter),
    ]);

    return res.status(200).json({ data, total, page, limit, pages: Math.ceil(total / limit) });
  }

  // ── POST: create school ────────────────────────────────────────────────────
  if (req.method === 'POST') {
    const parsed = createSchoolSchema.safeParse(req.body);
    if (!parsed.success) {
      const message = parsed.error.errors.map((e) => e.message).join(', ');
      return res.status(400).json({ message });
    }

    const data = parsed.data;
    // strip empty strings so optional fields aren't stored as ""
    if (!data.contactEmail) delete data.contactEmail;
    if (!data.contactPhone) delete data.contactPhone;

    const school = await School.create(data);
    return res.status(201).json({ data: school.toObject() });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

// GET is public (used by dropdowns); POST is SUPER_ADMIN only
export default withErrorHandler(async (req, res) => {
  if (req.method === 'POST') {
    return requireAuth(requireRole('SUPER_ADMIN')(handler))(req, res);
  }
  return handler(req, res);
});
