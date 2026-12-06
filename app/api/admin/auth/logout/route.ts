import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_SESSION_COOKIE,
  clearSessionCookieOnResponse,
  getAdminSessionFromRequest,
  logAdminActivity,
  revokeSessionByToken,
} from '@/lib/server/adminAuth';
import { getClientIp, isAllowedOrigin } from '@/lib/server/security';

export async function POST(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }

  try {
    const auth = await getAdminSessionFromRequest(req);
    const token = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    if (auth) {
      await logAdminActivity(
        auth.admin.id,
        'ADMIN_LOGOUT',
        'Signed out of Admin Portal.',
        getClientIp(req)
      );
    }
    await revokeSessionByToken(token);

    const response = NextResponse.json({ ok: true, message: 'Logged out safely.' });
    clearSessionCookieOnResponse(response, req);
    return response;
  } catch (err) {
    console.error('Logout error:', err);
    const response = NextResponse.json({ ok: true });
    clearSessionCookieOnResponse(response, req);
    return response;
  }
}
