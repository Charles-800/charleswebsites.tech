import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, isAllowedOrigin } from '@/lib/server/security';
import {
  getClientSessionFromRequest,
  markClientMessagesRead,
  sendClientMessage,
} from '@/lib/server/clientPortalStore';

export async function POST(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Cross-origin request rejected.' }, { status: 403 });
  }

  const auth = await getClientSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
  }

  const limit = checkRateLimit('client_portal_message', auth.account.id, 30, 10 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: `Too many messages sent. Please wait ${limit.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json().catch(() => null)) as {
      projectId?: string;
      body?: string;
    } | null;

    const projectId = String(body?.projectId || '').trim();
    const messageBody = String(body?.body || '');

    if (!projectId || !messageBody.trim()) {
      return NextResponse.json(
        { ok: false, error: 'Project ID and message content are required.' },
        { status: 400 }
      );
    }

    const message = await sendClientMessage({
      accountId: auth.account.id,
      projectId,
      body: messageBody,
    });

    return NextResponse.json({ ok: true, message }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to send message.';
    const status = message.toLowerCase().includes('not found') || message.toLowerCase().includes('denied') ? 404 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function PATCH(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Cross-origin request rejected.' }, { status: 403 });
  }

  const auth = await getClientSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const body = (await req.json().catch(() => null)) as { projectId?: string } | null;
    await markClientMessagesRead(auth.account.id, body?.projectId ? String(body.projectId) : undefined);
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to update read status.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
