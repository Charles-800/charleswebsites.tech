'use client';

import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import firebaseConfig from '@/firebase-applet-config.json';

export const GOOGLE_CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.freebusy',
];

const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface GisErrorResponse {
  type?: 'popup_closed' | 'popup_failed_to_open' | 'unknown';
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            prompt?: string;
            callback: (response: GisTokenResponse) => void;
            error_callback?: (error: GisErrorResponse) => void;
          }) => GisTokenClient;
          revoke?: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of GOOGLE_CALENDAR_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
});

// Access token is cached strictly in memory (never in localStorage or sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedTokenSource: 'gis' | 'firebase' | null = null;
let redirectInitPromise: Promise<void> | null = null;
let gsiLoadPromise: Promise<boolean> | null = null;

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function loadGsiScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.google?.accounts?.oauth2?.initTokenClient) {
    return Promise.resolve(true);
  }
  if (gsiLoadPromise) return gsiLoadPromise;

  gsiLoadPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GSI_SCRIPT_SRC}"]`
    );
    if (existing) {
      if (window.google?.accounts?.oauth2?.initTokenClient) {
        resolve(true);
        return;
      }
      existing.addEventListener('load', () =>
        resolve(Boolean(window.google?.accounts?.oauth2?.initTokenClient))
      );
      existing.addEventListener('error', () => resolve(false));
      return;
    }

    const script = document.createElement('script');
    script.src = GSI_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () =>
      resolve(Boolean(window.google?.accounts?.oauth2?.initTokenClient));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return gsiLoadPromise;
}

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

export function normalizeGoogleAuthError(err: unknown): GoogleAuthFlowError {
  if (err instanceof GoogleAuthFlowError) return err;

  const firebaseCode =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  const embedded = isEmbeddedIframe();
  const canTryRedirect = !embedded;

  if (
    firebaseCode === 'auth/popup-closed-by-user' ||
    rawMessage.includes('auth/popup-closed-by-user') ||
    firebaseCode === 'popup_closed'
  ) {
    return new GoogleAuthFlowError(
      'auth/popup-closed-by-user',
      embedded
        ? 'The Google Sign-In window closed before completing authorization. Keep the window open until permissions are approved, and allow popups for this site.'
        : 'The Google Sign-In window closed before completing authorization. Please try again or use Redirect Sign-In below.',
      canTryRedirect
    );
  }

  if (
    firebaseCode === 'auth/popup-blocked' ||
    rawMessage.includes('auth/popup-blocked') ||
    firebaseCode === 'popup_failed_to_open'
  ) {
    return new GoogleAuthFlowError(
      'auth/popup-blocked',
      embedded
        ? 'Your browser blocked the Google Sign-In popup. Please allow popups for this site and click Sign in with Google again.'
        : 'Your browser blocked the Google Sign-In popup. Allow popups or use Redirect Sign-In below.',
      canTryRedirect
    );
  }

  if (
    firebaseCode === 'auth/cancelled-popup-request' ||
    rawMessage.includes('auth/cancelled-popup-request')
  ) {
    return new GoogleAuthFlowError(
      'auth/cancelled-popup-request',
      'Another Google Sign-In window was already open. Please click Sign in with Google once and finish signing in.',
      canTryRedirect
    );
  }

  if (
    firebaseCode === 'auth/web-storage-unsupported' ||
    rawMessage.includes('auth/web-storage-unsupported')
  ) {
    return new GoogleAuthFlowError(
      'auth/web-storage-unsupported',
      'Browser storage or cookies are blocked for Google Sign-In. Enable cookies or use Redirect Sign-In in a full browser tab.',
      canTryRedirect
    );
  }

  if (
    firebaseCode === 'auth/unauthorized-domain' ||
    rawMessage.includes('auth/unauthorized-domain')
  ) {
    return new GoogleAuthFlowError(
      'auth/unauthorized-domain',
      'This domain is not yet listed in Firebase Auth Authorized Domains for Google Sign-In.',
      false
    );
  }

  return new GoogleAuthFlowError(
    firebaseCode || 'auth/unknown',
    rawMessage || 'Google Sign-In could not be completed. Please try again.',
    canTryRedirect
  );
}

export function initGoogleCalendarAuth(
  onAuthSuccess?: (user: User | null, token: string) => void,
  onAuthFailure?: (user: User | null) => void,
  onAuthError?: (error: GoogleAuthFlowError) => void
) {
  if (typeof window !== 'undefined') {
    void loadGsiScript();
  }

  // Proactively initialize the popup/redirect resolver on mount and complete any redirect sign-in
  if (typeof window !== 'undefined' && !redirectInitPromise) {
    redirectInitPromise = (async () => {
      try {
        await auth.authStateReady();
        const redirectResult = await getRedirectResult(auth, browserPopupRedirectResolver);
        if (redirectResult) {
          const credential = GoogleAuthProvider.credentialFromResult(redirectResult);
          if (credential?.accessToken) {
            cachedAccessToken = credential.accessToken;
            cachedTokenSource = 'firebase';
            onAuthSuccess?.(redirectResult.user, cachedAccessToken);
          }
        }
      } catch (err) {
        onAuthError?.(normalizeGoogleAuthError(err));
      }
    })();
  }

  return onAuthStateChanged(auth, (user) => {
    if (cachedTokenSource === 'gis' && cachedAccessToken) {
      return;
    }

    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        cachedTokenSource = null;
        onAuthFailure?.(user);
      }
    } else {
      cachedAccessToken = null;
      cachedTokenSource = null;
      onAuthFailure?.(null);
    }
  });
}

