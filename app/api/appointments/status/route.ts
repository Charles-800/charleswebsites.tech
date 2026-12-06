import { NextRequest, NextResponse } from 'next/server';
import { lookupClientAppointmentStatus } from '@/lib/server/appointmentStore';
import { checkRateLimit, getClientIp, isAllowedOrigin } from '@/lib/server/security';

export async function POST(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit('appointment-status-lookup', ip, 20, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Too many lookup attempts. Please wait ${rl.retryAfterSeconds} seconds.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const referenceNumber = String(body.referenceNumber || '').trim();
    const emailOrPhone = String(body.emailOrPhone || '').trim();

    if (!referenceNumber || !emailOrPhone) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Please enter both your Booking Reference Number and your registered Email or Phone number.',
        },
        { status: 400 }
      );
    }

    const result = await lookupClientAppointmentStatus(referenceNumber, emailOrPhone);
    if (!result) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'No appointment matched that reference number and email/phone combination. Please double-check your details.',
        },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, appointment: result });
  } catch (err) {
    console.error('Status lookup error:', err);
    return NextResponse.json(
      { ok: false, error: 'Unable to check appointment status right now.' },
      { status: 500 }
    );
  }
}
