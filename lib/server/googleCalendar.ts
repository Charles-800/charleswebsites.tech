import { promises as fs } from 'fs';
import path from 'path';
import { ensureMysqlSchema, getMysqlPool } from './db';

const DATA_DIR = path.join(process.cwd(), 'data');
const CALENDAR_FILE = path.join(DATA_DIR, 'calendar_integrations.json');

export interface CalendarIntegration {
  provider: 'google';
  accessToken: string;
  refreshToken: string;
  tokenExpiry: string; // ISO string
  calendarEmail?: string;
  updatedAt: string;
}

export interface CalendarBusyPeriod {
  startMinutes: number;
  endMinutes: number;
}

export function isGoogleCalendarOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

export function getGoogleRedirectUri(origin?: string): string {
  const explicit = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (explicit && !explicit.includes('MY_APP_URL')) {
    return explicit;
  }
  const base =
    origin?.replace(/\/$/, '') ||
    process.env.APP_URL?.replace(/\/$/, '') ||
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') ||
    'http://localhost:3000';
  return `${base}/api/admin/calendar/callback`;
}

export function buildGoogleOAuthUrl(state: string, origin?: string): string | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) return null;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getGoogleRedirectUri(origin),
    response_type: 'code',
    scope: [
      'https://www.googleapis.com/auth/calendar.events',
      'https://www.googleapis.com/auth/calendar.readonly',
      'https://www.googleapis.com/auth/userinfo.email',
    ].join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state,
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

async function readStoredIntegration(): Promise<CalendarIntegration | null> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute(
      `SELECT provider, access_token, refresh_token, token_expiry, calendar_email, updated_at
       FROM calendar_integrations WHERE provider = 'google' LIMIT 1`
    );
    const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
    if (!row) return null;
    return {
      provider: 'google',
      accessToken: String(row.access_token || ''),
      refreshToken: String(row.refresh_token || ''),
      tokenExpiry: new Date(String(row.token_expiry)).toISOString(),
      calendarEmail: row.calendar_email ? String(row.calendar_email) : undefined,
      updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : new Date().toISOString(),
    };
  }

  try {
    const raw = await fs.readFile(CALENDAR_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.accessToken) return parsed as CalendarIntegration;
  } catch {}
  return null;
}

async function saveIntegration(integration: CalendarIntegration): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const expiryMysql = new Date(integration.tokenExpiry).toISOString().slice(0, 19).replace('T', ' ');
    await pool.execute(
      `INSERT INTO calendar_integrations (provider, access_token, refresh_token, token_expiry, calendar_email)
       VALUES ('google', ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         access_token = VALUES(access_token),
         refresh_token = IF(VALUES(refresh_token) <> '', VALUES(refresh_token), refresh_token),
         token_expiry = VALUES(token_expiry),
         calendar_email = VALUES(calendar_email)`,
      [
        integration.accessToken,
        integration.refreshToken,
        expiryMysql,
        integration.calendarEmail || null,
      ]
    );
    return;
  }

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(CALENDAR_FILE, JSON.stringify(integration, null, 2), 'utf-8');
}

export async function disconnectGoogleCalendar(): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(`DELETE FROM calendar_integrations WHERE provider = 'google'`);
    return;
  }
  try {
    await fs.unlink(CALENDAR_FILE);
  } catch {}
}

