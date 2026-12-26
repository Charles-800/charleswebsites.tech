import crypto from 'crypto';
import type { NextRequest } from 'next/server';
import { resolveGoogleRedirectUri, sanitizeGoogleEnvValue } from './googleOAuthState';
import { getGoogleTokenStoreMetadata, loadGoogleTokens } from './googleTokenStore';

export const GOOGLE_CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.freebusy',
];

interface CalendarApiEventPayload {
  id?: string;
  hangoutLink?: string;
  conferenceData?: {
    conferenceId?: string;
    createRequest?: {
      requestId?: string;
      status?: { statusCode?: string };
    };
    entryPoints?: Array<{
      uri?: string;
      entryPointType?: string;
      label?: string;
    }>;
  };
}

let cachedServerToken: { token: string; expiresAtMs: number } | null = null;

export function getGoogleCalendarId(): string {
  return sanitizeGoogleEnvValue(process.env.GOOGLE_CALENDAR_ID, 'GOOGLE_CALENDAR_ID') || 'primary';
}

export function getMissingServerGoogleEnvVars(): string[] {
  const missing: string[] = [];
  if (!sanitizeGoogleEnvValue(process.env.GOOGLE_CLIENT_ID, 'GOOGLE_CLIENT_ID')) {
    missing.push('GOOGLE_CLIENT_ID');
  }
  if (!sanitizeGoogleEnvValue(process.env.GOOGLE_CLIENT_SECRET, 'GOOGLE_CLIENT_SECRET')) {
    missing.push('GOOGLE_CLIENT_SECRET');
  }
  if (!sanitizeGoogleEnvValue(process.env.GOOGLE_REFRESH_TOKEN, 'GOOGLE_REFRESH_TOKEN')) {
    missing.push('GOOGLE_REFRESH_TOKEN');
  }
  return missing;
}

export function isServerGoogleCalendarConfigured(): boolean {
  return getMissingServerGoogleEnvVars().length === 0;
}

export function invalidateServerGoogleTokenCache(): void {
  cachedServerToken = null;
}

async function resolveServerRefreshToken(): Promise<{
  refreshToken?: string;
  source?: 'env' | 'store';
  calendarEmail?: string;
  updatedAt?: string;
}> {
  const envRefresh = sanitizeGoogleEnvValue(
    process.env.GOOGLE_REFRESH_TOKEN,
    'GOOGLE_REFRESH_TOKEN'
  );
  if (envRefresh) {
    return { refreshToken: envRefresh, source: 'env' };
  }
  const stored = await loadGoogleTokens();
  if (stored?.refreshToken) {
    return {
      refreshToken: stored.refreshToken,
      source: 'store',
      calendarEmail: stored.calendarEmail,
      updatedAt: stored.updatedAt,
    };
  }
  return {};
}

export async function getEffectiveMissingServerGoogleEnvVars(): Promise<string[]> {
  const missing: string[] = [];
  if (!sanitizeGoogleEnvValue(process.env.GOOGLE_CLIENT_ID, 'GOOGLE_CLIENT_ID')) {
    missing.push('GOOGLE_CLIENT_ID');
  }
  if (!sanitizeGoogleEnvValue(process.env.GOOGLE_CLIENT_SECRET, 'GOOGLE_CLIENT_SECRET')) {
    missing.push('GOOGLE_CLIENT_SECRET');
  }
  const refresh = await resolveServerRefreshToken();
  if (!refresh.refreshToken) missing.push('GOOGLE_REFRESH_TOKEN');
  return missing;
}

export async function isServerGoogleCalendarReady(): Promise<boolean> {
  const missing = await getEffectiveMissingServerGoogleEnvVars();
  return missing.length === 0;
}

export function isGoogleCalendarOAuthConfigured(): boolean {
  return Boolean(
    sanitizeGoogleEnvValue(process.env.GOOGLE_CLIENT_ID, 'GOOGLE_CLIENT_ID') &&
      sanitizeGoogleEnvValue(process.env.GOOGLE_CLIENT_SECRET, 'GOOGLE_CLIENT_SECRET')
  );
}

