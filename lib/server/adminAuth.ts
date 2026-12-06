import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { promises as fs } from 'fs';
import path from 'path';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { ensureMysqlSchema, getMysqlPool } from './db';
import {
  escapeEmailHtml,
  getAdminNotificationEmail,
  renderDetailsTable,
  renderEmailLayout,
  sendEmail,
} from './emailService';

export const ADMIN_SESSION_COOKIE = 'cw_admin_session';

const DATA_DIR = path.join(process.cwd(), 'data');
const ADMINS_FILE = path.join(DATA_DIR, 'admin_users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'admin_sessions.json');
const RESETS_FILE = path.join(DATA_DIR, 'admin_password_resets.json');
const LOGS_FILE = path.join(DATA_DIR, 'admin_activity_logs.json');

export interface AdminUserRecord {
  id: string;
  fullName: string;
  username: string;
  email: string;
  passwordHash: string;
  role: 'super_admin' | 'admin';
  isActive: boolean;
  lastLogin: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PublicAdminUser = Omit<AdminUserRecord, 'passwordHash'>;

export interface AdminSessionRecord {
  id: string;
  adminId: string;
  sessionTokenHash: string;
  userAgent: string | null;
  ipAddress: string | null;
  rememberMe: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface AdminPasswordResetRecord {
  id: string;
  adminId: string;
  tokenHash: string;
  codeHash: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

export interface AdminActivityLogRecord {
  id: string;
  adminId: string;
  action: string;
  description: string;
  ipAddress: string | null;
  createdAt: string;
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function toPublicAdmin(user: AdminUserRecord): PublicAdminUser {
  const { passwordHash: _omit, ...rest } = user;
  return rest;
}

function toMysqlDatetime(iso: string): string {
  return new Date(iso).toISOString().slice(0, 19).replace('T', ' ');
}

export function validatePasswordStrength(password: string): { valid: boolean; error?: string } {
  if (typeof password !== 'string' || password.length < 10) {
    return { valid: false, error: 'Password must be at least 10 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password must not exceed 128 characters.' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, error: 'Password must include at least one lowercase letter.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, error: 'Password must include at least one uppercase letter.' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, error: 'Password must include at least one number.' };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { valid: false, error: 'Password must include at least one special character (e.g. !@#$%).' };
  }
  return { valid: true };
}

async function readJsonArray<T>(filePath: string): Promise<T[]> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

async function writeJsonArray<T>(filePath: string, data: T[]): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

function mapMysqlAdmin(row: Record<string, unknown>): AdminUserRecord {
  return {
    id: String(row.id),
    fullName: String(row.full_name),
    username: String(row.username),
    email: String(row.email),
    passwordHash: String(row.password_hash),
    role: row.role === 'admin' ? 'admin' : 'super_admin',
    isActive: Boolean(row.is_active),
    lastLogin: row.last_login ? new Date(String(row.last_login)).toISOString() : null,
    createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : new Date().toISOString(),
  };
}

export async function countAdmins(): Promise<number> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute('SELECT COUNT(*) AS cnt FROM admin_users');
    const row = Array.isArray(rows) ? (rows[0] as { cnt?: number }) : undefined;
    return Number(row?.cnt || 0);
  }
  const admins = await readJsonArray<AdminUserRecord>(ADMINS_FILE);
  return admins.length;
}

export async function listAdmins(): Promise<PublicAdminUser[]> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute('SELECT * FROM admin_users ORDER BY created_at ASC');
    return Array.isArray(rows)
      ? rows.map((r) => toPublicAdmin(mapMysqlAdmin(r as Record<string, unknown>)))
      : [];
  }
  const admins = await readJsonArray<AdminUserRecord>(ADMINS_FILE);
  return admins.map(toPublicAdmin);
}

async function findAdminByEmailOrUsername(identifier: string): Promise<AdminUserRecord | null> {
  const clean = identifier.trim().toLowerCase();
  if (!clean) return null;

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute(
      'SELECT * FROM admin_users WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1',
      [clean, clean]
    );
    const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
    return row ? mapMysqlAdmin(row) : null;
  }

  const admins = await readJsonArray<AdminUserRecord>(ADMINS_FILE);
  return (
    admins.find(
      (a) => a.email.toLowerCase() === clean || a.username.toLowerCase() === clean
    ) || null
  );
}

export async function findAdminById(id: string): Promise<AdminUserRecord | null> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute('SELECT * FROM admin_users WHERE id = ? LIMIT 1', [id]);
    const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
    return row ? mapMysqlAdmin(row) : null;
  }

  const admins = await readJsonArray<AdminUserRecord>(ADMINS_FILE);
  return admins.find((a) => a.id === id) || null;
}

