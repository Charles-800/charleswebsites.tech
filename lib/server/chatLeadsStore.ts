import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { RowDataPacket } from 'mysql2/promise';
import { ensureMysqlSchema, getMysqlPool } from './db';

export type ChatLeadStatus = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'CONVERTED' | 'ARCHIVED';

export interface ChatLeadRecord {
  id: string;
  referenceNumber: string;
  customerName: string;
  businessName?: string;
  phone: string;
  email?: string;
  serviceRequired: string;
  projectDescription: string;
  estimatedBudget?: string;
  conversationSummary?: string;
  sourceLocale: 'en' | 'sw';
  status: ChatLeadStatus;
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const CHAT_LEADS_FILE = path.join(DATA_DIR, 'chat_leads.json');

interface ChatLeadRow extends RowDataPacket {
  id: string;
  reference_number: string;
  customer_name: string;
  business_name: string | null;
  phone: string;
  email: string | null;
  service_required: string;
  project_description: string;
  estimated_budget: string | null;
  conversation_summary: string | null;
  source_locale: string;
  status: ChatLeadStatus;
  admin_notes: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

function toIsoString(val: Date | string): string {
  if (val instanceof Date) return val.toISOString();
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

function mapRow(row: ChatLeadRow): ChatLeadRecord {
  return {
    id: row.id,
    referenceNumber: row.reference_number,
    customerName: row.customer_name,
    businessName: row.business_name || undefined,
    phone: row.phone,
    email: row.email || undefined,
    serviceRequired: row.service_required,
    projectDescription: row.project_description,
    estimatedBudget: row.estimated_budget || undefined,
    conversationSummary: row.conversation_summary || undefined,
    sourceLocale: row.source_locale === 'sw' ? 'sw' : 'en',
    status: row.status,
    adminNotes: row.admin_notes || undefined,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

async function readJsonLeads(): Promise<ChatLeadRecord[]> {
  try {
    const raw = await fs.readFile(CHAT_LEADS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChatLeadRecord[]) : [];
  } catch {
    return [];
  }
}

async function writeJsonLeads(leads: ChatLeadRecord[]): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(CHAT_LEADS_FILE, JSON.stringify(leads.slice(0, 1000), null, 2), 'utf-8');
}

export async function createChatLead(input: {
  customerName: string;
  businessName?: string;
  phone: string;
  email?: string;
  serviceRequired: string;
  projectDescription: string;
  estimatedBudget?: string;
  conversationSummary?: string;
  sourceLocale?: 'en' | 'sw';
}): Promise<ChatLeadRecord> {
  const now = new Date().toISOString();
  const id = randomUUID();
  const referenceNumber = `CWL-${Date.now().toString(36).toUpperCase()}${Math.random()
    .toString(36)
    .slice(2, 4)
    .toUpperCase()}`;

  const record: ChatLeadRecord = {
    id,
    referenceNumber,
    customerName: input.customerName,
    businessName: input.businessName || undefined,
    phone: input.phone,
    email: input.email || undefined,
    serviceRequired: input.serviceRequired,
    projectDescription: input.projectDescription,
    estimatedBudget: input.estimatedBudget || undefined,
    conversationSummary: input.conversationSummary || undefined,
    sourceLocale: input.sourceLocale === 'sw' ? 'sw' : 'en',
    status: 'NEW',
    createdAt: now,
    updatedAt: now,
  };

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      `INSERT INTO chat_leads (
        id, reference_number, customer_name, business_name, phone, email,
        service_required, project_description, estimated_budget, conversation_summary,
        source_locale, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.id,
        record.referenceNumber,
        record.customerName,
        record.businessName ?? null,
        record.phone,
        record.email ?? null,
        record.serviceRequired,
        record.projectDescription,
        record.estimatedBudget ?? null,
        record.conversationSummary ?? null,
        record.sourceLocale,
        record.status,
      ]
    );
    return record;
  }

  const existing = await readJsonLeads();
  existing.unshift(record);
  await writeJsonLeads(existing);
  return record;
}

export async function listChatLeads(limit = 200): Promise<ChatLeadRecord[]> {
  const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.query<ChatLeadRow[]>(
      `SELECT * FROM chat_leads ORDER BY created_at DESC LIMIT ?`,
      [safeLimit]
    );
    return rows.map(mapRow);
  }

  const leads = await readJsonLeads();
  return leads
    .slice()
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, safeLimit);
}

export async function updateChatLead(
  id: string,
  updates: {
    status?: ChatLeadStatus;
    adminNotes?: string;
  }
): Promise<ChatLeadRecord | null> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const sets: string[] = [];
    const params: Array<string | null> = [];

    if (updates.status) {
      sets.push('status = ?');
      params.push(updates.status);
    }
    if (typeof updates.adminNotes === 'string') {
      sets.push('admin_notes = ?');
      params.push(updates.adminNotes || null);
    }

    if (sets.length === 0) {
      const [rows] = await pool.execute<ChatLeadRow[]>(
        'SELECT * FROM chat_leads WHERE id = ? LIMIT 1',
        [id]
      );
      return rows[0] ? mapRow(rows[0]) : null;
    }

    params.push(id);
    await pool.execute(`UPDATE chat_leads SET ${sets.join(', ')} WHERE id = ?`, params);

    const [rows] = await pool.execute<ChatLeadRow[]>(
      'SELECT * FROM chat_leads WHERE id = ? LIMIT 1',
      [id]
    );
    return rows[0] ? mapRow(rows[0]) : null;
  }

  const leads = await readJsonLeads();
  const idx = leads.findIndex((item) => item.id === id);
  if (idx === -1) return null;

  const updated: ChatLeadRecord = {
    ...leads[idx],
    ...(updates.status ? { status: updates.status } : {}),
    ...(typeof updates.adminNotes === 'string'
      ? { adminNotes: updates.adminNotes || undefined }
      : {}),
    updatedAt: new Date().toISOString(),
  };
  leads[idx] = updated;
  await writeJsonLeads(leads);
  return updated;
}
