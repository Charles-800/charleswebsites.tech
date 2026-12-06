import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest, logAdminActivity } from '@/lib/server/adminAuth';
import { exchangeGoogleAuthCode } from '@/lib/server/googleCalendar';

export async function GET(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.redirect(new URL('/admin/login', req.url));
  }

  const { searchParams } = new URL(req.url);
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const savedState = req.cookies.get('cw_gcal_state')?.value;

  const dashboardUrl = new URL('/admin/dashboard', req.url);
  dashboardUrl.searchParams.set('tab', 'calendar');

  if (!code || !state || !savedState || state !== savedState) {
    dashboardUrl.searchParams.set('calendarError', 'Invalid or expired Google OAuth state.');
    return NextResponse.redirect(dashboardUrl);
  }

  try {
    const integration = await exchangeGoogleAuthCode(code, req.nextUrl.origin);
    await logAdminActivity(
      auth.admin.id,
      'CALENDAR_CONNECTED',
      `Connected Google Calendar (${integration.calendarEmail || 'primary'}).`
    );
    dashboardUrl.searchParams.set('calendarConnected', '1');
    const res = NextResponse.redirect(dashboardUrl);
    res.cookies.delete('cw_gcal_state');
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Google Calendar connection failed.';
    dashboardUrl.searchParams.set('calendarError', msg);
    return NextResponse.redirect(dashboardUrl);
  }
}