async function insertAdminRecord(input: {
  fullName: string;
  username: string;
  email: string;
  password: string;
  role: 'super_admin' | 'admin';
}): Promise<PublicAdminUser> {
  const fullName = input.fullName.trim();
  const username = input.username.trim().toLowerCase();
  const email = input.email.trim().toLowerCase();

  if (fullName.length < 2 || fullName.length > 120) {
    throw new Error('Full name must be between 2 and 120 characters.');
  }
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    throw new Error('Username must be 3–40 characters using letters, numbers, dots, underscores, or hyphens.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Please enter a valid email address.');
  }
  const strength = validatePasswordStrength(input.password);
  if (!strength.valid) {
    throw new Error(strength.error || 'Password does not meet complexity requirements.');
  }

  const existingByEmail = await findAdminByEmailOrUsername(email);
  if (existingByEmail) {
    throw new Error('An administrator account with this email already exists.');
  }
  const existingByUsername = await findAdminByEmailOrUsername(username);
  if (existingByUsername) {
    throw new Error('This username is already taken.');
  }

  const passwordHash = await bcrypt.hash(input.password, 12);
  const now = new Date().toISOString();
  const record: AdminUserRecord = {
    id: `adm_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    fullName,
    username,
    email,
    passwordHash,
    role: input.role,
    isActive: true,
    lastLogin: null,
    createdAt: now,
    updatedAt: now,
  };

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      `INSERT INTO admin_users (id, full_name, username, email, password_hash, role, is_active)
       VALUES (?, ?, ?, ?, ?, ?, TRUE)`,
      [record.id, record.fullName, record.username, record.email, record.passwordHash, record.role]
    );
  } else {
    const admins = await readJsonArray<AdminUserRecord>(ADMINS_FILE);
    admins.push(record);
    await writeJsonArray(ADMINS_FILE, admins);
  }

  return toPublicAdmin(record);
}

export async function registerFirstAdmin(input: {
  fullName: string;
  username: string;
  email: string;
  password: string;
}): Promise<PublicAdminUser> {
  const total = await countAdmins();
  if (total > 0) {
    throw new Error('Public administrator registration is disabled because an administrator account already exists.');
  }
  const created = await insertAdminRecord({ ...input, role: 'super_admin' });
  await logAdminActivity(created.id, 'ADMIN_REGISTERED', `Initial super administrator account created (${created.username}).`);
  return created;
}

export async function createAdditionalAdmin(
  creatorAdminId: string,
  input: { fullName: string; username: string; email: string; password: string },
  ipAddress?: string
): Promise<PublicAdminUser> {
  const created = await insertAdminRecord({ ...input, role: 'admin' });
  await logAdminActivity(
    creatorAdminId,
    'ADMIN_CREATED_USER',
    `Created additional administrator account for ${created.fullName} (${created.username}).`,
    ipAddress
  );
  return created;
}

export async function verifyAdminLogin(
  identifier: string,
  password: string
): Promise<AdminUserRecord | null> {
  const user = await findAdminByEmailOrUsername(identifier);
  if (!user || !user.isActive) return null;
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return null;
  return user;
}

export async function createAdminSession(params: {
  adminId: string;
  rememberMe: boolean;
  userAgent?: string | null;
  ipAddress?: string | null;
}): Promise<{ rawToken: string; expiresAt: string; session: AdminSessionRecord }> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256(rawToken);
  const ttlMs = params.rememberMe ? 30 * 24 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs).toISOString();

  const session: AdminSessionRecord = {
    id: `sess_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    adminId: params.adminId,
    sessionTokenHash: tokenHash,
    userAgent: params.userAgent ? params.userAgent.slice(0, 240) : null,
    ipAddress: params.ipAddress ? params.ipAddress.slice(0, 60) : null,
    rememberMe: params.rememberMe,
    expiresAt,
    createdAt: now.toISOString(),
  };

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute('DELETE FROM admin_sessions WHERE expires_at <= NOW()');
    await pool.execute(
      `INSERT INTO admin_sessions (id, admin_id, session_token_hash, user_agent, ip_address, remember_me, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        session.id,
        session.adminId,
        session.sessionTokenHash,
        session.userAgent,
        session.ipAddress,
        session.rememberMe,
        toMysqlDatetime(session.expiresAt),
      ]
    );
    await pool.execute('UPDATE admin_users SET last_login = NOW() WHERE id = ?', [params.adminId]);
  } else {
    const sessions = await readJsonArray<AdminSessionRecord>(SESSIONS_FILE);
    const active = sessions.filter((s) => new Date(s.expiresAt).getTime() > Date.now());
    active.unshift(session);
    await writeJsonArray(SESSIONS_FILE, active);

    const admins = await readJsonArray<AdminUserRecord>(ADMINS_FILE);
    const idx = admins.findIndex((a) => a.id === params.adminId);
    if (idx >= 0) {
      admins[idx].lastLogin = now.toISOString();
      admins[idx].updatedAt = now.toISOString();
      await writeJsonArray(ADMINS_FILE, admins);
    }
  }

  return { rawToken, expiresAt, session };
}

function shouldUseSecureIframeCookies(req?: NextRequest): boolean {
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
  return process.env.NODE_ENV === 'production' && !req?.headers.get('host')?.includes('localhost');
}

export function setSessionCookieOnResponse(
  response: NextResponse,
  rawToken: string,
  expiresAt: string,
  req?: NextRequest
): void {
  const isHttps = shouldUseSecureIframeCookies(req);
  response.cookies.set(ADMIN_SESSION_COOKIE, rawToken, {
    httpOnly: true,
    path: '/',
    expires: new Date(expiresAt),
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
  });
}

export function clearSessionCookieOnResponse(response: NextResponse, req?: NextRequest): void {
  const isHttps = shouldUseSecureIframeCookies(req);
  response.cookies.set(ADMIN_SESSION_COOKIE, '', {
    httpOnly: true,
    path: '/',
    maxAge: 0,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
  });
}

export async function resolveSessionFromToken(
  rawToken: string | undefined
): Promise<{ admin: PublicAdminUser; session: AdminSessionRecord } | null> {
  if (!rawToken || rawToken.length < 16) return null;
  const tokenHash = sha256(rawToken);

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute(
      `SELECT s.id AS s_id, s.admin_id, s.session_token_hash, s.user_agent, s.ip_address, s.remember_me, s.expires_at, s.created_at AS s_created_at,
              u.*
       FROM admin_sessions s
       JOIN admin_users u ON u.id = s.admin_id
       WHERE s.session_token_hash = ? AND s.expires_at > NOW() AND u.is_active = TRUE
       LIMIT 1`,
      [tokenHash]
    );
    const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
    if (!row) return null;

    const admin = toPublicAdmin(mapMysqlAdmin(row));
    const session: AdminSessionRecord = {
      id: String(row.s_id),
      adminId: String(row.admin_id),
      sessionTokenHash: String(row.session_token_hash),
      userAgent: row.user_agent ? String(row.user_agent) : null,
      ipAddress: row.ip_address ? String(row.ip_address) : null,
      rememberMe: Boolean(row.remember_me),
      expiresAt: new Date(String(row.expires_at)).toISOString(),
      createdAt: new Date(String(row.s_created_at)).toISOString(),
    };
    return { admin, session };
  }

  const sessions = await readJsonArray<AdminSessionRecord>(SESSIONS_FILE);
  const found = sessions.find(
    (s) => s.sessionTokenHash === tokenHash && new Date(s.expiresAt).getTime() > Date.now()
  );
  if (!found) return null;

  const user = await findAdminById(found.adminId);
  if (!user || !user.isActive) return null;
  return { admin: toPublicAdmin(user), session: found };
}

export async function getAdminSessionFromRequest(
  req?: NextRequest
): Promise<{ admin: PublicAdminUser; session: AdminSessionRecord } | null> {
  if (req) {
    const token = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    return resolveSessionFromToken(token);
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  return resolveSessionFromToken(token);
}

export async function revokeSessionByToken(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;
  const tokenHash = sha256(rawToken);

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute('DELETE FROM admin_sessions WHERE session_token_hash = ?', [tokenHash]);
    return;
  }

  const sessions = await readJsonArray<AdminSessionRecord>(SESSIONS_FILE);
  const filtered = sessions.filter((s) => s.sessionTokenHash !== tokenHash);
  await writeJsonArray(SESSIONS_FILE, filtered);
}

export async function revokeAllAdminSessions(adminId: string, exceptSessionId?: string): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    if (exceptSessionId) {
      await pool.execute('DELETE FROM admin_sessions WHERE admin_id = ? AND id <> ?', [
        adminId,
        exceptSessionId,
      ]);
    } else {
      await pool.execute('DELETE FROM admin_sessions WHERE admin_id = ?', [adminId]);
    }
    return;
  }

  const sessions = await readJsonArray<AdminSessionRecord>(SESSIONS_FILE);
  const filtered = sessions.filter(
    (s) => s.adminId !== adminId || (exceptSessionId ? s.id === exceptSessionId : false)
  );
  await writeJsonArray(SESSIONS_FILE, filtered);
}

export async function revokeSessionById(adminId: string, sessionId: string): Promise<boolean> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [res] = await pool.execute('DELETE FROM admin_sessions WHERE id = ? AND admin_id = ?', [
      sessionId,
      adminId,
    ]);
    return Boolean((res as { affectedRows?: number }).affectedRows);
  }

  const sessions = await readJsonArray<AdminSessionRecord>(SESSIONS_FILE);
  const filtered = sessions.filter((s) => !(s.id === sessionId && s.adminId === adminId));
  if (filtered.length === sessions.length) return false;
  await writeJsonArray(SESSIONS_FILE, filtered);
  return true;
}

export async function listAdminSessions(adminId: string): Promise<
  Array<{
    id: string;
    userAgent: string | null;
    ipAddress: string | null;
    rememberMe: boolean;
    expiresAt: string;
    createdAt: string;
  }>
> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute(
      `SELECT id, user_agent, ip_address, remember_me, expires_at, created_at
       FROM admin_sessions WHERE admin_id = ? AND expires_at > NOW() ORDER BY created_at DESC`,
      [adminId]
    );
    return Array.isArray(rows)
      ? rows.map((r) => {
          const row = r as Record<string, unknown>;
          return {
            id: String(row.id),
            userAgent: row.user_agent ? String(row.user_agent) : null,
            ipAddress: row.ip_address ? String(row.ip_address) : null,
            rememberMe: Boolean(row.remember_me),
            expiresAt: new Date(String(row.expires_at)).toISOString(),
            createdAt: new Date(String(row.created_at)).toISOString(),
          };
        })
      : [];
  }

  const sessions = await readJsonArray<AdminSessionRecord>(SESSIONS_FILE);
  return sessions
    .filter((s) => s.adminId === adminId && new Date(s.expiresAt).getTime() > Date.now())
    .map((s) => ({
      id: s.id,
      userAgent: s.userAgent,
      ipAddress: s.ipAddress,
      rememberMe: s.rememberMe,
      expiresAt: s.expiresAt,
      createdAt: s.createdAt,
    }));
}

export async function updateAdminProfile(
  adminId: string,
  updates: { fullName?: string; username?: string; email?: string },
  ipAddress?: string
): Promise<PublicAdminUser> {
  const current = await findAdminById(adminId);
  if (!current) throw new Error('Administrator account not found.');

  const fullName = updates.fullName !== undefined ? updates.fullName.trim() : current.fullName;
  const username =
    updates.username !== undefined ? updates.username.trim().toLowerCase() : current.username;
  const email = updates.email !== undefined ? updates.email.trim().toLowerCase() : current.email;

  if (fullName.length < 2 || fullName.length > 120) {
    throw new Error('Full name must be between 2 and 120 characters.');
  }
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    throw new Error('Username must be 3–40 characters using letters, numbers, dots, underscores, or hyphens.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Please enter a valid email address.');
  }

  const otherEmail = await findAdminByEmailOrUsername(email);
  if (otherEmail && otherEmail.id !== adminId) {
    throw new Error('That email address is already registered to another administrator.');
  }
  const otherUsername = await findAdminByEmailOrUsername(username);
  if (otherUsername && otherUsername.id !== adminId) {
    throw new Error('That username is already registered to another administrator.');
  }

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      'UPDATE admin_users SET full_name = ?, username = ?, email = ? WHERE id = ?',
      [fullName, username, email, adminId]
    );
  } else {
    const admins = await readJsonArray<AdminUserRecord>(ADMINS_FILE);
    const idx = admins.findIndex((a) => a.id === adminId);
    if (idx >= 0) {
      admins[idx] = {
        ...admins[idx],
        fullName,
        username,
        email,
        updatedAt: new Date().toISOString(),
      };
      await writeJsonArray(ADMINS_FILE, admins);
    }
  }

  await logAdminActivity(adminId, 'PROFILE_UPDATED', `Updated administrator profile (${username}, ${email}).`, ipAddress);
  const refreshed = await findAdminById(adminId);
  if (!refreshed) throw new Error('Administrator account not found.');
  return toPublicAdmin(refreshed);
}

export async function changeAdminPassword(
  adminId: string,
  currentPassword: string,
  newPassword: string,
  currentSessionId?: string,
  ipAddress?: string
): Promise<void> {
  const admin = await findAdminById(adminId);
  if (!admin) throw new Error('Administrator account not found.');

  const currentValid = await bcrypt.compare(currentPassword, admin.passwordHash);
  if (!currentValid) {
    throw new Error('Your current password is incorrect.');
  }

  const strength = validatePasswordStrength(newPassword);
  if (!strength.valid) {
    throw new Error(strength.error || 'New password does not meet complexity requirements.');
  }

  const newHash = await bcrypt.hash(newPassword, 12);
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute('UPDATE admin_users SET password_hash = ? WHERE id = ?', [newHash, adminId]);
  } else {
    const admins = await readJsonArray<AdminUserRecord>(ADMINS_FILE);
    const idx = admins.findIndex((a) => a.id === adminId);
    if (idx >= 0) {
      admins[idx].passwordHash = newHash;
      admins[idx].updatedAt = new Date().toISOString();
      await writeJsonArray(ADMINS_FILE, admins);
    }
  }

  await revokeAllAdminSessions(adminId, currentSessionId);
  await logAdminActivity(adminId, 'PASSWORD_CHANGED', 'Changed administrator password via Security Settings.', ipAddress);
}

export async function requestPasswordReset(
  emailInput: string,
  origin?: string,
  ipAddress?: string
): Promise<{ delivered: boolean }> {
  const email = emailInput.trim().toLowerCase();
  const user = await findAdminByEmailOrUsername(email);
  if (!user || !user.isActive || user.email.toLowerCase() !== email) {
    return { delivered: false };
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const rawCode = String(crypto.randomInt(100000, 999999));
  const tokenHash = sha256(rawToken);
  const codeHash = sha256(rawCode);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
  const resetId = `rst_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute('DELETE FROM admin_password_resets WHERE admin_id = ? OR expires_at <= NOW()', [
      user.id,
    ]);
    await pool.execute(
      `INSERT INTO admin_password_resets (id, admin_id, token_hash, code_hash, expires_at)
       VALUES (?, ?, ?, ?, ?)`,
      [resetId, user.id, tokenHash, codeHash, toMysqlDatetime(expiresAt)]
    );
  } else {
    const resets = await readJsonArray<AdminPasswordResetRecord>(RESETS_FILE);
    const filtered = resets.filter(
      (r) => r.adminId !== user.id && new Date(r.expiresAt).getTime() > Date.now()
    );
    filtered.unshift({
      id: resetId,
      adminId: user.id,
      tokenHash,
      codeHash,
      expiresAt,
      usedAt: null,
      createdAt: now.toISOString(),
    });
    await writeJsonArray(RESETS_FILE, filtered);
  }

  const siteBase =
    origin?.replace(/\/$/, '') ||
    process.env.APP_URL?.replace(/\/$/, '') ||
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') ||
    'https://charleswebsites.tech';
  const resetLink = `${siteBase}/admin/forgot-password?email=${encodeURIComponent(
    user.email
  )}&token=${encodeURIComponent(rawToken)}`;

  const html = renderEmailLayout({
    title: 'Administrator Password Recovery',
    preheader: 'Your single-use verification code for Charles Websites Admin Portal',
    badge: 'Security Alert',
    badgeColor: '#E5092F',
    bodyHtml: `
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hello <strong>${escapeEmailHtml(user.fullName)}</strong>,</p>
      <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">We received a request to reset your Charles Websites Admin Portal password. Use the 6-digit single-use verification code below (valid for <strong>15 minutes</strong>):</p>
      <div style="margin:18px 0;padding:16px;border-radius:12px;background-color:#F7F7F9;border:1px solid #E8E8EC;text-align:center;">
        <span style="font-family:monospace;font-size:28px;font-weight:800;letter-spacing:6px;color:#111111;">${rawCode}</span>
      </div>
      ${renderDetailsTable([
        ['Account Username', user.username],
        ['Registered Email', user.email],
        ['Expires In', '15 minutes (single-use)'],
      ])}
      <p style="margin:14px 0;font-size:13px;line-height:1.6;">Or open your direct single-use reset link: <a href="${resetLink}" style="color:#7137D8;font-weight:700;">Reset Password</a></p>
      <p style="margin:12px 0 0 0;font-size:12px;color:#686868;">If you did not request this reset, ignore this email. Your existing password remains unchanged.</p>
    `,
  });

  const adminRecipient = getAdminNotificationEmail();
  const primarySend = await sendEmail({
    to: user.email,
    subject: '[Security] Charles Websites Admin Password Reset Code',
    html,
  });

  // Also notify forwarding recovery address when distinct and configured
  if (adminRecipient.toLowerCase() !== user.email.toLowerCase()) {
    await sendEmail({
      to: adminRecipient,
      subject: `[Security] Password Reset Requested for ${user.username}`,
      html,
    }).catch(() => {});
  }

  if (!primarySend.sent && process.env.NODE_ENV !== 'production') {
    console.info(
      `[DEV ADMIN RESET] Email transport not configured (${primarySend.error}). Reset code for ${user.email}: ${rawCode}`
    );
  }

  await logAdminActivity(
    user.id,
    'PASSWORD_RESET_REQUESTED',
    `Single-use password reset verification initiated for ${user.email}.`,
    ipAddress
  );

  return { delivered: primarySend.sent };
}

