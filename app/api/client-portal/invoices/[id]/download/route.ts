import { NextRequest, NextResponse } from 'next/server';
import {
  getClientInvoiceForAccount,
  getClientSessionFromRequest,
} from '@/lib/server/clientPortalStore';
import { generateInvoicePdfBuffer } from '@/lib/server/invoicePdf';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getClientSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
  }

  const { id } = await context.params;
  const record = await getClientInvoiceForAccount(auth.account.id, id);
  if (!record) {
    return NextResponse.json(
      { ok: false, error: 'Invoice not found or access denied.' },
      { status: 404 }
    );
  }

  const pdfBuffer = generateInvoicePdfBuffer({
    invoice: record.invoice,
    account: record.account,
    project: record.project,
  });

  const safeFilename = record.invoice.invoiceNumber.replace(/[^A-Za-z0-9_-]/g, '');

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${safeFilename || 'invoice'}.pdf"`,
      'Cache-Control': 'no-store, private',
    },
  });
}