export async function googleCalendarSignInWithRedirect(): Promise<never> {
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    url.searchParams.set('tab', 'calendar');
    window.history.replaceState(null, '', url.toString());
  }
  await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
  return new Promise<never>(() => {});
}

function requestGisAccessToken(clientId: string): Promise<{
  ok: true;
  accessToken: string;
} | {
  ok: false;
  fallbackToFirebase: boolean;
  error: GoogleAuthFlowError;
}> {
  return new Promise((resolve) => {
    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2?.initTokenClient) {
      resolve({
        ok: false,
        fallbackToFirebase: true,
        error: new GoogleAuthFlowError(
          'gis_unavailable',
          'Google Identity Services client is not loaded.',
          !isEmbeddedIframe()
        ),
      });
      return;
    }

    let settled = false;
    const finish = (
      result:
        | { ok: true; accessToken: string }
        | { ok: false; fallbackToFirebase: boolean; error: GoogleAuthFlowError }
    ) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    try {
      const client = oauth2.initTokenClient({
        client_id: clientId,
        scope: GOOGLE_CALENDAR_SCOPES.join(' '),
        callback: (resp) => {
          if (resp.access_token) {
            finish({ ok: true, accessToken: resp.access_token });
            return;
          }
          const code = resp.error || 'access_denied';
          const fallbackToFirebase =
            code === 'origin_mismatch' ||
            code === 'invalid_client' ||
            code === 'idpiframe_initialization_failed';
          finish({
            ok: false,
            fallbackToFirebase,
            error: new GoogleAuthFlowError(
              code,
              resp.error_description ||
                'Google Calendar authorization was not granted. Please approve Calendar access and try again.',
              !isEmbeddedIframe()
            ),
          });
        },
        error_callback: (err) => {
          const type = err?.type || 'unknown';
          if (type === 'popup_closed') {
            finish({
              ok: false,
              fallbackToFirebase: false,
              error: normalizeGoogleAuthError({ code: 'popup_closed' }),
            });
            return;
          }
          if (type === 'popup_failed_to_open') {
            finish({
              ok: false,
              fallbackToFirebase: false,
              error: normalizeGoogleAuthError({ code: 'popup_failed_to_open' }),
            });
            return;
          }
          finish({
            ok: false,
            fallbackToFirebase: true,
            error: new GoogleAuthFlowError(
              type,
              err?.message || 'Could not start Google Sign-In.',
              !isEmbeddedIframe()
            ),
          });
        },
      });

      client.requestAccessToken({ prompt: 'consent select_account' });
    } catch (err) {
      finish({
        ok: false,
        fallbackToFirebase: true,
        error: normalizeGoogleAuthError(err),
      });
    }
  });
}

async function firebasePopupSignIn(): Promise<{
  user: User | null;
  accessToken: string;
}> {
  const result = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new GoogleAuthFlowError(
      'auth/missing-access-token',
      'Signed in to Google, but no Calendar access permission was granted. Please try again and approve Calendar access.',
      !isEmbeddedIframe()
    );
  }
  cachedAccessToken = credential.accessToken;
  cachedTokenSource = 'firebase';
  return { user: result.user, accessToken: cachedAccessToken };
}

export async function googleCalendarSignIn(): Promise<{
  user: User | null;
  accessToken: string;
}> {
  try {
    isSigningIn = true;

    const clientId = firebaseConfig.oAuthClientId;
    if (
      clientId &&
      typeof window !== 'undefined' &&
      window.google?.accounts?.oauth2?.initTokenClient
    ) {
      const gisRes = await requestGisAccessToken(clientId);
      if (gisRes.ok) {
        cachedAccessToken = gisRes.accessToken;
        cachedTokenSource = 'gis';
        return { user: null, accessToken: cachedAccessToken };
      }
      if (!gisRes.fallbackToFirebase) {
        if (
          gisRes.error.code === 'auth/popup-blocked' &&
          !isEmbeddedIframe()
        ) {
          await googleCalendarSignInWithRedirect();
        }
        throw gisRes.error;
      }
    }

    return await firebasePopupSignIn();
  } catch (err) {
    const normalized = normalizeGoogleAuthError(err);
    if (normalized.code === 'auth/popup-blocked' && !isEmbeddedIframe()) {
      await googleCalendarSignInWithRedirect();
    }
    throw normalized;
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleCalendarToken(): string | null {
  return cachedAccessToken;
}

export function clearGoogleCalendarToken(): void {
  cachedAccessToken = null;
  cachedTokenSource = null;
}

export async function googleCalendarSignOut(): Promise<void> {
  if (
    cachedTokenSource === 'gis' &&
    cachedAccessToken &&
    typeof window !== 'undefined' &&
    window.google?.accounts?.oauth2?.revoke
  ) {
    const tokenToRevoke = cachedAccessToken;
    window.google.accounts.oauth2.revoke(tokenToRevoke, () => {});
  }
  cachedAccessToken = null;
  cachedTokenSource = null;
  await auth.signOut().catch(() => {});
}
