import { NextRequest, NextResponse } from 'next/server';
import {
  createAdminSession,
  logAdminActivity,
  setSessionCookieOnResponse,
  verifyAdminLogin,
} from '@/lib/server/adminAuth';
import { checkRateLimit, getClientIp, isAllowedOrigin } from '@/lib/server/security';

export async function POST(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit('admin-login', ip, 10, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Too many login attempts. Please try again in ${rl.retryAfterSeconds} seconds.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const identifier = String(body.identifier || body.username || body.email || '').trim();
    const password = String(body.password || '');
    const rememberMe = Boolean(body.rememberMe);

    if (!identifier || !password) {
      return NextResponse.json(
        { ok: false, error: 'Please enter both username/email and password.' },
        { status: 400 }
      );
    }

    const user = await verifyAdminLogin(identifier, password);
    if (!user) {
      return NextResponse.json(
        { ok: false, error: 'Invalid administrator credentials. Please try again.' },
        { status: 401 }
      );
    }

    const userAgent = req.headers.get('user-agent');
    const { rawToken, expiresAt } = await createAdminSession({
      adminId: user.id,
      rememberMe,
      userAgent,
      ipAddress: ip,
    });

    await logAdminActivity(
      user.id,
      'ADMIN_LOGIN',
      `Signed in to Admin Portal (${rememberMe ? 'Remember Me enabled' : 'Standard session'}).`,
      ip
    );

    const { passwordHash: _omit, ...publicAdmin } = user;
    const response = NextResponse.json({
      ok: true,
      admin: publicAdmin,
      expiresAt,
    });
    setSessionCookieOnResponse(response, rawToken, expiresAt, req);
    return response;
  } catch (err) {
    console.error('Admin login error:', err);
    return NextResponse.json({ ok: false, error: 'Authentication failed.' }, { status: 500 });
  }
}
