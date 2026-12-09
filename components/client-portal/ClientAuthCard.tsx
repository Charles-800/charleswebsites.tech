'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  FolderKanban,
  FileText,
  MessageSquare,
} from 'lucide-react';
import type { ClientPortalWorkspaceData } from './types';

interface ClientAuthCardProps {
  onAuthenticated: (workspace: ClientPortalWorkspaceData, accessToken: string) => void;
}

export default function ClientAuthCard({ onAuthenticated }: ClientAuthCardProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const endpoint =
        mode === 'login' ? '/api/client-portal/auth/login' : '/api/client-portal/auth/register';
      const payload =
        mode === 'login'
          ? { email, password, rememberMe }
          : { fullName, company, phone, email, password, confirmPassword, rememberMe };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok || !data.ok || !data.workspace || !data.accessToken) {
        setError(data.error || 'Unable to authenticate client portal session.');
        return;
      }

      onAuthenticated(data.workspace as ClientPortalWorkspaceData, String(data.accessToken));
    } catch {
      setError('Network error while connecting to Charles Websites Client Portal.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="min-h-[calc(100vh-88px)] bg-[#F7F7F9] py-12 sm:py-16 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1140px] grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left: Workspace Value Overview */}
        <div className="lg:col-span-6 space-y-6 pt-2">
          <div className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-[#7137D8]">
              Charles Websites Client Workspace
            </p>
            <h1 className="font-[family-name:var(--font-jakarta)] text-3xl sm:text-4xl font-extrabold tracking-tight text-[#151515]">
              Track every build milestone, deliverable, and invoice in one secure place.
            </h1>
            <p className="text-sm sm:text-base leading-relaxed text-[#686868]">
              Sign in with your registered client credentials or activate your workspace below to
              review live staging links, approve deliverables, download official PDF invoices, and
              message our engineering team directly.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            {[
              {
                icon: <FolderKanban className="h-4 w-4 text-[#7137D8]" />,
                title: 'Milestone Roadmap',
                desc: 'Follow active sprints, target launch dates, and live engineering completion.',
              },
              {
                icon: <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />,
                title: 'Deliverable Sign-Off',
                desc: 'Inspect staging builds and approve deliverables or request targeted revisions.',
              },
              {
                icon: <FileText className="h-4 w-4 text-[#E5092F]" />,
                title: 'Official PDF Invoices',
                desc: 'Review itemized KES billing history and download signed PDF statements anytime.',
              },
              {
                icon: <MessageSquare className="h-4 w-4 text-[#7137D8]" />,
                title: 'Direct Dev Channel',
                desc: 'Communicate directly with the Charles Websites engineering team on your build.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-[#E8E8EC] bg-white p-5 space-y-2"
              >
                <div className="flex items-center gap-2 font-[family-name:var(--font-jakarta)] text-sm font-bold text-[#151515]">
                  {item.icon}
                  <span>{item.title}</span>
                </div>
                <p className="text-xs leading-relaxed text-[#686868]">{item.desc}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[#686868]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#151515]">
              <ShieldCheck className="h-4 w-4 text-[#7137D8]" />
              Encrypted password storage &amp; isolated client records
            </span>
            <Link href="/book-appointment" className="font-bold text-[#7137D8] hover:underline">
              Need a discovery call? Book consultation →
            </Link>
          </div>
        </div>

        {/* Right: Auth Card */}
        <div className="lg:col-span-6">
          <div className="rounded-2xl border border-[#E8E8EC] bg-white p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex items-center justify-between gap-4 border-b border-[#E8E8EC] pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#7137D8]/10 text-[#7137D8]">
                  <Lock className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-[family-name:var(--font-jakarta)] text-lg font-extrabold text-[#151515]">
                    {mode === 'login' ? 'Client Sign In' : 'Activate Client Account'}
                  </h2>
                  <p className="text-xs text-[#686868]">
                    {mode === 'login'
                      ? 'Access your active projects and invoices'
                      : 'Set up your private Charles Websites workspace'}
                  </p>
                </div>
              </div>
            </div>

            {/* Mode Switcher */}
            <div
              className="grid grid-cols-2 rounded-xl border border-[#E8E8EC] bg-[#F7F7F9] p-1"
              role="tablist"
              aria-label="Client authentication mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`rounded-lg py-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white text-[#151515] shadow-xs'
                    : 'text-[#686868] hover:text-[#151515]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`rounded-lg py-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white text-[#151515] shadow-xs'
                    : 'text-[#686868] hover:text-[#151515]'
                }`}
              >
                Activate Account
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-[#E5092F]/30 bg-[#E5092F]/5 p-3.5 text-xs font-semibold text-[#B91C1C]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="client-fullname"
                        className="block text-xs font-bold text-[#151515] mb-1.5"
                      >
                        Full Name *
                      </label>
                      <input
                        id="client-fullname"
                        type="text"
                        required
                        autoComplete="name"
                        placeholder="e.g. Jane Wanjiku"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full rounded-xl border border-[#E8E8EC] bg-[#F7F7F9] px-3.5 py-2.5 text-sm text-[#151515] focus:border-[#7137D8] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="client-phone"
                        className="block text-xs font-bold text-[#151515] mb-1.5"
                      >
                        Phone Number *
                      </label>
                      <input
                        id="client-phone"
                        type="tel"
                        required
                        autoComplete="tel"
                        placeholder="+254 7XX XXX XXX"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full rounded-xl border border-[#E8E8EC] bg-[#F7F7F9] px-3.5 py-2.5 text-sm text-[#151515] focus:border-[#7137D8] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="client-company"
                      className="block text-xs font-bold text-[#151515] mb-1.5"
                    >
                      Company / Organization (Optional)
                    </label>
                    <input
                      id="client-company"
                      type="text"
                      autoComplete="organization"
                      placeholder="e.g. Savanna Logistics Ltd"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      className="w-full rounded-xl border border-[#E8E8EC] bg-[#F7F7F9] px-3.5 py-2.5 text-sm text-[#151515] focus:border-[#7137D8] focus:bg-white focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="client-email"
                  className="block text-xs font-bold text-[#151515] mb-1.5"
                >
                  Email Address *
                </label>
                <input
                  id="client-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-[#E8E8EC] bg-[#F7F7F9] px-3.5 py-2.5 text-sm text-[#151515] focus:border-[#7137D8] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="client-password"
                  className="block text-xs font-bold text-[#151515] mb-1.5"
                >
                  Password *
                </label>
                <div className="relative">
                  <input
                    id="client-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    placeholder={
                      mode === 'login'
                        ? 'Enter your password'
                        : 'Min 8 characters with letters & numbers'
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E8EC] bg-[#F7F7F9] px-3.5 py-2.5 pr-11 text-sm text-[#151515] focus:border-[#7137D8] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#686868] hover:text-[#151515] cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="client-confirm-password"
                    className="block text-xs font-bold text-[#151515] mb-1.5"
                  >
                    Confirm Password *
                  </label>
                  <input
                    id="client-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    placeholder="Re-enter your password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E8EC] bg-[#F7F7F9] px-3.5 py-2.5 text-sm text-[#151515] focus:border-[#7137D8] focus:bg-white focus:outline-none"
                  />
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-[#686868] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-[#E8E8EC] text-[#7137D8] focus:ring-[#7137D8]"
                  />
                  <span>Keep me signed in (30 days)</span>
                </label>

                <Link
                  href="/contact"
                  className="text-xs font-semibold text-[#7137D8] hover:underline"
                >
                  Need help?
                </Link>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-primary-cta w-full inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-xs font-extrabold tracking-wide text-white disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                <span>
                  {loading
                    ? 'Authenticating...'
                    : mode === 'login'
                    ? 'Sign In to Client Portal'
                    : 'Create & Open Workspace'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <div className="border-t border-[#E8E8EC] pt-4 flex items-center justify-between text-xs text-[#686868]">
              <span>Administrator?</span>
              <Link href="/admin/login" className="font-bold text-[#151515] hover:text-[#7137D8]">
                Go to Admin Portal →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
