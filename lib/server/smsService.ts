export type SmsProvider = 'africastalking' | 'twilio' | 'none';

export interface SmsGatewayStatus {
  configured: boolean;
  provider: SmsProvider;
  senderId?: string;
  missingEnvVars: string[];
}

export interface SmsSendResult {
  sent: boolean;
  configured: boolean;
  provider: SmsProvider;
  messageId?: string;
  error?: string;
}

function normalizePhoneE164(phone: string): string | null {
  const cleaned = phone.replace(/[^\d+]/g, '').trim();
  if (!cleaned) return null;
  if (cleaned.startsWith('+') && cleaned.length >= 9 && cleaned.length <= 16) {
    return cleaned;
  }
  const digits = cleaned.replace(/\D/g, '');
  if (digits.startsWith('254') && digits.length === 12) {
    return `+${digits}`;
  }
  if (digits.startsWith('0') && digits.length === 10) {
    return `+254${digits.slice(1)}`;
  }
  if (digits.length >= 9 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

export function getSmsGatewayStatus(): SmsGatewayStatus {
  const preferred = (process.env.SMS_PROVIDER || '').trim().toLowerCase();

  const atKey = process.env.AFRICASTALKING_API_KEY?.trim();
  const atUser = process.env.AFRICASTALKING_USERNAME?.trim();
  const atSender = process.env.AFRICASTALKING_SENDER_ID?.trim();

  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twilioFrom = process.env.TWILIO_FROM_NUMBER?.trim();

  if (preferred === 'africastalking' || (!preferred && atKey && atUser)) {
    const missing: string[] = [];
    if (!atKey) missing.push('AFRICASTALKING_API_KEY');
    if (!atUser) missing.push('AFRICASTALKING_USERNAME');
    return {
      configured: missing.length === 0,
      provider: 'africastalking',
      senderId: atSender || undefined,
      missingEnvVars: missing,
    };
  }

  if (preferred === 'twilio' || (!preferred && twilioSid && twilioToken && twilioFrom)) {
    const missing: string[] = [];
    if (!twilioSid) missing.push('TWILIO_ACCOUNT_SID');
    if (!twilioToken) missing.push('TWILIO_AUTH_TOKEN');
    if (!twilioFrom) missing.push('TWILIO_FROM_NUMBER');
    return {
      configured: missing.length === 0,
      provider: 'twilio',
      senderId: twilioFrom || undefined,
      missingEnvVars: missing,
    };
  }

  return {
    configured: false,
    provider: 'none',
    missingEnvVars: [
      'SMS_PROVIDER (africastalking or twilio)',
      'AFRICASTALKING_API_KEY + AFRICASTALKING_USERNAME (or TWILIO_* credentials)',
    ],
  };
}

/**
 * Sends a real SMS via Africa's Talking or Twilio when configured via server env vars.
 * Never fabricates delivery when no SMS gateway is configured.
 */
export async function sendSmsMessage(params: {
  to: string;
  message: string;
}): Promise<SmsSendResult> {
  const status = getSmsGatewayStatus();
  if (!status.configured || status.provider === 'none') {
    return {
      sent: false,
      configured: false,
      provider: status.provider,
      error:
        'No SMS gateway is configured on the server. Set Africa\'s Talking or Twilio credentials in environment variables to enable real SMS delivery.',
    };
  }

  const recipient = normalizePhoneE164(params.to);
  if (!recipient) {
    return {
      sent: false,
      configured: true,
      provider: status.provider,
      error: 'Invalid or missing client phone number for SMS delivery.',
    };
  }

  const text = params.message.trim().slice(0, 480);
  if (!text) {
    return {
      sent: false,
      configured: true,
      provider: status.provider,
      error: 'SMS message body is empty.',
    };
  }

  try {
    if (status.provider === 'africastalking') {
      const apiKey = process.env.AFRICASTALKING_API_KEY!.trim();
      const username = process.env.AFRICASTALKING_USERNAME!.trim();
      const senderId = process.env.AFRICASTALKING_SENDER_ID?.trim();
      const endpoint =
        username.toLowerCase() === 'sandbox'
          ? 'https://api.sandbox.africastalking.com/version1/messaging'
          : 'https://api.africastalking.com/version1/messaging';

      const form = new URLSearchParams({
        username,
        to: recipient,
        message: text,
      });
      if (senderId) form.set('from', senderId);

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          apiKey,
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        cache: 'no-store',
        signal: AbortSignal.timeout(12_000),
      });

      const data = (await res.json().catch(() => ({}))) as {
        SMSMessageData?: {
          Message?: string;
          Recipients?: Array<{ status?: string; messageId?: string; statusCode?: number }>;
        };
      };

      const first = data.SMSMessageData?.Recipients?.[0];
      const ok = res.ok && first && (first.statusCode === 100 || first.statusCode === 101 || first.statusCode === 102);
      if (!ok) {
        return {
          sent: false,
          configured: true,
          provider: 'africastalking',
          error:
            first?.status ||
            data.SMSMessageData?.Message ||
            `SMS provider returned HTTP ${res.status}`,
        };
      }

      return {
        sent: true,
        configured: true,
        provider: 'africastalking',
        messageId: first.messageId,
      };
    }

    // Twilio
    const accountSid = process.env.TWILIO_ACCOUNT_SID!.trim();
    const authToken = process.env.TWILIO_AUTH_TOKEN!.trim();
    const from = process.env.TWILIO_FROM_NUMBER!.trim();
    const authHeader = Buffer.from(`${accountSid}:${authToken}`).toString('base64');

    const form = new URLSearchParams({
      From: from,
      To: recipient,
      Body: text,
    });

    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        cache: 'no-store',
        signal: AbortSignal.timeout(12_000),
      }
    );

    const data = (await res.json().catch(() => ({}))) as {
      sid?: string;
      message?: string;
    };

    if (!res.ok || !data.sid) {
      return {
        sent: false,
        configured: true,
        provider: 'twilio',
        error: data.message || `Twilio returned HTTP ${res.status}`,
      };
    }

    return {
      sent: true,
      configured: true,
      provider: 'twilio',
      messageId: data.sid,
    };
  } catch (err) {
    return {
      sent: false,
      configured: true,
      provider: status.provider,
      error: err instanceof Error ? err.message.slice(0, 200) : 'SMS gateway request failed.',
    };
  }
}
