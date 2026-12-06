import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest, logAdminActivity } from '@/lib/server/adminAuth';
import {
  buildGoogleOAuthUrl,
  disconnectGoogleCalendar,
  getGoogleCalendarStatus,
} from '@/lib/server/googleCalendar';
import { isAllowedOrigin } from '@/lib/server/security';

export async function GET(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  if (searchParams.get('connect') === '1') {
    const state = crypto.randomBytes(24).toString('hex');
    const url = buildGoogleOAuthUrl(state, req.nextUrl.origin);
    if (!url) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Google Calendar OAuth is not configured on the server (set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET).',
        },
        { status: 400 }
      );
    }

    const res = NextResponse.json({ ok: true, authUrl: url });
    res.cookies.set('cw_gcal_state', state, {
      httpOnly: true,
      path: '/',
      maxAge: 600,
      sameSite: 'lax',
    });
    return res;
  }

  const status = await getGoogleCalendarStatus();
  return NextResponse.json({ ok: true, ...status });
}

export async function DELETE(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  await disconnectGoogleCalendar();
  await logAdminActivity(auth.admin.id, 'CALENDAR_DISCONNECTED', 'Disconnected Google Calendar integration.');
  return NextResponse.json({ ok: true, connected: false });
}
