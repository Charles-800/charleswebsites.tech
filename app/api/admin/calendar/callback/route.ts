import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest, logAdminActivity } from '@/lib/server/adminAuth';
import { getGoogleCalendarId, invalidateServerGoogleTokenCache } from '@/lib/server/googleCalendar';
import {
  consumeGoogleOAuthState,
  GOOGLE_OAUTH_CALLBACK_PATH,
  GOOGLE_OAUTH_NONCE_COOKIE,
  resolveGoogleRedirectUri,
  sanitizeGoogleEnvValue,
  shouldUseSecureOAuthCookie,
} from '@/lib/server/googleOAuthState';
import { saveGoogleTokens } from '@/lib/server/googleTokenStore';
import { checkRateLimit, getClientIp } from '@/lib/server/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildHtmlResponse(params: {
  status: number;
  title: string;
  bodyHtml: string;
  req: NextRequest;
  redirectUri?: string;
  scriptNonce?: string;
}): NextResponse {
  const { status, title, bodyHtml, req, redirectUri, scriptNonce } = params;
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(title)} — Charles Websites</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0A0A0E;
      color: #F4F4F6;
    }
    .card {
      width: 100%;
      max-width: 620px;
      background: #121218;
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 16px;
      padding: 28px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
    }
    .brand {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: #A78BFA;
      margin: 0 0 10px 0;
    }
    h1 {
      font-size: 22px;
      line-height: 1.3;
      margin: 0 0 12px 0;
    }
    p {
      font-size: 14px;
      line-height: 1.6;
      color: #C7C7D1;
      margin: 0 0 14px 0;
    }
    .box {
      background: #0A0A0E;
      border: 1px solid rgba(255, 255, 255, 0.14);
      border-radius: 10px;
      padding: 12px 14px;
      margin: 14px 0;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      color: #E4E4EC;
      word-break: break-all;
    }
    .token-input {
      width: 100%;
      background: #0A0A0E;
      color: #F4F4F6;
      border: 1px solid rgba(113, 55, 216, 0.65);
      border-radius: 10px;
      padding: 12px 14px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      margin: 8px 0 12px 0;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 18px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 10px 16px;
      border-radius: 10px;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: #1B1B24;
      color: #FFFFFF;
      cursor: pointer;
    }
    .btn-primary {
      background: #7137D8;
      border-color: #7137D8;
    }
    .warn {
      background: rgba(229, 9, 47, 0.12);
      border: 1px solid rgba(229, 9, 47, 0.4);
      color: #FCA5A5;
      border-radius: 10px;
      padding: 12px 14px;
      font-size: 13px;
      margin: 14px 0;
    }
    .ok {
      background: rgba(16, 185, 129, 0.12);
      border: 1px solid rgba(16, 185, 129, 0.35);
      color: #A7F3D0;
      border-radius: 10px;
      padding: 12px 14px;
      font-size: 13px;
      margin: 14px 0;
    }
  </style>
</head>
<body>
  <main class="card">
    <p class="brand">Charles Websites · Google Calendar OAuth</p>
    <h1>${escapeHtml(title)}</h1>
    ${bodyHtml}
  </main>
</body>
</html>`;

  const response = new NextResponse(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      Pragma: 'no-cache',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': scriptNonce
        ? `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${scriptNonce}'; frame-ancestors 'none'; base-uri 'none'; form-action 'none';`
        : `default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none';`,
    },
  });

  const isSecure = shouldUseSecureOAuthCookie(req, redirectUri);
  response.cookies.set(GOOGLE_OAUTH_NONCE_COOKIE, '', {
    httpOnly: true,
    secure: isSecure,
    sameSite: isSecure ? 'none' : 'lax',
    path: GOOGLE_OAUTH_CALLBACK_PATH,
    maxAge: 0,
  });

  return response;
}