/**
 * Validates that a meeting URL is a real, non-placeholder Google Meet / HTTPS conference URL.
 * Rejects empty strings, "https://meet.google.com/new", and "https://meet.google.com".
 */
export function isRealGoogleMeetLink(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower === 'https://meet.google.com' ||
    lower === 'https://meet.google.com/' ||
    lower === 'https://meet.google.com/new' ||
    lower.startsWith('https://meet.google.com/new?') ||
    lower.includes('placeholder') ||
    lower.includes('example.com')
  ) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.hostname === 'meet.google.com') {
      // Standard Meet codes look like /abc-defg-hij
      return /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}(\/)?$/i.test(parsed.pathname);
    }
    return true;
  } catch {
    return false;
  }
}

function extractMeetDetails(event?: CalendarApiEventPayload | null): {
  meetLink?: string;
  conferenceId?: string;
} {
  if (!event) return {};
  const videoEntry = event.conferenceData?.entryPoints?.find(
    (ep) => ep.entryPointType === 'video' && ep.uri
  );
  const candidate = videoEntry?.uri || event.hangoutLink;
  const meetLink = isRealGoogleMeetLink(candidate) ? candidate!.trim() : undefined;
  const conferenceId = event.conferenceData?.conferenceId?.trim() || undefined;
  return { meetLink, conferenceId };
}

export interface CalendarBusyPeriod {
  startMinutes: number;
  endMinutes: number;
}

export interface GoogleCalendarEventItem {
  id: string;
  summary: string;
  start: string;
  end: string;
  htmlLink?: string;
  hangoutLink?: string;
  location?: string;
  status?: string;
}

export function extractBearerToken(req: NextRequest): string | undefined {
  const raw = req.headers.get('authorization') || req.headers.get('Authorization');
  if (!raw) return undefined;
  const match = raw.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  return token && token.length > 10 ? token : undefined;
}

/**
 * Exchanges server-side GOOGLE_REFRESH_TOKEN for a short-lived Google OAuth 2.0 access token.
 * Cached in process memory until 60 seconds prior to expiry.
 * Returns { token } on success or { error } on failure without exposing secrets.
 */
export async function getServerGoogleAccessToken(): Promise<{
  token?: string;
  error?: string;
}> {
  const missing = await getEffectiveMissingServerGoogleEnvVars();
  if (missing.length > 0) {
    return {
      error: `Google Calendar server credentials not configured (missing: ${missing.join(', ')}).`,
    };
  }

  if (cachedServerToken && cachedServerToken.expiresAtMs > Date.now() + 60_000) {
    return { token: cachedServerToken.token };
  }

  const clientId = sanitizeGoogleEnvValue(process.env.GOOGLE_CLIENT_ID, 'GOOGLE_CLIENT_ID');
  const clientSecret = sanitizeGoogleEnvValue(
    process.env.GOOGLE_CLIENT_SECRET,
    'GOOGLE_CLIENT_SECRET'
  );
  const refresh = await resolveServerRefreshToken();
  const refreshToken = refresh.refreshToken || '';

  try {
    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    });

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      cache: 'no-store',
    });

    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!res.ok || !data.access_token) {
      cachedServerToken = null;
      const reason = data.error_description || data.error || `HTTP ${res.status}`;
      return {
        error: `Google OAuth token refresh failed: ${String(reason).slice(0, 180)}`,
      };
    }

    const expiresInSec = Math.max(120, Number(data.expires_in || 3600));
    cachedServerToken = {
      token: data.access_token,
      expiresAtMs: Date.now() + expiresInSec * 1000,
    };

    return { token: data.access_token };
  } catch (err) {
    return {
      error:
        err instanceof Error
          ? `Google OAuth request error: ${err.message.slice(0, 180)}`
          : 'Failed to connect to Google OAuth endpoint.',
    };
  }
}

async function resolveCalendarAccessToken(explicitToken?: string): Promise<{
  token?: string;
  source?: 'bearer' | 'server_refresh';
  error?: string;
}> {
  if (explicitToken && explicitToken.trim().length > 10) {
    return { token: explicitToken.trim(), source: 'bearer' };
  }
  const server = await getServerGoogleAccessToken();
  if (server.token) {
    return { token: server.token, source: 'server_refresh' };
  }
  return { error: server.error || 'No Google Calendar access token available.' };
}

