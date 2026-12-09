import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest } from '@/lib/server/adminAuth';
import {
  syncAppointmentToGoogleCalendar,
  unsyncAppointmentFromGoogleCalendar,
} from '@/lib/server/appointmentStore';
import {
  extractBearerToken,
  fetchGoogleCalendarEvents,
  getCalendarBusySlots,
  getGoogleCalendarStatus,
} from '@/lib/server/googleCalendar';
import { isAllowedOrigin } from '@/lib/server/security';

export async function GET(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const bearerToken = extractBearerToken(req);
  if (!bearerToken) {
    const status = await getGoogleCalendarStatus();
    return NextResponse.json({ ok: true, ...status, events: [], busySlots: [] });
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
        needsGoogleAuth: eventsRes.status === 401 || eventsRes.status === 403,
        error: eventsRes.error || 'Google Calendar token is invalid or expired.',
      },
      { status: eventsRes.status === 401 ? 401 : 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    oauthConfigured: true,
    connected: true,
    calendarEmail: eventsRes.calendarEmail,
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
  if (!bearerToken) {
    return NextResponse.json(
      {
        ok: false,
        needsGoogleAuth: true,
        error: 'Please sign in with Google to sync calendar events.',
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
