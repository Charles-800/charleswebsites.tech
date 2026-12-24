import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest, logAdminActivity } from '@/lib/server/adminAuth';
import { getReminderDiagnosticsSummary, runReminderJob } from '@/lib/server/appointmentStore';
import { isMysqlConfigured } from '@/lib/server/db';
import {
  getConfiguredTimezone,
  getEmailTransportStatus,
  getSiteUrl,
  sendTestEmail,
  verifySmtpConnection,
} from '@/lib/server/emailService';
import {
  createAndVerifyTestMeetEvent,
  getGoogleCalendarStatus,
  runGoogleCalendarDiagnostics,
} from '@/lib/server/googleCalendar';
import { checkRateLimit, getClientIp, isAllowedOrigin } from '@/lib/server/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const [calendarStatus, reminders] = await Promise.all([
    getGoogleCalendarStatus(),
    getReminderDiagnosticsSummary(),
  ]);
  const emailStatus = getEmailTransportStatus();

  return NextResponse.json({
    ok: true,
    environment: {
      nodeVersion: process.version,
      storageMode: isMysqlConfigured() ? 'mysql' : 'json_fallback',
      timezone: getConfiguredTimezone(),
      siteUrl: getSiteUrl(),
    },
    calendarStatus,
    emailStatus,
    reminders,
  });
}

export async function POST(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }

  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit('admin-diagnostics', `${auth.admin.id}:${ip}`, 30, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: `Too many diagnostic requests. Wait ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');

    if (action === 'test_calendar') {
      const result = await runGoogleCalendarDiagnostics();
      await logAdminActivity(
        auth.admin.id,
        'DIAGNOSTICS_CALENDAR_TEST',
        `Google Calendar connection test: ${result.connected ? 'connected' : 'failed'} (${result.tokenRefreshError || result.calendarApiError || result.calendarId}).`,
        ip
      );
      return NextResponse.json({ ok: true, action, result });
    }

    if (action === 'test_meet') {
      const cleanup = body.cleanup !== false;
      const result = await createAndVerifyTestMeetEvent(auth.admin.fullName, cleanup);
      await logAdminActivity(
        auth.admin.id,
        'DIAGNOSTICS_MEET_TEST',
        `Google Meet test event: ${result.ok ? 'generated' : 'failed'} (cleanedUp=${result.cleanedUp}).`,
        ip
      );
      return NextResponse.json({ ok: true, action, result });
    }

    if (action === 'verify_smtp') {
      const result = await verifySmtpConnection();
      await logAdminActivity(
        auth.admin.id,
        'DIAGNOSTICS_SMTP_VERIFY',
        `SMTP verification (${result.host}:${result.port}): ${result.ok ? 'authenticated' : result.error || 'failed'}.`,
        ip
      );
      return NextResponse.json({ ok: true, action, result });
    }

    if (action === 'send_test_email') {
      const recipient =
        typeof body.recipient === 'string' && body.recipient.trim()
          ? body.recipient.trim()
          : undefined;
      const result = await sendTestEmail(recipient, auth.admin.fullName);
      await logAdminActivity(
        auth.admin.id,
        'DIAGNOSTICS_TEST_EMAIL',
        `Test email to ${result.recipient}: ${result.sent ? 'accepted' : result.error || 'failed'}.`,
        ip
      );
      return NextResponse.json({ ok: true, action, result });
    }

    if (action === 'run_reminders') {
      const summary = await runReminderJob('diagnostics');
      const reminders = await getReminderDiagnosticsSummary();
      await logAdminActivity(
        auth.admin.id,
        'DIAGNOSTICS_REMINDER_RUN',
        `Diagnostic reminder check: checked=${summary.checked}, admin24h=${summary.sentAdmin24h}, client24h=${summary.sentClient24h}, failed=${summary.failed}, skipped=${summary.skipped}.`,
        ip
      );
      return NextResponse.json({ ok: true, action, summary, reminders });
    }

    return NextResponse.json(
      { ok: false, error: 'Unsupported diagnostic action.' },
      { status: 400 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Diagnostic check failed.',
      },
      { status: 500 }
    );
  }
}
