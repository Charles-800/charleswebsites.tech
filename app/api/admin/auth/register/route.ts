import { NextRequest, NextResponse } from 'next/server';
import {
  countAdmins,
  createAdditionalAdmin,
  getAdminSessionFromRequest,
  registerFirstAdmin,
} from '@/lib/server/adminAuth';
import { checkRateLimit, getClientIp, isAllowedOrigin } from '@/lib/server/security';

export async function POST(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit('admin-register', ip, 10, 60 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: `Too many registration attempts. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const fullName = String(body.fullName || '');
    const username = String(body.username || '');
    const email = String(body.email || '');
    const password = String(body.password || '');
    const confirmPassword = String(body.confirmPassword || '');

    if (!fullName.trim() || !username.trim() || !email.trim() || !password) {
      return NextResponse.json(
        { ok: false, error: 'All registration fields are required.' },
        { status: 400 }
      );
    }

    if (password !== confirmPassword) {
      return NextResponse.json(
        { ok: false, error: 'Password and confirm password do not match.' },
        { status: 400 }
      );
    }

    const total = await countAdmins();
    if (total === 0) {
      const created = await registerFirstAdmin({ fullName, username, email, password });
      return NextResponse.json(
        {
          ok: true,
          admin: created,
          message: 'Administrator account created successfully. You can now sign in.',
        },
        { status: 201 }
      );
    }

    // Public registration is locked once the first administrator exists
    const auth = await getAdminSessionFromRequest(req);
    if (!auth) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Public registration is disabled. Only a signed-in administrator can create additional accounts.',
        },
        { status: 403 }
      );
    }

    const created = await createAdditionalAdmin(
      auth.admin.id,
      { fullName, username, email, password },
      ip
    );
    return NextResponse.json(
      {
        ok: true,
        admin: created,
        message: 'Additional administrator account created successfully.',
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to register administrator.';
    const status = message.includes('already') || message.includes('taken') ? 409 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
