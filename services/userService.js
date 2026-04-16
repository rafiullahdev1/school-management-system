/**
 * User service — business logic layer between API routes and the User model.
 */
import User from '@/models/User';
import { hashPassword } from '@/lib/auth';
import { getPagination } from '@/lib/helpers';

/**
 * List users with optional role filter and pagination.
 */
export async function listUsers({ role, page, limit } = {}) {
  const filter = role ? { role } : {};
  const { skip, limit: take, page: currentPage } = getPagination({ page, limit });

  const [data, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(take).lean(),
    User.countDocuments(filter),
  ]);

  return { data, total, page: currentPage, limit: take };
}

/**
 * Find a single user by ID.
 */
export async function getUserById(id) {
  const user = await User.findById(id).lean();
  if (!user) {
    const err = new Error('User not found');
    err.status = 404;
    throw err;
  }
  return user;
}

/**
 * Create a new user (hashes password before saving).
 * Accepts `password` (plain text) and stores it as `passwordHash`.
 */
export async function createUser({ name, email, password, role, schoolId }) {
  const passwordHash = await hashPassword(password);
  const user = await User.create({ name, email, passwordHash, role, schoolId });
  return user.toObject();
}

/**
 * Soft-delete (deactivate) a user.
 */
export async function deactivateUser(id) {
  const user = await User.findByIdAndUpdate(id, { isActive: false }, { new: true });
  if (!user) {
    const err = new Error('User not found');
    err.status = 404;
    throw err;
  }
  return user;
}
