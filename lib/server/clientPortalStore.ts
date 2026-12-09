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

export const CLIENT_SESSION_COOKIE = 'cw_client_session';

const DATA_DIR = path.join(process.cwd(), 'data');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'client_portal_accounts.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'client_portal_sessions.json');
const PROJECTS_FILE = path.join(DATA_DIR, 'client_projects.json');
const MILESTONES_FILE = path.join(DATA_DIR, 'client_milestones.json');
const DELIVERABLES_FILE = path.join(DATA_DIR, 'client_deliverables.json');
const INVOICES_FILE = path.join(DATA_DIR, 'client_invoices.json');
const MESSAGES_FILE = path.join(DATA_DIR, 'client_messages.json');

export type ProjectStatus = 'Discovery' | 'In Progress' | 'Review' | 'Completed' | 'On Hold';
export type MilestoneStatus = 'Completed' | 'In Progress' | 'Upcoming' | 'Blocked';
export type DeliverableStatus = 'Pending Review' | 'Approved' | 'Changes Requested';
export type InvoiceStatus = 'Paid' | 'Due' | 'Overdue';

export interface ClientPortalAccountRecord {
  id: string;
  clientId?: string | null;
  fullName: string;
  email: string;
  phone: string;
  company?: string | null;
  passwordHash: string;
  isActive: boolean;
  lastLogin: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PublicClientPortalAccount = Omit<ClientPortalAccountRecord, 'passwordHash'>;

export interface ClientPortalSessionRecord {
  id: string;
  accountId: string;
  tokenHash: string;
  userAgent: string | null;
  ipAddress: string | null;
  rememberMe: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface ClientProject {
  id: string;
  accountId: string;
  code: string;
  title: string;
  serviceType: string;
  status: ProjectStatus;
  progressPercent: number;
  leadEngineer: string;
  targetLaunchDate?: string | null;
  summary?: string | null;
  stagingUrl?: string | null;
  liveUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientMilestone {
  id: string;
  projectId: string;
  accountId: string;
  sequenceOrder: number;
  title: string;
  description?: string | null;
  dueDate: string;
  status: MilestoneStatus;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientDeliverable {
  id: string;
  projectId: string;
  accountId: string;
  title: string;
  category: string;
  description?: string | null;
  previewUrl?: string | null;
  version: string;
  status: DeliverableStatus;
  clientFeedback?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientInvoiceLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface ClientInvoice {
  id: string;
  projectId: string;
  accountId: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  currency: string;
  subtotalAmount: number;
  taxAmount: number;
  totalAmount: number;
  status: InvoiceStatus;
  paidAt?: string | null;
  paymentMethod?: string | null;
  lineItems: ClientInvoiceLineItem[];
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientMessage {
  id: string;
  projectId: string;
  accountId: string;
  senderType: 'client' | 'team';
  senderName: string;
  body: string;
  readByClient: boolean;
  readByTeam: boolean;
  createdAt: string;
}

export interface ClientPortalWorkspaceData {
  account: PublicClientPortalAccount;
  projects: ClientProject[];
  milestones: ClientMilestone[];
  deliverables: ClientDeliverable[];
  invoices: ClientInvoice[];
  messages: ClientMessage[];
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function toMysqlDatetime(iso: string): string {
  return new Date(iso).toISOString().slice(0, 19).replace('T', ' ');
}

function toPublicAccount(account: ClientPortalAccountRecord): PublicClientPortalAccount {
  const { passwordHash: _omit, ...rest } = account;
  return rest;
}

export function sanitizeSafeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function validateClientPasswordStrength(password: string): { valid: boolean; error?: string } {
  if (typeof password !== 'string' || password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password must not exceed 128 characters.' };
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password)) {
    return {
      valid: false,
      error: 'Password must include letters and at least one number or special character.',
    };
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

export function setClientSessionCookieOnResponse(
  response: NextResponse,
  rawToken: string,
  expiresAt: string,
  req?: NextRequest
): void {
  const isHttps = shouldUseSecureIframeCookies(req);
  const expires = new Date(expiresAt).toUTCString();
  const parts = [
    `${CLIENT_SESSION_COOKIE}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    `Expires=${expires}`,
    'HttpOnly',
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  response.headers.append('Set-Cookie', parts.join('; '));
}

export function clearClientSessionCookieOnResponse(response: NextResponse, req?: NextRequest): void {
  const isHttps = shouldUseSecureIframeCookies(req);
  const parts = [
    `${CLIENT_SESSION_COOKIE}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  response.headers.append('Set-Cookie', parts.join('; '));
}

export function extractClientBearerToken(req?: NextRequest): string | undefined {
  if (!req) return undefined;
  const raw = req.headers.get('authorization') || req.headers.get('Authorization');
  if (!raw) return undefined;
  const match = raw.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  return token && token.length >= 16 ? token : undefined;
}

function mapMysqlAccount(row: Record<string, unknown>): ClientPortalAccountRecord {
  return {
    id: String(row.id),
    clientId: row.client_id ? String(row.client_id) : null,
    fullName: String(row.full_name),
    email: String(row.email),
    phone: String(row.phone),
    company: row.company ? String(row.company) : null,
    passwordHash: String(row.password_hash),
    isActive: Boolean(row.is_active),
    lastLogin: row.last_login ? new Date(String(row.last_login)).toISOString() : null,
    createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : new Date().toISOString(),
  };
}

function mapMysqlProject(row: Record<string, unknown>): ClientProject {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    code: String(row.code),
    title: String(row.title),
    serviceType: String(row.service_type),
    status: String(row.status) as ProjectStatus,
    progressPercent: Number(row.progress_percent || 0),
    leadEngineer: String(row.lead_engineer || 'Charles Websites Engineering'),
    targetLaunchDate: row.target_launch_date ? String(row.target_launch_date) : null,
    summary: row.summary ? String(row.summary) : null,
    stagingUrl: row.staging_url ? sanitizeSafeHttpUrl(String(row.staging_url)) : null,
    liveUrl: row.live_url ? sanitizeSafeHttpUrl(String(row.live_url)) : null,
    createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : new Date().toISOString(),
  };
}

function mapMysqlMilestone(row: Record<string, unknown>): ClientMilestone {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    accountId: String(row.account_id),
    sequenceOrder: Number(row.sequence_order || 1),
    title: String(row.title),
    description: row.description ? String(row.description) : null,
    dueDate: String(row.due_date),
    status: String(row.status) as MilestoneStatus,
    completedAt: row.completed_at ? String(row.completed_at) : null,
    createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : new Date().toISOString(),
  };
}

function mapMysqlDeliverable(row: Record<string, unknown>): ClientDeliverable {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    accountId: String(row.account_id),
    title: String(row.title),
    category: String(row.category),
    description: row.description ? String(row.description) : null,
    previewUrl: row.preview_url ? sanitizeSafeHttpUrl(String(row.preview_url)) : null,
    version: String(row.version || 'v1.0'),
    status: String(row.status) as DeliverableStatus,
    clientFeedback: row.client_feedback ? String(row.client_feedback) : null,
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
    createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : new Date().toISOString(),
  };
}

function mapMysqlInvoice(row: Record<string, unknown>): ClientInvoice {
  let lineItems: ClientInvoiceLineItem[] = [];
  try {
    const parsed = JSON.parse(String(row.line_items_json || '[]'));
    if (Array.isArray(parsed)) lineItems = parsed;
  } catch {
    lineItems = [];
  }
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    accountId: String(row.account_id),
    invoiceNumber: String(row.invoice_number),
    issueDate: String(row.issue_date),
    dueDate: String(row.due_date),
    currency: String(row.currency || 'KES'),
    subtotalAmount: Number(row.subtotal_amount || 0),
    taxAmount: Number(row.tax_amount || 0),
    totalAmount: Number(row.total_amount || 0),
    status: String(row.status) as InvoiceStatus,
    paidAt: row.paid_at ? String(row.paid_at) : null,
    paymentMethod: row.payment_method ? String(row.payment_method) : null,
    lineItems,
    notes: row.notes ? String(row.notes) : null,
    createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : new Date().toISOString(),
  };
}

function mapMysqlMessage(row: Record<string, unknown>): ClientMessage {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    accountId: String(row.account_id),
    senderType: row.sender_type === 'team' ? 'team' : 'client',
    senderName: String(row.sender_name),
    body: String(row.body),
    readByClient: Boolean(row.read_by_client),
    readByTeam: Boolean(row.read_by_team),
    createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
  };
}

export async function findClientAccountByEmail(email: string): Promise<ClientPortalAccountRecord | null> {
  const clean = email.trim().toLowerCase();
  if (!clean) return null;

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute(
      'SELECT * FROM client_portal_accounts WHERE LOWER(email) = ? LIMIT 1',
      [clean]
    );
    const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
    return row ? mapMysqlAccount(row) : null;
  }

  const accounts = await readJsonArray<ClientPortalAccountRecord>(ACCOUNTS_FILE);
  return accounts.find((a) => a.email.toLowerCase() === clean) || null;
}

export async function findClientAccountById(id: string): Promise<ClientPortalAccountRecord | null> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute('SELECT * FROM client_portal_accounts WHERE id = ? LIMIT 1', [id]);
    const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
    return row ? mapMysqlAccount(row) : null;
  }

