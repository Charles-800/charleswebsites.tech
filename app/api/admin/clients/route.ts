import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest } from '@/lib/server/adminAuth';
import {
  getAllAppointments,
  getAllClients,
  updateClientNotes,
} from '@/lib/server/appointmentStore';
import { isAllowedOrigin } from '@/lib/server/security';

export async function GET(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const [clients, appointments] = await Promise.all([
    getAllClients(),
    getAllAppointments(),
  ]);

  const enriched = clients.map((client) => {
    const history = appointments.filter((a) => a.clientId === client.id);
    return {
      ...client,
      totalAppointments: history.length,
      lastAppointmentDate: history[0]?.appointmentDate || null,
      appointments: history,
    };
  });

  return NextResponse.json({ ok: true, clients: enriched });
}

export async function PATCH(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 });
  }
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const clientId = String(body.clientId || '');
    const notes = String(body.notes || '');
    if (!clientId) {
      return NextResponse.json({ ok: false, error: 'Missing clientId.' }, { status: 400 });
    }
    const updated = await updateClientNotes(clientId, notes, auth.admin.id);
    if (!updated) {
      return NextResponse.json({ ok: false, error: 'Client not found.' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, client: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update client notes.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
