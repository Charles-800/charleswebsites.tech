'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  SearchCheck,
  Calendar,
  Clock,
  Video,
  MapPin,
  AlertCircle,
  CheckCircle2,
  XCircle,
  MessageCircle,
  ArrowRight,
  ExternalLink,
} from 'lucide-react';
import { buildWhatsAppUrl } from '@/lib/config/site';

interface StatusLookupResult {
  referenceNumber: string;
  clientName: string;
  serviceName: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  timezone: string;
  meetingType: 'online' | 'physical';
  meetingLink?: string;
  meetingLocation?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'RESCHEDULED' | 'COMPLETED' | 'CANCELLED';
  rejectionReason?: string | null;
}

const STATUS_STYLES: Record<
  StatusLookupResult['status'],
  { label: string; badgeClass: string; message: string }
> = {
  PENDING: {
    label: 'Pending Approval',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    message:
      'Your consultation request has been received and is awaiting administrator review.',
  },
  APPROVED: {
    label: 'Approved & Confirmed',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    message:
      'Your consultation is approved! Please review your meeting details below.',
  },
  REJECTED: {
    label: 'Declined / Unavailable',
    badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    message:
      'This requested slot could not be accommodated. Please select another available slot.',
  },
  RESCHEDULED: {
    label: 'Rescheduled',
    badgeClass: 'bg-violet-500/20 text-violet-300 border-violet-500/40',
    message:
      'Your consultation has been rescheduled to the updated date and time below.',
  },
  COMPLETED: {
    label: 'Completed',
    badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    message: 'This consultation has been marked completed. Thank you for choosing Charles Websites.',
  },
  CANCELLED: {
    label: 'Cancelled',
    badgeClass: 'bg-zinc-500/20 text-zinc-300 border-zinc-500/40',
    message: 'This appointment has been cancelled.',
  },
};

export default function AppointmentStatusClient({ initialRef }: { initialRef: string }) {
  const [referenceNumber, setReferenceNumber] = useState(initialRef);
  const [emailOrPhone, setEmailOrPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<StatusLookupResult | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResult(null);

    if (!referenceNumber.trim() || !emailOrPhone.trim()) {
      setError('Please enter both your booking reference number and email or phone.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/appointments/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ referenceNumber, emailOrPhone }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'No matching appointment found.');
        return;
      }
      setResult(data.appointment);
    } catch {
      setError('Network error while checking status. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const statusMeta = result ? STATUS_STYLES[result.status] : null;

  return (
    <div className="min-h-screen bg-[#0A0A0E] text-white py-16 sm:py-24 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl space-y-8">
        <div className="text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#7137D8]/20 border border-[#7137D8]/40 text-[#C4A5FF]">
            <SearchCheck className="h-6 w-6" />
          </div>
          <h1 className="font-[family-name:var(--font-jakarta)] text-3xl font-extrabold tracking-tight sm:text-4xl">
            CHECK APPOINTMENT STATUS
          </h1>
          <p className="text-sm text-zinc-400 max-w-lg mx-auto">
            Enter your unique booking reference number together with your registered email address or phone number to view live confirmation status.
          </p>
        </div>

        <form
          onSubmit={handleLookup}
          className="rounded-3xl border border-white/15 bg-black/60 p-6 sm:p-8 backdrop-blur-xl space-y-5 shadow-2xl"
        >
          {error && (
            <div
              role="alert"
              className="flex items-center gap-3 rounded-xl border border-[#E5092F]/40 bg-[#E5092F]/15 p-4 text-xs font-semibold text-[#FF6B81]"
            >
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="ref-input"
              className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5"
            >
              Booking Reference Number *
            </label>
            <input
              id="ref-input"
              type="text"
              placeholder="e.g., CW-A1B2-9X4K"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-sm font-mono uppercase text-white focus:border-[#7137D8] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="contact-input"
              className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5"
            >
              Registered Email or Phone Number *
            </label>
            <input
              id="contact-input"
              type="text"
              placeholder="you@company.co.ke or 07XX XXX XXX"
              value={emailOrPhone}
              onChange={(e) => setEmailOrPhone(e.target.value)}
              className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-sm text-white focus:border-[#7137D8] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary-cta w-full inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-xs font-extrabold tracking-wider text-white disabled:opacity-50 cursor-pointer"
          >
            <SearchCheck className="h-4 w-4" />
            <span>{loading ? 'Checking Status...' : 'Check Status'}</span>
          </button>
        </form>

        {result && statusMeta && (
          <div className="rounded-3xl border border-white/15 bg-white/5 p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <p className="text-xs text-zinc-400">Reference Number</p>
                <p className="font-mono text-lg font-extrabold text-[#C4A5FF]">
                  {result.referenceNumber}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold ${statusMeta.badgeClass}`}
              >
                {result.status === 'APPROVED' && <CheckCircle2 className="h-3.5 w-3.5" />}
                {result.status === 'REJECTED' && <XCircle className="h-3.5 w-3.5" />}
                {statusMeta.label}
              </span>
            </div>

            <p className="text-sm text-zinc-200 leading-relaxed">{statusMeta.message}</p>

            {result.status === 'REJECTED' && result.rejectionReason && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
                <strong>Administrator Note:</strong> {result.rejectionReason}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="rounded-xl border border-white/10 bg-black/40 p-4">
                <p className="text-zinc-400 mb-1">Client</p>
                <p className="font-bold text-white text-sm">{result.clientName}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/40 p-4">
                <p className="text-zinc-400 mb-1">Service</p>
                <p className="font-bold text-white text-sm">{result.serviceName}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/40 p-4 flex items-center gap-3">
                <Calendar className="h-4 w-4 text-[#C4A5FF]" />
                <div>
                  <p className="text-zinc-400">Date</p>
                  <p className="font-mono font-bold text-white">{result.appointmentDate}</p>
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/40 p-4 flex items-center gap-3">
                <Clock className="h-4 w-4 text-[#C4A5FF]" />
                <div>
                  <p className="text-zinc-400">Time ({result.timezone})</p>
                  <p className="font-mono font-bold text-white">
                    {result.startTime} – {result.endTime} EAT
                  </p>
                </div>
              </div>
            </div>

            {result.meetingType === 'online' ? (
              <div className="rounded-xl border border-[#7137D8]/30 bg-[#7137D8]/10 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Video className="h-5 w-5 text-[#C4A5FF]" />
                  <div>
                    <p className="text-xs font-bold text-white">Online Consultation (Google Meet)</p>
                    <p className="text-[11px] text-zinc-300">
                      {result.meetingLink
                        ? 'Meeting link is ready below.'
                        : 'Meeting link will appear here once approved.'}
                    </p>
                  </div>
                </div>
                {result.meetingLink && (
                  <a
                    href={result.meetingLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#7137D8] px-4 py-2 text-xs font-bold text-white hover:bg-[#5E28C2]"
                  >
                    <span>Join Google Meet</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-white/15 bg-black/40 p-4 flex items-center gap-3">
                <MapPin className="h-5 w-5 text-[#E5092F]" />
                <div>
                  <p className="text-xs font-bold text-white">Physical Meeting Location</p>
                  <p className="text-xs text-zinc-300">{result.meetingLocation}</p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <a
                href={buildWhatsAppUrl(
                  `Hello Charles Websites, checking on appointment ${result.referenceNumber} (${result.appointmentDate} ${result.startTime}).`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-500"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Contact Us on WhatsApp</span>
              </a>
              <Link
                href="/book-appointment"
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-5 py-2.5 text-xs font-bold text-white hover:bg-white/15"
              >
                <span>Book Another Consultation</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
