import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest, logAdminActivity } from '@/lib/server/adminAuth';
import { getNotificationLogs, runReminderJob } from '@/lib/server/appointmentStore';
import { getEmailTransportStatus } from '@/lib/server/emailService';
import { getGoogleCalendarStatus } from '@/lib/server/googleCalendar';
import { isAllowedOrigin } from '@/lib/server/security';

export async function GET(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const [notifications, calendarStatus] = await Promise.all([
    getNotificationLogs(120),
    getGoogleCalendarStatus(),
  ]);
  const emailStatus = getEmailTransportStatus();

  return NextResponse.json({
    ok: true,
    notifications,
    emailStatus,
    calendarStatus,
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

  const summary = await runReminderJob();
  await logAdminActivity(
    auth.admin.id,
    'REMINDERS_TRIGGERED',
    `Ran 24h reminder check manually: checked ${summary.checked}, admin24h=${summary.sentAdmin24h}, client24h=${summary.sentClient24h}, failed=${summary.failed}, skipped=${summary.skipped}.`
  );
  const [notifications, calendarStatus] = await Promise.all([
    getNotificationLogs(120),
    getGoogleCalendarStatus(),
  ]);
  return NextResponse.json({
    ok: true,
    summary,
    notifications,
    emailStatus: getEmailTransportStatus(),
    calendarStatus,
  });
}
