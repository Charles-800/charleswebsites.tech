import nodemailer from 'nodemailer';
import { SITE_CONFIG } from '@/lib/config/site';

export interface EmailSendResult {
  sent: boolean;
  provider: 'smtp' | 'resend' | 'none';
  messageId?: string;
  response?: string;
  smtpCode?: string | number;
  error?: string;
}

export interface EmailTransportStatus {
  configured: boolean;
  provider: 'smtp' | 'resend' | 'none';
  adminEmail: string;
  host: string;
  port: number;
  secure: boolean;
  userConfigured: boolean;
  passwordConfigured: boolean;
  smtpUser?: string;
  resendIgnored?: boolean;
  timezone: string;
  missingEnvVars?: string[];
}

export interface SmtpVerificationResult {
  ok: boolean;
  connected: boolean;
  authenticated: boolean;
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  smtpCode?: string | number;
  smtpResponse?: string;
  error?: string;
  hint?: string;
  checkedAt: string;
}

function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getSiteUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    'https://charleswebsites.tech'
  ).replace(/\/$/, '');
}

export function getConfiguredTimezone(): string {
  return process.env.TIMEZONE?.trim() || 'Africa/Nairobi';
}

export function getBusinessEmail(): string {
  return process.env.BUSINESS_EMAIL?.trim() || SITE_CONFIG.email || 'info@charleswebsites.tech';
}

export function getAdminNotificationEmail(): string {
  return (
    process.env.ADMIN_EMAIL?.trim() ||
    process.env.CONTACT_RECIPIENT_EMAIL?.trim() ||
    'info@charleswebsites.tech'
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

function parseSmtpSecure(raw: string | undefined, port: number): boolean {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'ssl') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'starttls') return false;
  return port === 465;
}

function getSmtpConfig(): {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
} {
  const host = sanitizeEmailHeader(
    process.env.SMTP_HOST?.trim() || process.env.EMAIL_HOST?.trim() || 'smtp.hostinger.com',
    253
  );
  const port = parseSafeSmtpPort(process.env.SMTP_PORT || process.env.EMAIL_PORT);
  const secure = parseSmtpSecure(process.env.SMTP_SECURE || process.env.EMAIL_SECURE, port);
  const user = (process.env.SMTP_USER || process.env.EMAIL_USER)?.trim();
  const pass = (
    process.env.SMTP_PASSWORD ||
    process.env.SMTP_PASS ||
    process.env.EMAIL_PASSWORD
  )?.trim();

  return { host, port, secure, user, pass };
}

function extractSmtpErrorDetails(err: unknown): {
  message: string;
  code?: string | number;
  response?: string;
  hint?: string;
} {
  const raw = err as {
    message?: string;
    code?: string | number;
    responseCode?: number;
    response?: string;
    command?: string;
  };
  const message =
    err instanceof Error ? err.message.slice(0, 320) : 'SMTP operation failed.';
  const code = raw?.responseCode ?? raw?.code;
  const response = raw?.response ? String(raw.response).slice(0, 320) : undefined;
  const combined = `${message} ${response || ''}`.toLowerCase();

  let hint: string | undefined;
  if (
    code === 535 ||
    combined.includes('535') ||
    combined.includes('authentication failed') ||
    combined.includes('invalid login') ||
    combined.includes('username and password not accepted')
  ) {
    hint =
      'SMTP authentication failed (535). Verify SMTP_PASSWORD matches the real Hostinger mailbox password for SMTP_USER. Note: an email forwarding alias alone cannot authenticate via SMTP — you must create an actual mailbox (e.g. info@charleswebsites.tech) in Hostinger hPanel → Emails.';
  } else if (
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === 'ESOCKET' ||
    combined.includes('timeout') ||
    combined.includes('econnrefused')
  ) {
    hint =
      'Could not connect to the SMTP server. Verify SMTP_HOST=smtp.hostinger.com, SMTP_PORT=465, SMTP_SECURE=true (or port 587 with SMTP_SECURE=false) and confirm outbound SMTP is allowed by your host.';
  } else if (code === 'ENOTFOUND' || combined.includes('getaddrinfo')) {
    hint = 'SMTP hostname could not be resolved. Set SMTP_HOST=smtp.hostinger.com.';
  } else if (code === 550 || code === 553 || combined.includes('sender')) {
    hint =
      'Hostinger rejected the sender address. Ensure SMTP_USER is the exact full mailbox address (info@charleswebsites.tech) and matches the authenticated account.';
  } else if (combined.includes('tls') || combined.includes('ssl') || combined.includes('wrong version number')) {
    hint =
      'TLS/SSL handshake mismatch. Use SMTP_PORT=465 with SMTP_SECURE=true, or SMTP_PORT=587 with SMTP_SECURE=false.';
  }

  return { message, code, response, hint };
}