  const accounts = await readJsonArray<ClientPortalAccountRecord>(ACCOUNTS_FILE);
  return accounts.find((a) => a.id === id) || null;
}

async function createStarterWorkspaceForAccount(account: ClientPortalAccountRecord): Promise<void> {
  const now = new Date();
  const iso = now.toISOString();
  const todayStr = iso.slice(0, 10);
  const plus7 = new Date(now.getTime() + 7 * 86400000).toISOString().slice(0, 10);
  const plus14 = new Date(now.getTime() + 14 * 86400000).toISOString().slice(0, 10);
  const plus21 = new Date(now.getTime() + 21 * 86400000).toISOString().slice(0, 10);

  const projectId = `prj_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  const codeNum = String(Math.floor(100 + Math.random() * 899));
  const companyLabel = account.company?.trim() || account.fullName;

  const project: ClientProject = {
    id: projectId,
    accountId: account.id,
    code: `CW-PRJ-${codeNum}`,
    title: `${companyLabel} — Web Platform & Growth Build`,
    serviceType: 'Custom Website Design & Engineering',
    status: 'In Progress',
    progressPercent: 35,
    leadEngineer: 'Charles Ramoya · Lead Engineer',
    targetLaunchDate: plus21,
    summary:
      'Active project workspace covering architecture discovery, UI/UX wireframing, full-stack Next.js implementation, SEO setup, and production launch.',
    stagingUrl: 'https://charleswebsites.tech',
    liveUrl: null,
    createdAt: iso,
    updatedAt: iso,
  };

  const milestones: ClientMilestone[] = [
    {
      id: `mls_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      projectId,
      accountId: account.id,
      sequenceOrder: 1,
      title: 'Discovery, Scope & Technical Architecture',
      description: 'Requirements sign-off, sitemap blueprint, and domain/hosting technical planning.',
      dueDate: todayStr,
      status: 'Completed',
      completedAt: todayStr,
      createdAt: iso,
      updatedAt: iso,
    },
    {
      id: `mls_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      projectId,
      accountId: account.id,
      sequenceOrder: 2,
      title: 'UI/UX Wireframes & Brand Direction',
      description: 'Homepage wireframe, responsive mobile layout system, and typography/color palette.',
      dueDate: plus7,
      status: 'In Progress',
      completedAt: null,
      createdAt: iso,
      updatedAt: iso,
    },
    {
      id: `mls_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      projectId,
      accountId: account.id,
      sequenceOrder: 3,
      title: 'Full-Stack Build, Forms & M-Pesa / Integrations',
      description: 'Interactive pages, CMS/booking integrations, speed optimization, and security hardening.',
      dueDate: plus14,
      status: 'Upcoming',
      completedAt: null,
      createdAt: iso,
      updatedAt: iso,
    },
    {
      id: `mls_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      projectId,
      accountId: account.id,
      sequenceOrder: 4,
      title: 'QA Audit, SEO Indexing & Live Launch',
      description: 'Cross-device QA, Google Search Console indexing, SSL check, and handover training.',
      dueDate: plus21,
      status: 'Upcoming',
      completedAt: null,
      createdAt: iso,
      updatedAt: iso,
    },
  ];

  const deliverables: ClientDeliverable[] = [
    {
      id: `dlv_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      projectId,
      accountId: account.id,
      title: 'Project Scope & Sitemap Blueprint',
      category: 'Architecture',
      description:
        'Approved page hierarchy, core conversion goals, and technical delivery schedule ready for your review.',
      previewUrl: 'https://charleswebsites.tech/services',
      version: 'v1.0',
      status: 'Approved',
      clientFeedback: 'Scope confirmed during project onboarding.',
      reviewedAt: iso,
      createdAt: iso,
      updatedAt: iso,
    },
    {
      id: `dlv_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      projectId,
      accountId: account.id,
      title: 'Interactive Homepage & Conversion Layout',
      category: 'UI / UX Prototype',
      description:
        'Desktop and mobile layout preview featuring hero messaging, trust proof sections, and consultation booking CTA. Please review and approve or request revisions.',
      previewUrl: 'https://charleswebsites.tech/portfolio',
      version: 'v1.2',
      status: 'Pending Review',
      clientFeedback: null,
      reviewedAt: null,
      createdAt: iso,
      updatedAt: iso,
    },
  ];

  const invSeq = String(Math.floor(1000 + Math.random() * 8999));
  const invoices: ClientInvoice[] = [
    {
      id: `inv_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      projectId,
      accountId: account.id,
      invoiceNumber: `INV-CW-${invSeq}`,
      issueDate: todayStr,
      dueDate: plus7,
      currency: 'KES',
      subtotalAmount: 24000,
      taxAmount: 0,
      totalAmount: 24000,
      status: 'Due',
      paidAt: null,
      paymentMethod: 'M-Pesa / Bank Transfer',
      lineItems: [
        {
          description: 'Website Architecture, UI/UX Wireframing & Project Deposit (40%)',
          quantity: 1,
          unitPrice: 18000,
          amount: 18000,
        },
        {
          description: 'Technical SEO Baseline & Staging Environment Provisioning',
          quantity: 1,
          unitPrice: 6000,
          amount: 6000,
        },
      ],
      notes: 'Reference your invoice number when sending payment. Download your official PDF copy anytime.',
      createdAt: iso,
      updatedAt: iso,
    },
  ];

  const messages: ClientMessage[] = [
    {
      id: `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      projectId,
      accountId: account.id,
      senderType: 'team',
      senderName: 'Charles Ramoya (Lead Engineer)',
      body: `Welcome to the Charles Websites Client Portal, ${account.fullName}. Your project roadmap, deliverables for review, and billing invoices are all tracked here. Send us a message anytime if you have brand assets or revision notes.`,
      readByClient: false,
      readByTeam: true,
      createdAt: iso,
    },
  ];

  await insertProjectRecord(project);
  for (const m of milestones) await insertMilestoneRecord(m);
  for (const d of deliverables) await insertDeliverableRecord(d);
  for (const inv of invoices) await insertInvoiceRecord(inv);
  for (const msg of messages) await insertMessageRecord(msg);
}

async function insertProjectRecord(project: ClientProject): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      `INSERT INTO client_projects
       (id, account_id, code, title, service_type, status, progress_percent, lead_engineer, target_launch_date, summary, staging_url, live_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        project.id,
        project.accountId,
        project.code,
        project.title,
        project.serviceType,
        project.status,
        project.progressPercent,
        project.leadEngineer,
        project.targetLaunchDate || null,
        project.summary || null,
        project.stagingUrl || null,
        project.liveUrl || null,
      ]
    );
    return;
  }
  const list = await readJsonArray<ClientProject>(PROJECTS_FILE);
  list.unshift(project);
  await writeJsonArray(PROJECTS_FILE, list);
}

