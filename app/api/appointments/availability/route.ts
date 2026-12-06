import { NextRequest, NextResponse } from 'next/server';
import {
  getAvailableSlotsForDate,
  getMonthAvailability,
} from '@/lib/server/appointmentStore';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month');
    const date = searchParams.get('date');
    const serviceId = searchParams.get('serviceId') || undefined;

    if (date) {
      const avail = await getAvailableSlotsForDate(date, serviceId);
      return NextResponse.json({
        ok: true,
        ...avail,
      });
    }

    if (month) {
      const monthAvail = await getMonthAvailability(month, serviceId);
      return NextResponse.json({
        ok: true,
        ...monthAvail,
      });
    }

    return NextResponse.json(
      { ok: false, error: 'Provide either ?month=YYYY-MM or ?date=YYYY-MM-DD.' },
      { status: 400 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load availability.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
