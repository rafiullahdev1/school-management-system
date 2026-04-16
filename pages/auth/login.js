/**
 * /auth/login
 *
 * Login form using:
 *   • React Hook Form — performant, zero re-renders per keystroke
 *   • @hookform/resolvers/zod — schema-driven validation (no manual checks)
 *   • Axios — posts credentials, receives accessToken
 *   • lib/apiClient.setAccessToken — stores token in memory for all subsequent calls
 */
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import { loginSchema } from '@/validators/authValidator';
import { setAccessToken } from '@/lib/apiClient';

export default function LoginPage() {
  const router = useRouter();
  const redirectTo = router.query.from ?? '/dashboard';

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  // ── Submit handler ──────────────────────────────────────────────────────────
  const onSubmit = async (data) => {
    try {
      const res = await axios.post('/api/auth/login', data, { withCredentials: true });
      // Store access token in memory; refresh cookie is set by the server
      setAccessToken(res.data.accessToken);
      router.replace(redirectTo);
    } catch (err) {
      const serverMsg = err.response?.data?.message;
      // Map server field errors (Zod details) onto individual fields when present
      const details = err.response?.data?.details ?? {};
      if (Object.keys(details).length > 0) {
        Object.entries(details).forEach(([field, messages]) => {
          setError(field, { message: messages[0] });
        });
      } else {
        // Generic error shown at the top of the form
        setError('root', { message: serverMsg ?? 'Login failed — please try again.' });
      }
    }
  };

  // ── Helpers ─────────────────────────────────────────────────────────────────
  const fieldClass = (name) => `input ${errors[name] ? 'border-red-400 focus:ring-red-400' : ''}`;

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-md">
        {/* ── Logo / heading ───────────────────────────────────────────────── */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-primary-600 mb-4">
            <span className="text-white text-2xl font-bold select-none">S</span>
          </div>
          <h1 className="text-2xl font-bold text-gray-900">School Management</h1>
          <p className="text-gray-500 mt-1 text-sm">Sign in to your account</p>
        </div>

        {/* ── Card ─────────────────────────────────────────────────────────── */}
        <div className="card">
          {/* Root-level server error (wrong credentials, deactivated, etc.) */}
          {errors.root && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700"
            >
              <AlertIcon className="h-4 w-4 mt-0.5 shrink-0" />
              {errors.root.message}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            {/* ── Email ─────────────────────────────────────────────────────── */}
            <div>
              <label htmlFor="email" className="label">
                Email address{' '}
                <span className="text-red-500" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@school.edu"
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? 'email-error' : undefined}
                className={fieldClass('email')}
                {...register('email')}
              />
              {errors.email && (
                <p id="email-error" role="alert" className="mt-1 text-xs text-red-600">
                  {errors.email.message}
                </p>
              )}
            </div>

            {/* ── Password ──────────────────────────────────────────────────── */}
            <div>
              <label htmlFor="password" className="label">
                Password{' '}
                <span className="text-red-500" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                aria-invalid={!!errors.password}
                aria-describedby={errors.password ? 'password-error' : undefined}
                className={fieldClass('password')}
                {...register('password')}
              />
              {errors.password && (
                <p id="password-error" role="alert" className="mt-1 text-xs text-red-600">
                  {errors.password.message}
                </p>
              )}
            </div>

            {/* ── Remember me + forgot password ─────────────────────────────── */}
            <div className="flex items-center justify-between text-sm">
              <label className="flex cursor-pointer select-none items-center gap-2 text-gray-600">
                <input type="checkbox" className="rounded border-gray-300" />
                Remember me
              </label>
              <Link href="/auth/forgot" className="text-primary-600 hover:underline">
                Forgot password?
              </Link>
            </div>

            {/* ── Submit ────────────────────────────────────────────────────── */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {isSubmitting && <SpinnerIcon className="h-4 w-4 animate-spin" />}
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

LoginPage.noLayout = true;

// ─── Inline icons (no extra package needed) ───────────────────────────────────

function AlertIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
      />
    </svg>
  );
}

function SpinnerIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 00-8 8h4z"
      />
    </svg>
  );
}