async function insertMilestoneRecord(m: ClientMilestone): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      `INSERT INTO client_milestones
       (id, project_id, account_id, sequence_order, title, description, due_date, status, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        m.id,
        m.projectId,
        m.accountId,
        m.sequenceOrder,
        m.title,
        m.description || null,
        m.dueDate,
        m.status,
        m.completedAt || null,
      ]
    );
    return;
  }
  const list = await readJsonArray<ClientMilestone>(MILESTONES_FILE);
  list.push(m);
  await writeJsonArray(MILESTONES_FILE, list);
}

async function insertDeliverableRecord(d: ClientDeliverable): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      `INSERT INTO client_deliverables
       (id, project_id, account_id, title, category, description, preview_url, version, status, client_feedback, reviewed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        d.id,
        d.projectId,
        d.accountId,
        d.title,
        d.category,
        d.description || null,
        d.previewUrl || null,
        d.version,
        d.status,
        d.clientFeedback || null,
        d.reviewedAt || null,
      ]
    );
    return;
  }
  const list = await readJsonArray<ClientDeliverable>(DELIVERABLES_FILE);
  list.unshift(d);
  await writeJsonArray(DELIVERABLES_FILE, list);
}

async function insertInvoiceRecord(inv: ClientInvoice): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      `INSERT INTO client_invoices
       (id, project_id, account_id, invoice_number, issue_date, due_date, currency, subtotal_amount, tax_amount, total_amount, status, paid_at, payment_method, line_items_json, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        inv.id,
        inv.projectId,
        inv.accountId,
        inv.invoiceNumber,
        inv.issueDate,
        inv.dueDate,
        inv.currency,
        inv.subtotalAmount,
        inv.taxAmount,
        inv.totalAmount,
        inv.status,
        inv.paidAt || null,
        inv.paymentMethod || null,
        JSON.stringify(inv.lineItems),
        inv.notes || null,
      ]
    );
    return;
  }
  const list = await readJsonArray<ClientInvoice>(INVOICES_FILE);
  list.unshift(inv);
  await writeJsonArray(INVOICES_FILE, list);
}

async function insertMessageRecord(msg: ClientMessage): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      `INSERT INTO client_messages
       (id, project_id, account_id, sender_type, sender_name, body, read_by_client, read_by_team)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        msg.id,
        msg.projectId,
        msg.accountId,
        msg.senderType,
        msg.senderName,
        msg.body,
        msg.readByClient,
        msg.readByTeam,
      ]
    );
    return;
  }
  const list = await readJsonArray<ClientMessage>(MESSAGES_FILE);
  list.push(msg);
  await writeJsonArray(MESSAGES_FILE, list);
}

