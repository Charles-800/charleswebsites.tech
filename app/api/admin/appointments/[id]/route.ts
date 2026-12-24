import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest } from '@/lib/server/adminAuth';
import {
  approveAppointment,
  BookingConflictError,
  cancelAppointment,
  completeAppointment,
  deleteAppointmentRecord,
  getAppointmentById,
  rejectAppointment,
  rescheduleAppointment,
  retryAppointmentNotification,
  retryGoogleMeetGeneration,
  updateAppointmentNotes,
  type RetryNotificationType,
} from '@/lib/server/appointmentStore';
import { extractBearerToken } from '@/lib/server/googleCalendar';
import { isAllowedOrigin } from '@/lib/server/security';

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
