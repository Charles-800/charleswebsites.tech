import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest } from '@/lib/server/adminAuth';
import {
  BookingConflictError,
  createAppointment,
  getAllAppointments,
  getDashboardAnalytics,
  normalizeStatus,
  type AppointmentStatus,
  type MeetingMethod,
  type NotificationPreference,
} from '@/lib/server/appointmentStore';
import { extractBearerToken } from '@/lib/server/googleCalendar';
import { isAllowedOrigin, sanitizeSingleLine } from '@/lib/server/security';
import { getSmsGatewayStatus } from '@/lib/server/smsService';

const VALID_METHODS: MeetingMethod[] = ['google_meet', 'phone_call', 'physical'];
const VALID_PREFS: NotificationPreference[] = ['both', 'email', 'sms', 'none'];
const VALID_INITIAL_STATUSES: AppointmentStatus[] = ['APPROVED', 'PENDING', 'CANCELLED'];

export async function GET(request: NextRequest) {
  const auth = await getAdminSessionFromRequest(request);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
    const source = searchParams.get('source');
    const search = searchParams.get('search')?.toLowerCase().trim();
    const from = searchParams.get('from') || undefined;
    const to = searchParams.get('to') || undefined;
    const serviceId = searchParams.get('serviceId');

    const [allApps, analytics] = await Promise.all([
      getAllAppointments(),
      getDashboardAnalytics(from, to),
    ]);

    let filtered = allApps;
    if (status && status.toUpperCase() !== 'ALL') {
      const target = normalizeStatus(status);
      filtered = filtered.filter((a) => a.status === target);
    }
    if (source && source.toLowerCase() !== 'all') {
      const norm = source.toLowerCase() === 'admin_manual' ? 'admin_manual' : 'client_online';
      filtered = filtered.filter((a) => (a.appointmentSource || 'client_online') === norm);
    }
    if (serviceId && serviceId !== 'all') {
      filtered = filtered.filter((a) => a.serviceId === serviceId);
    }
    if (from) {
      filtered = filtered.filter((a) => a.appointmentDate >= from);
    }
    if (to) {
      filtered = filtered.filter((a) => a.appointmentDate <= to);
    }
    if (search) {
      filtered = filtered.filter(
        (a) =>
          a.referenceNumber.toLowerCase().includes(search) ||
          (a.appointmentTitle || '').toLowerCase().includes(search) ||
          (a.client?.fullName || '').toLowerCase().includes(search) ||
          (a.client?.email || '').toLowerCase().includes(search) ||
          (a.client?.phone || '').toLowerCase().includes(search) ||
          (a.serviceName || '').toLowerCase().includes(search)
      );
    }

    return NextResponse.json({
      ok: true,
      appointments: filtered,
      analytics,
      smsStatus: getSmsGatewayStatus(),
    });
  } catch (err) {
    console.error('Admin appointments GET error:', err);
    return NextResponse.json(
      { ok: false, error: 'Failed to load appointments.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }

  const auth = await getAdminSessionFromRequest(request);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const fullName = sanitizeSingleLine(String(body.fullName || ''), 120);
    const appointmentTitle = sanitizeSingleLine(String(body.appointmentTitle || ''), 180);
    const email = sanitizeSingleLine(String(body.email || ''), 150).toLowerCase();
    const phone = sanitizeSingleLine(String(body.phone || ''), 50);
    const company = body.company ? sanitizeSingleLine(String(body.company), 140) : undefined;
    const serviceId = sanitizeSingleLine(String(body.serviceId || ''), 64);
    const appointmentDate = sanitizeSingleLine(String(body.appointmentDate || ''), 10);
    const startTime = sanitizeSingleLine(String(body.startTime || ''), 5);
    const endTime = body.endTime ? sanitizeSingleLine(String(body.endTime), 5) : undefined;
    const durationMinutes =
      body.durationMinutes !== undefined && body.durationMinutes !== ''
        ? Number(body.durationMinutes)
        : undefined;

    const rawMethod = String(body.meetingMethod || '').toLowerCase() as MeetingMethod;
    const meetingMethod: MeetingMethod = VALID_METHODS.includes(rawMethod)
      ? rawMethod
      : body.meetingType === 'physical'
      ? 'physical'
      : 'google_meet';
    const meetingType: 'online' | 'physical' =
      meetingMethod === 'google_meet' ? 'online' : 'physical';
    const meetingLocation = body.meetingLocation
      ? sanitizeSingleLine(String(body.meetingLocation), 240)
      : undefined;

    const budgetRange = body.budgetRange
      ? sanitizeSingleLine(String(body.budgetRange), 100)
      : undefined;
    const projectDescription = body.projectDescription
      ? String(body.projectDescription).trim().slice(0, 2000)
      : undefined;
    const adminNotes = body.adminNotes
      ? String(body.adminNotes).trim().slice(0, 2000)
      : undefined;

    const rawStatus = String(body.status || 'APPROVED').toUpperCase() as AppointmentStatus;
    const initialStatus: AppointmentStatus = VALID_INITIAL_STATUSES.includes(rawStatus)
      ? rawStatus
      : 'APPROVED';

    const rawPref = String(body.notificationPreference || 'email').toLowerCase() as NotificationPreference;
    const notificationPreference: NotificationPreference = VALID_PREFS.includes(rawPref)
      ? rawPref
      : 'email';
    const smsConsent = Boolean(body.smsConsent);
    const syncToGoogleCalendar =
      body.syncToGoogleCalendar === undefined ? true : Boolean(body.syncToGoogleCalendar);

    if (!fullName || !appointmentTitle || !appointmentDate || !startTime) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Client full name, appointment title, appointment date, and start time are required.',
        },
        { status: 400 }
      );
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid appointment date format (expected YYYY-MM-DD).' },
        { status: 400 }
      );
    }
    if (!/^\d{2}:\d{2}$/.test(startTime)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid start time format (expected HH:MM).' },
        { status: 400 }
      );
    }
    if (endTime && !/^\d{2}:\d{2}$/.test(endTime)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid end time format (expected HH:MM).' },
        { status: 400 }
      );
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { ok: false, error: 'Please provide a valid client email address.' },
        { status: 400 }
      );
    }

    const googleAccessToken = extractBearerToken(request);

    const appointment = await createAppointment({
      fullName,
      email,
      phone,
      company,
      serviceId,
      appointmentTitle,
      appointmentDate,
      startTime,
      endTime,
      durationMinutes: Number.isFinite(durationMinutes) ? durationMinutes : undefined,
      meetingType,
      meetingMethod,
      meetingLocation,
      budgetRange,
      projectDescription,
      adminNotes,
      initialStatus,
      appointmentSource: 'admin_manual',
      notificationPreference,
      smsConsent,
      syncToGoogleCalendar,
      createdByAdminId: auth.admin.id,
      googleAccessToken,
    });

    return NextResponse.json({ ok: true, appointment }, { status: 201 });
  } catch (err) {
    if (err instanceof BookingConflictError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 409 });
    }
    const message = err instanceof Error ? err.message : 'Failed to create appointment.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