export async function registerClientPortalAccount(input: {
  fullName: string;
  email: string;
  phone: string;
  company?: string;
  password: string;
  skipStarterWorkspace?: boolean;
}): Promise<PublicClientPortalAccount> {
  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  const phone = input.phone.trim();
  const company = input.company?.trim() || null;

  if (fullName.length < 2 || fullName.length > 120) {
    throw new Error('Please enter your full name (2 to 120 characters).');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Please enter a valid email address.');
  }
  if (phone.replace(/\D/g, '').length < 7) {
    throw new Error('Please enter a valid phone number.');
  }
  const strength = validateClientPasswordStrength(input.password);
  if (!strength.valid) {
    throw new Error(strength.error || 'Password does not meet complexity requirements.');
  }

  const existing = await findClientAccountByEmail(email);
  if (existing) {
    throw new Error('An account with this email already exists. Please sign in instead.');
  }

  const passwordHash = await bcrypt.hash(input.password, 12);
  const now = new Date().toISOString();
  const record: ClientPortalAccountRecord = {
    id: `cpa_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    clientId: null,
    fullName,
    email,
    phone,
    company,
    passwordHash,
    isActive: true,
    lastLogin: null,
    createdAt: now,
    updatedAt: now,
  };

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [clientRows] = await pool.execute(
      'SELECT id FROM clients WHERE LOWER(email) = ? LIMIT 1',
      [email]
    );
    const matchedClient = Array.isArray(clientRows)
      ? (clientRows[0] as { id?: string } | undefined)
      : undefined;
    if (matchedClient?.id) {
      record.clientId = String(matchedClient.id);
    }

    await pool.execute(
      `INSERT INTO client_portal_accounts (id, client_id, full_name, email, phone, company, password_hash, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, TRUE)`,
      [
        record.id,
        record.clientId || null,
        record.fullName,
        record.email,
        record.phone || null,
        record.company || null,
        record.passwordHash,
      ]
    );
  } else {
    const accounts = await readJsonArray<ClientPortalAccountRecord>(ACCOUNTS_FILE);
    accounts.push(record);
    await writeJsonArray(ACCOUNTS_FILE, accounts);
  }

  if (!input.skipStarterWorkspace) {
    await createStarterWorkspaceForAccount(record);
  }

  return toPublicAccount(record);
}

export async function verifyClientLogin(
  emailInput: string,
  password: string
): Promise<ClientPortalAccountRecord | null> {
  const account = await findClientAccountByEmail(emailInput);
  if (!account || !account.isActive) return null;
  const ok = await bcrypt.compare(password, account.passwordHash);
  if (!ok) return null;
  return account;
}

export async function createClientSession(params: {
  accountId: string;
  rememberMe: boolean;
  userAgent?: string | null;
  ipAddress?: string | null;
}): Promise<{ rawToken: string; expiresAt: string; session: ClientPortalSessionRecord }> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256(rawToken);
  const ttlMs = params.rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs).toISOString();

  const session: ClientPortalSessionRecord = {
    id: `csess_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    accountId: params.accountId,
    tokenHash,
    userAgent: params.userAgent ? params.userAgent.slice(0, 240) : null,
    ipAddress: params.ipAddress ? params.ipAddress.slice(0, 60) : null,
    rememberMe: params.rememberMe,
    expiresAt,
    createdAt: now.toISOString(),
  };

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute('DELETE FROM client_portal_sessions WHERE expires_at <= NOW()');
    await pool.execute(
      `INSERT INTO client_portal_sessions (id, account_id, token_hash, user_agent, ip_address, remember_me, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        session.id,
        session.accountId,
        session.tokenHash,
        session.userAgent,
        session.ipAddress,
        session.rememberMe,
        toMysqlDatetime(session.expiresAt),
      ]
    );
    await pool.execute('UPDATE client_portal_accounts SET last_login = NOW() WHERE id = ?', [
      params.accountId,
    ]);
  } else {
    const sessions = await readJsonArray<ClientPortalSessionRecord>(SESSIONS_FILE);
    const active = sessions.filter((s) => new Date(s.expiresAt).getTime() > Date.now());
    active.unshift(session);
    await writeJsonArray(SESSIONS_FILE, active);

    const accounts = await readJsonArray<ClientPortalAccountRecord>(ACCOUNTS_FILE);
    const idx = accounts.findIndex((a) => a.id === params.accountId);
    if (idx >= 0) {
      accounts[idx].lastLogin = now.toISOString();
      accounts[idx].updatedAt = now.toISOString();
      await writeJsonArray(ACCOUNTS_FILE, accounts);
    }
  }

  return { rawToken, expiresAt, session };
}

export async function resolveClientSessionFromToken(
  rawToken: string | undefined
): Promise<{ account: PublicClientPortalAccount; session: ClientPortalSessionRecord } | null> {
  if (!rawToken || rawToken.length < 16) return null;
  const tokenHash = sha256(rawToken);

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute(
      `SELECT s.id AS s_id, s.account_id, s.token_hash, s.user_agent, s.ip_address, s.remember_me, s.expires_at, s.created_at AS s_created_at,
              a.*
       FROM client_portal_sessions s
       JOIN client_portal_accounts a ON a.id = s.account_id
       WHERE s.token_hash = ? AND s.expires_at > NOW() AND a.is_active = TRUE
       LIMIT 1`,
      [tokenHash]
    );
    const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
    if (!row) return null;

    return {
      account: toPublicAccount(mapMysqlAccount(row)),
      session: {
        id: String(row.s_id),
        accountId: String(row.account_id),
        tokenHash: String(row.token_hash),
        userAgent: row.user_agent ? String(row.user_agent) : null,
        ipAddress: row.ip_address ? String(row.ip_address) : null,
        rememberMe: Boolean(row.remember_me),
        expiresAt: new Date(String(row.expires_at)).toISOString(),
        createdAt: new Date(String(row.s_created_at)).toISOString(),
      },
    };
  }

  const sessions = await readJsonArray<ClientPortalSessionRecord>(SESSIONS_FILE);
  const found = sessions.find(
    (s) => s.tokenHash === tokenHash && new Date(s.expiresAt).getTime() > Date.now()
  );
  if (!found) return null;

  const account = await findClientAccountById(found.accountId);
  if (!account || !account.isActive) return null;
  return { account: toPublicAccount(account), session: found };
}

export async function getClientSessionFromRequest(
  req?: NextRequest
): Promise<{ account: PublicClientPortalAccount; session: ClientPortalSessionRecord } | null> {
  if (req) {
    const bearer = extractClientBearerToken(req);
    if (bearer) {
      const resolved = await resolveClientSessionFromToken(bearer);
      if (resolved) return resolved;
    }
    const cookieToken = req.cookies.get(CLIENT_SESSION_COOKIE)?.value;
    return resolveClientSessionFromToken(cookieToken);
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(CLIENT_SESSION_COOKIE)?.value;
  return resolveClientSessionFromToken(token);
}

export async function revokeClientSessionByToken(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;
  const tokenHash = sha256(rawToken);
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute('DELETE FROM client_portal_sessions WHERE token_hash = ?', [tokenHash]);
    return;
  }
  const sessions = await readJsonArray<ClientPortalSessionRecord>(SESSIONS_FILE);
  await writeJsonArray(
    SESSIONS_FILE,
    sessions.filter((s) => s.tokenHash !== tokenHash)
  );
}

export async function getClientPortalWorkspace(
  accountId: string
): Promise<ClientPortalWorkspaceData | null> {
  const account = await findClientAccountById(accountId);
  if (!account || !account.isActive) return null;

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [pRows, mRows, dRows, iRows, msgRows] = await Promise.all([
      pool.execute('SELECT * FROM client_projects WHERE account_id = ? ORDER BY created_at DESC', [accountId]),
      pool.execute(
        'SELECT * FROM client_milestones WHERE account_id = ? ORDER BY sequence_order ASC, due_date ASC',
        [accountId]
      ),
      pool.execute('SELECT * FROM client_deliverables WHERE account_id = ? ORDER BY created_at DESC', [
        accountId,
      ]),
      pool.execute('SELECT * FROM client_invoices WHERE account_id = ? ORDER BY issue_date DESC', [
        accountId,
      ]),
      pool.execute('SELECT * FROM client_messages WHERE account_id = ? ORDER BY created_at ASC', [
        accountId,
      ]),
    ]);

    return {
      account: toPublicAccount(account),
      projects: Array.isArray(pRows[0]) ? pRows[0].map((r) => mapMysqlProject(r as Record<string, unknown>)) : [],
      milestones: Array.isArray(mRows[0])
        ? mRows[0].map((r) => mapMysqlMilestone(r as Record<string, unknown>))
        : [],
      deliverables: Array.isArray(dRows[0])
        ? dRows[0].map((r) => mapMysqlDeliverable(r as Record<string, unknown>))
        : [],
      invoices: Array.isArray(iRows[0]) ? iRows[0].map((r) => mapMysqlInvoice(r as Record<string, unknown>)) : [],
      messages: Array.isArray(msgRows[0])
        ? msgRows[0].map((r) => mapMysqlMessage(r as Record<string, unknown>))
        : [],
    };
  }

  const [projects, milestones, deliverables, invoices, messages] = await Promise.all([
    readJsonArray<ClientProject>(PROJECTS_FILE),
    readJsonArray<ClientMilestone>(MILESTONES_FILE),
    readJsonArray<ClientDeliverable>(DELIVERABLES_FILE),
    readJsonArray<ClientInvoice>(INVOICES_FILE),
    readJsonArray<ClientMessage>(MESSAGES_FILE),
  ]);

  return {
    account: toPublicAccount(account),
    projects: projects.filter((p) => p.accountId === accountId),
    milestones: milestones
      .filter((m) => m.accountId === accountId)
      .sort((a, b) => a.sequenceOrder - b.sequenceOrder),
    deliverables: deliverables.filter((d) => d.accountId === accountId),
    invoices: invoices.filter((i) => i.accountId === accountId),
    messages: messages
      .filter((msg) => msg.accountId === accountId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  };
}

export async function reviewClientDeliverable(params: {
  accountId: string;
  deliverableId: string;
  decision: 'Approved' | 'Changes Requested';
  feedback?: string;
}): Promise<ClientDeliverable> {
  const account = await findClientAccountById(params.accountId);
  if (!account) throw new Error('Account not found.');

  const feedbackClean = params.feedback?.trim().slice(0, 1500) || null;
  if (params.decision === 'Changes Requested' && (!feedbackClean || feedbackClean.length < 3)) {
    throw new Error('Please describe the requested changes before submitting.');
  }

  const now = new Date().toISOString();
  let updated: ClientDeliverable | null = null;

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute(
      'SELECT * FROM client_deliverables WHERE id = ? AND account_id = ? LIMIT 1',
      [params.deliverableId, params.accountId]
    );
    const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
    if (!row) throw new Error('Deliverable not found or access denied.');

    await pool.execute(
      'UPDATE client_deliverables SET status = ?, client_feedback = ?, reviewed_at = ? WHERE id = ? AND account_id = ?',
      [params.decision, feedbackClean, now, params.deliverableId, params.accountId]
    );

    updated = {
      ...mapMysqlDeliverable(row),
      status: params.decision,
      clientFeedback: feedbackClean,
      reviewedAt: now,
      updatedAt: now,
    };
  } else {
    const deliverables = await readJsonArray<ClientDeliverable>(DELIVERABLES_FILE);
    const idx = deliverables.findIndex(
      (d) => d.id === params.deliverableId && d.accountId === params.accountId
    );
    if (idx < 0) throw new Error('Deliverable not found or access denied.');

    deliverables[idx] = {
      ...deliverables[idx],
      status: params.decision,
      clientFeedback: feedbackClean,
      reviewedAt: now,
      updatedAt: now,
    };
    await writeJsonArray(DELIVERABLES_FILE, deliverables);
    updated = deliverables[idx];
  }

  const threadNote =
    params.decision === 'Approved'
      ? `Deliverable Approved: "${updated.title}" (${updated.version})${feedbackClean ? ` — Note: ${feedbackClean}` : ''}`
      : `Changes Requested on "${updated.title}" (${updated.version}): ${feedbackClean}`;

  await insertMessageRecord({
    id: `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
    projectId: updated.projectId,
    accountId: params.accountId,
    senderType: 'client',
    senderName: account.fullName,
    body: threadNote,
    readByClient: true,
    readByTeam: false,
    createdAt: now,
  });

  return updated;
}

