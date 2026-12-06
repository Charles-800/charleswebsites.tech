'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  UserPlus,
  Eye,
  EyeOff,
  Lock,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';

interface AdminRegisterClientProps {
  registrationLocked: boolean;
  isAuthenticatedAdmin: boolean;
}

export default function AdminRegisterClient({
  registrationLocked,
  isAuthenticatedAdmin,
}: AdminRegisterClientProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const passwordChecks = useMemo(
    () => [
      { label: 'At least 10 characters', ok: password.length >= 10 },
      { label: 'Uppercase & lowercase letters', ok: /[A-Z]/.test(password) && /[a-z]/.test(password) },
      { label: 'At least one number', ok: /[0-9]/.test(password) },
      { label: 'At least one special character', ok: /[^A-Za-z0-9]/.test(password) },
    ],
    [password]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (password !== confirmPassword) {
      setError('Password and confirm password do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, username, email, password, confirmPassword }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Could not create administrator account.');
        return;
      }
      setSuccess(
        data.message || 'Administrator account created successfully. Redirecting to login...'
      );
      setTimeout(() => {
        router.push(isAuthenticatedAdmin ? '/admin/dashboard' : '/admin/login?registered=1');
      }, 1200);
    } catch {
      setError('Network error while creating administrator account.');
    } finally {
      setSubmitting(false);
    }
  };

  if (registrationLocked) {
    return (
      <div className="min-h-screen bg-[#0A0A0E] text-white flex items-center justify-center px-4 py-16">
        <div className="w-full max-w-md rounded-3xl border border-white/15 bg-black/70 p-8 text-center space-y-5 shadow-2xl">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E5092F]/15 border border-[#E5092F]/40 text-[#E5092F]">
            <Lock className="h-7 w-7" />
          </div>
          <h1 className="font-[family-name:var(--font-jakarta)] text-2xl font-extrabold">
            Administrator Setup Locked
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            An administrator account is already registered for Charles Websites. Public registration is disabled for security. Only a signed-in administrator can add new staff accounts from inside the dashboard.
          </p>
          <div className="pt-2 flex flex-col gap-3">
            <Link
              href="/admin/login"
              className="btn-primary-cta inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-xs font-extrabold tracking-wider text-white"
            >
              <span>Go to Administrator Login</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/" className="text-xs font-semibold text-zinc-400 hover:text-white">
              Return to Charles Websites
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0A0E] text-white flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-lg rounded-3xl border border-white/15 bg-black/70 p-7 sm:p-10 backdrop-blur-xl shadow-2xl space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#7137D8]/20 border border-[#7137D8]/40 text-[#C4A5FF]">
            <UserPlus className="h-6 w-6" />
          </div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#C4A5FF]">
            Charles Websites Security
          </p>
          <h1 className="font-[family-name:var(--font-jakarta)] text-2xl sm:text-3xl font-extrabold">
            {isAuthenticatedAdmin ? 'Add Administrator Account' : 'Create Primary Administrator'}
          </h1>
          <p className="text-xs text-zinc-400">
            {isAuthenticatedAdmin
              ? 'Create an additional administrator login for the appointment portal.'
              : 'One-time initial setup. Public registration locks permanently once this account is created.'}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2.5 rounded-xl border border-[#E5092F]/40 bg-[#E5092F]/15 p-3.5 text-xs font-semibold text-[#FF6B81]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3.5 text-xs font-semibold text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
              Full Name *
            </label>
            <input
              type="text"
              required
              placeholder="e.g., Charles Ramoya"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-sm text-white focus:border-[#7137D8] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                Username *
              </label>
              <input
                type="text"
                required
                placeholder="charles.admin"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-sm text-white focus:border-[#7137D8] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                Email Address *
              </label>
              <input
                type="email"
                required
                placeholder="ramoyacharles920@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-sm text-white focus:border-[#7137D8] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
              Password *
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                placeholder="Strong password (10+ characters)"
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
            <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
              {passwordChecks.map((rule) => (
                <div
                  key={rule.label}
                  className={`flex items-center gap-1.5 ${
                    rule.ok ? 'text-emerald-400' : 'text-zinc-500'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>{rule.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
              Confirm Password *
            </label>
            <div className="relative">
              <input
                type={showConfirm ? 'text' : 'password'}
                required
                placeholder="Re-enter password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 pr-11 text-sm text-white focus:border-[#7137D8] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary-cta w-full inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-xs font-extrabold tracking-wider text-white disabled:opacity-50 cursor-pointer"
          >
            <span>{submitting ? 'Creating Account...' : 'Create Administrator Account'}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="text-center text-xs text-zinc-400 pt-2 border-t border-white/10">
          Already have an account?{' '}
          <Link href="/admin/login" className="font-bold text-[#C4A5FF] hover:underline">
            Sign in here
          </Link>
        </div>
      </div>
    </div>
  );
}