function logEmailError(context: {
  operation: string;
  appointmentId?: string;
  recipient?: string;
  provider: string;
  code?: string | number;
  response?: string;
  error: string;
}): void {
  console.error(
    '[EmailService]',
    JSON.stringify({
      timestamp: new Date().toISOString(),
      operation: context.operation,
      appointmentId: context.appointmentId || null,
      provider: context.provider,
      code: context.code ?? null,
      response: context.response || null,
      error: context.error,
    })
  );
}

function createSmtpTransporter(smtp: ReturnType<typeof getSmtpConfig>) {
  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: { user: smtp.user!, pass: smtp.pass! },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 20000,
    tls: {
      minVersion: 'TLSv1.2',
      servername: smtp.host,
    },
  });
}

function isExplicitResendMode(): boolean {
  return (
    process.env.EMAIL_PROVIDER?.trim().toLowerCase() === 'resend' &&
    Boolean(process.env.RESEND_API_KEY?.trim())
  );
}

export function getEmailTransportStatus(): EmailTransportStatus {
  const adminEmail = getAdminNotificationEmail();
  const timezone = getConfiguredTimezone();
  const smtp = getSmtpConfig();
  const hasResendKey = Boolean(process.env.RESEND_API_KEY?.trim());
  const explicitResend = isExplicitResendMode();

  if (explicitResend) {
    return {
      configured: true,
      provider: 'resend',
      adminEmail,
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      userConfigured: Boolean(smtp.user),
      passwordConfigured: Boolean(smtp.pass),
      smtpUser: smtp.user,
      timezone,
    };
  }

  if (smtp.user && smtp.pass) {
    return {
      configured: true,
      provider: 'smtp',
      adminEmail,
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      userConfigured: true,
      passwordConfigured: true,
      smtpUser: smtp.user,
      resendIgnored: hasResendKey,
      timezone,
    };
  }

  const missing: string[] = [];
  if (!smtp.user) missing.push('SMTP_USER');
  if (!smtp.pass) missing.push('SMTP_PASSWORD');
  return {
    configured: false,
    provider: 'none',
    adminEmail,
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    userConfigured: Boolean(smtp.user),
    passwordConfigured: Boolean(smtp.pass),
    smtpUser: smtp.user,
    resendIgnored: hasResendKey,
    timezone,
    missingEnvVars: missing,
  };
}

/**
 * Verifies actual Hostinger SMTP TCP/TLS connectivity and mailbox authentication.
 * Never exposes SMTP_PASSWORD.
 */
export async function verifySmtpConnection(): Promise<SmtpVerificationResult> {
  const smtp = getSmtpConfig();
  const checkedAt = new Date().toISOString();

  if (!smtp.user || !smtp.pass) {
    const missing = [
      !smtp.user ? 'SMTP_USER' : null,
      !smtp.pass ? 'SMTP_PASSWORD' : null,
    ].filter(Boolean);
    return {
      ok: false,
      connected: false,
      authenticated: false,
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      user: smtp.user,
      error: `Hostinger SMTP credentials missing: ${missing.join(', ')}.`,
      hint: 'Create an actual mailbox for info@charleswebsites.tech in Hostinger hPanel → Emails (forwarding alone cannot send SMTP mail), then set SMTP_HOST=smtp.hostinger.com, SMTP_PORT=465, SMTP_SECURE=true, SMTP_USER=info@charleswebsites.tech, SMTP_PASSWORD=<mailbox password>.',
      checkedAt,
    };
  }

  try {
    const transporter = createSmtpTransporter(smtp);
    await transporter.verify();
    return {
      ok: true,
      connected: true,
      authenticated: true,
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      user: smtp.user,
      smtpResponse: 'SMTP server ready and credentials accepted.',
      checkedAt,
    };
  } catch (err) {
    const details = extractSmtpErrorDetails(err);
    const isAuthErr =
      details.code === 535 ||
      details.message.toLowerCase().includes('535') ||
      details.message.toLowerCase().includes('auth');
    logEmailError({
      operation: 'SMTP_VERIFY',
      provider: 'smtp',
      code: details.code,
      response: details.response,
      error: details.message,
    });
    return {
      ok: false,
      connected: isAuthErr,
      authenticated: false,
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      user: smtp.user,
      smtpCode: details.code,
      smtpResponse: details.response,
      error: details.message,
      hint: details.hint,
      checkedAt,
    };
  }
}

