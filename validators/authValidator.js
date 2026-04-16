import { z } from 'zod';
import { ROLES } from '@/lib/roles';

// ─── Reusable field rules ─────────────────────────────────────────────────────

const emailField = z.string().trim().email('Invalid email address').toLowerCase();

const newPasswordField = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be 72 characters or fewer') // bcrypt max input length
  .regex(/[A-Z]/, 'Must contain at least one uppercase letter')
  .regex(/[0-9]/, 'Must contain at least one number');

// ─── Schemas ──────────────────────────────────────────────────────────────────

export const loginSchema = z.object({
  email: emailField,
  // Login only checks the stored hash — no strength rules needed here
  password: z.string().min(1, 'Password is required'),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  email: emailField,
  password: newPasswordField,
  role: z.enum(ROLES, { errorMap: () => ({ message: 'Invalid role' }) }).default('STUDENT'),
  schoolId: z.string().optional().nullable(), // ObjectId string from client
});

export const forgotSchema = z.object({
  email: emailField,
});

export const resetSchema = z
  .object({
    token: z.string().min(1, 'Reset token is required'),
    password: newPasswordField,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

// ─── Validator helper ─────────────────────────────────────────────────────────

/**
 * Validate `data` against a Zod `schema`.
 * On failure, throws an error with status 400 and fieldErrors attached so that
 * `withErrorHandler` can forward them to the client.
 *
 * @template T
 * @param {unknown} data
 * @param {import('zod').ZodType<T>} schema
 * @returns {T} parsed (and type-coerced) data
 */
export function validate(data, schema) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const err = new Error('Validation failed');
    err.status = 400;
    err.details = result.error.flatten().fieldErrors;
    throw err;
  }
  return result.data;
}