export async function getGoogleCalendarStatus(): Promise<{
  oauthConfigured: boolean;
  serverConfigured: boolean;
  connected: boolean;
  calendarId: string;
  calendarEmail?: string;
  redirectUri: string;
  error?: string;
  missingEnvVars?: string[];
  updatedAt?: string;
}> {
  const [missingEnvVars, storeMeta] = await Promise.all([
    getEffectiveMissingServerGoogleEnvVars(),
    getGoogleTokenStoreMetadata(),
  ]);
  const serverConfigured = missingEnvVars.length === 0;
  const redirectUri = resolveGoogleRedirectUri();
  return {
    oauthConfigured: isGoogleCalendarOAuthConfigured(),
    serverConfigured,
    connected: serverConfigured,
    calendarId: getGoogleCalendarId(),
    calendarEmail: storeMeta.calendarEmail,
    redirectUri,
    error: storeMeta.error,
    missingEnvVars: serverConfigured ? undefined : missingEnvVars,
    updatedAt: storeMeta.updatedAt,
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

export async function fetchGoogleCalendarEvents(
  accessToken?: string,
  options?: { timeMin?: string; timeMax?: string; maxResults?: number }
): Promise<{
  ok: boolean;
  status: number;
  calendarEmail?: string;
  events: GoogleCalendarEventItem[];
  error?: string;
}> {
  const auth = await resolveCalendarAccessToken(accessToken);
  if (!auth.token) {
    return {
      ok: false,
      status: 401,
      events: [],
      error: auth.error || 'Google Calendar is not connected.',
    };
  }

  const calendarId = encodeURIComponent(getGoogleCalendarId());
  const timeMin = options?.timeMin || new Date().toISOString();
  const url = new URL(`https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events`);
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('orderBy', 'startTime');
  url.searchParams.set('timeMin', timeMin);
  if (options?.timeMax) url.searchParams.set('timeMax', options.timeMax);
  url.searchParams.set('maxResults', String(options?.maxResults || 25));

  try {
    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${auth.token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      const errText = await res.text();
      return {
        ok: false,
        status: res.status,
        events: [],
        error: errText.slice(0, 200),
      };
    }

    const data = (await res.json()) as {
      summary?: string;
      items?: Array<{
        id?: string;
        summary?: string;
        start?: { dateTime?: string; date?: string };
        end?: { dateTime?: string; date?: string };
        htmlLink?: string;
        hangoutLink?: string;
        location?: string;
        status?: string;
      }>;
    };

    const events: GoogleCalendarEventItem[] = (data.items || [])
      .filter((item) => item.id)
      .map((item) => ({
        id: String(item.id),
        summary: item.summary || 'Busy / Scheduled Event',
        start: item.start?.dateTime || item.start?.date || '',
        end: item.end?.dateTime || item.end?.date || '',
        htmlLink: item.htmlLink,
        hangoutLink: item.hangoutLink,
        location: item.location,
        status: item.status,
      }));

    return {
      ok: true,
      status: 200,
      calendarEmail: data.summary,
      events,
    };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      events: [],
      error: err instanceof Error ? err.message : 'Failed to fetch Google Calendar events.',
    };
  }
}

export async function getCalendarBusySlots(
  date: string,
  accessToken?: string
): Promise<CalendarBusyPeriod[]> {
  let token = accessToken;
  if (!token && (await isServerGoogleCalendarReady())) {
    const server = await getServerGoogleAccessToken();
    token = server.token;
  }
  if (!token) return [];

  const calendarId = getGoogleCalendarId();

  try {
    const timeMin = `${date}T00:00:00+03:00`;
    const timeMax = `${date}T23:59:59+03:00`;
    const res = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        timeMin,
        timeMax,
        timeZone: 'Africa/Nairobi',
        items: [{ id: calendarId }],
      }),
      cache: 'no-store',
    });

    if (!res.ok) return [];
    const data = (await res.json()) as {
      calendars?: Record<string, { busy?: Array<{ start: string; end: string }> }>;
    };

    const busyList = data.calendars?.[calendarId]?.busy || [];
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

