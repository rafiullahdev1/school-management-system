import { useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import axios from 'axios';
import InputField from '@/components/forms/InputField';

export default function ResetPasswordPage() {
  const router = useRouter();
  const { token } = router.query;
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.password !== form.confirm) {
      return setError('Passwords do not match');
    }
    if (!token) {
      return setError('Missing reset token. Please use the link from your email.');
    }
    setLoading(true);
    setError('');
    try {
      await axios.post('/api/auth/reset-password', { token, password: form.password });
      setSuccess(true);
      setTimeout(() => router.replace('/auth/login'), 2000);
    } catch (err) {
      setError(err.response?.data?.message || 'Reset failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-gray-900">Set new password</h1>
          <p className="text-gray-500 mt-1 text-sm">Choose a strong password.</p>
        </div>

        <div className="card">
          {success ? (
            <div className="text-center">
              <p className="text-sm text-green-700 bg-green-50 p-3 rounded-lg mb-4">
                Password reset successfully! Redirecting to login…
              </p>
              <Link href="/auth/login" className="text-primary-600 hover:underline text-sm">
                Go to login
              </Link>
            </div>
          ) : (
            <>
              {error && (
                <div className="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>
              )}
              <form onSubmit={handleSubmit} className="space-y-4">
                <InputField
                  label="New password"
                  name="password"
                  type="password"
                  value={form.password}
                  onChange={handleChange}
                  placeholder="••••••••"
                  required
                />
                <InputField
                  label="Confirm password"
                  name="confirm"
                  type="password"
                  value={form.confirm}
                  onChange={handleChange}
                  placeholder="••••••••"
                  required
                />
                <button type="submit" disabled={loading || !token} className="btn-primary w-full">
                  {loading ? 'Saving…' : 'Reset password'}
                </button>
              </form>
              <p className="mt-4 text-center text-sm text-gray-500">
                <Link href="/auth/login" className="text-primary-600 hover:underline">
                  Back to sign in
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

ResetPasswordPage.noLayout = true;
