import crypto from 'crypto';
import type { NextRequest } from 'next/server';

export const GOOGLE_OAUTH_CALLBACK_PATH = '/api/admin/calendar/callback';
export const GOOGLE_OAUTH_NONCE_COOKIE = 'cw_google_oauth_nonce';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 200;

interface PendingGoogleOAuthState {
  nonceHash: Buffer;
  codeVerifier: string;
  adminId: string;
  redirectUri: string;
  expiresAt: number;
}

const globalForOAuth = globalThis as typeof globalThis & {
  __cwGoogleOAuthStates?: Map<string, PendingGoogleOAuthState>;
};

function getStateStore(): Map<string, PendingGoogleOAuthState> {
  if (!globalForOAuth.__cwGoogleOAuthStates) {
    globalForOAuth.__cwGoogleOAuthStates = new Map<string, PendingGoogleOAuthState>();
  }
  return globalForOAuth.__cwGoogleOAuthStates;
}

function pruneExpiredStates(now: number): void {
  const store = getStateStore();
  for (const [key, entry] of store.entries()) {
    if (entry.expiresAt <= now) {
      store.delete(key);
    }
  }
  // Enforce bounded map size by evicting oldest insertion entries if still full
  while (store.size >= MAX_PENDING_STATES) {
    const oldestKey = store.keys().next().value;
    if (!oldestKey) break;
    store.delete(oldestKey);
  }
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

/**
 * Cleans server-side environment values pasted into hosting panels (Hostinger hPanel)
 * by trimming whitespace, stripping accidental surrounding quotes, and removing
 * invisible Unicode characters or accidental leading "VAR_NAME=" prefixes.
 */
export function sanitizeGoogleEnvValue(raw?: string, expectedKey?: string): string {
  if (!raw) return '';
  let value = raw.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  if (expectedKey && value.toUpperCase().startsWith(`${expectedKey.toUpperCase()}=`)) {
    value = value.slice(expectedKey.length + 1).trim();
  }
  while (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1).trim();
  }
  // Remove any leftover accidental trailing/leading quotes or line breaks
  value = value.replace(/^["'\s]+|["'\s]+$/g, '').replace(/[\r\n\t]+/g, '');
  return value;
}

/**
 * Resolves the exact Google OAuth 2.0 callback URL from server-side environment variables.
 * Never derives the redirect URI from untrusted request headers (Host / X-Forwarded-Host).
 */
export function resolveGoogleRedirectUri(): string {
  const explicit = sanitizeGoogleEnvValue(
    process.env.GOOGLE_REDIRECT_URI,
    'GOOGLE_REDIRECT_URI'
  );
  if (explicit) {
    try {
      const parsed = new URL(explicit);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
      }
    } catch {
      // Ignore malformed env value and fall through to APP_URL / localhost default
    }
  }

  const appUrl = sanitizeGoogleEnvValue(process.env.APP_URL, 'APP_URL');
  if (appUrl && appUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(appUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return `${parsed.origin}${GOOGLE_OAUTH_CALLBACK_PATH}`;
      }
    } catch {
      // Ignore malformed APP_URL
    }
  }

  const siteUrl = sanitizeGoogleEnvValue(
    process.env.NEXT_PUBLIC_SITE_URL,
    'NEXT_PUBLIC_SITE_URL'
  );
  if (siteUrl) {
    try {
      const parsed = new URL(siteUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return `${parsed.origin}${GOOGLE_OAUTH_CALLBACK_PATH}`;
      }
    } catch {
      // Ignore malformed NEXT_PUBLIC_SITE_URL
    }
  }

  return `http://localhost:3000${GOOGLE_OAUTH_CALLBACK_PATH}`;
}

export function shouldUseSecureOAuthCookie(req?: NextRequest, redirectUri?: string): boolean {
  if (redirectUri?.startsWith('https://')) return true;
  const proto = req?.headers.get('x-forwarded-proto');
  if (proto === 'https') return true;
  if (
    process.env.APP_URL?.startsWith('https://') ||
    process.env.NEXT_PUBLIC_SITE_URL?.startsWith('https://') ||
    process.env.K_SERVICE ||
    process.env.DISABLE_HMR === 'true'
  ) {
    return true;
  }
  return process.env.NODE_ENV === 'production' && !redirectUri?.startsWith('http://localhost');
}

export function createGoogleOAuthState(params: {
  adminId: string;
  redirectUri: string;
}): {
  state: string;
  nonce: string;
  codeChallenge: string;
  maxAgeSeconds: number;
} {
  const now = Date.now();
  pruneExpiredStates(now);

  const state = crypto.randomBytes(32).toString('base64url');
  const nonce = crypto.randomBytes(32).toString('base64url');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier, 'ascii')
    .digest('base64url');

  getStateStore().set(state, {
    nonceHash: sha256Buffer(nonce),
    codeVerifier,
    adminId: params.adminId,
    redirectUri: params.redirectUri,
    expiresAt: now + STATE_TTL_MS,
  });

  return {
    state,
    nonce,
    codeChallenge,
    maxAgeSeconds: Math.floor(STATE_TTL_MS / 1000),
  };
}

export function consumeGoogleOAuthState(params: {
  state: string;
  nonceCookie?: string;
  adminId: string;
}): { valid: true; codeVerifier: string; redirectUri: string } | { valid: false; reason: string } {
  const { state, nonceCookie, adminId } = params;
  if (!state || state.length < 16 || state.length > 256) {
    return { valid: false, reason: 'Missing or invalid OAuth state parameter.' };
  }

  const store = getStateStore();
  const entry = store.get(state);
  // Delete immediately so every state token is strictly single-use
  store.delete(state);

  if (!entry) {
    return { valid: false, reason: 'OAuth state is invalid, expired, or has already been used.' };
  }
  if (entry.expiresAt <= Date.now()) {
    return { valid: false, reason: 'OAuth authorization session expired. Please try again.' };
  }
  if (entry.adminId !== adminId) {
    return { valid: false, reason: 'OAuth state does not match the signed-in administrator.' };
  }
  if (!nonceCookie || nonceCookie.length < 16 || nonceCookie.length > 256) {
    return { valid: false, reason: 'Missing browser verification cookie. Please restart the authorization flow.' };
  }

  const actualHash = sha256Buffer(nonceCookie);
  if (
    actualHash.length !== entry.nonceHash.length ||
    !crypto.timingSafeEqual(actualHash, entry.nonceHash)
  ) {
    return { valid: false, reason: 'Browser verification check failed. Please restart the authorization flow.' };
  }

  return {
    valid: true,
    codeVerifier: entry.codeVerifier,
    redirectUri: entry.redirectUri,
  };
}
