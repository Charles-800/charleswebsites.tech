import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest } from '@/lib/server/adminAuth';
import {
  approveAppointment,
  BookingConflictError,
  cancelAppointment,
  completeAppointment,
  deleteAppointmentRecord,
  editAppointment,
  getAppointmentById,
  rejectAppointment,
  rescheduleAppointment,
  retryAppointmentNotification,
  retryGoogleMeetGeneration,
  sendManualAppointmentNotification,
  updateAppointmentNotes,
  type AppointmentStatus,
  type MeetingMethod,
  type NotificationPreference,
  type RetryNotificationType,
} from '@/lib/server/appointmentStore';
import { extractBearerToken } from '@/lib/server/googleCalendar';
import { isAllowedOrigin, sanitizeSingleLine } from '@/lib/server/security';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAdminSessionFromRequest(request);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const appointment = await getAppointmentById(id);
  if (!appointment) {
    return NextResponse.json({ ok: false, error: 'Appointment not found.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true, appointment });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }

  const auth = await getAdminSessionFromRequest(request);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;

  try {
    const body = await request.json();
    const action = String(body.action || '').toLowerCase();
    const adminId = auth.admin.id;
    const googleAccessToken = extractBearerToken(request);

    if (action === 'approve' || body.status === 'APPROVED') {
      const updated = await approveAppointment(id, adminId, {
        adminNotes: body.adminNotes,
        meetingLink: body.meetingLink,
        meetingLocation: body.meetingLocation,
        googleAccessToken,
      });
      return NextResponse.json({ ok: true, appointment: updated });
    }

    if (action === 'reject' || body.status === 'REJECTED') {
      const updated = await rejectAppointment(
        id,
        adminId,
        body.rejectionReason,
        body.adminNotes,
        googleAccessToken
      );
      return NextResponse.json({ ok: true, appointment: updated });
    }

    if (action === 'reschedule' || body.status === 'RESCHEDULED') {
      const newDate = String(body.appointmentDate || '');
      const newStartTime = String(body.startTime || '');
      if (!newDate || !newStartTime) {
        return NextResponse.json(
          { ok: false, error: 'New appointmentDate and startTime are required to reschedule.' },
          { status: 400 }
        );
      }
      const updated = await rescheduleAppointment(
        id,
        adminId,
        newDate,
        newStartTime,
        body.adminNotes,
        googleAccessToken
      );
      return NextResponse.json({ ok: true, appointment: updated });
    }

    if (action === 'complete' || body.status === 'COMPLETED') {
      const updated = await completeAppointment(id, adminId, body.adminNotes);
      return NextResponse.json({ ok: true, appointment: updated });
    }

    if (action === 'cancel' || body.status === 'CANCELLED') {
      const updated = await cancelAppointment(
        id,
        adminId,
        body.reason || body.rejectionReason,
        googleAccessToken
      );
      return NextResponse.json({ ok: true, appointment: updated });
    }

    if (action === 'notes' || body.adminNotes !== undefined) {
      const updated = await updateAppointmentNotes(id, adminId, String(body.adminNotes || ''));
      return NextResponse.json({ ok: true, appointment: updated });
    }

    if (action === 'retry_meet') {
      const updated = await retryGoogleMeetGeneration(id, adminId, googleAccessToken);
      return NextResponse.json({ ok: true, appointment: updated });
    }

    if (action === 'retry_email') {
      const validTypes: RetryNotificationType[] = [
        'admin_confirmation',
        'client_confirmation',
        'admin_reminder',
        'client_reminder',
      ];
      const notificationType = String(body.notificationType || '') as RetryNotificationType;
      if (!validTypes.includes(notificationType)) {
        return NextResponse.json(
          { ok: false, error: 'Invalid notificationType for email retry.' },
          { status: 400 }
        );
      }
      const updated = await retryAppointmentNotification(id, adminId, notificationType);
      return NextResponse.json({ ok: true, appointment: updated });
    }

    if (action === 'edit') {
      const validMethods: MeetingMethod[] = ['google_meet', 'phone_call', 'physical'];
      const validPrefs: NotificationPreference[] = ['both', 'email', 'sms', 'none'];
      const validStatuses: AppointmentStatus[] = [
        'PENDING',
        'APPROVED',
        'REJECTED',
        'RESCHEDULED',
        'COMPLETED',
        'CANCELLED',
      ];
      const nextEmail =
        body.email !== undefined ? sanitizeSingleLine(String(body.email), 150).toLowerCase() : undefined;
      if (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
        return NextResponse.json(
          { ok: false, error: 'Please provide a valid client email address.' },
          { status: 400 }
        );
      }
      const nextDate =
        body.appointmentDate !== undefined
          ? sanitizeSingleLine(String(body.appointmentDate), 10)
          : undefined;
      if (nextDate && !/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
        return NextResponse.json(
          { ok: false, error: 'Invalid date format (expected YYYY-MM-DD).' },
          { status: 400 }
        );
      }
      const nextStart =
        body.startTime !== undefined ? sanitizeSingleLine(String(body.startTime), 5) : undefined;
      if (nextStart && !/^\d{2}:\d{2}$/.test(nextStart)) {
        return NextResponse.json(
          { ok: false, error: 'Invalid start time format (expected HH:MM).' },
          { status: 400 }
        );
      }
      const nextEnd =
        body.endTime !== undefined && body.endTime !== ''
          ? sanitizeSingleLine(String(body.endTime), 5)
          : undefined;
      if (nextEnd && !/^\d{2}:\d{2}$/.test(nextEnd)) {
        return NextResponse.json(
          { ok: false, error: 'Invalid end time format (expected HH:MM).' },
          { status: 400 }
        );
      }
      const rawMethod = String(body.meetingMethod || '').toLowerCase() as MeetingMethod;
      const rawPref = String(body.notificationPreference || '').toLowerCase() as NotificationPreference;
      const rawStatus = String(body.status || '').toUpperCase() as AppointmentStatus;
      const durationMinutes =
        body.durationMinutes !== undefined && body.durationMinutes !== ''
          ? Number(body.durationMinutes)
          : undefined;

      const updated = await editAppointment(id, adminId, {
        fullName:
          body.fullName !== undefined ? sanitizeSingleLine(String(body.fullName), 120) : undefined,
        email: nextEmail,
        phone: body.phone !== undefined ? sanitizeSingleLine(String(body.phone), 50) : undefined,
        company:
          body.company !== undefined ? sanitizeSingleLine(String(body.company), 140) : undefined,
        serviceId:
          body.serviceId !== undefined ? sanitizeSingleLine(String(body.serviceId), 64) : undefined,
        appointmentTitle:
          body.appointmentTitle !== undefined
            ? sanitizeSingleLine(String(body.appointmentTitle), 180)
            : undefined,
        appointmentDate: nextDate,
        startTime: nextStart,
        endTime: nextEnd,
        durationMinutes: Number.isFinite(durationMinutes) ? durationMinutes : undefined,
        meetingMethod: validMethods.includes(rawMethod) ? rawMethod : undefined,
        meetingLocation:
          body.meetingLocation !== undefined
            ? sanitizeSingleLine(String(body.meetingLocation), 240)
            : undefined,
        projectDescription:
          body.projectDescription !== undefined
            ? String(body.projectDescription).trim().slice(0, 2000)
            : undefined,
        adminNotes:
          body.adminNotes !== undefined ? String(body.adminNotes).trim().slice(0, 2000) : undefined,
        status: validStatuses.includes(rawStatus) ? rawStatus : undefined,
        notificationPreference: validPrefs.includes(rawPref) ? rawPref : undefined,
        smsConsent: body.smsConsent !== undefined ? Boolean(body.smsConsent) : undefined,
        googleAccessToken,
      });
      return NextResponse.json({ ok: true, appointment: updated });
    }

    if (action === 'send_confirmation' || action === 'send_reminder') {
      const channelRaw = String(body.channel || 'email').toLowerCase();
      const channel: 'email' | 'sms' | 'both' =
        channelRaw === 'sms' || channelRaw === 'both' ? channelRaw : 'email';
      const outcome = await sendManualAppointmentNotification(id, adminId, {
        kind: action === 'send_confirmation' ? 'confirmation' : 'reminder',
        channel,
      });
      return NextResponse.json({
        ok: true,
        appointment: outcome.appointment,
        notificationResults: outcome.results,
      });
    }

    return NextResponse.json({ ok: false, error: 'Unsupported update action.' }, { status: 400 });
  } catch (err) {
    if (err instanceof BookingConflictError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 409 });
    }
    const message = err instanceof Error ? err.message : 'Failed to update appointment.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }

  const auth = await getAdminSessionFromRequest(request);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  let confirmed = searchParams.get('confirm') === 'true';
  if (!confirmed) {
    try {
      const body = await request.json();
      confirmed = body?.confirm === true;
    } catch {}
  }

  if (!confirmed) {
    return NextResponse.json(
      { ok: false, error: 'Explicit confirmation is required to delete an appointment.' },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  const googleAccessToken = extractBearerToken(request);
  const deleted = await deleteAppointmentRecord(id, auth.admin.id, googleAccessToken);
  if (!deleted) {
    return NextResponse.json({ ok: false, error: 'Appointment not found.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true, message: 'Appointment deleted permanently.' });
}
