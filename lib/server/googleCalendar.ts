import crypto from 'crypto';
import type { NextRequest } from 'next/server';
import firebaseConfig from '@/firebase-applet-config.json';

export const GOOGLE_CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.freebusy',
];

interface CalendarApiEventPayload {
  id?: string;
  hangoutLink?: string;
  conferenceData?: {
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

export function isRealGoogleMeetLink(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed === 'https://meet.google.com/new') return false;
  return /^https?:\/\//i.test(trimmed);
}

function extractMeetLink(event?: CalendarApiEventPayload | null): string | undefined {
  if (!event) return undefined;
  const videoEntry = event.conferenceData?.entryPoints?.find(
    (ep) => ep.entryPointType === 'video' && ep.uri
  );
  const candidate = videoEntry?.uri || event.hangoutLink;
  return isRealGoogleMeetLink(candidate) ? candidate : undefined;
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

export function isGoogleCalendarOAuthConfigured(): boolean {
  return Boolean(firebaseConfig?.apiKey && firebaseConfig?.oAuthClientId);
}

export function extractBearerToken(req: NextRequest): string | undefined {
  const raw = req.headers.get('authorization') || req.headers.get('Authorization');
  if (!raw) return undefined;
  const match = raw.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  return token && token.length > 10 ? token : undefined;
}

export async function getGoogleCalendarStatus(): Promise<{
  oauthConfigured: boolean;
  connected: boolean;
  calendarEmail?: string;
  updatedAt?: string;
}> {
  return {
    oauthConfigured: isGoogleCalendarOAuthConfigured(),
    connected: false,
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
  accessToken: string,
  options?: { timeMin?: string; timeMax?: string; maxResults?: number }
): Promise<{
  ok: boolean;
  status: number;
  calendarEmail?: string;
  events: GoogleCalendarEventItem[];
  error?: string;
}> {
  const timeMin = options?.timeMin || new Date().toISOString();
  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('orderBy', 'startTime');
  url.searchParams.set('timeMin', timeMin);
  if (options?.timeMax) url.searchParams.set('timeMax', options.timeMax);
  url.searchParams.set('maxResults', String(options?.maxResults || 25));

  try {
    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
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
  if (!accessToken) return [];

  try {
    const timeMin = `${date}T00:00:00+03:00`;
    const timeMax = `${date}T23:59:59+03:00`;
    const res = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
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

export async function createAppointmentCalendarEvent(
  params: {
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
  },
  accessToken?: string
): Promise<{ googleEventId?: string; meetLink?: string; error?: string }> {
  if (!accessToken) return {};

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
          requestId: crypto.randomUUID(),
          conferenceSolutionKey: { type: 'hangoutsMeet' },
        },
      };
    }

    const res = await fetch(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(eventBody),
      }
    );

    if (!res.ok) {
      const text = await res.text();
      return { error: text.slice(0, 200) };
    }

    let created = (await res.json()) as CalendarApiEventPayload;
    let meetLink = extractMeetLink(created);

    // Google Calendar can return conferenceData.createRequest.status.statusCode === 'pending' briefly
    if (
      params.meetingType === 'online' &&
      !meetLink &&
      created.id &&
      created.conferenceData?.createRequest?.status?.statusCode === 'pending'
    ) {
      const eventId = created.id;
      for (let attempt = 0; attempt < 2; attempt++) {
        await new Promise((r) => setTimeout(r, 700));
        const pollRes = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
            eventId
          )}`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            cache: 'no-store',
          }
        );
        if (!pollRes.ok) break;
        created = (await pollRes.json()) as CalendarApiEventPayload;
        meetLink = extractMeetLink(created);
        if (meetLink || created.conferenceData?.createRequest?.status?.statusCode !== 'pending') {
          break;
        }
      }
    }

    return {
      googleEventId: created.id,
      meetLink,
    };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Calendar event creation failed.' };
  }
}

export async function updateAppointmentCalendarEvent(
  params: {
    googleEventId?: string;
    appointmentDate: string;
    startTime: string;
    endTime: string;
    serviceName: string;
    clientName: string;
    referenceNumber: string;
    meetingType?: 'online' | 'physical';
    needsMeetLink?: boolean;
  },
  accessToken?: string
): Promise<{ ok: boolean; meetLink?: string }> {
  if (!params.googleEventId || !accessToken) return { ok: false };

  try {
    const patchBody: Record<string, unknown> = {
      summary: `${params.serviceName} — ${params.clientName} (${params.referenceNumber})`,
      start: {
        dateTime: `${params.appointmentDate}T${params.startTime}:00+03:00`,
        timeZone: 'Africa/Nairobi',
      },
      end: {
        dateTime: `${params.appointmentDate}T${params.endTime}:00+03:00`,
        timeZone: 'Africa/Nairobi',
      },
    };

    const requestConference = params.meetingType === 'online' && params.needsMeetLink;
    if (requestConference) {
      patchBody.conferenceData = {
        createRequest: {
          requestId: crypto.randomUUID(),
          conferenceSolutionKey: { type: 'hangoutsMeet' },
        },
      };
    }

    const query = requestConference
      ? 'conferenceDataVersion=1&sendUpdates=all'
      : 'sendUpdates=all';

    const eventId = params.googleEventId;
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
        eventId
      )}?${query}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(patchBody),
      }
    );

    if (!res.ok) return { ok: false };
    let updated = (await res.json()) as CalendarApiEventPayload;
    let meetLink = extractMeetLink(updated);

    if (
      requestConference &&
      !meetLink &&
      updated.conferenceData?.createRequest?.status?.statusCode === 'pending'
    ) {
      for (let attempt = 0; attempt < 2; attempt++) {
        await new Promise((r) => setTimeout(r, 700));
        const pollRes = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
            eventId
          )}`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            cache: 'no-store',
          }
        );
        if (!pollRes.ok) break;
        updated = (await pollRes.json()) as CalendarApiEventPayload;
        meetLink = extractMeetLink(updated);
        if (meetLink || updated.conferenceData?.createRequest?.status?.statusCode !== 'pending') {
          break;
        }
      }
    }

    return {
      ok: true,
      meetLink,
    };
  } catch {
    return { ok: false };
  }
}

export async function deleteAppointmentCalendarEvent(
  googleEventId?: string,
  accessToken?: string
): Promise<boolean> {
  if (!googleEventId || !accessToken) return false;

  try {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
        googleEventId
      )}?sendUpdates=all`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}
