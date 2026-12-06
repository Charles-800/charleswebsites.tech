'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  KeyRound,
  Mail,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';

interface AdminForgotPasswordClientProps {
  initialEmail: string;
  initialToken: string;
}

export default function AdminForgotPasswordClient({
  initialEmail,
  initialToken,
}: AdminForgotPasswordClientProps) {
  const router = useRouter();
  const [step, setStep] = useState<'request' | 'verify'>(
    initialEmail && initialToken ? 'verify' : 'request'
  );
  const [email, setEmail] = useState(initialEmail);
  const [codeOrToken, setCodeOrToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const passwordChecks = useMemo(
    () => [
      { label: 'At least 10 characters', ok: newPassword.length >= 10 },
      { label: 'Uppercase & lowercase', ok: /[A-Z]/.test(newPassword) && /[a-z]/.test(newPassword) },
      { label: 'Includes a number', ok: /[0-9]/.test(newPassword) },
      { label: 'Includes a symbol', ok: /[^A-Za-z0-9]/.test(newPassword) },
    ],
    [newPassword]
  );

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Could not initiate password recovery.');
        return;
      }
      setInfo(data.message);
      setStep('verify');
    } catch {
      setError('Network error while requesting verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          codeOrToken,
          newPassword,
          confirmPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Password reset failed.');
        return;
      }
      setInfo(data.message);
      setTimeout(() => {
        router.push('/admin/login?reset=1');
      }, 1200);
    } catch {
      setError('Network error while updating password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0A0E] text-white flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-md rounded-3xl border border-white/15 bg-black/75 p-7 sm:p-10 backdrop-blur-xl shadow-2xl space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E5092F]/15 border border-[#E5092F]/40 text-[#FF6B81]">
            <KeyRound className="h-6 w-6" />
          </div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#C4A5FF]">
            Account Recovery
          </p>
          <h1 className="font-[family-name:var(--font-jakarta)] text-2xl font-extrabold">
            {step === 'request' ? 'Forgot Administrator Password' : 'Verify Code & Create Password'}
          </h1>
          <p className="text-xs text-zinc-400">
            {step === 'request'
              ? 'Enter your registered administrator email to receive a single-use 6-digit verification code.'
              : 'Enter the single-use verification code sent to your email along with your new password.'}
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

        {info && (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3.5 text-xs font-semibold text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{info}</span>
          </div>
        )}

        {step === 'request' ? (
          <form onSubmit={handleRequestCode} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                Registered Email Address *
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

            <button
              type="submit"
              disabled={loading}
              className="btn-primary-cta w-full inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-xs font-extrabold tracking-wider text-white disabled:opacity-50 cursor-pointer"
            >
              <Mail className="h-4 w-4" />
              <span>{loading ? 'Sending Code...' : 'Send Verification Code'}</span>
            </button>

            <button
              type="button"
              onClick={() => setStep('verify')}
              className="w-full text-center text-xs font-semibold text-[#C4A5FF] hover:underline cursor-pointer"
            >
              Already have a verification code? Enter it here
            </button>
          </form>
        ) : (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                Registered Email *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-sm text-white focus:border-[#7137D8] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                6-Digit Verification Code or Reset Token *
              </label>
              <input
                type="text"
                required
                placeholder="e.g., 482910"
                value={codeOrToken}
                onChange={(e) => setCodeOrToken(e.target.value)}
                className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 font-mono text-sm text-white focus:border-[#7137D8] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                New Password *
              </label>
              <div className="relative">
                <input
                  type={showNew ? 'text' : 'password'}
                  required
                  placeholder="Enter new strong password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 pr-11 text-sm text-white focus:border-[#7137D8] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                  aria-label={showNew ? 'Hide password' : 'Show password'}
                >
                  {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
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
                Confirm New Password *
              </label>
              <input
                type={showNew ? 'text' : 'password'}
                required
                placeholder="Confirm new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-sm text-white focus:border-[#7137D8] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary-cta w-full inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-xs font-extrabold tracking-wider text-white disabled:opacity-50 cursor-pointer"
            >
              <span>{loading ? 'Resetting Password...' : 'Save New Password'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setStep('request')}
              className="w-full text-center text-xs text-zinc-400 hover:text-white cursor-pointer"
            >
              ← Request a new verification code
            </button>
          </form>
        )}

        <div className="text-center text-xs text-zinc-400 pt-2 border-t border-white/10">
          <Link href="/admin/login" className="font-bold text-[#C4A5FF] hover:underline">
            Back to Administrator Login
          </Link>
        </div>
      </div>
    </div>
  );
}
