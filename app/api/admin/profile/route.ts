import { NextRequest, NextResponse } from 'next/server';
import {
  changeAdminPassword,
  getAdminActivityLogs,
  getAdminSessionFromRequest,
  listAdmins,
  listAdminSessions,
  revokeAllAdminSessions,
  revokeSessionById,
  updateAdminProfile,
} from '@/lib/server/adminAuth';
import { getClientIp, isAllowedOrigin } from '@/lib/server/security';

export async function GET(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const [admins, sessions, activityLogs] = await Promise.all([
    listAdmins(),
    listAdminSessions(auth.admin.id),
    getAdminActivityLogs(60),
  ]);

  return NextResponse.json({
    ok: true,
    admin: auth.admin,
    currentSessionId: auth.session.id,
    admins,
    sessions,
    activityLogs,
  });
}

export async function PATCH(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }

  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const ip = getClientIp(req);

  try {
    const body = await req.json();
    const action = String(body.action || 'update_profile');

    if (action === 'update_profile') {
      const updated = await updateAdminProfile(
        auth.admin.id,
        {
          fullName: body.fullName,
          username: body.username,
          email: body.email,
        },
        ip
      );
      return NextResponse.json({ ok: true, admin: updated, message: 'Profile updated successfully.' });
    }

    if (action === 'change_password') {
      const currentPassword = String(body.currentPassword || '');
      const newPassword = String(body.newPassword || '');
      const confirmPassword = String(body.confirmPassword || '');
      if (newPassword !== confirmPassword) {
        return NextResponse.json(
          { ok: false, error: 'New password and confirmation do not match.' },
          { status: 400 }
        );
      }
      await changeAdminPassword(auth.admin.id, currentPassword, newPassword, auth.session.id, ip);
      return NextResponse.json({
        ok: true,
        message: 'Password updated successfully. Other active sessions were signed out.',
      });
    }

    if (action === 'revoke_other_sessions') {
      await revokeAllAdminSessions(auth.admin.id, auth.session.id);
      const sessions = await listAdminSessions(auth.admin.id);
      return NextResponse.json({ ok: true, sessions, message: 'Other active sessions revoked.' });
    }

    if (action === 'revoke_session') {
      const sessionId = String(body.sessionId || '');
      if (!sessionId || sessionId === auth.session.id) {
        return NextResponse.json(
          { ok: false, error: 'Cannot revoke current session here; use Logout instead.' },
          { status: 400 }
        );
      }
      await revokeSessionById(auth.admin.id, sessionId);
      const sessions = await listAdminSessions(auth.admin.id);
      return NextResponse.json({ ok: true, sessions, message: 'Session revoked.' });
    }

    return NextResponse.json({ ok: false, error: 'Unsupported profile action.' }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update administrator settings.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
