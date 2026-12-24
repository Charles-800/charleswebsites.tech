'use client';

/**
 * Server-side Google OAuth 2.0 client helpers.
 *
 * IMPORTANT: Never import firebase-applet-config.json or use a hardcoded
 * client-side OAuth Client ID here. All Google Calendar authorization uses the
 * Hostinger server-side GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET /
 * GOOGLE_REDIRECT_URI via /api/admin/calendar/connect and
 * /api/admin/calendar/callback (Authorization Code + PKCE + CSRF state).
 */

export const GOOGLE_CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.freebusy',
];

export class GoogleAuthFlowError extends Error {
  code: string;
  canTryRedirect: boolean;

  constructor(code: string, message: string, canTryRedirect: boolean) {
    super(message);
    this.name = 'GoogleAuthFlowError';
    this.code = code;
    this.canTryRedirect = canTryRedirect;
  }
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function normalizeGoogleAuthError(err: unknown): GoogleAuthFlowError {
  if (err instanceof GoogleAuthFlowError) return err;

  const rawMessage = err instanceof Error ? err.message : String(err || '');
  if (rawMessage.toLowerCase().includes('origin_mismatch')) {
    return new GoogleAuthFlowError(
      'origin_mismatch',
      'Google rejected the authorization origin (origin_mismatch). Verify your Authorized redirect URI in Google Cloud Console matches GOOGLE_REDIRECT_URI exactly.',
      false
    );
  }

  return new GoogleAuthFlowError(
    'oauth_error',
    rawMessage || 'Google Calendar authorization could not be started. Please try again.',
    false
  );
}

/**
 * No-op compatibility hook. Tokens are stored strictly server-side (encrypted)
 * and never cached in browser storage or Firebase Auth.
 */
export function initGoogleCalendarAuth(): () => void {
  return () => {};
}

/**
 * Starts the secure server-side OAuth 2.0 Authorization Code + PKCE flow
 * using the server's GOOGLE_CLIENT_ID and GOOGLE_REDIRECT_URI.
 */
export async function googleCalendarSignIn(): Promise<{
  user: null;
  accessToken: string;
  redirecting: true;
}> {
  const res = await fetch('/api/admin/calendar/connect?format=json', {
    method: 'GET',
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    authUrl?: string;
    error?: string;
  };

  if (!res.ok || !data.ok || !data.authUrl) {
    throw new GoogleAuthFlowError(
      res.status === 401 ? 'unauthorized' : 'config_missing',
      data.error || 'Could not start Google Calendar authorization. Verify GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI on the server.',
      false
    );
  }

  if (typeof window !== 'undefined') {
    window.location.assign(data.authUrl);
  }

  return { user: null, accessToken: '', redirecting: true };
}

export async function googleCalendarSignInWithRedirect(): Promise<never> {
  await googleCalendarSignIn();
  return new Promise<never>(() => {});
}

export function getGoogleCalendarToken(): string | null {
  return null;
}

export function clearGoogleCalendarToken(): void {
  // Tokens live strictly on the server.
}

/**
 * Disconnects Google Calendar on the server by revoking and deleting stored encrypted tokens.
 */
export async function googleCalendarSignOut(): Promise<{
  ok: boolean;
  message?: string;
  envRefreshStillSet?: boolean;
  error?: string;
}> {
  const res = await fetch('/api/admin/calendar', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    message?: string;
    envRefreshStillSet?: boolean;
    error?: string;
  };

  if (!res.ok || !data.ok) {
    return {
      ok: false,
      error: data.error || 'Failed to disconnect Google Calendar.',
    };
  }

  return {
    ok: true,
    message: data.message,
    envRefreshStillSet: data.envRefreshStillSet,
  };
}
