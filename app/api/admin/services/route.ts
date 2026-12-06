import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest, logAdminActivity } from '@/lib/server/adminAuth';
import { getAllServices, upsertService } from '@/lib/server/appointmentStore';
import { isAllowedOrigin } from '@/lib/server/security';

export async function GET(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  const services = await getAllServices(true);
  return NextResponse.json({ ok: true, services });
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
    if (!body.name || !String(body.name).trim()) {
      return NextResponse.json({ ok: false, error: 'Service name is required.' }, { status: 400 });
    }
    const created = await upsertService(body);
    await logAdminActivity(auth.admin.id, 'SERVICE_SAVED', `Saved consultation service "${created.name}".`);
    return NextResponse.json({ ok: true, service: created }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to save service.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  return POST(req);
}
