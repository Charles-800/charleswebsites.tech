import { NextRequest, NextResponse } from 'next/server';
import {
  getClientPortalWorkspace,
  getClientSessionFromRequest,
} from '@/lib/server/clientPortalStore';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getClientSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
  }

  const workspace = await getClientPortalWorkspace(auth.account.id);
  if (!workspace) {
    return NextResponse.json({ ok: false, error: 'Client workspace not found.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true, workspace }, { status: 200 });
}
