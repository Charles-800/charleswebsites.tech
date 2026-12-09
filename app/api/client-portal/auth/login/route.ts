import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp, isAllowedOrigin } from '@/lib/server/security';
import {
  createClientSession,
  getClientPortalWorkspace,
  setClientSessionCookieOnResponse,
  verifyClientLogin,
} from '@/lib/server/clientPortalStore';

export async function POST(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Cross-origin request rejected.' }, { status: 403 });
  }

  const ip = getClientIp(req);
  const limit = checkRateLimit('client_portal_login', ip, 12, 15 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Too many sign-in attempts. Please wait ${limit.retryAfterSeconds}s before trying again.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json().catch(() => null)) as {
      email?: string;
      password?: string;
      rememberMe?: boolean;
    } | null;

    const email = String(body?.email || '').trim();
    const password = String(body?.password || '');

    if (!email || !password) {
      return NextResponse.json(
        { ok: false, error: 'Email address and password are required.' },
        { status: 400 }
      );
    }

    const account = await verifyClientLogin(email, password);
    if (!account) {
      return NextResponse.json(
        { ok: false, error: 'Invalid email address or password.' },
        { status: 401 }
      );
    }

    const { rawToken, expiresAt } = await createClientSession({
      accountId: account.id,
      rememberMe: Boolean(body?.rememberMe),
      userAgent: req.headers.get('user-agent'),
      ipAddress: ip,
    });

    const workspace = await getClientPortalWorkspace(account.id);
    if (!workspace) {
      return NextResponse.json({ ok: false, error: 'Client workspace unavailable.' }, { status: 404 });
    }

    const response = NextResponse.json(
      {
        ok: true,
        account: workspace.account,
        accessToken: rawToken,
        expiresAt,
        workspace,
      },
      { status: 200 }
    );
    setClientSessionCookieOnResponse(response, rawToken, expiresAt, req);
    return response;
  } catch (err) {
    console.error('Client portal login failed:', err);
    return NextResponse.json(
      { ok: false, error: 'Authentication service failed. Please try again.' },
      { status: 500 }
    );
  }
}
