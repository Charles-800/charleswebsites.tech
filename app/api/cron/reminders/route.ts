import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest } from '@/lib/server/adminAuth';
import { runReminderJob } from '@/lib/server/appointmentStore';

function safeBearerMatch(authHeader: string | null, secret: string): boolean {
  if (!authHeader || !secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`, 'utf8');
  const received = Buffer.from(authHeader.trim(), 'utf8');
  if (expected.length !== received.length) return false;
  return crypto.timingSafeEqual(expected, received);
}

async function authorizeCronOrAdmin(req: NextRequest): Promise<'cron' | 'manual' | null> {
  const secret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get('authorization');
  if (secret && safeBearerMatch(authHeader, secret)) {
    return 'cron';
  }
  const session = await getAdminSessionFromRequest(req);
  return session ? 'manual' : null;
}

export async function GET(req: NextRequest) {
  const source = await authorizeCronOrAdmin(req);
  if (!source) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const summary = await runReminderJob(source);
    return NextResponse.json({ ok: true, source, summary, ranAt: new Date().toISOString() });
  } catch (err) {
    console.error('Reminder cron job error:', err);
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Reminder job failed.',
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  return GET(req);
}