export async function getClientInvoiceForAccount(
  accountId: string,
  invoiceId: string
): Promise<{ invoice: ClientInvoice; project?: ClientProject; account: PublicClientPortalAccount } | null> {
  const workspace = await getClientPortalWorkspace(accountId);
  if (!workspace) return null;
  const invoice = workspace.invoices.find((inv) => inv.id === invoiceId);
  if (!invoice) return null;
  const project = workspace.projects.find((p) => p.id === invoice.projectId);
  return { invoice, project, account: workspace.account };
}

export async function sendClientMessage(params: {
  accountId: string;
  projectId: string;
  body: string;
}): Promise<ClientMessage> {
  const account = await findClientAccountById(params.accountId);
  if (!account) throw new Error('Account not found.');

  const cleanBody = params.body.trim();
  if (cleanBody.length < 1 || cleanBody.length > 3000) {
    throw new Error('Message must be between 1 and 3000 characters.');
  }

  const workspace = await getClientPortalWorkspace(params.accountId);
  const project = workspace?.projects.find((p) => p.id === params.projectId);
  if (!project) {
    throw new Error('Project not found or access denied.');
  }

  const message: ClientMessage = {
    id: `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
    projectId: project.id,
    accountId: params.accountId,
    senderType: 'client',
    senderName: account.fullName,
    body: cleanBody,
    readByClient: true,
    readByTeam: false,
    createdAt: new Date().toISOString(),
  };

  await insertMessageRecord(message);

  const adminEmail = getAdminNotificationEmail();
  await sendEmail({
    to: adminEmail,
    replyTo: account.email,
    subject: `[Client Portal Message] ${project.code} — ${account.fullName}`,
    html: renderEmailLayout({
      title: 'New Client Portal Message',
      preheader: `${account.fullName} sent a message on ${project.title}`,
      badge: 'CLIENT MESSAGE',
      badgeColor: '#7137D8',
      bodyHtml: `
        ${renderDetailsTable([
          ['Client', `${account.fullName} (${account.email})`],
          ['Project', `${project.title} (${project.code})`],
        ])}
        <p style="margin:14px 0;padding:14px;border-radius:10px;background:#F7F7F9;font-size:13px;line-height:1.6;">${escapeEmailHtml(
          cleanBody
        )}</p>
      `,
    }),
  }).catch(() => {});

  return message;
}

export async function markClientMessagesRead(accountId: string, projectId?: string): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    if (projectId) {
      await pool.execute(
        'UPDATE client_messages SET read_by_client = TRUE WHERE account_id = ? AND project_id = ?',
        [accountId, projectId]
      );
    } else {
      await pool.execute('UPDATE client_messages SET read_by_client = TRUE WHERE account_id = ?', [
        accountId,
      ]);
    }
    return;
  }

  const messages = await readJsonArray<ClientMessage>(MESSAGES_FILE);
  let changed = false;
  for (const m of messages) {
    if (m.accountId === accountId && (!projectId || m.projectId === projectId) && !m.readByClient) {
      m.readByClient = true;
      changed = true;
    }
  }
  if (changed) await writeJsonArray(MESSAGES_FILE, messages);
}

// ======================= ADMIN MANAGEMENT HELPERS =======================

export async function listAllClientPortalWorkspaces(): Promise<{
  accounts: PublicClientPortalAccount[];
  projects: ClientProject[];
  milestones: ClientMilestone[];
  deliverables: ClientDeliverable[];
  invoices: ClientInvoice[];
  messages: ClientMessage[];
}> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [aRows, pRows, mRows, dRows, iRows, msgRows] = await Promise.all([
      pool.execute('SELECT * FROM client_portal_accounts ORDER BY created_at DESC'),
      pool.execute('SELECT * FROM client_projects ORDER BY created_at DESC'),
      pool.execute('SELECT * FROM client_milestones ORDER BY sequence_order ASC, due_date ASC'),
      pool.execute('SELECT * FROM client_deliverables ORDER BY created_at DESC'),
      pool.execute('SELECT * FROM client_invoices ORDER BY issue_date DESC'),
      pool.execute('SELECT * FROM client_messages ORDER BY created_at ASC'),
    ]);

    return {
      accounts: Array.isArray(aRows[0])
        ? aRows[0].map((r) => toPublicAccount(mapMysqlAccount(r as Record<string, unknown>)))
        : [],
      projects: Array.isArray(pRows[0]) ? pRows[0].map((r) => mapMysqlProject(r as Record<string, unknown>)) : [],
      milestones: Array.isArray(mRows[0])
        ? mRows[0].map((r) => mapMysqlMilestone(r as Record<string, unknown>))
        : [],
      deliverables: Array.isArray(dRows[0])
        ? dRows[0].map((r) => mapMysqlDeliverable(r as Record<string, unknown>))
        : [],
      invoices: Array.isArray(iRows[0]) ? iRows[0].map((r) => mapMysqlInvoice(r as Record<string, unknown>)) : [],
      messages: Array.isArray(msgRows[0])
        ? msgRows[0].map((r) => mapMysqlMessage(r as Record<string, unknown>))
        : [],
    };
  }

  const [accounts, projects, milestones, deliverables, invoices, messages] = await Promise.all([
    readJsonArray<ClientPortalAccountRecord>(ACCOUNTS_FILE),
    readJsonArray<ClientProject>(PROJECTS_FILE),
    readJsonArray<ClientMilestone>(MILESTONES_FILE),
    readJsonArray<ClientDeliverable>(DELIVERABLES_FILE),
    readJsonArray<ClientInvoice>(INVOICES_FILE),
    readJsonArray<ClientMessage>(MESSAGES_FILE),
  ]);

  return {
    accounts: accounts.map(toPublicAccount),
    projects,
    milestones,
    deliverables,
    invoices,
    messages,
  };
}

export async function adminCreateProject(input: {
  accountId: string;
  title: string;
  serviceType: string;
  status?: ProjectStatus;
  progressPercent?: number;
  targetLaunchDate?: string;
  summary?: string;
  stagingUrl?: string;
  liveUrl?: string;
}): Promise<ClientProject> {
  const account = await findClientAccountById(input.accountId);
  if (!account) throw new Error('Client portal account not found.');

  const now = new Date().toISOString();
  const project: ClientProject = {
    id: `prj_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
    accountId: account.id,
    code: `CW-PRJ-${Math.floor(100 + Math.random() * 899)}`,
    title: input.title.trim().slice(0, 180),
    serviceType: input.serviceType.trim().slice(0, 120) || 'Custom Website Build',
    status: input.status || 'In Progress',
    progressPercent: Math.max(0, Math.min(100, Math.round(Number(input.progressPercent || 0)))),
    leadEngineer: 'Charles Ramoya · Lead Engineer',
    targetLaunchDate: input.targetLaunchDate?.trim() || null,
    summary: input.summary?.trim() || null,
    stagingUrl: sanitizeSafeHttpUrl(input.stagingUrl),
    liveUrl: sanitizeSafeHttpUrl(input.liveUrl),
    createdAt: now,
    updatedAt: now,
  };

  await insertProjectRecord(project);
  return project;
}