export async function completePasswordReset(params: {
  email: string;
  codeOrToken: string;
  newPassword: string;
  ipAddress?: string;
}): Promise<void> {
  const email = params.email.trim().toLowerCase();
  const credential = params.codeOrToken.trim();
  if (!email || !credential) {
    throw new Error('Registered email and verification code/token are required.');
  }

  const strength = validatePasswordStrength(params.newPassword);
  if (!strength.valid) {
    throw new Error(strength.error || 'Password does not meet complexity requirements.');
  }

  const user = await findAdminByEmailOrUsername(email);
  if (!user || user.email.toLowerCase() !== email) {
    throw new Error('Invalid or expired verification code.');
  }

  const candidateHash = sha256(credential);
  const newPasswordHash = await bcrypt.hash(params.newPassword, 12);

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute(
      `SELECT * FROM admin_password_resets
       WHERE admin_id = ? AND used_at IS NULL AND expires_at > NOW()
         AND (code_hash = ? OR token_hash = ?)
       ORDER BY created_at DESC LIMIT 1`,
      [user.id, candidateHash, candidateHash]
    );
    const resetRow = Array.isArray(rows)
      ? (rows[0] as Record<string, unknown> | undefined)
      : undefined;
    if (!resetRow) {
      throw new Error('Invalid or expired verification code.');
    }

    await pool.execute('UPDATE admin_users SET password_hash = ? WHERE id = ?', [
      newPasswordHash,
      user.id,
    ]);
    await pool.execute('UPDATE admin_password_resets SET used_at = NOW() WHERE id = ?', [
      String(resetRow.id),
    ]);
    await pool.execute('DELETE FROM admin_sessions WHERE admin_id = ?', [user.id]);
  } else {
    const resets = await readJsonArray<AdminPasswordResetRecord>(RESETS_FILE);
    const matchIdx = resets.findIndex(
      (r) =>
        r.adminId === user.id &&
        !r.usedAt &&
        new Date(r.expiresAt).getTime() > Date.now() &&
        (r.codeHash === candidateHash || r.tokenHash === candidateHash)
    );
    if (matchIdx < 0) {
      throw new Error('Invalid or expired verification code.');
    }

    const admins = await readJsonArray<AdminUserRecord>(ADMINS_FILE);
    const adminIdx = admins.findIndex((a) => a.id === user.id);
    if (adminIdx < 0) {
      throw new Error('Administrator account not found.');
    }
    admins[adminIdx].passwordHash = newPasswordHash;
    admins[adminIdx].updatedAt = new Date().toISOString();
    await writeJsonArray(ADMINS_FILE, admins);

    resets[matchIdx].usedAt = new Date().toISOString();
    await writeJsonArray(RESETS_FILE, resets);
    await revokeAllAdminSessions(user.id);
  }

  await logAdminActivity(
    user.id,
    'PASSWORD_RESET_COMPLETED',
    `Password reset completed and prior sessions invalidated for ${user.username}.`,
    params.ipAddress
  );
}

