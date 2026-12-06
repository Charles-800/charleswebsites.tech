import { NextRequest, NextResponse } from 'next/server';
import { countAdmins, getAdminSessionFromRequest } from '@/lib/server/adminAuth';

export async function GET(req: NextRequest) {
  try {
    const [totalAdmins, auth] = await Promise.all([
      countAdmins(),
      getAdminSessionFromRequest(req),
    ]);

    return NextResponse.json({
      ok: true,
      hasAdmin: totalAdmins > 0,
      authenticated: Boolean(auth),
      admin: auth?.admin || null,
    });
  } catch (err) {
    console.error('Admin auth status check error:', err);
    return NextResponse.json({ ok: false, error: 'Failed to check auth status.' }, { status: 500 });
  }
}
