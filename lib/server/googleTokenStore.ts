import crypto from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import type { RowDataPacket } from 'mysql2/promise';
import { ensureMysqlSchema, getMysqlPool, isMysqlConfigured } from './db';
import { sanitizeGoogleEnvValue } from './googleOAuthState';

const PROVIDER = 'google';
const TOKEN_FILE = path.join(process.cwd(), 'data', 'google_oauth_tokens.json');
const ENVELOPE_PREFIX = 'v1';

export type GoogleTokenStorageBackend = 'mysql' | 'file';

export interface StoredGoogleTokens {
  accessToken: string;
  refreshToken: string;
  tokenExpiryIso: string;
  calendarEmail?: string;
  updatedAt: string;
  backend: GoogleTokenStorageBackend;
}

export interface SaveGoogleTokensInput {
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds?: number;
  calendarEmail?: string;
}

export interface SaveGoogleTokensResult {
  stored: boolean;
  backend?: GoogleTokenStorageBackend;
  hasRefreshToken: boolean;
  updatedAt?: string;
  error?: string;
}

export interface GoogleTokenStoreMetadata {
  stored: boolean;
  backend: GoogleTokenStorageBackend | 'none';
  hasRefreshToken: boolean;
  calendarEmail?: string;
  tokenExpiryIso?: string;
  updatedAt?: string;
  error?: string;
}

interface EncryptedEnvelopeFile {
  provider: string;
  accessTokenEnc: string;
  refreshTokenEnc: string;
  tokenExpiryIso: string;
  calendarEmail: string | null;
  updatedAt: string;
}

function getEncryptionSecret(): string {
  return (
    sanitizeGoogleEnvValue(process.env.GOOGLE_TOKEN_ENCRYPTION_KEY, 'GOOGLE_TOKEN_ENCRYPTION_KEY') ||
    sanitizeGoogleEnvValue(process.env.SESSION_SECRET, 'SESSION_SECRET') ||
    sanitizeGoogleEnvValue(process.env.GOOGLE_CLIENT_SECRET, 'GOOGLE_CLIENT_SECRET') ||
    ''
  );
}

function deriveEncryptionKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(`cw-google-oauth-v1:${secret}`, 'utf8').digest();
}

function encryptToken(plain: string, secret: string): string {
  const key = deriveEncryptionKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${ENVELOPE_PREFIX}:${iv.toString('base64')}:${authTag.toString('base64')}:${ciphertext.toString('base64')}`;
}

function decryptToken(encoded: string, secret: string): string | null {
  if (!encoded || !encoded.startsWith(`${ENVELOPE_PREFIX}:`)) return null;
  const parts = encoded.split(':');
  if (parts.length !== 4) return null;
  try {
    const [, ivB64, tagB64, ctB64] = parts;
    const iv = Buffer.from(ivB64, 'base64');
    const authTag = Buffer.from(tagB64, 'base64');
    const ciphertext = Buffer.from(ctB64, 'base64');
    if (iv.length !== 12 || authTag.length !== 16) return null;
    const key = deriveEncryptionKey(secret);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plain.toString('utf8');
  } catch {
    return null;
  }
}

function toNairobiMysqlDatetime(iso: string): string {
  const date = new Date(iso);
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const map = Object.fromEntries(
    fmt.formatToParts(date).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value])
  );
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day} ${hour}:${map.minute}:${map.second}`;
}

function parseMysqlDatetimeToIso(value: unknown): string {
  if (!value) return new Date(0).toISOString();
  if (value instanceof Date) return value.toISOString();
  const s = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) {
    const parsed = new Date(`${s.replace(' ', 'T')}+03:00`);
    return Number.isNaN(parsed.getTime()) ? new Date(0).toISOString() : parsed.toISOString();
  }
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? new Date(0).toISOString() : parsed.toISOString();
}

