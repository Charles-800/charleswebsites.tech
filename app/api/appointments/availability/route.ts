import { NextRequest, NextResponse } from 'next/server';
import {
  getAvailableSlotsForDate,
  getMonthAvailability,
} from '@/lib/server/appointmentStore';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
  Expires: '0',
};

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month');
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
          reason: avail.reason,
          onlineBookingEnabled: avail.onlineBookingEnabled,
          timezone: 'Africa/Nairobi',
          slots: avail.slots,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (month) {
      const monthAvail = await getMonthAvailability(month, serviceId, {
        publicView: true,
      });
      return NextResponse.json(
        {
          ok: true,
          ...monthAvail,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: false, error: 'Provide either ?month=YYYY-MM or ?date=YYYY-MM-DD.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load availability.';
    return NextResponse.json(
      { ok: false, error: message },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
}