function calcDurationMinutes(startTime: string, endTime: string): number {
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  const diff = (eh || 0) * 60 + (em || 0) - ((sh || 0) * 60 + (sm || 0));
  return diff > 0 ? diff : 30;
}

function logCalendarError(context: {
  operation: string;
  referenceNumber?: string;
  status?: number;
  error: string;
  response?: string;
}): void {
  console.error(
    '[GoogleCalendar]',
    JSON.stringify({
      timestamp: new Date().toISOString(),
      operation: context.operation,
      referenceNumber: context.referenceNumber || null,
      status: context.status ?? null,
      error: context.error.slice(0, 260),
      response: context.response ? context.response.slice(0, 320) : null,
    })
  );
}

const MEET_POLL_DELAYS_MS = [700, 1100, 1500, 2000, 2500];

export interface GoogleCalendarDiagnosticsResult {
  configured: boolean;
  connected: boolean;
  oauthConfigured: boolean;
  tokenRefreshOk: boolean;
  tokenRefreshError?: string;
  calendarApiOk: boolean;
  calendarApiError?: string;
  calendarId: string;
  calendarSummary?: string;
  calendarTimezone?: string;
  redirectUri: string;
  redirectUriValid: boolean;
  missingEnvVars: string[];
  checkedAt: string;
}

export async function runGoogleCalendarDiagnostics(): Promise<GoogleCalendarDiagnosticsResult> {
  const checkedAt = new Date().toISOString();
  const missingEnvVars = await getEffectiveMissingServerGoogleEnvVars();
  const calendarId = getGoogleCalendarId();
  const redirectUri = resolveGoogleRedirectUri();
  let redirectUriValid = false;
  try {
    const parsed = new URL(redirectUri);
    redirectUriValid =
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      parsed.pathname.replace(/\/+$/, '') === '/api/admin/calendar/callback';
  } catch {
    redirectUriValid = false;
  }

  const configured = missingEnvVars.length === 0;
  if (!configured) {
    return {
      configured: false,
      connected: false,
      oauthConfigured: isGoogleCalendarOAuthConfigured(),
      tokenRefreshOk: false,
      tokenRefreshError: `Missing required environment variables: ${missingEnvVars.join(', ')}`,
      calendarApiOk: false,
      calendarApiError: 'Cannot call Google Calendar API until OAuth credentials are configured.',
      calendarId,
      redirectUri,
      redirectUriValid,
      missingEnvVars,
      checkedAt,
    };
  }

  // Force a fresh token verification check against Google OAuth
  cachedServerToken = null;
  const tokenRes = await getServerGoogleAccessToken();
  if (!tokenRes.token) {
    logCalendarError({
      operation: 'DIAGNOSTICS_TOKEN_REFRESH',
      error: tokenRes.error || 'Token refresh failed',
    });
    return {
      configured: true,
      connected: false,
      oauthConfigured: isGoogleCalendarOAuthConfigured(),
      tokenRefreshOk: false,
      tokenRefreshError: tokenRes.error || 'Google OAuth token refresh failed.',
      calendarApiOk: false,
      calendarApiError: 'Skipped because access token refresh failed.',
      calendarId,
      redirectUri,
      redirectUriValid,
      missingEnvVars: [],
      checkedAt,
    };
  }

  try {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}`,
      {
        headers: { Authorization: `Bearer ${tokenRes.token}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(12_000),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      logCalendarError({
        operation: 'DIAGNOSTICS_CALENDAR_API',
        status: res.status,
        error: `Calendar API probe failed (HTTP ${res.status})`,
        response: errText,
      });
      return {
        configured: true,
        connected: false,
        oauthConfigured: isGoogleCalendarOAuthConfigured(),
        tokenRefreshOk: true,
        calendarApiOk: false,
        calendarApiError: `HTTP ${res.status}: ${errText.slice(0, 260)}`,
        calendarId,
        redirectUri,
        redirectUriValid,
        missingEnvVars: [],
        checkedAt,
      };
    }

    const calData = (await res.json()) as { summary?: string; timeZone?: string };
    return {
      configured: true,
      connected: true,
      oauthConfigured: isGoogleCalendarOAuthConfigured(),
      tokenRefreshOk: true,
      calendarApiOk: true,
      calendarId,
      calendarSummary: calData.summary,
      calendarTimezone: calData.timeZone,
      redirectUri,
      redirectUriValid,
      missingEnvVars: [],
      checkedAt,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Calendar API request failed.';
    logCalendarError({ operation: 'DIAGNOSTICS_CALENDAR_API', error: msg });
    return {
      configured: true,
      connected: false,
      oauthConfigured: isGoogleCalendarOAuthConfigured(),
      tokenRefreshOk: true,
      calendarApiOk: false,
      calendarApiError: msg,
      calendarId,
      redirectUri,
      redirectUriValid,
      missingEnvVars: [],
      checkedAt,
    };
  }
}

