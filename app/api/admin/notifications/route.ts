import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest, logAdminActivity } from '@/lib/server/adminAuth';
import { getNotificationLogs, runReminderJob } from '@/lib/server/appointmentStore';
import { isAllowedOrigin } from '@/lib/server/security';

export async function GET(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const notifications = await getNotificationLogs(120);
  return NextResponse.json({ ok: true, notifications });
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
    `Ran reminder check manually: checked ${summary.checked}, sent 24h=${summary.sent24h}, sent 1h=${summary.sent1h}.`
  );
  const notifications = await getNotificationLogs(120);
  return NextResponse.json({ ok: true, summary, notifications });
}
