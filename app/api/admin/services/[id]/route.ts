import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest, logAdminActivity } from '@/lib/server/adminAuth';
import { deleteService, getAllServices, upsertService } from '@/lib/server/appointmentStore';
import { isAllowedOrigin } from '@/lib/server/security';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  try {
    const body = await req.json();
    const existing = (await getAllServices(true)).find((s) => s.id === id);
    if (!existing) {
      return NextResponse.json({ ok: false, error: 'Service not found.' }, { status: 404 });
    }

    const updated = await upsertService({
      ...existing,
      ...body,
      id,
      name: body.name || existing.name,
    });
    await logAdminActivity(
      auth.admin.id,
      'SERVICE_UPDATED',
      `Updated service "${updated.name}" (${updated.durationMinutes} mins).`
    );
    return NextResponse.json({ ok: true, service: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update service.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const ok = await deleteService(id);
  if (!ok) {
    return NextResponse.json({ ok: false, error: 'Service not found.' }, { status: 404 });
  }
  await logAdminActivity(auth.admin.id, 'SERVICE_DELETED', `Deleted or archived service ${id}.`);
  return NextResponse.json({ ok: true });
}