async function readFileEnvelope(): Promise<EncryptedEnvelopeFile | null> {
  try {
    const raw = await fs.readFile(TOKEN_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<EncryptedEnvelopeFile>;
    if (!parsed || typeof parsed.refreshTokenEnc !== 'string' || typeof parsed.accessTokenEnc !== 'string') {
      return null;
    }
    return {
      provider: typeof parsed.provider === 'string' ? parsed.provider : PROVIDER,
      accessTokenEnc: parsed.accessTokenEnc,
      refreshTokenEnc: parsed.refreshTokenEnc,
      tokenExpiryIso: typeof parsed.tokenExpiryIso === 'string' ? parsed.tokenExpiryIso : new Date(0).toISOString(),
      calendarEmail: typeof parsed.calendarEmail === 'string' ? parsed.calendarEmail : null,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date(0).toISOString(),
    };
  } catch {
    return null;
  }
}

async function writeFileEnvelope(envelope: EncryptedEnvelopeFile): Promise<void> {
  const dir = path.dirname(TOKEN_FILE);
  await fs.mkdir(dir, { recursive: true });
  const tmpFile = `${TOKEN_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(envelope, null, 2), { encoding: 'utf8', mode: 0o600 });
  await fs.rename(tmpFile, TOKEN_FILE);
}

interface CalendarIntegrationRow extends RowDataPacket {
  access_token: string;
  refresh_token: string;
  token_expiry: string | Date;
  calendar_email: string | null;
  updated_at: string | Date;
}

/**
 * Loads and decrypts Google OAuth tokens stored server-side.
 * Checks MySQL `calendar_integrations` when MySQL is configured, otherwise `data/google_oauth_tokens.json`.
 */
export async function loadGoogleTokens(): Promise<StoredGoogleTokens | null> {
  const secret = getEncryptionSecret();
  if (!secret) return null;

  if (isMysqlConfigured()) {
    try {
      await ensureMysqlSchema();
      const pool = getMysqlPool();
      if (!pool) return null;
      const [rows] = await pool.execute<CalendarIntegrationRow[]>(
        `SELECT access_token, refresh_token, token_expiry, calendar_email, updated_at
         FROM calendar_integrations
         WHERE provider = ?
         LIMIT 1`,
        [PROVIDER]
      );
      const row = rows[0];
      if (!row) return null;
      const refreshToken = decryptToken(row.refresh_token, secret);
      const accessToken = decryptToken(row.access_token, secret) || '';
      if (!refreshToken) return null;
      return {
        accessToken,
        refreshToken,
        tokenExpiryIso: parseMysqlDatetimeToIso(row.token_expiry),
        calendarEmail: row.calendar_email || undefined,
        updatedAt: parseMysqlDatetimeToIso(row.updated_at),
        backend: 'mysql',
      };
    } catch {
      return null;
    }
  }

  const envelope = await readFileEnvelope();
  if (!envelope) return null;
  const refreshToken = decryptToken(envelope.refreshTokenEnc, secret);
  const accessToken = decryptToken(envelope.accessTokenEnc, secret) || '';
  if (!refreshToken) return null;

  return {
    accessToken,
    refreshToken,
    tokenExpiryIso: envelope.tokenExpiryIso,
    calendarEmail: envelope.calendarEmail || undefined,
    updatedAt: envelope.updatedAt,
    backend: 'file',
  };
}

/**
 * Encrypts and persists Google OAuth tokens server-side (AES-256-GCM).
 * Preserves an existing stored refresh token if Google omits `refresh_token` on re-consent.
 */
export async function saveGoogleTokens(input: SaveGoogleTokensInput): Promise<SaveGoogleTokensResult> {
  const secret = getEncryptionSecret();
  if (!secret) {
    return {
      stored: false,
      hasRefreshToken: false,
      error:
        'Missing server encryption secret. Set GOOGLE_TOKEN_ENCRYPTION_KEY (or GOOGLE_CLIENT_SECRET) before storing OAuth tokens.',
    };
  }

  const existing = await loadGoogleTokens();
  const refreshToken = input.refreshToken?.trim() || existing?.refreshToken || '';
  if (!refreshToken) {
    return {
      stored: false,
      hasRefreshToken: false,
      error: 'No refresh token was returned by Google and no prior refresh token is stored.',
    };
  }

  const accessToken = input.accessToken?.trim() || '';
  const expiresInSec = Math.max(60, Number(input.expiresInSeconds || 3600));
  const tokenExpiryIso = new Date(Date.now() + expiresInSec * 1000).toISOString();
  const calendarEmail = input.calendarEmail?.trim() || existing?.calendarEmail || undefined;
  const updatedAt = new Date().toISOString();

  const accessTokenEnc = encryptToken(accessToken, secret);
  const refreshTokenEnc = encryptToken(refreshToken, secret);

  if (isMysqlConfigured()) {
    try {
      await ensureMysqlSchema();
      const pool = getMysqlPool();
      if (!pool) {
        return {
          stored: false,
          hasRefreshToken: false,
          error: 'MySQL connection pool is unavailable.',
        };
      }
      await pool.execute(
        `INSERT INTO calendar_integrations (provider, access_token, refresh_token, token_expiry, calendar_email)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           access_token = VALUES(access_token),
           refresh_token = VALUES(refresh_token),
           token_expiry = VALUES(token_expiry),
           calendar_email = COALESCE(VALUES(calendar_email), calendar_email)`,
        [
          PROVIDER,
          accessTokenEnc,
          refreshTokenEnc,
          toNairobiMysqlDatetime(tokenExpiryIso),
          calendarEmail || null,
        ]
      );
      return {
        stored: true,
        backend: 'mysql',
        hasRefreshToken: true,
        updatedAt,
      };
    } catch (err) {
      return {
        stored: false,
        hasRefreshToken: false,
        error:
          err instanceof Error
            ? `Database token storage failed: ${err.message.slice(0, 180)}`
            : 'Database token storage failed.',
      };
    }
  }

  try {
    await writeFileEnvelope({
      provider: PROVIDER,
      accessTokenEnc,
      refreshTokenEnc,
      tokenExpiryIso,
      calendarEmail: calendarEmail || null,
      updatedAt,
    });
    return {
      stored: true,
      backend: 'file',
      hasRefreshToken: true,
      updatedAt,
    };
  } catch (err) {
    return {
      stored: false,
      hasRefreshToken: false,
      error:
        err instanceof Error
          ? `Server token file write failed: ${err.message.slice(0, 180)}`
          : 'Server token file write failed.',
    };
  }
}

/**
 * Returns non-secret metadata about the server-side stored Google OAuth tokens.
 */
export async function getGoogleTokenStoreMetadata(): Promise<GoogleTokenStoreMetadata> {
  if (isMysqlConfigured()) {
    try {
      await ensureMysqlSchema();
      const pool = getMysqlPool();
      if (!pool) {
        return { stored: false, backend: 'none', hasRefreshToken: false, error: 'MySQL unavailable.' };
      }
      const [rows] = await pool.execute<CalendarIntegrationRow[]>(
        `SELECT refresh_token, token_expiry, calendar_email, updated_at
         FROM calendar_integrations
         WHERE provider = ?
         LIMIT 1`,
        [PROVIDER]
      );
      const row = rows[0];
      if (!row) {
        return { stored: false, backend: 'mysql', hasRefreshToken: false };
      }
      const secret = getEncryptionSecret();
      const canDecrypt = Boolean(secret && decryptToken(row.refresh_token, secret));
      return {
        stored: true,
        backend: 'mysql',
        hasRefreshToken: canDecrypt,
        calendarEmail: row.calendar_email || undefined,
        tokenExpiryIso: parseMysqlDatetimeToIso(row.token_expiry),
        updatedAt: parseMysqlDatetimeToIso(row.updated_at),
        error: canDecrypt ? undefined : 'Stored token cannot be decrypted with the current server key.',
      };
    } catch (err) {
      return {
        stored: false,
        backend: 'mysql',
        hasRefreshToken: false,
        error: err instanceof Error ? err.message.slice(0, 160) : 'Failed to inspect token store.',
      };
    }
  }

  const envelope = await readFileEnvelope();
  if (!envelope) {
    return { stored: false, backend: 'file', hasRefreshToken: false };
  }
  const secret = getEncryptionSecret();
  const canDecrypt = Boolean(secret && decryptToken(envelope.refreshTokenEnc, secret));
  return {
    stored: true,
    backend: 'file',
    hasRefreshToken: canDecrypt,
    calendarEmail: envelope.calendarEmail || undefined,
    tokenExpiryIso: envelope.tokenExpiryIso,
    updatedAt: envelope.updatedAt,
    error: canDecrypt ? undefined : 'Stored token cannot be decrypted with the current server key.',
  };
}

/**
 * Deletes server-stored encrypted Google OAuth tokens (MySQL row or fallback JSON file).
 */
export async function deleteGoogleTokens(): Promise<{ deleted: boolean; backend: GoogleTokenStorageBackend | 'none'; error?: string }> {
  if (isMysqlConfigured()) {
    try {
      await ensureMysqlSchema();
      const pool = getMysqlPool();
      if (!pool) {
        return { deleted: false, backend: 'none', error: 'MySQL connection pool is unavailable.' };
      }
      await pool.execute('DELETE FROM calendar_integrations WHERE provider = ?', [PROVIDER]);
      return { deleted: true, backend: 'mysql' };
    } catch (err) {
      return {
        deleted: false,
        backend: 'mysql',
        error: err instanceof Error ? err.message.slice(0, 180) : 'Failed to delete stored Google tokens.',
      };
    }
  }

  try {
    await fs.unlink(TOKEN_FILE);
    return { deleted: true, backend: 'file' };
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return { deleted: true, backend: 'file' };
    }
    return {
      deleted: false,
      backend: 'file',
      error: err instanceof Error ? err.message.slice(0, 180) : 'Failed to delete token store file.',
    };
  }
}
