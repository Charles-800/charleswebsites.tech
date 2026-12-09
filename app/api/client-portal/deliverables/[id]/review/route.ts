import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, isAllowedOrigin } from '@/lib/server/security';
import {
  getClientSessionFromRequest,
  reviewClientDeliverable,
} from '@/lib/server/clientPortalStore';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Cross-origin request rejected.' }, { status: 403 });
  }

  const auth = await getClientSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
  }

  const limit = checkRateLimit('client_deliverable_review', auth.account.id, 30, 15 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: `Rate limit exceeded. Try again in ${limit.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const { id } = await context.params;
    const body = (await req.json().catch(() => null)) as {
      decision?: string;
      feedback?: string;
    } | null;

    const decision = body?.decision;
    if (decision !== 'Approved' && decision !== 'Changes Requested') {
      return NextResponse.json(
        { ok: false, error: 'Decision must be either Approved or Changes Requested.' },
        { status: 400 }
      );
    }

    const deliverable = await reviewClientDeliverable({
      accountId: auth.account.id,
      deliverableId: id,
      decision,
      feedback: body?.feedback ? String(body.feedback) : undefined,
    });

    return NextResponse.json({ ok: true, deliverable }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to submit deliverable review.';
    const status = message.toLowerCase().includes('not found') || message.toLowerCase().includes('denied') ? 404 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
