import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest, logAdminActivity } from '@/lib/server/adminAuth';
import {
  syncAppointmentToGoogleCalendar,
  unsyncAppointmentFromGoogleCalendar,
} from '@/lib/server/appointmentStore';
import {
  extractBearerToken,
  fetchGoogleCalendarEvents,
  getCalendarBusySlots,
  getGoogleCalendarStatus,
  invalidateServerGoogleTokenCache,
  isServerGoogleCalendarReady,
} from '@/lib/server/googleCalendar';
import { deleteGoogleTokens, loadGoogleTokens } from '@/lib/server/googleTokenStore';
import { getClientIp, isAllowedOrigin } from '@/lib/server/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const bearerToken = extractBearerToken(req);
  const status = await getGoogleCalendarStatus();

  if (!bearerToken && !status.serverConfigured) {
    return NextResponse.json({
      ok: true,
      ...status,
      events: [],
      busySlots: [],
    });
  }

  const { searchParams } = new URL(req.url);
  const date = searchParams.get('date');
  const timeMin = searchParams.get('timeMin') || undefined;
  const timeMax = searchParams.get('timeMax') || undefined;

  const [eventsRes, busySlots] = await Promise.all([
    fetchGoogleCalendarEvents(bearerToken, { timeMin, timeMax, maxResults: 30 }),
    date && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? getCalendarBusySlots(date, bearerToken)
      : Promise.resolve([]),
  ]);

  if (!eventsRes.ok) {
    return NextResponse.json(
      {
        ok: false,
        ...status,
        connected: false,
        needsGoogleAuth: eventsRes.status === 401 || eventsRes.status === 403,
        error: eventsRes.error || 'Google Calendar token is invalid or expired.',
        events: [],
        busySlots: [],
      },
      { status: eventsRes.status === 401 ? 401 : 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    ...status,
    connected: true,
    calendarEmail: eventsRes.calendarEmail || status.calendarEmail,
    events: eventsRes.events,
    busySlots,
    updatedAt: new Date().toISOString(),
  });
}

export async function POST(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }

  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const bearerToken = extractBearerToken(req);
  const serverReady = await isServerGoogleCalendarReady();
  if (!bearerToken && !serverReady) {
    return NextResponse.json(
      {
        ok: false,
        needsGoogleAuth: true,
        error: 'Please connect Google Calendar before syncing events.',
      },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const action = String(body.action || '');
    const appointmentId = String(body.appointmentId || '').trim();
    if (!appointmentId) {
      return NextResponse.json(
        { ok: false, error: 'Appointment ID is required.' },
        { status: 400 }
      );
    }

    if (action === 'sync_appointment') {
      const updated = await syncAppointmentToGoogleCalendar(
        appointmentId,
        auth.admin.id,
        bearerToken
      );
      return NextResponse.json({ ok: true, appointment: updated });
    }

    if (action === 'unsync_appointment') {
      const updated = await unsyncAppointmentFromGoogleCalendar(
        appointmentId,
        auth.admin.id,
        bearerToken
      );
      return NextResponse.json({ ok: true, appointment: updated });
    }

    return NextResponse.json({ ok: false, error: 'Unsupported calendar action.' }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Calendar sync action failed.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }

  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  // Best-effort revocation of stored refresh token with Google
  try {
    const stored = await loadGoogleTokens();
    if (stored?.refreshToken) {
      await fetch(
        `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(stored.refreshToken)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          signal: AbortSignal.timeout(8_000),
        }
      ).catch(() => {});
    }
  } catch {
    // Non-fatal revocation failure
  }

  const removed = await deleteGoogleTokens();
  invalidateServerGoogleTokenCache();

  if (!removed.deleted) {
    return NextResponse.json(
      { ok: false, error: removed.error || 'Could not disconnect Google Calendar.' },
      { status: 500 }
    );
  }

  const ip = getClientIp(req);
  await logAdminActivity(
    auth.admin.id,
    'GOOGLE_CALENDAR_DISCONNECTED',
    `Disconnected server-stored Google Calendar tokens (${removed.backend}).`,
    ip
  );

  const envRefreshStillSet = Boolean(process.env.GOOGLE_REFRESH_TOKEN?.trim());
  const status = await getGoogleCalendarStatus();

  return NextResponse.json({
    ok: true,
    ...status,
    envRefreshStillSet,
    message: envRefreshStillSet
      ? 'Cleared stored OAuth tokens. Note: GOOGLE_REFRESH_TOKEN is still set as a server environment variable in Hostinger; remove it in hPanel to fully disconnect.'
      : 'Google Calendar disconnected successfully.',
  });
}
