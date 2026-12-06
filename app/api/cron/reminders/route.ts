import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest } from '@/lib/server/adminAuth';
import { runReminderJob } from '@/lib/server/appointmentStore';

async function authorizeCronOrAdmin(req: NextRequest): Promise<boolean> {
  const secret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get('authorization')?.trim();
  if (secret && authHeader === `Bearer ${secret}`) {
    return true;
  }
  const session = await getAdminSessionFromRequest(req);
  return Boolean(session);
}

export async function GET(req: NextRequest) {
  const allowed = await authorizeCronOrAdmin(req);
  if (!allowed) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  const summary = await runReminderJob();
  return NextResponse.json({ ok: true, summary });
}

export async function POST(req: NextRequest) {
  return GET(req);
}
