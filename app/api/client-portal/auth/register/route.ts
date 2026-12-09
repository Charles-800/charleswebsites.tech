import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp, isAllowedOrigin } from '@/lib/server/security';
import {
  createClientSession,
  getClientPortalWorkspace,
  registerClientPortalAccount,
  setClientSessionCookieOnResponse,
} from '@/lib/server/clientPortalStore';

export async function POST(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Cross-origin request rejected.' }, { status: 403 });
  }

  const ip = getClientIp(req);
  const limit = checkRateLimit('client_portal_register', ip, 10, 15 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Too many registration attempts. Please try again in ${limit.retryAfterSeconds}s.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json().catch(() => null)) as {
      fullName?: string;
      email?: string;
      phone?: string;
      company?: string;
      password?: string;
      confirmPassword?: string;
      rememberMe?: boolean;
    } | null;

    if (!body) {
      return NextResponse.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const fullName = String(body.fullName || '');
    const email = String(body.email || '');
    const phone = String(body.phone || '');
    const company = body.company ? String(body.company) : undefined;
    const password = String(body.password || '');
    const confirmPassword =
      body.confirmPassword !== undefined ? String(body.confirmPassword) : password;

    if (password !== confirmPassword) {
      return NextResponse.json(
        { ok: false, error: 'Password and confirmation password do not match.' },
        { status: 400 }
      );
    }

    const account = await registerClientPortalAccount({
      fullName,
      email,
      phone,
      company,
      password,
    });

    const { rawToken, expiresAt } = await createClientSession({
      accountId: account.id,
      rememberMe: Boolean(body.rememberMe),
      userAgent: req.headers.get('user-agent'),
      ipAddress: ip,
    });

    const workspace = await getClientPortalWorkspace(account.id);

    const response = NextResponse.json(
      {
        ok: true,
        account,
        accessToken: rawToken,
        expiresAt,
        workspace,
      },
      { status: 201 }
    );
    setClientSessionCookieOnResponse(response, rawToken, expiresAt, req);
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to create client portal account.';
    const status = message.includes('already exists') ? 409 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