export async function logAdminActivity(
  adminId: string,
  action: string,
  description: string,
  ipAddress?: string | null
): Promise<void> {
  const entry: AdminActivityLogRecord = {
    id: `log_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    adminId,
    action: action.slice(0, 80),
    description: description.slice(0, 1000),
    ipAddress: ipAddress ? ipAddress.slice(0, 60) : null,
    createdAt: new Date().toISOString(),
  };

  try {
    const pool = getMysqlPool();
    if (pool) {
      await ensureMysqlSchema();
      await pool.execute(
        `INSERT INTO admin_activity_logs (id, admin_id, action, description, ip_address)
         VALUES (?, ?, ?, ?, ?)`,
        [entry.id, entry.adminId, entry.action, entry.description, entry.ipAddress]
      );
      return;
    }

    const logs = await readJsonArray<AdminActivityLogRecord>(LOGS_FILE);
    logs.unshift(entry);
    await writeJsonArray(LOGS_FILE, logs.slice(0, 500));
  } catch (err) {
    console.error('Failed to record admin activity log:', err);
  }
}

export async function getAdminActivityLogs(limit = 50): Promise<
  Array<AdminActivityLogRecord & { adminName?: string }>
> {
  const admins = await listAdmins();
  const adminMap = new Map(admins.map((a) => [a.id, a.fullName]));

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    const [rows] = await pool.execute(
      `SELECT id, admin_id, action, description, ip_address, created_at
       FROM admin_activity_logs ORDER BY created_at DESC LIMIT ${safeLimit}`
    );
    return Array.isArray(rows)
      ? rows.map((r) => {
          const row = r as Record<string, unknown>;
          const aid = String(row.admin_id);
          return {
            id: String(row.id),
            adminId: aid,
            adminName: adminMap.get(aid) || 'Administrator',
            action: String(row.action),
            description: String(row.description),
            ipAddress: row.ip_address ? String(row.ip_address) : null,
            createdAt: new Date(String(row.created_at)).toISOString(),
          };
        })
      : [];
  }

  const logs = await readJsonArray<AdminActivityLogRecord>(LOGS_FILE);
  return logs.slice(0, limit).map((l) => ({
    ...l,
    adminName: adminMap.get(l.adminId) || 'Administrator',
  }));
}