export async function exchangeGoogleAuthCode(
  code: string,
  origin?: string
): Promise<CalendarIntegration> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error('Google Calendar OAuth credentials are not configured.');
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: getGoogleRedirectUri(origin),
      grant_type: 'authorization_code',
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Google token exchange failed: ${errText.slice(0, 200)}`);
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };

  let calendarEmail: string | undefined;
  try {
    const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (profileRes.ok) {
      const profile = (await profileRes.json()) as { email?: string };
      calendarEmail = profile.email;
    }
  } catch {}

  const existing = await readStoredIntegration();
  const expiresMs = Date.now() + (tokenData.expires_in || 3600) * 1000;
  const integration: CalendarIntegration = {
    provider: 'google',
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || existing?.refreshToken || '',
    tokenExpiry: new Date(expiresMs).toISOString(),
    calendarEmail: calendarEmail || existing?.calendarEmail,
    updatedAt: new Date().toISOString(),
  };

  await saveIntegration(integration);
  return integration;
}

async function getValidAccessToken(): Promise<CalendarIntegration | null> {
  const integration = await readStoredIntegration();
  if (!integration) return null;

  const expiryMs = new Date(integration.tokenExpiry).getTime();
  if (Number.isFinite(expiryMs) && expiryMs > Date.now() + 60_000) {
    return integration;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret || !integration.refreshToken) {
    return null;
  }

  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: integration.refreshToken,
        grant_type: 'refresh_token',
      }),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as { access_token: string; expires_in?: number };
    const updated: CalendarIntegration = {
      ...integration,
      accessToken: data.access_token,
      tokenExpiry: new Date(Date.now() + (data.expires_in || 3600) * 1000).toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await saveIntegration(updated);
    return updated;
  } catch {
    return null;
  }
}

export async function getGoogleCalendarStatus(): Promise<{
  oauthConfigured: boolean;
  connected: boolean;
  calendarEmail?: string;
  updatedAt?: string;
}> {
  const oauthConfigured = isGoogleCalendarOAuthConfigured();
  const integration = await readStoredIntegration();
  if (!integration) {
    return { oauthConfigured, connected: false };
  }
  return {
    oauthConfigured,
    connected: true,
    calendarEmail: integration.calendarEmail,
    updatedAt: integration.updatedAt,
  };
}

function isoToNairobiMinutes(isoDateTime: string, targetDate: string): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(isoDateTime));

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const formattedDate = `${map.year}-${map.month}-${map.day}`;
  if (formattedDate < targetDate) return 0;
  if (formattedDate > targetDate) return 24 * 60;
  const hour = Number(map.hour === '24' ? '0' : map.hour);
  const minute = Number(map.minute);
  return hour * 60 + minute;
}

export async function getCalendarBusySlots(date: string): Promise<CalendarBusyPeriod[]> {
  const integration = await getValidAccessToken();
  if (!integration) return [];

  try {
    const timeMin = `${date}T00:00:00+03:00`;
    const timeMax = `${date}T23:59:59+03:00`;
    const res = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${integration.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        timeMin,
        timeMax,
        timeZone: 'Africa/Nairobi',
        items: [{ id: 'primary' }],
      }),
    });

    if (!res.ok) return [];
    const data = (await res.json()) as {
      calendars?: { primary?: { busy?: Array<{ start: string; end: string }> } };
    };

    const busyList = data.calendars?.primary?.busy || [];
    return busyList
      .map((b) => ({
        startMinutes: isoToNairobiMinutes(b.start, date),
        endMinutes: isoToNairobiMinutes(b.end, date),
      }))
      .filter((b) => b.endMinutes > b.startMinutes);
  } catch {
    return [];
  }
}

export async function createAppointmentCalendarEvent(params: {
  referenceNumber: string;
  serviceName: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  meetingType: 'online' | 'physical';
  meetingLocation?: string;
  projectDescription?: string;
}): Promise<{ googleEventId?: string; meetLink?: string }> {
  const integration = await getValidAccessToken();
  if (!integration) return {};

  try {
    const startDateTime = `${params.appointmentDate}T${params.startTime}:00+03:00`;
    const endDateTime = `${params.appointmentDate}T${params.endTime}:00+03:00`;

    const eventBody: Record<string, unknown> = {
      summary: `${params.serviceName} — ${params.clientName} (${params.referenceNumber})`,
      description: [
        `Reference: ${params.referenceNumber}`,
        `Client: ${params.clientName}`,
        `Email: ${params.clientEmail}`,
        `Phone: ${params.clientPhone}`,
        `Meeting Type: ${params.meetingType.toUpperCase()}`,
        params.projectDescription ? `\nProject Notes:\n${params.projectDescription}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      start: { dateTime: startDateTime, timeZone: 'Africa/Nairobi' },
      end: { dateTime: endDateTime, timeZone: 'Africa/Nairobi' },
      attendees: [{ email: params.clientEmail, displayName: params.clientName }],
    };

    if (params.meetingType === 'physical' && params.meetingLocation) {
      eventBody.location = params.meetingLocation;
    }

    if (params.meetingType === 'online') {
      eventBody.conferenceData = {
        createRequest: {
          requestId: `cw-${params.referenceNumber}-${Date.now()}`,
          conferenceSolutionKey: { type: 'hangoutsMeet' },
        },
      };
    }

    const res = await fetch(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${integration.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(eventBody),
      }
    );

    if (!res.ok) return {};
    const created = (await res.json()) as {
      id?: string;
      hangoutLink?: string;
      conferenceData?: { entryPoints?: Array<{ uri?: string; entryPointType?: string }> };
    };

    const videoEntry = created.conferenceData?.entryPoints?.find(
      (ep) => ep.entryPointType === 'video'
    );

    return {
      googleEventId: created.id,
      meetLink: created.hangoutLink || videoEntry?.uri,
    };
  } catch {
    return {};
  }
}

export async function updateAppointmentCalendarEvent(params: {
  googleEventId?: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  serviceName: string;
  clientName: string;
  referenceNumber: string;
}): Promise<boolean> {
  if (!params.googleEventId) return false;
  const integration = await getValidAccessToken();
  if (!integration) return false;

  try {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
        params.googleEventId
      )}?sendUpdates=all`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${integration.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          summary: `${params.serviceName} — ${params.clientName} (${params.referenceNumber})`,
          start: {
            dateTime: `${params.appointmentDate}T${params.startTime}:00+03:00`,
            timeZone: 'Africa/Nairobi',
          },
          end: {
            dateTime: `${params.appointmentDate}T${params.endTime}:00+03:00`,
            timeZone: 'Africa/Nairobi',
          },
        }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteAppointmentCalendarEvent(googleEventId?: string): Promise<boolean> {
  if (!googleEventId) return false;
  const integration = await getValidAccessToken();
  if (!integration) return false;

  try {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
        googleEventId
      )}?sendUpdates=all`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${integration.accessToken}` },
      }
    );
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}
