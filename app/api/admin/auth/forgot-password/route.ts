import { NextRequest, NextResponse } from 'next/server';
import { requestPasswordReset } from '@/lib/server/adminAuth';
import { checkRateLimit, getClientIp, isAllowedOrigin } from '@/lib/server/security';

export async function POST(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit('admin-forgot-password', ip, 5, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: `Too many reset requests. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const email = String(body.email || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { ok: false, error: 'Please enter a valid registered email address.' },
        { status: 400 }
      );
    }

    await requestPasswordReset(email, req.nextUrl.origin, ip);

    return NextResponse.json({
      ok: true,
      message:
        'If an administrator account matches that email, a single-use 6-digit verification code and reset link have been sent.',
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    return NextResponse.json(
      { ok: false, error: 'Could not process password recovery request.' },
      { status: 500 }
    );
  }
}
