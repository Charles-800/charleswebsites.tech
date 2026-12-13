import nodemailer from 'nodemailer';
import { SITE_CONFIG } from '@/lib/config/site';

export interface EmailSendResult {
  sent: boolean;
  provider: 'resend' | 'smtp' | 'none';
  error?: string;
}

function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getBusinessEmail(): string {
  return process.env.BUSINESS_EMAIL?.trim() || SITE_CONFIG.email || 'info@charleswebsites.tech';
}

export function getAdminNotificationEmail(): string {
  return (
    process.env.ADMIN_EMAIL?.trim() ||
    process.env.CONTACT_RECIPIENT_EMAIL?.trim() ||
    'ramoyacharles920@gmail.com'
  );
}

const STRICT_EMAIL_REGEX = /^[^\s@<>()[\],;:\\"]+@[^\s@<>()[\],;:\\"]+\.[^\s@<>()[\],;:\\"]{2,}$/;

function sanitizeEmailHeader(value: string, maxLength = 320): string {
  return String(value)
    .replace(/[\r\n\t\0]+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function isValidEmailAddress(value: string): boolean {
  return value.length <= 254 && STRICT_EMAIL_REGEX.test(value);
}

function parseSafeSmtpPort(raw?: string): number {
  const parsed = Number(raw || '465');
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    return 465;
  }
  return parsed;
}

export async function sendEmail({
  to,
  subject,
  html,
  replyTo,
}: {
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
}): Promise<EmailSendResult> {
  const safeTo = sanitizeEmailHeader(to, 254).toLowerCase();
  if (!isValidEmailAddress(safeTo)) {
    return {
      sent: false,
      provider: 'none',
      error: 'Invalid recipient email address.',
    };
  }

  const safeSubject = sanitizeEmailHeader(subject, 240) || 'Charles Websites Notification';
  const businessEmail = sanitizeEmailHeader(getBusinessEmail(), 254).toLowerCase();
  const rawReplyTo = replyTo ? sanitizeEmailHeader(replyTo, 254).toLowerCase() : '';
  const safeReplyTo = rawReplyTo && isValidEmailAddress(rawReplyTo) ? rawReplyTo : businessEmail;

  const resendKey = process.env.RESEND_API_KEY?.trim();

  if (resendKey) {
    try {
      const fromAddress =
        sanitizeEmailHeader(
          process.env.RESEND_FROM_EMAIL?.trim() || `Charles Websites <${businessEmail}>`,
          254
        );
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [safeTo],
          subject: safeSubject,
          html,
          reply_to: safeReplyTo,
        }),
      });
      if (!response.ok) {
        const errText = await response.text();
        return { sent: false, provider: 'resend', error: errText.slice(0, 300) };
      }
      return { sent: true, provider: 'resend' };
    } catch (err) {
      return {
        sent: false,
        provider: 'resend',
        error: err instanceof Error ? err.message : 'Resend delivery failed',
      };
    }
  }

  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = (process.env.SMTP_PASSWORD || process.env.SMTP_PASS)?.trim();
  if (smtpUser && smtpPass) {
    try {
      const smtpHost = sanitizeEmailHeader(
        process.env.SMTP_HOST?.trim() || 'smtp.hostinger.com',
        253
      );
      const smtpPort = parseSafeSmtpPort(process.env.SMTP_PORT);
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });

      await transporter.sendMail({
        from: `"Charles Websites" <${sanitizeEmailHeader(smtpUser, 254)}>`,
        to: safeTo,
        replyTo: safeReplyTo,
        subject: safeSubject,
        html,
        attachDataUrls: false,
        disableUrlAccess: true,
        disableFileAccess: true,
      });
      return { sent: true, provider: 'smtp' };
    } catch (err) {
      return {
        sent: false,
        provider: 'smtp',
        error: err instanceof Error ? err.message : 'SMTP delivery failed',
      };
    }
  }

  return {
    sent: false,
    provider: 'none',
    error: 'No outgoing email provider configured (set RESEND_API_KEY or SMTP_USER + SMTP_PASSWORD).',
  };
}

export function renderEmailLayout({
  title,
  preheader,
  badge,
  badgeColor = '#7137D8',
  bodyHtml,
}: {
  title: string;
  preheader: string;
  badge: string;
  badgeColor?: string;
  bodyHtml: string;
}): string {
  const businessEmail = getBusinessEmail();
  const appUrl =
    process.env.APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    'https://charleswebsites.tech';

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>${escapeHtml(title)}</title>
    </head>
    <body style="margin:0;padding:0;background-color:#F7F7F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#151515;">
      <span style="display:none;max-height:0;overflow:hidden;">${escapeHtml(preheader)}</span>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F7F7F9;padding:32px 16px;">
        <tr>
          <td align="center">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#FFFFFF;border-radius:16px;border:1px solid #E8E8EC;overflow:hidden;">
              <tr>
                <td style="background-color:#111111;padding:24px 28px;">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                    <tr>
                      <td>
                        <span style="font-size:18px;font-weight:800;letter-spacing:-0.02em;color:#FFFFFF;">CHARLES <span style="color:#E5092F;">WEBSITES</span></span>
                      </td>
                      <td align="right">
                        <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:${escapeHtml(badgeColor)};color:#FFFFFF;font-size:11px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;">${escapeHtml(badge)}</span>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td style="padding:28px;">
                  <h1 style="margin:0 0 16px 0;font-size:20px;font-weight:800;color:#151515;">${escapeHtml(title)}</h1>
                  ${bodyHtml}
                </td>
              </tr>
              <tr>
                <td style="background-color:#F7F7F9;padding:20px 28px;border-top:1px solid #E8E8EC;font-size:12px;color:#686868;line-height:1.6;">
                  <strong style="color:#151515;">Charles Websites</strong> — Web Development, Software Engineering &amp; AI Solutions<br/>
                  Website: <a href="${escapeHtml(appUrl)}" style="color:#7137D8;text-decoration:none;">${escapeHtml(appUrl)}</a> &middot; Email: <a href="mailto:${escapeHtml(businessEmail)}" style="color:#7137D8;text-decoration:none;">${escapeHtml(businessEmail)}</a> &middot; Tel: ${escapeHtml(SITE_CONFIG.phoneDisplay)}
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;
}

export function renderDetailsTable(rows: Array<[string, string]>): string {
  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;border:1px solid #E8E8EC;border-radius:12px;overflow:hidden;font-size:13px;">
      ${rows
        .map(
          ([label, value], idx) => `
          <tr style="background-color:${idx % 2 === 0 ? '#FFFFFF' : '#F9F9FB'};">
            <td style="padding:10px 14px;border-bottom:1px solid #E8E8EC;font-weight:700;color:#686868;width:38%;">${escapeHtml(label)}</td>
            <td style="padding:10px 14px;border-bottom:1px solid #E8E8EC;color:#151515;font-weight:600;">${escapeHtml(value)}</td>
          </tr>
        `
        )
        .join('')}
    </table>
  `;
}

export function escapeEmailHtml(value: string): string {
  return escapeHtml(value);
}
