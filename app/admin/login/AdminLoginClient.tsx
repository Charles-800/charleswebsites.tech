'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  Lock,
  UserPlus,
} from 'lucide-react';

interface AdminLoginClientProps {
  hasAdmin: boolean;
  justRegistered: boolean;
  justReset: boolean;
}

export default function AdminLoginClient({
  hasAdmin,
  justRegistered,
  justReset,
}: AdminLoginClientProps) {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password, rememberMe }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Invalid login credentials.');
        return;
      }
      router.push('/admin/dashboard');
      router.refresh();
    } catch {
      setError('Network error while signing in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0A0E] text-white flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-md rounded-3xl border border-white/15 bg-black/75 p-7 sm:p-10 backdrop-blur-xl shadow-2xl space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#7137D8]/20 border border-[#7137D8]/40 text-[#C4A5FF]">
            <Lock className="h-6 w-6" />
          </div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#C4A5FF]">
            Charles Websites Admin Portal
          </p>
          <h1 className="font-[family-name:var(--font-jakarta)] text-2xl sm:text-3xl font-extrabold">
            Administrator Sign In
          </h1>
          <p className="text-xs text-zinc-400">
            Access client consultation requests, schedule controls, and calendar approvals.
          </p>
        </div>

        {!hasAdmin && (
          <div className="rounded-2xl border border-[#7137D8]/40 bg-[#7137D8]/15 p-4 text-xs space-y-2">
            <p className="font-bold text-[#C4A5FF] flex items-center gap-1.5">
              <UserPlus className="h-4 w-4" />
              First-Time Setup Required
            </p>
            <p className="text-zinc-300">
              No administrator account exists yet. Create your primary administrator account first.
            </p>
            <Link
              href="/admin/register"
              className="inline-flex items-center gap-1.5 font-bold text-white underline underline-offset-4 hover:text-[#C4A5FF]"
            >
              <span>Create Administrator Account</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}

        {justRegistered && (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3.5 text-xs font-semibold text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Administrator account created! Please sign in below.</span>
          </div>
        )}

        {justReset && (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3.5 text-xs font-semibold text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Password updated successfully! Sign in with your new password.</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2.5 rounded-xl border border-[#E5092F]/40 bg-[#E5092F]/15 p-3.5 text-xs font-semibold text-[#FF6B81]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label
              htmlFor="login-identifier"
              className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5"
            >
              Username or Email *
            </label>
            <input
              id="login-identifier"
              type="text"
              required
              autoComplete="username"
              placeholder="Username or email address"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-sm text-white focus:border-[#7137D8] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5"
            >
              Password *
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 pr-11 text-sm text-white focus:border-[#7137D8] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs pt-1">
            <label className="inline-flex items-center gap-2 text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-white/20 bg-black text-[#7137D8] focus:ring-[#7137D8]"
              />
              <span>Remember me (30 days)</span>
            </label>

            <Link
              href="/admin/forgot-password"
              className="font-semibold text-[#C4A5FF] hover:underline"
            >
              Forgot password?
            </Link>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary-cta w-full inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-xs font-extrabold tracking-wider text-white disabled:opacity-50 cursor-pointer"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>{loading ? 'Signing In...' : 'Login to Dashboard'}</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 pt-2 border-t border-white/10">
          <Link href="/" className="hover:text-zinc-300">
            ← Return to charleswebsites.tech
          </Link>
          <Link href="/client-portal" className="font-semibold text-[#C4A5FF] hover:underline">
            Client Portal →
          </Link>
        </div>
      </div>
    </div>
  );
}