export async function createAppointmentCalendarEvent(
  params: {
    referenceNumber: string;
    appointmentTitle?: string;
    serviceName: string;
    clientName: string;
    clientEmail?: string;
    clientPhone?: string;
    appointmentDate: string;
    startTime: string;
    endTime: string;
    meetingType: 'online' | 'physical';
    meetingMethod?: 'google_meet' | 'phone_call' | 'physical';
    meetingLocation?: string;
    projectDescription?: string;
  },
  accessToken?: string
): Promise<{
  googleEventId?: string;
  meetLink?: string;
  conferenceId?: string;
  conferenceStatus?: string;
  statusCode?: number;
  error?: string;
}> {
  const auth = await resolveCalendarAccessToken(accessToken);
  if (!auth.token) {
    logCalendarError({
      operation: 'CREATE_CALENDAR_EVENT_AUTH',
      referenceNumber: params.referenceNumber,
      error: auth.error || 'No Google Calendar access token available.',
    });
    return { error: auth.error || 'Google Calendar credentials are not configured.' };
  }

  const calendarId = encodeURIComponent(getGoogleCalendarId());
  const normalizedStart = params.startTime.slice(0, 5);
  const normalizedEnd = params.endTime.slice(0, 5);
  const durationMinutes = calcDurationMinutes(normalizedStart, normalizedEnd);
  const timezone = process.env.TIMEZONE?.trim() || 'Africa/Nairobi';
  const effectiveMethod =
    params.meetingMethod || (params.meetingType === 'physical' ? 'physical' : 'google_meet');
  const wantsMeet = effectiveMethod === 'google_meet';
  const titleLabel = params.appointmentTitle?.trim() || params.serviceName;
  const methodLabel =
    effectiveMethod === 'google_meet'
      ? 'Online (Google Meet)'
      : effectiveMethod === 'phone_call'
      ? 'Phone Call'
      : 'Physical Meeting';
  const validAttendeeEmail =
    params.clientEmail &&
    params.clientEmail.includes('@') &&
    !params.clientEmail.toLowerCase().endsWith('.invalid')
      ? params.clientEmail.trim()
      : undefined;

  try {
    const startDateTime = `${params.appointmentDate}T${normalizedStart}:00+03:00`;
    const endDateTime = `${params.appointmentDate}T${normalizedEnd}:00+03:00`;

    const eventBody: Record<string, unknown> = {
      summary: `${titleLabel} — ${params.clientName} (${params.referenceNumber})`,
      description: [
        `Appointment Reference: ${params.referenceNumber}`,
        `Client Name: ${params.clientName}`,
        validAttendeeEmail ? `Client Email: ${validAttendeeEmail}` : '',
        params.clientPhone ? `Client Phone: ${params.clientPhone}` : '',
        `Service / Type: ${params.serviceName}`,
        params.appointmentTitle ? `Title: ${params.appointmentTitle}` : '',
        `Date: ${params.appointmentDate}`,
        `Start Time: ${normalizedStart} (${timezone})`,
        `Duration: ${durationMinutes} minutes`,
        `Meeting Method: ${methodLabel}`,
        effectiveMethod === 'physical' && params.meetingLocation
          ? `Location: ${params.meetingLocation}`
          : '',
        params.projectDescription ? `\nAppointment Description:\n${params.projectDescription}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      start: { dateTime: startDateTime, timeZone: timezone },
      end: { dateTime: endDateTime, timeZone: timezone },
    };

    if (validAttendeeEmail) {
      eventBody.attendees = [{ email: validAttendeeEmail, displayName: params.clientName }];
    }

    if (effectiveMethod === 'physical' && params.meetingLocation) {
      eventBody.location = params.meetingLocation;
    }

    if (wantsMeet) {
      eventBody.conferenceData = {
        createRequest: {
          requestId: `cw-${params.referenceNumber}-${crypto.randomUUID()}`,
          conferenceSolutionKey: { type: 'hangoutsMeet' },
        },
      };
    }

    const eventQuery = wantsMeet ? 'conferenceDataVersion=1&sendUpdates=none' : 'sendUpdates=none';
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events?${eventQuery}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${auth.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(eventBody),
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
      }
    );

    if (!res.ok) {
      const text = await res.text();
      logCalendarError({
        operation: 'CREATE_CALENDAR_EVENT',
        referenceNumber: params.referenceNumber,
        status: res.status,
        error: `Google Calendar API returned HTTP ${res.status}`,
        response: text,
      });
      return {
        statusCode: res.status,
        error: `Google Calendar API error (${res.status}): ${text.slice(0, 240)}`,
      };
    }

    let created = (await res.json()) as CalendarApiEventPayload;
    let { meetLink, conferenceId } = extractMeetDetails(created);
    let conferenceStatus = created.conferenceData?.createRequest?.status?.statusCode;

    // Wait and poll progressively while Google finishes creating the Meet room
    if (
      wantsMeet &&
      !meetLink &&
      created.id &&
      conferenceStatus !== 'failure'
    ) {
      const eventId = created.id;
      for (const delayMs of MEET_POLL_DELAYS_MS) {
        await new Promise((r) => setTimeout(r, delayMs));
        const pollRes = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(
            eventId
          )}`,
          {
            headers: { Authorization: `Bearer ${auth.token}` },
            cache: 'no-store',
            signal: AbortSignal.timeout(10_000),
          }
        );
        if (!pollRes.ok) break;
        created = (await pollRes.json()) as CalendarApiEventPayload;
        const polled = extractMeetDetails(created);
        meetLink = polled.meetLink;
        conferenceId = polled.conferenceId;
        conferenceStatus = created.conferenceData?.createRequest?.status?.statusCode;
        if (meetLink || conferenceStatus === 'failure') {
          break;
        }
      }
    }

    if (wantsMeet && !meetLink) {
      const errorMsg = conferenceStatus
        ? `Calendar event created, but Google Meet conference status is "${conferenceStatus}". Please retry Meet generation.`
        : 'Calendar event created, but Google did not return a valid Meet conference link. Ensure Google Meet is enabled for this Google account and retry.';
      logCalendarError({
        operation: 'CREATE_CALENDAR_EVENT_MEET_MISSING',
        referenceNumber: params.referenceNumber,
        error: errorMsg,
        response: JSON.stringify(created.conferenceData || {}),
      });
      return {
        googleEventId: created.id,
        conferenceId,
        conferenceStatus,
        error: errorMsg,
      };
    }

    return {
      googleEventId: created.id,
      meetLink,
      conferenceId,
      conferenceStatus: conferenceStatus || (meetLink ? 'success' : undefined),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Calendar event creation failed.';
    logCalendarError({
      operation: 'CREATE_CALENDAR_EVENT_EXCEPTION',
      referenceNumber: params.referenceNumber,
      error: msg,
    });
    return { error: msg };
  }
}