export async function adminAddMilestone(input: {
  projectId: string;
  title: string;
  description?: string;
  dueDate: string;
  status?: MilestoneStatus;
  sequenceOrder?: number;
}): Promise<ClientMilestone> {
  const projects = (await listAllClientPortalWorkspaces()).projects;
  const project = projects.find((p) => p.id === input.projectId);
  if (!project) throw new Error('Project not found.');

  const now = new Date().toISOString();
  const status = input.status || 'Upcoming';
  const milestone: ClientMilestone = {
    id: `mls_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
    projectId: project.id,
    accountId: project.accountId,
    sequenceOrder: Math.max(1, Number(input.sequenceOrder || 1)),
    title: input.title.trim().slice(0, 180),
    description: input.description?.trim() || null,
    dueDate: input.dueDate.trim(),
    status,
    completedAt: status === 'Completed' ? now.slice(0, 10) : null,
    createdAt: now,
    updatedAt: now,
  };
  await insertMilestoneRecord(milestone);
  return milestone;
}

export async function adminUpdateMilestoneStatus(
  milestoneId: string,
  status: MilestoneStatus
): Promise<ClientMilestone> {
  const now = new Date().toISOString();
  const completedAt = status === 'Completed' ? now.slice(0, 10) : null;

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      'UPDATE client_milestones SET status = ?, completed_at = ? WHERE id = ?',
      [status, completedAt, milestoneId]
    );
    const [rows] = await pool.execute('SELECT * FROM client_milestones WHERE id = ? LIMIT 1', [
      milestoneId,
    ]);
    const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
    if (!row) throw new Error('Milestone not found.');
    return mapMysqlMilestone(row);
  }

  const list = await readJsonArray<ClientMilestone>(MILESTONES_FILE);
  const idx = list.findIndex((m) => m.id === milestoneId);
  if (idx < 0) throw new Error('Milestone not found.');
  list[idx] = { ...list[idx], status, completedAt, updatedAt: now };
  await writeJsonArray(MILESTONES_FILE, list);
  return list[idx];
}

export async function adminAddDeliverable(input: {
  projectId: string;
  title: string;
  category: string;
  description?: string;
  previewUrl?: string;
  version?: string;
}): Promise<ClientDeliverable> {
  const projects = (await listAllClientPortalWorkspaces()).projects;
  const project = projects.find((p) => p.id === input.projectId);
  if (!project) throw new Error('Project not found.');

  const now = new Date().toISOString();
  const deliverable: ClientDeliverable = {
    id: `dlv_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
    projectId: project.id,
    accountId: project.accountId,
    title: input.title.trim().slice(0, 180),
    category: input.category.trim().slice(0, 80) || 'Engineering',
    description: input.description?.trim() || null,
    previewUrl: sanitizeSafeHttpUrl(input.previewUrl),
    version: input.version?.trim().slice(0, 24) || 'v1.0',
    status: 'Pending Review',
    clientFeedback: null,
    reviewedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  await insertDeliverableRecord(deliverable);
  return deliverable;
}

export async function adminCreateInvoice(input: {
  projectId: string;
  dueDate: string;
  currency?: string;
  status?: InvoiceStatus;
  lineItems: Array<{ description: string; quantity: number; unitPrice: number }>;
  taxAmount?: number;
  notes?: string;
}): Promise<ClientInvoice> {
  const projects = (await listAllClientPortalWorkspaces()).projects;
  const project = projects.find((p) => p.id === input.projectId);
  if (!project) throw new Error('Project not found.');

  const cleanItems: ClientInvoiceLineItem[] = input.lineItems
    .filter((item) => item.description?.trim() && Number(item.quantity) > 0)
    .map((item) => {
      const quantity = Math.max(1, Number(item.quantity));
      const unitPrice = Math.max(0, Number(item.unitPrice));
      return {
        description: item.description.trim().slice(0, 200),
        quantity,
        unitPrice,
        amount: quantity * unitPrice,
      };
    });

  if (cleanItems.length === 0) {
    throw new Error('At least one valid invoice line item is required.');
  }

  const subtotalAmount = cleanItems.reduce((sum, i) => sum + i.amount, 0);
  const taxAmount = Math.max(0, Number(input.taxAmount || 0));
  const totalAmount = subtotalAmount + taxAmount;
  const now = new Date().toISOString();
  const status = input.status || 'Due';

  const invoice: ClientInvoice = {
    id: `inv_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
    projectId: project.id,
    accountId: project.accountId,
    invoiceNumber: `INV-CW-${Math.floor(1000 + Math.random() * 8999)}`,
    issueDate: now.slice(0, 10),
    dueDate: input.dueDate.trim(),
    currency: (input.currency || 'KES').trim().toUpperCase(),
    subtotalAmount,
    taxAmount,
    totalAmount,
    status,
    paidAt: status === 'Paid' ? now : null,
    paymentMethod: 'M-Pesa / Bank Transfer',
    lineItems: cleanItems,
    notes: input.notes?.trim() || null,
    createdAt: now,
    updatedAt: now,
  };

  await insertInvoiceRecord(invoice);
  return invoice;
}

export async function adminUpdateInvoiceStatus(
  invoiceId: string,
  status: InvoiceStatus
): Promise<ClientInvoice> {
  const now = new Date().toISOString();
  const paidAt = status === 'Paid' ? now : null;

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute('UPDATE client_invoices SET status = ?, paid_at = ? WHERE id = ?', [
      status,
      paidAt,
      invoiceId,
    ]);
    const [rows] = await pool.execute('SELECT * FROM client_invoices WHERE id = ? LIMIT 1', [
      invoiceId,
    ]);
    const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
    if (!row) throw new Error('Invoice not found.');
    return mapMysqlInvoice(row);
  }

  const list = await readJsonArray<ClientInvoice>(INVOICES_FILE);
  const idx = list.findIndex((i) => i.id === invoiceId);
  if (idx < 0) throw new Error('Invoice not found.');
  list[idx] = { ...list[idx], status, paidAt, updatedAt: now };
  await writeJsonArray(INVOICES_FILE, list);
  return list[idx];
}

export async function adminSendTeamMessage(params: {
  projectId: string;
  senderName: string;
  body: string;
}): Promise<ClientMessage> {
  const projects = (await listAllClientPortalWorkspaces()).projects;
  const project = projects.find((p) => p.id === params.projectId);
  if (!project) throw new Error('Project not found.');

  const cleanBody = params.body.trim();
  if (!cleanBody) throw new Error('Message body cannot be empty.');

  const message: ClientMessage = {
    id: `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
    projectId: project.id,
    accountId: project.accountId,
    senderType: 'team',
    senderName: params.senderName.trim() || 'Charles Websites Engineering',
    body: cleanBody.slice(0, 3000),
    readByClient: false,
    readByTeam: true,
    createdAt: new Date().toISOString(),
  };

  await insertMessageRecord(message);
  return message;
}
