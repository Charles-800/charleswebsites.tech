import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest } from '@/lib/server/adminAuth';
import { GOOGLE_CALENDAR_SCOPES } from '@/lib/server/googleCalendar';
import {
  createGoogleOAuthState,
  GOOGLE_OAUTH_CALLBACK_PATH,
  GOOGLE_OAUTH_NONCE_COOKIE,
  resolveGoogleRedirectUri,
  shouldUseSecureOAuthCookie,
} from '@/lib/server/googleOAuthState';
import { checkRateLimit, getClientIp } from '@/lib/server/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit('google-oauth-connect', `${auth.admin.id}:${ip}`, 20, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: `Too many requests. Please wait ${rl.retryAfterSeconds} seconds.` },
      { status: 429 }
    );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const redirectUri = resolveGoogleRedirectUri();

  if (!clientId || !clientSecret) {
    const missing = [
      !clientId ? 'GOOGLE_CLIENT_ID' : null,
      !clientSecret ? 'GOOGLE_CLIENT_SECRET' : null,
    ].filter(Boolean);
    return NextResponse.json(
      {
        ok: false,
        error: `Google OAuth server credentials are not configured (missing: ${missing.join(', ')}).`,
        redirectUri,
      },
      { status: 400 }
    );
  }

  const { state, nonce, codeChallenge, maxAgeSeconds } = createGoogleOAuthState({
    adminId: auth.admin.id,
    redirectUri,
  });

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', GOOGLE_CALENDAR_SCOPES.join(' '));
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'consent');
  authUrl.searchParams.set('include_granted_scopes', 'true');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');

  const format = new URL(req.url).searchParams.get('format');
  const response =
    format === 'json'
      ? NextResponse.json({
          ok: true,
          authUrl: authUrl.toString(),
          redirectUri,
        })
      : NextResponse.redirect(authUrl.toString(), 302);

  const isSecure = shouldUseSecureOAuthCookie(req, redirectUri);
  response.cookies.set(GOOGLE_OAUTH_NONCE_COOKIE, nonce, {
    httpOnly: true,
    secure: isSecure,
    sameSite: isSecure ? 'none' : 'lax',
    path: GOOGLE_OAUTH_CALLBACK_PATH,
    maxAge: maxAgeSeconds,
  });
  response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  response.headers.set('Pragma', 'no-cache');
  response.headers.set('Referrer-Policy', 'no-referrer');

  return response;
}
