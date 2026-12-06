import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest } from '@/lib/server/adminAuth';
import {
  getAppointmentSettings,
  saveAppointmentSettings,
} from '@/lib/server/appointmentStore';
import { isAllowedOrigin } from '@/lib/server/security';

export async function GET(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  const settings = await getAppointmentSettings();
  return NextResponse.json({ ok: true, settings });
}

export async function POST(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const updated = await saveAppointmentSettings(
      {
        workingDays: Array.isArray(body.workingDays) ? body.workingDays : undefined,
        startHour: body.startHour,
        endHour: body.endHour,
        slotDuration: body.slotDuration,
        bufferMinutes: body.bufferMinutes,
        minAdvanceHours: body.minAdvanceHours,
        maxBookingDays: body.maxBookingDays,
        physicalLocation: body.physicalLocation,
        whatsappNumber: body.whatsappNumber,
        adminNotificationEmail: body.adminNotificationEmail,
      },
      auth.admin.id
    );
    return NextResponse.json({ ok: true, settings: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to save availability settings.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
