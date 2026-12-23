'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { showError } from '@/lib/toast';
import { invalidateQueryCache } from '@/lib/use-cached-query';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await api.login(email, password);
      invalidateQueryCache();
      localStorage.setItem('ems_token', res.accessToken);
      localStorage.setItem('ems_user', JSON.stringify(res.user));
      const role = res.user?.role;
      if (role === 'PRODUCTION_TEAM' || role === 'INVENTORY_TEAM') {
        router.push('/production/dashboard');
      } else {
        router.push('/dashboard');
      }
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Login failed';
      setError(message);
      showError(err, 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f4f6f9] p-6">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset, no optimisation needed */}
          <img
            src="/brand/rajfoods-logo-512.png"
            alt="Raj Foods"
            width={112}
            height={112}
            className="mx-auto mb-4 h-28 w-28 object-contain"
          />
          <h1 className="text-2xl font-bold text-slate-800">Raj Foods EMS</h1>
          <p className="mt-1 text-sm text-slate-500">Export Management System</p>
        </div>

        <form onSubmit={handleSubmit} autoComplete="off" className="ems-card space-y-5 p-6">
          <h2 className="text-lg font-semibold text-slate-800">Sign in</h2>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
          )}

          <div>
            <label className="ems-label">Email</label>
            <input
              className="ems-input"
              type="email"
              name="ems_user_email"
              id="ems_user_email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              autoComplete="off"
              required
            />
          </div>
          <div>
            <label className="ems-label">Password</label>
            <input
              className="ems-input"
              type="password"
              name="ems_user_password"
              id="ems_user_password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="new-password"
              required
            />
          </div>
          <button type="submit" disabled={loading} className="ems-btn-primary w-full py-3">
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
