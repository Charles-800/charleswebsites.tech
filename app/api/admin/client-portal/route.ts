import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest } from '@/lib/server/adminAuth';
import { isAllowedOrigin } from '@/lib/server/security';
import {
  adminAddDeliverable,
  adminAddMilestone,
  adminCreateInvoice,
  adminCreateProject,
  adminSendTeamMessage,
  adminUpdateInvoiceStatus,
  adminUpdateMilestoneStatus,
  listAllClientPortalWorkspaces,
  registerClientPortalAccount,
  type InvoiceStatus,
  type MilestoneStatus,
  type ProjectStatus,
} from '@/lib/server/clientPortalStore';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Administrator authentication required.' }, { status: 401 });
  }

  try {
    const data = await listAllClientPortalWorkspaces();
    return NextResponse.json({ ok: true, ...data }, { status: 200 });
  } catch (err) {
    console.error('Failed to load client portal workspaces for admin:', err);
    return NextResponse.json({ ok: false, error: 'Failed to load client portal data.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Cross-origin request rejected.' }, { status: 403 });
  }

  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Administrator authentication required.' }, { status: 401 });
  }

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.action !== 'string') {
      return NextResponse.json({ ok: false, error: 'Invalid request payload.' }, { status: 400 });
    }

    switch (body.action) {
      case 'provision_account': {
        const account = await registerClientPortalAccount({
          fullName: String(body.fullName || ''),
          email: String(body.email || ''),
          phone: String(body.phone || ''),
          company: body.company ? String(body.company) : undefined,
          password: String(body.password || ''),
          skipStarterWorkspace: Boolean(body.skipStarterWorkspace),
        });
        return NextResponse.json({ ok: true, account }, { status: 201 });
      }

      case 'create_project': {
        const project = await adminCreateProject({
          accountId: String(body.accountId || ''),
          title: String(body.title || ''),
          serviceType: String(body.serviceType || 'Custom Website Build'),
          status: body.status ? (String(body.status) as ProjectStatus) : 'In Progress',
          progressPercent: body.progressPercent !== undefined ? Number(body.progressPercent) : 15,
          targetLaunchDate: body.targetLaunchDate ? String(body.targetLaunchDate) : undefined,
          summary: body.summary ? String(body.summary) : undefined,
          stagingUrl: body.stagingUrl ? String(body.stagingUrl) : undefined,
          liveUrl: body.liveUrl ? String(body.liveUrl) : undefined,
        });
        return NextResponse.json({ ok: true, project }, { status: 201 });
      }

      case 'add_milestone': {
        const milestone = await adminAddMilestone({
          projectId: String(body.projectId || ''),
          title: String(body.title || ''),
          description: body.description ? String(body.description) : undefined,
          dueDate: String(body.dueDate || ''),
          status: body.status ? (String(body.status) as MilestoneStatus) : 'Upcoming',
          sequenceOrder: body.sequenceOrder !== undefined ? Number(body.sequenceOrder) : undefined,
        });
        return NextResponse.json({ ok: true, milestone }, { status: 201 });
      }

      case 'add_deliverable': {
        const deliverable = await adminAddDeliverable({
          projectId: String(body.projectId || ''),
          title: String(body.title || ''),
          category: String(body.category || 'Engineering'),
          description: body.description ? String(body.description) : undefined,
          previewUrl: body.previewUrl ? String(body.previewUrl) : undefined,
          version: body.version ? String(body.version) : 'v1.0',
        });
        return NextResponse.json({ ok: true, deliverable }, { status: 201 });
      }

      case 'create_invoice': {
        const rawItems = Array.isArray(body.lineItems) ? body.lineItems : [];
        const invoice = await adminCreateInvoice({
          projectId: String(body.projectId || ''),
          dueDate: String(body.dueDate || ''),
          currency: body.currency ? String(body.currency) : 'KES',
          status: body.status ? (String(body.status) as InvoiceStatus) : 'Due',
          taxAmount: body.taxAmount !== undefined ? Number(body.taxAmount) : 0,
          notes: body.notes ? String(body.notes) : undefined,
          lineItems: rawItems.map((item) => {
            const row = item as Record<string, unknown>;
            return {
              description: String(row.description || ''),
              quantity: Number(row.quantity || 1),
              unitPrice: Number(row.unitPrice || 0),
            };
          }),
        });
        return NextResponse.json({ ok: true, invoice }, { status: 201 });
      }

      case 'send_message': {
        const message = await adminSendTeamMessage({
          projectId: String(body.projectId || ''),
          senderName: body.senderName ? String(body.senderName) : auth.admin.fullName,
          body: String(body.body || ''),
        });
        return NextResponse.json({ ok: true, message }, { status: 201 });
      }

      default:
        return NextResponse.json({ ok: false, error: 'Unsupported action.' }, { status: 400 });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to complete admin client portal operation.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Cross-origin request rejected.' }, { status: 403 });
  }

  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Administrator authentication required.' }, { status: 401 });
  }

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.action !== 'string') {
      return NextResponse.json({ ok: false, error: 'Invalid request payload.' }, { status: 400 });
    }

    if (body.action === 'update_milestone_status') {
      const milestone = await adminUpdateMilestoneStatus(
        String(body.milestoneId || ''),
        String(body.status || 'Upcoming') as MilestoneStatus
      );
      return NextResponse.json({ ok: true, milestone }, { status: 200 });
    }

    if (body.action === 'update_invoice_status') {
      const invoice = await adminUpdateInvoiceStatus(
        String(body.invoiceId || ''),
        String(body.status || 'Due') as InvoiceStatus
      );
      return NextResponse.json({ ok: true, invoice }, { status: 200 });
    }

    return NextResponse.json({ ok: false, error: 'Unsupported update action.' }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to update record.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
