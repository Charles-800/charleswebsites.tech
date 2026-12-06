import { NextRequest, NextResponse } from 'next/server';
import { completePasswordReset } from '@/lib/server/adminAuth';
import { checkRateLimit, getClientIp, isAllowedOrigin } from '@/lib/server/security';

export async function POST(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit('admin-reset-password', ip, 10, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: `Too many reset attempts. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const email = String(body.email || '').trim();
    const codeOrToken = String(body.code || body.token || body.codeOrToken || '').trim();
    const newPassword = String(body.newPassword || '');
    const confirmPassword = String(body.confirmPassword || '');

    if (!email || !codeOrToken || !newPassword) {
      return NextResponse.json(
        { ok: false, error: 'Email, verification code/token, and new password are required.' },
        { status: 400 }
      );
    }

    if (newPassword !== confirmPassword) {
      return NextResponse.json(
        { ok: false, error: 'New password and confirmation do not match.' },
        { status: 400 }
      );
    }

    await completePasswordReset({
      email,
      codeOrToken,
      newPassword,
      ipAddress: ip,
    });

    return NextResponse.json({
      ok: true,
      message: 'Your password has been updated. All prior sessions were invalidated. Please sign in.',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Password reset failed.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
