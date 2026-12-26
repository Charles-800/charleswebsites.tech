import { NextRequest, NextResponse } from 'next/server';
import {
  BookingConflictError,
  createAppointment,
  getAllServices,
  getAppointmentSettings,
  getAvailableSlotsForDate,
} from '@/lib/server/appointmentStore';
import {
  checkRateLimit,
  getClientIp,
  isAllowedOrigin,
  sanitizeSingleLine,
} from '@/lib/server/security';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const date = searchParams.get('date');
    const serviceId = searchParams.get('serviceId') || undefined;

    if (date) {
      const avail = await getAvailableSlotsForDate(date, serviceId, undefined, {
        publicView: true,
      });
      return NextResponse.json(
        {
          ok: true,
          date: avail.date,
          blocked: avail.blocked,
          message: avail.reason,
          onlineBookingEnabled: avail.onlineBookingEnabled,
          slots: avail.slots,
          settings: {
            workingDays: avail.settings.workingDays,
            startHour: avail.settings.startHour,
            endHour: avail.settings.endHour,
            slotDuration: avail.settings.slotDuration,
            bookingIntervalMinutes: avail.settings.bookingIntervalMinutes,
            bufferMinutes: avail.settings.bufferMinutes,
            onlineBookingEnabled: avail.settings.onlineBookingEnabled,
            physicalLocation: avail.settings.physicalLocation,
            whatsappNumber: avail.settings.whatsappNumber,
          },
        },
        { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
      );
    }

    const [services, settings] = await Promise.all([
      getAllServices(false),
      getAppointmentSettings(),
    ]);

    return NextResponse.json(
      {
        ok: true,
        services,
        settings: {
          workingDays: settings.workingDays,
          startHour: settings.startHour,
          endHour: settings.endHour,
          slotDuration: settings.slotDuration,
          bookingIntervalMinutes: settings.bookingIntervalMinutes,
          bufferMinutes: settings.bufferMinutes,
          minAdvanceHours: settings.minAdvanceHours,
          maxBookingDays: settings.maxBookingDays,
          onlineBookingEnabled: settings.onlineBookingEnabled,
          onlineBookingDisabledMessage: settings.onlineBookingEnabled
            ? undefined
            : settings.onlineBookingDisabledMessage,
          physicalLocation: settings.physicalLocation,
          whatsappNumber: settings.whatsappNumber,
        },
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (err) {
    console.error('Error loading appointment metadata:', err);
    return NextResponse.json(
      { ok: false, error: 'Failed to load appointment options.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit('public-book-appointment', ip, 12, 60 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Too many booking requests. Please wait ${rl.retryAfterSeconds} seconds.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();

    // Honeypot check
    if (body.companyWebsite && String(body.companyWebsite).trim().length > 0) {
      return NextResponse.json({ ok: false, error: 'Invalid submission.' }, { status: 400 });
    }

    const fullName = sanitizeSingleLine(String(body.fullName || ''), 120);
    const email = sanitizeSingleLine(String(body.email || ''), 150).toLowerCase();
    const phone = sanitizeSingleLine(String(body.phone || ''), 50);
    const company = body.company ? sanitizeSingleLine(String(body.company), 140) : undefined;
    const serviceId = sanitizeSingleLine(String(body.serviceId || ''), 64);
    const appointmentDate = sanitizeSingleLine(String(body.appointmentDate || ''), 10);
    const startTime = sanitizeSingleLine(String(body.startTime || ''), 5);
    const meetingType = body.meetingType === 'physical' ? 'physical' : 'online';
    const budgetRange = body.budgetRange
      ? sanitizeSingleLine(String(body.budgetRange), 100)
      : undefined;
    const projectDescription = body.projectDescription
      ? String(body.projectDescription).trim().slice(0, 2000)
      : undefined;
    const additionalNotes = body.additionalNotes
      ? String(body.additionalNotes).trim().slice(0, 1000)
      : undefined;

    if (!fullName || fullName.length < 2) {
      return NextResponse.json({ ok: false, error: 'Please enter your full name.' }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ ok: false, error: 'Please enter a valid email address.' }, { status: 400 });
    }
    if (phone.replace(/\D/g, '').length < 9) {
      return NextResponse.json({ ok: false, error: 'Please enter a valid phone number.' }, { status: 400 });
    }
    if (!serviceId || !/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate) || !/^\d{2}:\d{2}$/.test(startTime)) {
      return NextResponse.json(
        { ok: false, error: 'Please select a valid service, date, and time slot.' },
        { status: 400 }
      );
    }
    if (body.consent !== true) {
      return NextResponse.json(
        { ok: false, error: 'Please accept the privacy notice and consent checkbox.' },
        { status: 400 }
      );
    }

    const appointment = await createAppointment({
      fullName,
      email,
      phone,
      company,
      serviceId,
      appointmentDate,
      startTime,
      meetingType,
      budgetRange,
      projectDescription,
      additionalNotes,
      initialStatus: 'PENDING',
    });

    return NextResponse.json(
      {
        ok: true,
        appointment: {
          id: appointment.id,
          referenceNumber: appointment.referenceNumber,
          serviceId: appointment.serviceId,
          serviceName: appointment.serviceName,
          appointmentDate: appointment.appointmentDate,
          startTime: appointment.startTime,
          endTime: appointment.endTime,
          timezone: appointment.timezone,
          meetingType: appointment.meetingType,
          meetingLink:
            appointment.googleMeetStatus === 'generated' && appointment.googleMeetLink
              ? appointment.googleMeetLink
              : undefined,
          googleMeetReady: appointment.googleMeetStatus === 'generated',
          confirmationEmailSent: appointment.clientConfirmationEmailStatus === 'sent',
          meetingLocation: appointment.meetingLocation,
          status: appointment.status,
          createdAt: appointment.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof BookingConflictError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 409 });
    }
    console.error('Error booking appointment:', err);
    const message = err instanceof Error ? err.message : 'Failed to book appointment.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
