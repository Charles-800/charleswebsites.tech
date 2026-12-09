import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest } from '@/lib/server/adminAuth';
import {
  BookingConflictError,
  createAppointment,
  getAllAppointments,
  getDashboardAnalytics,
  normalizeStatus,
} from '@/lib/server/appointmentStore';
import { extractBearerToken } from '@/lib/server/googleCalendar';
import { isAllowedOrigin, sanitizeSingleLine } from '@/lib/server/security';

export async function GET(request: NextRequest) {
  const auth = await getAdminSessionFromRequest(request);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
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
    const initialStatus = body.status === 'APPROVED' ? 'APPROVED' : 'PENDING';

    if (!fullName || !email || !phone || !serviceId || !appointmentDate || !startTime) {
      return NextResponse.json(
        { ok: false, error: 'Full name, email, phone, service, date, and time are required.' },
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
      appointmentDate,
      startTime,
      meetingType,
      budgetRange,
      projectDescription,
      initialStatus,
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
