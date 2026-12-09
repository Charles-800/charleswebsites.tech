import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest, logAdminActivity } from '@/lib/server/adminAuth';
import {
  createChatLead,
  listChatLeads,
  updateChatLead,
  type ChatLeadStatus,
} from '@/lib/server/chatLeadsStore';
import {
  escapeEmailHtml,
  getAdminNotificationEmail,
  renderDetailsTable,
  renderEmailLayout,
  sendEmail,
} from '@/lib/server/emailService';
import {
  checkRateLimit,
  getClientIp,
  isAllowedOrigin,
  sanitizeSingleLine,
} from '@/lib/server/security';

export const runtime = 'nodejs';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_STATUSES: ChatLeadStatus[] = [
  'NEW',
  'CONTACTED',
  'QUALIFIED',
  'CONVERTED',
  'ARCHIVED',
];

export async function GET(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const leads = await listChatLeads(250);
    return NextResponse.json({ ok: true, leads });
  } catch (err) {
    console.error('[ChatLeads] GET failed:', err);
    return NextResponse.json(
      { ok: false, error: 'Unable to fetch chatbot leads.' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const id = typeof body.id === 'string' ? sanitizeSingleLine(body.id, 64) : '';
    const status =
      typeof body.status === 'string' && VALID_STATUSES.includes(body.status as ChatLeadStatus)
        ? (body.status as ChatLeadStatus)
        : undefined;
    const adminNotes =
      typeof body.adminNotes === 'string' ? body.adminNotes.trim().slice(0, 2000) : undefined;

    if (!id) {
      return NextResponse.json({ ok: false, error: 'Lead ID is required.' }, { status: 400 });
    }

    const updated = await updateChatLead(id, { status, adminNotes });
    if (!updated) {
      return NextResponse.json({ ok: false, error: 'Chatbot lead not found.' }, { status: 404 });
    }

    await logAdminActivity(
      auth.admin.id,
      'CHAT_LEAD_UPDATED',
      `Updated chatbot lead ${updated.referenceNumber} (${updated.customerName}) to ${updated.status}.`,
      getClientIp(req)
    );

    return NextResponse.json({ ok: true, lead: updated });
  } catch (err) {
    console.error('[ChatLeads] PATCH failed:', err);
    return NextResponse.json(
      { ok: false, error: 'Unable to update chatbot lead.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!isAllowedOrigin(req)) {
      return NextResponse.json(
        { ok: false, error: 'Cross-origin request rejected.' },
        { status: 400 }
      );
    }

    const clientIp = getClientIp(req);
    const rate = checkRateLimit('chat_lead_submit', clientIp, 10, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: `Too many requests submitted. Please wait ${rate.retryAfterSeconds} seconds.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSeconds) },
        }
      );
    }

    let rawBody: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (!parsed || typeof parsed !== 'object') {
        return NextResponse.json(
          { ok: false, error: 'Invalid request payload.' },
          { status: 400 }
        );
      }
      rawBody = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { ok: false, error: 'Invalid JSON request payload.' },
        { status: 400 }
      );
    }

    // Silent honeypot
    if (typeof rawBody.website === 'string' && rawBody.website.trim().length > 0) {
      return NextResponse.json({
        ok: true,
        lead: {
          referenceNumber: `CWL-${Date.now().toString(36).toUpperCase()}`,
        },
      });
    }

    const customerName = sanitizeSingleLine(String(rawBody.customerName ?? ''), 120);
    const businessName = sanitizeSingleLine(String(rawBody.businessName ?? ''), 140);
    const phone = sanitizeSingleLine(String(rawBody.phone ?? ''), 40);
    const email = sanitizeSingleLine(String(rawBody.email ?? ''), 160);
    const serviceRequired = sanitizeSingleLine(String(rawBody.serviceRequired ?? ''), 140);
    const estimatedBudget = sanitizeSingleLine(String(rawBody.estimatedBudget ?? ''), 100);
    const projectDescription =
      typeof rawBody.projectDescription === 'string'
        ? rawBody.projectDescription.replace(/\u0000/g, '').trim().slice(0, 2500)
        : '';
    const conversationSummary =
      typeof rawBody.conversationSummary === 'string'
        ? rawBody.conversationSummary.replace(/\u0000/g, '').trim().slice(0, 3000)
        : '';
    const sourceLocale: 'en' | 'sw' = rawBody.locale === 'sw' ? 'sw' : 'en';

    const errors: Record<string, string> = {};
    if (customerName.length < 2) {
      errors.customerName = 'Please enter your name.';
    }
    const phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits.length < 9 || phoneDigits.length > 15) {
      errors.phone = 'Please enter a valid phone or WhatsApp number.';
    }
    if (email && !EMAIL_REGEX.test(email)) {
      errors.email = 'Please enter a valid email address.';
    }
    if (serviceRequired.length < 2) {
      errors.serviceRequired = 'Please select or enter the service you need.';
    }
    if (projectDescription.length < 8) {
      errors.projectDescription = 'Please share a brief description of your project.';
    }

    if (Object.keys(errors).length > 0) {
      return NextResponse.json(
        { ok: false, error: 'Please complete the required fields.', fields: errors },
        { status: 400 }
      );
    }

    const lead = await createChatLead({
      customerName,
      businessName: businessName || undefined,
      phone,
      email: email || undefined,
      serviceRequired,
      projectDescription,
      estimatedBudget: estimatedBudget || undefined,
      conversationSummary: conversationSummary || undefined,
      sourceLocale,
    });

    // Notify agency team asynchronously when SMTP / Resend is configured
    const adminEmail = getAdminNotificationEmail();
    if (adminEmail) {
      const html = renderEmailLayout({
        title: `New AI Chatbot Lead: ${lead.customerName}`,
        preheader: `${lead.serviceRequired} inquiry from ${lead.customerName} (${lead.phone})`,
        badge: 'Chatbot Lead',
        badgeColor: '#E5092F',
        bodyHtml: `
          <p style="margin:0 0 12px 0;font-size:14px;color:#27272A;">
            A visitor submitted a quotation / consultation request through the Charles Websites AI Assistant.
          </p>
          ${renderDetailsTable([
            ['Reference', lead.referenceNumber],
            ['Customer Name', lead.customerName],
            ['Business / Company', lead.businessName || 'Not provided'],
            ['Phone / WhatsApp', lead.phone],
            ['Email', lead.email || 'Not provided'],
            ['Service Required', lead.serviceRequired],
            ['Estimated Budget', lead.estimatedBudget || 'To be discussed'],
          ])}
          <p style="margin:14px 0 6px 0;font-weight:700;font-size:13px;color:#151515;">Project Description</p>
          <p style="margin:0;padding:12px 14px;background:#F7F7F9;border:1px solid #E8E8EC;border-radius:10px;font-size:13px;white-space:pre-wrap;color:#27272A;">${escapeEmailHtml(lead.projectDescription)}</p>
        `,
      });

      void sendEmail({
        to: adminEmail,
        subject: `[Chatbot Lead ${lead.referenceNumber}] ${lead.serviceRequired} — ${lead.customerName}`,
        html,
        replyTo: lead.email || undefined,
      }).catch((err) => {
        console.error('[ChatLeads] Notification email error:', err);
      });
    }

    return NextResponse.json({ ok: true, lead }, { status: 201 });
  } catch (err) {
    console.error('[ChatLeads] POST failed:', err);
    return NextResponse.json(
      { ok: false, error: 'Unable to save your request right now. Please try WhatsApp or /contact.' },
      { status: 500 }
    );
  }
}