export async function sendEmail({
  to,
  subject,
  html,
  replyTo,
  appointmentId,
  operation,
}: {
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
  appointmentId?: string;
  operation?: string;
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

  const smtp = getSmtpConfig();
  const explicitResend = isExplicitResendMode();

  const trySmtp = async (): Promise<EmailSendResult> => {
    try {
      const transporter = createSmtpTransporter(smtp);
      const fromAddress = sanitizeEmailHeader(smtp.user!, 254);
      const info = await transporter.sendMail({
        from: `"Charles Websites" <${fromAddress}>`,
        to: safeTo,
        replyTo: safeReplyTo,
        subject: safeSubject,
        html,
        attachDataUrls: false,
        disableUrlAccess: true,
        disableFileAccess: true,
      });
      return {
        sent: true,
        provider: 'smtp',
        messageId: info?.messageId,
        response: info?.response ? String(info.response).slice(0, 200) : undefined,
      };
    } catch (err) {
      const details = extractSmtpErrorDetails(err);
      logEmailError({
        operation: operation || 'SMTP_SEND',
        appointmentId,
        provider: 'smtp',
        code: details.code,
        response: details.response,
        error: details.message,
      });
      return {
        sent: false,
        provider: 'smtp',
        smtpCode: details.code,
        response: details.response,
        error: details.hint ? `${details.message} (${details.hint})` : details.message,
      };
    }
  };

  const tryResend = async (): Promise<EmailSendResult> => {
    const resendKey = process.env.RESEND_API_KEY?.trim();
    try {
      const fromAddress = sanitizeEmailHeader(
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
        logEmailError({
          operation: operation || 'RESEND_SEND',
          appointmentId,
          provider: 'resend',
          code: response.status,
          error: errText.slice(0, 300),
        });
        return {
          sent: false,
          provider: 'resend',
          smtpCode: response.status,
          error: errText.slice(0, 300),
        };
      }
      const data = (await response.json().catch(() => ({}))) as { id?: string };
      return { sent: true, provider: 'resend', messageId: data.id };
    } catch (err) {
      const msg = err instanceof Error ? err.message.slice(0, 300) : 'Resend delivery failed';
      logEmailError({
        operation: operation || 'RESEND_SEND',
        appointmentId,
        provider: 'resend',
        error: msg,
      });
      return { sent: false, provider: 'resend', error: msg };
    }
  };

  // Strict Hostinger SMTP priority: never silently hijack SMTP with an unused RESEND_API_KEY
  if (explicitResend) {
    return tryResend();
  }

  if (smtp.user && smtp.pass) {
    return trySmtp();
  }

  const missing = [
    !smtp.user ? 'SMTP_USER' : null,
    !smtp.pass ? 'SMTP_PASSWORD' : null,
  ].filter(Boolean);
  const errorMsg = `Hostinger SMTP is not configured (missing: ${missing.join(', ')}). Set SMTP_HOST=smtp.hostinger.com, SMTP_PORT=465, SMTP_SECURE=true, SMTP_USER=info@charleswebsites.tech, and SMTP_PASSWORD to your actual mailbox password.`;
  logEmailError({
    operation: operation || 'SMTP_CONFIG_MISSING',
    appointmentId,
    provider: 'none',
    error: errorMsg,
  });
  return {
    sent: false,
    provider: 'none',
    error: errorMsg,
  };
}

export async function sendTestEmail(
  recipient?: string,
  triggeredBy?: string
): Promise<EmailSendResult & { recipient: string; checkedAt: string }> {
  const target = (recipient?.trim() || getAdminNotificationEmail()).toLowerCase();
  const checkedAt = new Date().toISOString();
  const smtp = getSmtpConfig();

  const html = renderEmailLayout({
    title: 'Hostinger SMTP Diagnostic Test Email',
    preheader: 'Verification message from Charles Websites Admin Diagnostics',
    badge: 'SMTP TEST',
    badgeColor: '#059669',
    bodyHtml: `
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">This diagnostic email confirms that outgoing email delivery is working properly on <strong>Charles Websites</strong>.</p>
      ${renderDetailsTable([
        ['SMTP Host', `${smtp.host}:${smtp.port} (secure=${smtp.secure})`],
        ['Sender Account', smtp.user || 'Not configured'],
        ['Recipient', target],
        ['Timezone', getConfiguredTimezone()],
        ['Triggered By', triggeredBy || 'Administrator Diagnostics'],
        ['Sent At (UTC)', checkedAt],
      ])}
      <p style="margin:12px 0 0 0;font-size:12px;color:#686868;">No action is required. You can safely delete or archive this message.</p>
    `,
  });

  const res = await sendEmail({
    to: target,
    subject: 'SMTP Test Email – Charles Websites Diagnostics',
    html,
    operation: 'ADMIN_SMTP_TEST_EMAIL',
  });

  return { ...res, recipient: target, checkedAt };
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
  const appUrl = getSiteUrl();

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
            <td style="padding:10px 14px;border-bottom:1px solid #E8E8EC;font-weight:700;color:#686868;width:38%;vertical-align:top;">${escapeHtml(label)}</td>
            <td style="padding:10px 14px;border-bottom:1px solid #E8E8EC;color:#151515;font-weight:600;word-break:break-word;">${escapeHtml(value)}</td>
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
