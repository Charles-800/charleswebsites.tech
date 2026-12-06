import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest } from '@/lib/server/adminAuth';
import {
  addBlockedDate,
  addBlockedTimeSlot,
  getBlockedDateRecords,
  getBlockedTimeSlots,
  removeBlockedDate,
  removeBlockedTimeSlot,
} from '@/lib/server/appointmentStore';
import { isAllowedOrigin } from '@/lib/server/security';

export async function GET(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const [blockedDates, blockedSlots] = await Promise.all([
    getBlockedDateRecords(),
    getBlockedTimeSlots(),
  ]);
  return NextResponse.json({ ok: true, blockedDates, blockedSlots });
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
    if (body.type === 'slot') {
      const slot = await addBlockedTimeSlot(
        {
          slotDate: String(body.slotDate || ''),
          startTime: String(body.startTime || ''),
          endTime: String(body.endTime || ''),
          reason: body.reason,
        },
        auth.admin.id
      );
      return NextResponse.json({ ok: true, blockedSlot: slot }, { status: 201 });
    }

    const record = await addBlockedDate(
      String(body.blockedDate || body.date || ''),
      body.reason,
      auth.admin.id
    );
    return NextResponse.json({ ok: true, blockedDate: record }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to block date/slot.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type') || 'date';
  const id = searchParams.get('id') || searchParams.get('date') || '';
  if (!id) {
    return NextResponse.json({ ok: false, error: 'Missing id or date parameter.' }, { status: 400 });
  }

  const ok =
    type === 'slot'
      ? await removeBlockedTimeSlot(id, auth.admin.id)
      : await removeBlockedDate(id, auth.admin.id);

  if (!ok) {
    return NextResponse.json({ ok: false, error: 'Record not found.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
