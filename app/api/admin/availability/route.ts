import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest } from '@/lib/server/adminAuth';
import {
  addAnnualHoliday,
  addVacationPeriod,
  deleteAnnualHoliday,
  deleteSpecialDateOverride,
  deleteVacationPeriod,
  getAnnualHolidays,
  getAppointmentSettings,
  getAvailabilityConflicts,
  getAvailableSlotsForDate,
  getBlockedDateRecords,
  getBlockedTimeSlots,
  getSpecialDateOverrides,
  getVacationPeriods,
  resetAvailabilityToPrevious,
  saveAppointmentSettings,
  upsertSpecialDateOverride,
} from '@/lib/server/appointmentStore';
import { isAllowedOrigin } from '@/lib/server/security';

export const dynamic = 'force-dynamic';

async function loadFullAvailabilityPayload() {
  const [
    settings,
    blockedDates,
    blockedSlots,
    specialOverrides,
    annualHolidays,
    vacationPeriods,
    conflicts,
  ] = await Promise.all([
    getAppointmentSettings(),
    getBlockedDateRecords(),
    getBlockedTimeSlots(),
    getSpecialDateOverrides(),
    getAnnualHolidays(),
    getVacationPeriods(),
    getAvailabilityConflicts(),
  ]);

  return {
    settings,
    blockedDates,
    blockedSlots,
    specialOverrides,
    annualHolidays,
    vacationPeriods,
    conflicts,
  };
}

export async function GET(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const payload = await loadFullAvailabilityPayload();
  return NextResponse.json(
    { ok: true, ...payload },
    { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
  );
}

export async function PUT(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    await saveAppointmentSettings(
      {
        workingDays: Array.isArray(body.workingDays) ? body.workingDays : undefined,
        startHour: body.startHour,
        endHour: body.endHour,
        slotDuration: body.slotDuration,
        bookingIntervalMinutes: body.bookingIntervalMinutes,
        bufferMinutes: body.bufferMinutes,
        minAdvanceHours: body.minAdvanceHours,
        maxBookingDays: body.maxBookingDays,
        onlineBookingEnabled:
          typeof body.onlineBookingEnabled === 'boolean' ? body.onlineBookingEnabled : undefined,
        onlineBookingDisabledMessage: body.onlineBookingDisabledMessage,
        weeklySchedule: body.weeklySchedule,
        physicalLocation: body.physicalLocation,
        whatsappNumber: body.whatsappNumber,
        adminNotificationEmail: body.adminNotificationEmail,
      },
      auth.admin.id
    );

    const payload = await loadFullAvailabilityPayload();
    return NextResponse.json({ ok: true, ...payload });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to save availability settings.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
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
    const action = typeof body.action === 'string' ? body.action.trim() : '';

    if (action === 'reset_previous') {
      await resetAvailabilityToPrevious(auth.admin.id);
      const payload = await loadFullAvailabilityPayload();
      return NextResponse.json({ ok: true, ...payload });
    }

    if (action === 'toggle_online_booking') {
      if (typeof body.enabled !== 'boolean') {
        return NextResponse.json(
          { ok: false, error: 'Missing boolean "enabled" flag.' },
          { status: 400 }
        );
      }
      await saveAppointmentSettings(
        {
          onlineBookingEnabled: body.enabled,
          ...(typeof body.message === 'string'
            ? { onlineBookingDisabledMessage: body.message }
            : {}),
        },
        auth.admin.id,
        {
          actionName: body.enabled ? 'ONLINE_BOOKING_ENABLED' : 'ONLINE_BOOKING_DISABLED',
        }
      );
      const payload = await loadFullAvailabilityPayload();
      return NextResponse.json({ ok: true, ...payload });
    }

    if (action === 'upsert_override') {
      const override = await upsertSpecialDateOverride(
        {
          overrideDate: String(body.overrideDate || ''),
          mode: body.mode === 'custom_hours' ? 'custom_hours' : 'blocked',
          category: body.category,
          label: body.label,
          sessions: body.sessions,
          breaks: body.breaks,
          reason: body.reason,
        },
        auth.admin.id
      );
      const payload = await loadFullAvailabilityPayload();
      return NextResponse.json({ ok: true, override, ...payload }, { status: 201 });
    }

    if (action === 'delete_override') {
      const id = String(body.id || body.overrideDate || '').trim();
      if (!id) {
        return NextResponse.json({ ok: false, error: 'Missing override id or date.' }, { status: 400 });
      }
      await deleteSpecialDateOverride(id, auth.admin.id);
      const payload = await loadFullAvailabilityPayload();
      return NextResponse.json({ ok: true, ...payload });
    }

    if (action === 'add_holiday') {
      const holiday = await addAnnualHoliday(
        {
          month: Number(body.month),
          day: Number(body.day),
          name: String(body.name || ''),
          reason: body.reason,
          isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
        },
        auth.admin.id
      );
      const payload = await loadFullAvailabilityPayload();
      return NextResponse.json({ ok: true, holiday, ...payload }, { status: 201 });
    }

    if (action === 'delete_holiday') {
      const id = String(body.id || '').trim();
      if (!id) {
        return NextResponse.json({ ok: false, error: 'Missing holiday id.' }, { status: 400 });
      }
      await deleteAnnualHoliday(id, auth.admin.id);
      const payload = await loadFullAvailabilityPayload();
      return NextResponse.json({ ok: true, ...payload });
    }

    if (action === 'add_vacation') {
      const vacation = await addVacationPeriod(
        {
          name: String(body.name || ''),
          startDate: String(body.startDate || ''),
          endDate: String(body.endDate || ''),
          reason: body.reason,
          isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
        },
        auth.admin.id
      );
      const payload = await loadFullAvailabilityPayload();
      return NextResponse.json({ ok: true, vacation, ...payload }, { status: 201 });
    }

    if (action === 'delete_vacation') {
      const id = String(body.id || '').trim();
      if (!id) {
        return NextResponse.json({ ok: false, error: 'Missing vacation id.' }, { status: 400 });
      }
      await deleteVacationPeriod(id, auth.admin.id);
      const payload = await loadFullAvailabilityPayload();
      return NextResponse.json({ ok: true, ...payload });
    }

    if (action === 'preview_date') {
      const date = String(body.date || '').trim();
      const serviceId = body.serviceId ? String(body.serviceId) : undefined;
      const preview = await getAvailableSlotsForDate(date, serviceId, undefined, {
        publicView: false,
      });
      return NextResponse.json({ ok: true, preview });
    }

    // Backwards-compatible default: POST without action saves settings just like before
    await saveAppointmentSettings(
      {
        workingDays: Array.isArray(body.workingDays) ? body.workingDays : undefined,
        startHour: body.startHour,
        endHour: body.endHour,
        slotDuration: body.slotDuration,
        bookingIntervalMinutes: body.bookingIntervalMinutes,
        bufferMinutes: body.bufferMinutes,
        minAdvanceHours: body.minAdvanceHours,
        maxBookingDays: body.maxBookingDays,
        onlineBookingEnabled:
          typeof body.onlineBookingEnabled === 'boolean' ? body.onlineBookingEnabled : undefined,
        onlineBookingDisabledMessage: body.onlineBookingDisabledMessage,
        weeklySchedule: body.weeklySchedule,
        physicalLocation: body.physicalLocation,
        whatsappNumber: body.whatsappNumber,
        adminNotificationEmail: body.adminNotificationEmail,
      },
      auth.admin.id
    );
    const payload = await loadFullAvailabilityPayload();
    return NextResponse.json({ ok: true, ...payload });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to save availability settings.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