export async function createAndVerifyTestMeetEvent(
  triggeredBy?: string,
  cleanup = true
): Promise<{
  ok: boolean;
  googleEventId?: string;
  meetLink?: string;
  conferenceId?: string;
  cleanedUp: boolean;
  error?: string;
  checkedAt: string;
}> {
  const checkedAt = new Date().toISOString();
  const future = new Date(Date.now() + 48 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(future);
  const ref = `CW-DIAG-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const created = await createAppointmentCalendarEvent({
    referenceNumber: ref,
    serviceName: 'Diagnostic Google Meet Test',
    clientName: triggeredBy || 'Charles Websites Diagnostics',
    clientEmail: process.env.ADMIN_EMAIL?.trim() || 'info@charleswebsites.tech',
    clientPhone: '+254000000000',
    appointmentDate: parts,
    startTime: '14:00',
    endTime: '14:30',
    meetingType: 'online',
    projectDescription: 'Automated diagnostic verification event to confirm Google Meet generation.',
  });

  let cleanedUp = false;
  if (cleanup && created.googleEventId) {
    cleanedUp = await deleteAppointmentCalendarEvent(created.googleEventId);
  }

  return {
    ok: Boolean(created.googleEventId && created.meetLink),
    googleEventId: created.googleEventId,
    meetLink: created.meetLink,
    conferenceId: created.conferenceId,
    cleanedUp,
    error: created.error,
    checkedAt,
  };
}

export async function updateAppointmentCalendarEvent(
  params: {
    googleEventId?: string;
    appointmentDate: string;
    startTime: string;
    endTime: string;
    appointmentTitle?: string;
    serviceName: string;
    clientName: string;
    clientEmail?: string;
    clientPhone?: string;
    referenceNumber: string;
    meetingType?: 'online' | 'physical';
    meetingMethod?: 'google_meet' | 'phone_call' | 'physical';
    meetingLocation?: string;
    projectDescription?: string;
    status?: 'confirmed' | 'tentative' | 'cancelled';
    cancellationReason?: string;
    needsMeetLink?: boolean;
  },
  accessToken?: string
): Promise<{
  ok: boolean;
  meetLink?: string;
  conferenceId?: string;
  conferenceStatus?: string;
  statusCode?: number;
  error?: string;
}> {
  if (!params.googleEventId) {
    return { ok: false, error: 'Missing Google Calendar event ID.' };
  }

  const auth = await resolveCalendarAccessToken(accessToken);
  if (!auth.token) {
    logCalendarError({
      operation: 'UPDATE_CALENDAR_EVENT_AUTH',
      referenceNumber: params.referenceNumber,
      error: auth.error || 'No Google Calendar access token available.',
    });
    return { ok: false, error: auth.error || 'Google Calendar credentials are not configured.' };
  }

  const calendarId = encodeURIComponent(getGoogleCalendarId());
  const timezone = process.env.TIMEZONE?.trim() || 'Africa/Nairobi';
  const normalizedStart = params.startTime.slice(0, 5);
  const normalizedEnd = params.endTime.slice(0, 5);
  const effectiveMethod =
    params.meetingMethod || (params.meetingType === 'physical' ? 'physical' : 'google_meet');
  const titleLabel = params.appointmentTitle?.trim() || params.serviceName;
  const summaryPrefix = params.status === 'cancelled' ? '[CANCELLED] ' : '';
  const validAttendeeEmail =
    params.clientEmail &&
    params.clientEmail.includes('@') &&
    !params.clientEmail.toLowerCase().endsWith('.invalid')
      ? params.clientEmail.trim()
      : undefined;

  try {
    const durationMinutes = calcDurationMinutes(normalizedStart, normalizedEnd);
    const methodLabel =
      effectiveMethod === 'google_meet'
        ? 'Online (Google Meet)'
        : effectiveMethod === 'phone_call'
        ? 'Phone Call'
        : 'Physical Meeting';

    const patchBody: Record<string, unknown> = {
      summary: `${summaryPrefix}${titleLabel} — ${params.clientName} (${params.referenceNumber})`,
      start: {
        dateTime: `${params.appointmentDate}T${normalizedStart}:00+03:00`,
        timeZone: timezone,
      },
      end: {
        dateTime: `${params.appointmentDate}T${normalizedEnd}:00+03:00`,
        timeZone: timezone,
      },
      description: [
        `Appointment Reference: ${params.referenceNumber}`,
        `Client Name: ${params.clientName}`,
        validAttendeeEmail ? `Client Email: ${validAttendeeEmail}` : '',
        params.clientPhone ? `Client Phone: ${params.clientPhone}` : '',
        `Service / Type: ${params.serviceName}`,
        params.appointmentTitle ? `Title: ${params.appointmentTitle}` : '',
        `Date: ${params.appointmentDate}`,
        `Start Time: ${normalizedStart} (${timezone})`,
        `Duration: ${durationMinutes} minutes`,
        `Meeting Method: ${methodLabel}`,
        effectiveMethod === 'physical' && params.meetingLocation
          ? `Location: ${params.meetingLocation}`
          : '',
        params.status === 'cancelled'
          ? `\nSTATUS: CANCELLED${params.cancellationReason ? ` — ${params.cancellationReason}` : ''}`
          : '',
        params.projectDescription ? `\nAppointment Description:\n${params.projectDescription}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    };

    if (params.status) {
      patchBody.status = params.status;
    }

    if (effectiveMethod === 'physical' && params.meetingLocation !== undefined) {
      patchBody.location = params.meetingLocation;
    } else if (effectiveMethod !== 'physical') {
      patchBody.location = '';
    }

    if (validAttendeeEmail) {
      patchBody.attendees = [{ email: validAttendeeEmail, displayName: params.clientName }];
    }

    const requestConference =
      params.status !== 'cancelled' && effectiveMethod === 'google_meet' && params.needsMeetLink;
    if (requestConference) {
      patchBody.conferenceData = {
        createRequest: {
          requestId: `cw-${params.referenceNumber}-${crypto.randomUUID()}`,
          conferenceSolutionKey: { type: 'hangoutsMeet' },
        },
      };
    }

    const query = requestConference
      ? 'conferenceDataVersion=1&sendUpdates=none'
      : 'sendUpdates=none';

    const eventId = params.googleEventId;
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(
        eventId
      )}?${query}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${auth.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(patchBody),
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
      }
    );

    if (!res.ok) {
      const text = await res.text();
      logCalendarError({
        operation: 'UPDATE_CALENDAR_EVENT',
        referenceNumber: params.referenceNumber,
        status: res.status,
        error: `Google Calendar PATCH returned HTTP ${res.status}`,
        response: text,
      });
      return {
        ok: false,
        statusCode: res.status,
        error: `Google Calendar update error (${res.status}): ${text.slice(0, 220)}`,
      };
    }

    let updated = (await res.json()) as CalendarApiEventPayload;
    let { meetLink, conferenceId } = extractMeetDetails(updated);
    let conferenceStatus = updated.conferenceData?.createRequest?.status?.statusCode;

    if (requestConference && !meetLink && conferenceStatus !== 'failure') {
      for (const delayMs of MEET_POLL_DELAYS_MS) {
        await new Promise((r) => setTimeout(r, delayMs));
        const pollRes = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(
            eventId
          )}`,
          {
            headers: { Authorization: `Bearer ${auth.token}` },
            cache: 'no-store',
            signal: AbortSignal.timeout(10_000),
          }
        );
        if (!pollRes.ok) break;
        updated = (await pollRes.json()) as CalendarApiEventPayload;
        const polled = extractMeetDetails(updated);
        meetLink = polled.meetLink;
        conferenceId = polled.conferenceId;
        conferenceStatus = updated.conferenceData?.createRequest?.status?.statusCode;
        if (meetLink || conferenceStatus === 'failure') {
          break;
        }
      }
    }

    return {
      ok: true,
      meetLink,
      conferenceId,
      conferenceStatus: conferenceStatus || (meetLink ? 'success' : undefined),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Calendar event update failed.';
    logCalendarError({
      operation: 'UPDATE_CALENDAR_EVENT_EXCEPTION',
      referenceNumber: params.referenceNumber,
      error: msg,
    });
    return {
      ok: false,
      error: msg,
    };
  }
}

export async function deleteAppointmentCalendarEvent(
  googleEventId?: string,
  accessToken?: string
): Promise<boolean> {
  if (!googleEventId) return false;
  const auth = await resolveCalendarAccessToken(accessToken);
  if (!auth.token) return false;

  const calendarId = encodeURIComponent(getGoogleCalendarId());

  try {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(
        googleEventId
      )}?sendUpdates=none`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${auth.token}` },
        signal: AbortSignal.timeout(10_000),
      }
    );
    return res.ok || res.status === 404 || res.status === 410;
  } catch {
    return false;
  }
}
