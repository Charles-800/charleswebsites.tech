import { NextRequest, NextResponse } from 'next/server';
import { isAllowedOrigin } from '@/lib/server/security';
import {
  CLIENT_SESSION_COOKIE,
  clearClientSessionCookieOnResponse,
  extractClientBearerToken,
  revokeClientSessionByToken,
} from '@/lib/server/clientPortalStore';

export async function POST(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Cross-origin request rejected.' }, { status: 403 });
  }

  try {
    const bearer = extractClientBearerToken(req);
    const cookieToken = req.cookies.get(CLIENT_SESSION_COOKIE)?.value;

    await Promise.all([
      bearer ? revokeClientSessionByToken(bearer) : Promise.resolve(),
      cookieToken && cookieToken !== bearer ? revokeClientSessionByToken(cookieToken) : Promise.resolve(),
    ]);

    const response = NextResponse.json({ ok: true }, { status: 200 });
    clearClientSessionCookieOnResponse(response, req);
    return response;
  } catch (err) {
    console.error('Client portal logout failed:', err);
    const response = NextResponse.json({ ok: true }, { status: 200 });
    clearClientSessionCookieOnResponse(response, req);
    return response;
  }
}
