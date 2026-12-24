'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Mail,
  RefreshCw,
  Send,
  Server,
  Video,
} from 'lucide-react';
import type {
  CalendarStatusInfo,
  DashboardAppointment,
  EmailStatusInfo,
} from '../types';

interface CalendarDiagResult {
  configured: boolean;
  connected: boolean;
  oauthConfigured: boolean;
  tokenRefreshOk: boolean;
  tokenRefreshError?: string;
  calendarApiOk: boolean;
  calendarApiError?: string;
  calendarId: string;
  calendarSummary?: string;
  calendarTimezone?: string;
  redirectUri: string;
  redirectUriValid: boolean;
  missingEnvVars: string[];
  checkedAt: string;
}

interface MeetTestResult {
  ok: boolean;
  googleEventId?: string;
  meetLink?: string;
  conferenceId?: string;
  cleanedUp: boolean;
  error?: string;
  checkedAt: string;
}

interface SmtpVerifyResult {
  ok: boolean;
  connected: boolean;
  authenticated: boolean;
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  smtpCode?: string | number;
  smtpResponse?: string;
  error?: string;
  hint?: string;
  checkedAt: string;
}

interface TestEmailResult {
  sent: boolean;
  provider: string;
  recipient: string;
  messageId?: string;
  response?: string;
  error?: string;
  checkedAt: string;
}

interface ReminderDiagnosticsData {
  cronSecretConfigured: boolean;
  cronEndpoint: string;
  timezone: string;
  lastRunAt: string | null;
  lastRunSource: 'cron' | 'manual' | 'diagnostics' | null;
  lastRunError: string | null;
  lastRunSummary: {
    checked: number;
    sentAdmin24h: number;
    sentClient24h: number;
    sent24h: number;
    sent1h: number;
    failed: number;
    skipped: number;
    errors?: Array<{ appointmentId: string; referenceNumber: string; type: string; error: string }>;
  } | null;
  nextScheduledReminderAt: string | null;
  nextScheduledReference: string | null;
  pendingCount: number;
  scheduledCount: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
  cancelledCount: number;
  lastEmailSentAt: string | null;
  lastEmailError: { appointmentId: string; type: string; error: string; at: string } | null;
}

interface DiagnosticsPanelProps {
  appointments: DashboardAppointment[];
  calendarStatus: CalendarStatusInfo;
  emailStatus: EmailStatusInfo;
  onOpenAppointment: (app: DashboardAppointment) => void;
  onRefreshDashboard: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
}

function fmt(iso?: string | null): string {
  if (!iso) return 'Never';
  try {
    return `${new Intl.DateTimeFormat('en-KE', {
      timeZone: 'Africa/Nairobi',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(iso))} EAT`;
  } catch {
    return iso;
  }
}

function StatusPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
        ok
          ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
          : 'border-rose-500/35 bg-rose-500/15 text-rose-300'
      }`}
    >
      {ok ? <CheckCircle2 className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
      <span>{label}</span>
    </span>
  );
}

export default function DiagnosticsPanel({
  appointments,
  calendarStatus,
  emailStatus,
  onOpenAppointment,
  onRefreshDashboard,
  onToast,
}: DiagnosticsPanelProps) {
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [envInfo, setEnvInfo] = useState<{
    nodeVersion: string;
    storageMode: string;
    timezone: string;
    siteUrl: string;
  } | null>(null);
  const [reminders, setReminders] = useState<ReminderDiagnosticsData | null>(null);
  const [calDiag, setCalDiag] = useState<CalendarDiagResult | null>(null);
  const [meetTest, setMeetTest] = useState<MeetTestResult | null>(null);
  const [smtpVerify, setSmtpVerify] = useState<SmtpVerifyResult | null>(null);
  const [testEmailRecipient, setTestEmailRecipient] = useState(
    emailStatus.adminEmail || 'info@charleswebsites.tech'
  );
  const [testEmailResult, setTestEmailResult] = useState<TestEmailResult | null>(null);
  const [copiedCron, setCopiedCron] = useState(false);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/diagnostics');
      const data = await res.json();
      if (res.ok && data.ok) {
        setEnvInfo(data.environment || null);
        setReminders(data.reminders || null);
      } else {
        onToast('error', data.error || 'Could not load diagnostics snapshot.');
      }
    } catch {
      onToast('error', 'Failed to reach diagnostics endpoint.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/diagnostics')
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (ok && data?.ok) {
          setEnvInfo(data.environment || null);
          setReminders(data.reminders || null);
        } else {
          onToast('error', data?.error || 'Could not load diagnostics snapshot.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          onToast('error', 'Failed to reach diagnostics endpoint.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [onToast]);

  const runAction = async (
    action: string,
    payload: Record<string, unknown> = {}
  ): Promise<Record<string, unknown> | null> => {
    setBusyAction(action);
    try {
      const res = await fetch('/api/admin/diagnostics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...payload }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || `Diagnostic action "${action}" failed.`);
        return null;
      }
      return data;
    } catch {
      onToast('error', `Network error running "${action}".`);
      return null;
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestCalendar = async () => {
    const data = await runAction('test_calendar');
    if (data?.result) {
      const r = data.result as CalendarDiagResult;
      setCalDiag(r);
      onToast(
        r.connected ? 'success' : 'error',
        r.connected
          ? `Google Calendar connected (${r.calendarSummary || r.calendarId}).`
          : r.tokenRefreshError || r.calendarApiError || 'Google Calendar connection failed.'
      );
    }
  };

  const handleTestMeet = async () => {
    const data = await runAction('test_meet', { cleanup: true });
    if (data?.result) {
      const r = data.result as MeetTestResult;
      setMeetTest(r);
      onToast(
        r.ok ? 'success' : 'error',
        r.ok
          ? `Real Google Meet link generated${r.cleanedUp ? ' and test event cleaned up' : ''}.`
          : r.error || 'Google Meet test generation failed.'
      );
    }
  };

  const handleVerifySmtp = async () => {
    const data = await runAction('verify_smtp');
    if (data?.result) {
      const r = data.result as SmtpVerifyResult;
      setSmtpVerify(r);
      onToast(
        r.ok ? 'success' : 'error',
        r.ok
          ? `Hostinger SMTP authenticated (${r.host}:${r.port}).`
          : r.error || 'SMTP verification failed.'
      );
    }
  };

  const handleSendTestEmail = async () => {
    const target = testEmailRecipient.trim() || emailStatus.adminEmail;
    const data = await runAction('send_test_email', { recipient: target });
    if (data?.result) {
      const r = data.result as TestEmailResult;
      setTestEmailResult(r);
      onToast(
        r.sent ? 'success' : 'error',
        r.sent
          ? `Test email accepted by ${r.provider.toUpperCase()} for ${r.recipient}.`
          : r.error || 'Test email delivery failed.'
      );
      await loadSnapshot();
    }
  };

  const handleRunReminders = async () => {
    const data = await runAction('run_reminders');
    if (data?.summary) {
      if (data.reminders) setReminders(data.reminders as ReminderDiagnosticsData);
      const s = data.summary as {
        checked: number;
        sentAdmin24h: number;
        sentClient24h: number;
        failed: number;
      };
      onToast(
        s.failed === 0 ? 'success' : 'error',
        `Reminder check complete: ${s.checked} checked, ${s.sentAdmin24h} admin sent, ${s.sentClient24h} client sent, ${s.failed} failed.`
      );
      await onRefreshDashboard();
    }
  };

  const cronCommand = `curl -fsS -X POST -H "Authorization: Bearer YOUR_CRON_SECRET" ${
    reminders?.cronEndpoint || 'https://charleswebsites.tech/api/cron/reminders'
  }`;

  const handleCopyCron = async () => {
    try {
      await navigator.clipboard.writeText(cronCommand);
      setCopiedCron(true);
      onToast('success', 'Hostinger cron command copied.');
      setTimeout(() => setCopiedCron(false), 2000);
    } catch {
      onToast('error', 'Could not copy cron command.');
    }
  };

  const meetFailedApps = appointments.filter(
    (a) => a.meetingType === 'online' && a.googleMeetStatus === 'failed'
  );
  const emailFailedApps = appointments.filter(
    (a) =>
      a.adminConfirmationEmailStatus === 'failed' ||
      a.clientConfirmationEmailStatus === 'failed' ||
      a.adminReminderStatus === 'failed' ||
      a.clientReminderStatus === 'failed'
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <div>
          <h2 className="text-base font-extrabold text-white flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#C4A5FF]" />
            <span>System Diagnostics &amp; Live Integration Checks</span>
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Run real server-side checks against Google Calendar API, Google Meet creation, Hostinger SMTP, and 24-hour reminders. Credentials are never exposed here.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadSnapshot()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/15 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Snapshot</span>
        </button>
      </div>

      {/* Environment Strip */}
      {envInfo && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
            <p className="text-[10px] font-bold uppercase text-zinc-500 flex items-center gap-1">
              <Server className="h-3 w-3" /> Node.js Runtime
            </p>
            <p className="font-mono font-bold text-white mt-1">{envInfo.nodeVersion}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
            <p className="text-[10px] font-bold uppercase text-zinc-500">Database Mode</p>
            <p className="font-mono font-bold text-white mt-1">
              {envInfo.storageMode === 'mysql' ? 'Hostinger MySQL' : 'JSON Fallback (Preview)'}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
            <p className="text-[10px] font-bold uppercase text-zinc-500">Configured Timezone</p>
            <p className="font-mono font-bold text-[#C4A5FF] mt-1">{envInfo.timezone}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
            <p className="text-[10px] font-bold uppercase text-zinc-500">Site URL</p>
            <p className="font-mono font-bold text-zinc-200 mt-1 truncate">{envInfo.siteUrl}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* 1. Google Calendar & Meet */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#C4A5FF]" />
              <span>Google Calendar &amp; Meet</span>
            </h3>
            <StatusPill
              ok={Boolean(calDiag ? calDiag.connected : calendarStatus.serverConfigured)}
              label={
                calDiag
                  ? calDiag.connected
                    ? 'Connected (Verified)'
                    : 'Disconnected'
                  : calendarStatus.serverConfigured
                  ? 'Env Configured (Untested)'
                  : 'Not Configured'
              }
            />
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
              <span className="text-zinc-500 block">OAuth Env Vars</span>
              <span className="font-semibold text-white">
                {calendarStatus.serverConfigured
                  ? 'All Present'
                  : calendarStatus.oauthConfigured &&
                    calendarStatus.missingEnvVars?.length === 1 &&
                    calendarStatus.missingEnvVars[0] === 'GOOGLE_REFRESH_TOKEN'
                  ? 'Client Ready — Authorize via Connect Google'
                  : `Missing: ${(calendarStatus.missingEnvVars || []).join(', ') || 'check env'}`}
              </span>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
              <span className="text-zinc-500 block">Token Refresh</span>
              <span className={`font-semibold ${calDiag ? (calDiag.tokenRefreshOk ? 'text-emerald-300' : 'text-rose-300') : 'text-zinc-400'}`}>
                {calDiag ? (calDiag.tokenRefreshOk ? 'Succeeded' : 'Failed') : 'Click Test Connection'}
              </span>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
              <span className="text-zinc-500 block">Calendar API</span>
              <span className={`font-semibold ${calDiag ? (calDiag.calendarApiOk ? 'text-emerald-300' : 'text-rose-300') : 'text-zinc-400'}`}>
                {calDiag ? (calDiag.calendarApiOk ? `OK (${calDiag.calendarSummary || calDiag.calendarId})` : 'Failed') : 'Untested'}
              </span>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
              <span className="text-zinc-500 block">Failed Meet Bookings</span>
              <span className={`font-mono font-bold ${meetFailedApps.length > 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
                {meetFailedApps.length}
              </span>
            </div>
          </div>

          {calDiag?.redirectUri && (
            <div className="rounded-lg border border-white/10 bg-black/40 p-2.5 text-[11px]">
              <span className="text-zinc-500">Redirect URI: </span>
              <span className="font-mono text-zinc-200 break-all">{calDiag.redirectUri}</span>
              <span className={`ml-2 font-bold ${calDiag.redirectUriValid ? 'text-emerald-400' : 'text-rose-400'}`}>
                {calDiag.redirectUriValid ? '(valid path)' : '(mismatch — must end with /api/admin/calendar/callback)'}
              </span>
            </div>
          )}

          {(calDiag?.tokenRefreshError || calDiag?.calendarApiError) && (
            <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-[11px] text-rose-200 break-words">
              {calDiag.tokenRefreshError || calDiag.calendarApiError}
            </div>
          )}

          {meetTest && (
            <div
              className={`rounded-lg border p-3 text-[11px] space-y-1 break-words ${
                meetTest.ok
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
              }`}
            >
              <p className="font-bold">
                {meetTest.ok
                  ? `Test Google Meet Generated${meetTest.cleanedUp ? ' (event auto-deleted)' : ''}`
                  : 'Test Google Meet Failed'}
              </p>
              {meetTest.meetLink && (
                <p className="font-mono text-white break-all">{meetTest.meetLink}</p>
              )}
              {meetTest.error && <p>{meetTest.error}</p>}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleTestCalendar()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#7137D8] px-3 py-2 text-xs font-bold text-white hover:bg-[#5E28C2] disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busyAction === 'test_calendar' ? 'animate-spin' : ''}`} />
              <span>Test Calendar Connection</span>
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleTestMeet()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-white hover:bg-white/15 disabled:opacity-60 cursor-pointer"
            >
              <Video className="h-3.5 w-3.5 text-[#C4A5FF]" />
              <span>{busyAction === 'test_meet' ? 'Creating Test Meet...' : 'Generate Test Meet Link'}</span>
            </button>
            <a
              href="/api/admin/calendar/connect"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 hover:bg-white/15"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Refresh OAuth Authorization</span>
            </a>
          </div>
        </div>

        {/* 2. Hostinger SMTP Email */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Mail className="h-4 w-4 text-emerald-400" />
              <span>Hostinger SMTP Email</span>
            </h3>
            <StatusPill
              ok={Boolean(smtpVerify ? smtpVerify.ok : emailStatus.configured)}
              label={
                smtpVerify
                  ? smtpVerify.ok
                    ? 'Authenticated'
                    : 'Failed'
                  : emailStatus.configured
                  ? `Configured (${emailStatus.provider.toUpperCase()})`
                  : 'SMTP Not Configured'
              }
            />
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
              <span className="text-zinc-500 block">SMTP Host / Port</span>
              <span className="font-mono font-semibold text-white">
                {emailStatus.host || 'smtp.hostinger.com'}:{emailStatus.port || 465} ({emailStatus.secure ? 'SSL' : 'STARTTLS'})
              </span>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
              <span className="text-zinc-500 block">SMTP User / Admin Email</span>
              <span className="font-mono font-semibold text-zinc-200 truncate block">
                {emailStatus.smtpUser || 'Unset'} → {emailStatus.adminEmail}
              </span>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
              <span className="text-zinc-500 block">Last Successful Email</span>
              <span className="font-mono text-emerald-300">
                {fmt(reminders?.lastEmailSentAt)}
              </span>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
              <span className="text-zinc-500 block">SMTP Auth Status</span>
              <span className={`font-semibold ${smtpVerify ? (smtpVerify.authenticated ? 'text-emerald-300' : 'text-rose-300') : 'text-zinc-400'}`}>
                {smtpVerify ? (smtpVerify.authenticated ? 'Accepted' : 'Rejected / Unverified') : 'Click Verify SMTP'}
              </span>
            </div>
          </div>

          {emailStatus.resendIgnored && (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
              A <span className="font-mono">RESEND_API_KEY</span> exists in the environment, but Hostinger SMTP is enforced by default so Resend never overrides your outgoing mail.
            </div>
          )}

          {smtpVerify && !smtpVerify.ok && (
            <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-[11px] text-rose-200 space-y-1 break-words">
              <p className="font-bold">SMTP Verification Failed: {smtpVerify.error}</p>
              {smtpVerify.hint && <p className="text-rose-100/90">{smtpVerify.hint}</p>}
            </div>
          )}

          {reminders?.lastEmailError && (
            <div className="rounded-lg border border-white/10 bg-black/40 p-2.5 text-[11px] text-zinc-300 break-words">
              <span className="text-rose-300 font-bold">Last recorded failure ({reminders.lastEmailError.type}):</span>{' '}
              {reminders.lastEmailError.error}{' '}
              <span className="text-zinc-500">({fmt(reminders.lastEmailError.at)})</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="email"
              value={testEmailRecipient}
              onChange={(e) => setTestEmailRecipient(e.target.value)}
              placeholder="info@charleswebsites.tech"
              className="flex-1 rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-[#7137D8] focus:outline-none"
            />
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleSendTestEmail()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{busyAction === 'send_test_email' ? 'Sending...' : 'SEND TEST EMAIL'}</span>
            </button>
          </div>

          {testEmailResult && (
            <div
              className={`rounded-lg border p-2.5 text-[11px] break-words ${
                testEmailResult.sent
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
              }`}
            >
              {testEmailResult.sent
                ? `Accepted by ${testEmailResult.provider.toUpperCase()} (${testEmailResult.messageId || 'OK'}) for ${testEmailResult.recipient}.`
                : `Failed (${testEmailResult.provider.toUpperCase()}): ${testEmailResult.error}`}
            </div>
          )}

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleVerifySmtp()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-white hover:bg-white/15 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busyAction === 'verify_smtp' ? 'animate-spin' : ''}`} />
            <span>Verify SMTP Connection &amp; Auth</span>
          </button>
        </div>
      </div>

      {/* 3. Reminders & Hostinger Cron Scheduler */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Clock className="h-4 w-4 text-sky-400" />
              <span>24-Hour Reminder Scheduler &amp; Hostinger Cron</span>
            </h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Persistent server-side scheduler (Africa/Nairobi EAT). Never depends on open browser tabs.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusPill
              ok={Boolean(reminders?.cronSecretConfigured)}
              label={reminders?.cronSecretConfigured ? 'CRON_SECRET Set' : 'CRON_SECRET Missing'}
            />
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleRunReminders()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#7137D8] px-3 py-2 text-xs font-bold text-white hover:bg-[#5E28C2] disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busyAction === 'run_reminders' ? 'animate-spin' : ''}`} />
              <span>Run Reminder Diagnostics</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <div className="rounded-xl border border-white/10 bg-black/40 p-3">
            <p className="text-[10px] font-bold uppercase text-zinc-500">Scheduled</p>
            <p className="text-xl font-mono font-extrabold text-[#C4A5FF] mt-1">{reminders?.scheduledCount ?? 0}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/40 p-3">
            <p className="text-[10px] font-bold uppercase text-zinc-500">Pending</p>
            <p className="text-xl font-mono font-extrabold text-amber-300 mt-1">{reminders?.pendingCount ?? 0}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/40 p-3">
            <p className="text-[10px] font-bold uppercase text-zinc-500">Sent</p>
            <p className="text-xl font-mono font-extrabold text-emerald-300 mt-1">{reminders?.sentCount ?? 0}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/40 p-3">
            <p className="text-[10px] font-bold uppercase text-zinc-500">Failed</p>
            <p className="text-xl font-mono font-extrabold text-rose-300 mt-1">{reminders?.failedCount ?? 0}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/40 p-3">
            <p className="text-[10px] font-bold uppercase text-zinc-500">Skipped (&lt;24h)</p>
            <p className="text-xl font-mono font-extrabold text-zinc-300 mt-1">{reminders?.skippedCount ?? 0}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/40 p-3">
            <p className="text-[10px] font-bold uppercase text-zinc-500">Cancelled</p>
            <p className="text-xl font-mono font-extrabold text-zinc-500 mt-1">{reminders?.cancelledCount ?? 0}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
          <div className="rounded-lg border border-white/10 bg-black/40 p-3">
            <span className="text-zinc-500 block">Last Execution</span>
            <span className="font-mono font-bold text-white">
              {fmt(reminders?.lastRunAt)}
            </span>
            {reminders?.lastRunSource && (
              <span className="ml-2 text-zinc-400">({reminders.lastRunSource})</span>
            )}
            {reminders?.lastRunSummary && (
              <p className="text-zinc-400 mt-1 font-mono">
                checked={reminders.lastRunSummary.checked} · admin={reminders.lastRunSummary.sentAdmin24h} · client={reminders.lastRunSummary.sentClient24h} · failed={reminders.lastRunSummary.failed}
              </p>
            )}
          </div>
          <div className="rounded-lg border border-white/10 bg-black/40 p-3">
            <span className="text-zinc-500 block">Next Scheduled 24h Reminder</span>
            <span className="font-mono font-bold text-[#C4A5FF]">
              {reminders?.nextScheduledReminderAt
                ? `${fmt(reminders.nextScheduledReminderAt)} (${reminders.nextScheduledReference})`
                : 'None queued'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/50 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-bold text-zinc-300">
              Hostinger hPanel Cron Job (every 15 min: <span className="font-mono text-[#C4A5FF]">*/15 * * * *</span>)
            </p>
            <button
              type="button"
              onClick={() => void handleCopyCron()}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-white/15 cursor-pointer"
            >
              {copiedCron ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              <span>{copiedCron ? 'Copied' : 'Copy Command'}</span>
            </button>
          </div>
          <code className="block font-mono text-[11px] text-emerald-300 break-all">{cronCommand}</code>
        </div>
      </div>

      {/* 4. Failed Items Requiring Retry */}
      {(meetFailedApps.length > 0 || emailFailedApps.length > 0) && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-rose-200 flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            <span>Appointments Requiring Retry</span>
          </h3>
          <div className="space-y-2">
            {Array.from(new Map([...meetFailedApps, ...emailFailedApps].map((a) => [a.id, a])).values()).map(
              (app) => (
                <div
                  key={app.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/50 p-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white">
                      <span className="font-mono text-[#C4A5FF] mr-2">{app.referenceNumber}</span>
                      {app.client?.fullName || 'Client'} — {app.appointmentDate} {app.startTime} EAT
                    </p>
                    <p className="text-[11px] text-rose-300 truncate max-w-[600px]">
                      {app.googleMeetError ||
                        app.adminConfirmationEmailError ||
                        app.clientConfirmationEmailError ||
                        app.adminReminderError ||
                        app.clientReminderError ||
                        'Action required.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenAppointment(app)}
                    className="rounded-lg bg-[#7137D8] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#5E28C2] cursor-pointer whitespace-nowrap"
                  >
                    Open &amp; Retry
                  </button>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