export async function GET(req: NextRequest) {
  const redirectUri = resolveGoogleRedirectUri();
  const ip = getClientIp(req);
  const rl = checkRateLimit('google-oauth-callback', ip, 30, 10 * 60 * 1000);
  if (!rl.allowed) {
    return buildHtmlResponse({
      status: 429,
      title: 'Too Many Requests',
      req,
      redirectUri,
      bodyHtml: `<p>Too many OAuth callback attempts. Please wait ${rl.retryAfterSeconds} seconds and try again.</p>
        <div class="actions"><a class="btn" href="/admin/dashboard">Back to Admin Dashboard</a></div>`,
    });
  }

  const auth = await getAdminSessionFromRequest(req);
  if (!auth) {
    return buildHtmlResponse({
      status: 401,
      title: 'Administrator Sign-In Required',
      req,
      redirectUri,
      bodyHtml: `<div class="warn">Please sign in to the Charles Websites Admin Portal before completing Google Calendar authorization.</div>
        <div class="actions"><a class="btn btn-primary" href="/admin/login">Sign In to Admin Portal</a></div>`,
    });
  }

  const { searchParams } = new URL(req.url);
  const oauthError = searchParams.get('error');
  const oauthErrorDesc = searchParams.get('error_description');
  if (oauthError) {
    const safeError = escapeHtml(oauthError.slice(0, 120));
    const safeDesc = oauthErrorDesc ? escapeHtml(oauthErrorDesc.slice(0, 240)) : '';
    return buildHtmlResponse({
      status: 400,
      title: 'Google Authorization Cancelled or Denied',
      req,
      redirectUri,
      bodyHtml: `<div class="warn"><strong>${safeError}</strong>${safeDesc ? `<br/>${safeDesc}` : ''}</div>
        <p>No tokens were exchanged or stored.</p>
        <div class="actions">
          <a class="btn btn-primary" href="/api/admin/calendar/connect">Try Again</a>
          <a class="btn" href="/admin/dashboard">Back to Dashboard</a>
        </div>`,
    });
  }

  const code = searchParams.get('code')?.trim() || '';
  const state = searchParams.get('state')?.trim() || '';
  const nonceCookie = req.cookies.get(GOOGLE_OAUTH_NONCE_COOKIE)?.value;

  if (!code || code.length > 2048) {
    return buildHtmlResponse({
      status: 400,
      title: 'Missing Authorization Code',
      req,
      redirectUri,
      bodyHtml: `<div class="warn">Google did not return a valid authorization code.</div>
        <p>Start the authorization flow from the admin connect endpoint instead of opening the callback URL directly.</p>
        <div class="actions">
          <a class="btn btn-primary" href="/api/admin/calendar/connect">Connect Google Calendar</a>
          <a class="btn" href="/admin/dashboard">Back to Dashboard</a>
        </div>`,
    });
  }

  const stateCheck = consumeGoogleOAuthState({
    state,
    nonceCookie,
    adminId: auth.admin.id,
  });

  if (!stateCheck.valid) {
    return buildHtmlResponse({
      status: 400,
      title: 'Security Verification Failed',
      req,
      redirectUri,
      bodyHtml: `<div class="warn">${escapeHtml(stateCheck.reason)}</div>
        <p>To protect against cross-site request forgery, each authorization link can only be used once by the browser session that initiated it.</p>
        <div class="actions">
          <a class="btn btn-primary" href="/api/admin/calendar/connect">Restart Google Authorization</a>
          <a class="btn" href="/admin/dashboard">Back to Dashboard</a>
        </div>`,
    });
  }

  const clientId = sanitizeGoogleEnvValue(process.env.GOOGLE_CLIENT_ID, 'GOOGLE_CLIENT_ID');
  const clientSecret = sanitizeGoogleEnvValue(
    process.env.GOOGLE_CLIENT_SECRET,
    'GOOGLE_CLIENT_SECRET'
  );
  if (!clientId || !clientSecret) {
    return buildHtmlResponse({
      status: 400,
      title: 'Google OAuth Credentials Missing',
      req,
      redirectUri: stateCheck.redirectUri,
      bodyHtml: `<div class="warn">Server environment variables <strong>GOOGLE_CLIENT_ID</strong> and <strong>GOOGLE_CLIENT_SECRET</strong> must be configured before exchanging the authorization code.</div>
        <div class="box">${escapeHtml(stateCheck.redirectUri)}</div>
        <div class="actions"><a class="btn" href="/admin/dashboard">Back to Dashboard</a></div>`,
    });
  }

  try {
    const tokenBody = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: stateCheck.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: stateCheck.codeVerifier,
    });

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody.toString(),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });

    const tokenData = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      scope?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!tokenRes.ok || !tokenData.access_token) {
      const reason = tokenData.error_description || tokenData.error || `HTTP ${tokenRes.status}`;
      return buildHtmlResponse({
        status: 400,
        title: 'Token Exchange Failed',
        req,
        redirectUri: stateCheck.redirectUri,
        bodyHtml: `<div class="warn">Google rejected the authorization code exchange: <strong>${escapeHtml(String(reason).slice(0, 220))}</strong></div>
          <p>Confirm that this exact Redirect URI is registered under your OAuth 2.0 Client in Google Cloud Console:</p>
          <div class="box">${escapeHtml(stateCheck.redirectUri)}</div>
          <div class="actions">
            <a class="btn btn-primary" href="/api/admin/calendar/connect">Try Again</a>
            <a class="btn" href="/admin/dashboard">Back to Dashboard</a>
          </div>`,
      });
    }

    const grantedScope = tokenData.scope ? escapeHtml(tokenData.scope) : 'Google Calendar scopes';
    const hasNewRefreshToken = Boolean(tokenData.refresh_token);

    // Best-effort lookup of the configured Google Calendar metadata (fallback to primary)
    const configuredCalendarId = getGoogleCalendarId();
    let calendarEmail: string | undefined =
      configuredCalendarId.includes('@') ? configuredCalendarId : undefined;
    try {
      const calRes = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(configuredCalendarId)}`,
        {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
          cache: 'no-store',
          signal: AbortSignal.timeout(8_000),
        }
      );
      if (calRes.ok) {
        const calMeta = (await calRes.json().catch(() => ({}))) as { id?: string };
        if (typeof calMeta.id === 'string' && calMeta.id.includes('@')) {
          calendarEmail = calMeta.id.trim();
        }
      }
    } catch {
      // Non-fatal metadata lookup failure
    }

    const storeResult = await saveGoogleTokens({
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      expiresInSeconds: tokenData.expires_in,
      calendarEmail,
    });

    if (!storeResult.stored) {
      if (!hasNewRefreshToken) {
        return buildHtmlResponse({
          status: 200,
          title: 'Authorization Received (No Refresh Token Available)',
          req,
          redirectUri: stateCheck.redirectUri,
          bodyHtml: `<p>Google verified your access (<strong>${grantedScope}</strong>), but did not issue a new <strong>refresh_token</strong> and no prior refresh token is stored on the server.</p>
            <p>Revoke this app's existing access in your Google Account security settings (Third-party apps &amp; services), then click the button below to receive and securely store a fresh refresh token.</p>
            <div class="actions">
              <a class="btn btn-primary" href="/api/admin/calendar/connect">Authorize Again</a>
              <a class="btn" href="/admin/dashboard?tab=diagnostics">Open Diagnostics</a>
            </div>`,
        });
      }

      return buildHtmlResponse({
        status: 500,
        title: 'Failed to Persist OAuth Tokens',
        req,
        redirectUri: stateCheck.redirectUri,
        bodyHtml: `<div class="warn"><strong>Token exchange succeeded, but server-side storage failed:</strong><br/>${escapeHtml(
          storeResult.error || 'Unable to encrypt or persist tokens.'
        )}</div>
          <p>For security, tokens are never logged or returned in the browser response. Fix the server storage issue and authorize again.</p>
          <div class="actions">
            <a class="btn btn-primary" href="/api/admin/calendar/connect">Try Again</a>
            <a class="btn" href="/admin/dashboard?tab=diagnostics">Open Diagnostics</a>
          </div>`,
      });
    }

    invalidateServerGoogleTokenCache();

    await logAdminActivity(
      auth.admin.id,
      'GOOGLE_CALENDAR_OAUTH_COMPLETED',
      `Completed Google Calendar OAuth authorization and stored encrypted tokens (${storeResult.backend}, ${hasNewRefreshToken ? 'new refresh token stored' : 'existing refresh token preserved'}).`,
      ip
    );

    const backendLabel =
      storeResult.backend === 'mysql'
        ? 'Encrypted MySQL (calendar_integrations)'
        : 'Encrypted Server Store (data/google_oauth_tokens.json)';

    return buildHtmlResponse({
      status: 200,
      title: 'Google Calendar Connected',
      req,
      redirectUri: stateCheck.redirectUri,
      bodyHtml: `<div class="ok">Authorization succeeded. Your Google OAuth access and refresh tokens were encrypted with AES-256-GCM and stored securely on the server.</div>
        <div class="box">
          <strong>Storage:</strong> ${escapeHtml(backendLabel)}<br/>
          <strong>Account:</strong> ${escapeHtml(calendarEmail || 'Primary Google Calendar')}<br/>
          <strong>Refresh Token:</strong> ${hasNewRefreshToken ? 'Issued &amp; stored encrypted' : 'Existing stored token preserved'}<br/>
          <strong>Scopes:</strong> ${grantedScope}
        </div>
        <p>For security, tokens are never logged, exposed to client JavaScript, or displayed on screen. You can test the live Calendar &amp; Meet connection from System Diagnostics.</p>
        <div class="actions">
          <a class="btn btn-primary" href="/admin/dashboard?tab=calendar">Back to Calendar</a>
          <a class="btn" href="/admin/dashboard?tab=diagnostics">Open System Diagnostics</a>
        </div>`,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message.slice(0, 180) : 'Unexpected error contacting Google OAuth.';
    return buildHtmlResponse({
      status: 500,
      title: 'OAuth Token Request Error',
      req,
      redirectUri: stateCheck.redirectUri,
      bodyHtml: `<div class="warn">${escapeHtml(message)}</div>
        <div class="actions">
          <a class="btn btn-primary" href="/api/admin/calendar/connect">Try Again</a>
          <a class="btn" href="/admin/dashboard">Back to Dashboard</a>
        </div>`,
    });
  }
}
