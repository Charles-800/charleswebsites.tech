import crypto from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { SITE_CONFIG } from '@/lib/config/site';
import { ensureMysqlSchema, getMysqlPool, withBookingLock } from './db';
import {
  escapeEmailHtml,
  getAdminNotificationEmail,
  getBusinessEmail,
  renderDetailsTable,
  renderEmailLayout,
  sendEmail,
} from './emailService';
import {
  createAppointmentCalendarEvent,
  deleteAppointmentCalendarEvent,
  getCalendarBusySlots,
  isRealGoogleMeetLink,
  updateAppointmentCalendarEvent,
} from './googleCalendar';
import { logAdminActivity } from './adminAuth';

export type AppointmentStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'RESCHEDULED'
  | 'COMPLETED'
  | 'CANCELLED';

export interface ServiceItem {
  id: string;
  name: string;
  nameSw: string;
  description: string;
  descriptionSw: string;
  durationMinutes: number;
  defaultMeetingType: 'online' | 'physical' | 'both';
  isActive: boolean;
}

export interface ClientRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  company?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AppointmentRecord {
  id: string;
  referenceNumber: string;
  clientId: string;
  client?: ClientRecord;
  serviceId: string;
  serviceName?: string;
  appointmentDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  timezone: string;
  meetingType: 'online' | 'physical';
  meetingLink?: string;
  meetingLocation?: string;
  googleEventId?: string;
  status: AppointmentStatus;
  budgetRange?: string;
  projectDescription?: string;
  additionalNotes?: string;
  adminNotes?: string;
  approvedBy?: string | null;
  rejectedBy?: string | null;
  approvedAt?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppointmentSettings {
  workingDays: number[]; // 0=Sun..6=Sat
  startHour: string; // '09:00'
  endHour: string; // '17:00'
  slotDuration: number; // minutes
  bufferMinutes: number; // minutes
  minAdvanceHours: number;
  maxBookingDays: number;
  physicalLocation: string;
  whatsappNumber: string;
  adminNotificationEmail: string;
  businessEmail: string;
}

export interface BlockedDateRecord {
  id: string;
  blockedDate: string;
  reason?: string;
  createdAt: string;
}

export interface BlockedTimeSlotRecord {
  id: string;
  slotDate: string;
  startTime: string;
  endTime: string;
  reason?: string;
  createdAt: string;
}

export interface NotificationLogRecord {
  id: string;
  appointmentId: string;
  recipientEmail: string;
  notificationType: string;
  status: 'sent' | 'failed' | 'skipped';
  errorMessage?: string;
  sentAt: string;
}

export interface TimeSlotOption {
  startTime: string;
  endTime: string;
  available: boolean;
  reason?: string;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const SERVICES_FILE = path.join(DATA_DIR, 'appointment_services.json');
const APPOINTMENTS_FILE = path.join(DATA_DIR, 'appointments.json');
const CLIENTS_FILE = path.join(DATA_DIR, 'appointment_clients.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'appointment_settings.json');
const BLOCKED_DATES_FILE = path.join(DATA_DIR, 'appointment_blocked_dates.json');
const BLOCKED_SLOTS_FILE = path.join(DATA_DIR, 'appointment_blocked_slots.json');
const NOTIFICATIONS_FILE = path.join(DATA_DIR, 'appointment_notifications.json');

const DEFAULT_SERVICES: ServiceItem[] = [
  {
    id: 'website-dev',
    name: 'Website Design and Development',
    nameSw: 'Ubunifu na Ujenzi wa Tovuti',
    description:
      'Custom responsive business websites, landing pages, and web apps built for speed and conversion.',
    descriptionSw:
      'Tovuti za biashara zilizobinafsishwa, kurasa za kutua, na programu za mtandao zenye kasi.',
    durationMinutes: 30,
    defaultMeetingType: 'both',
    isActive: true,
  },
  {
    id: 'graphic-design',
    name: 'Graphic Design',
    nameSw: 'Ubunifu wa Picha na Chapa',
    description:
      'Professional brand identity, logos, marketing posters, and social media graphics.',
    descriptionSw:
      'Utambulisho wa chapa ya kitaalamu, nembo, mabango ya masoko, na picha za mitandao ya kijamii.',
    durationMinutes: 30,
    defaultMeetingType: 'online',
    isActive: true,
  },
  {
    id: 'ai-automation',
    name: 'AI Automation and AI Integration',
    nameSw: 'Uhandisi wa AI na Uotomatishaji',
    description:
      'Grounded AI website assistants, 24/7 lead triage, and operational workflow automation.',
    descriptionSw:
      'Wasaidizi wa AI wa tovuti, uchambuzi wa wateja 24/7, na uotomatishaji wa mifumo ya biashara.',
    durationMinutes: 45,
    defaultMeetingType: 'online',
    isActive: true,
  },
  {
    id: 'custom-software',
    name: 'Custom Software Development',
    nameSw: 'Utengenezaji wa Software Maalum',
    description: 'Bespoke business software, CRM/ERP platforms, and scalable REST APIs.',
    descriptionSw: 'Software maalum za biashara, mifumo ya CRM/ERP, na REST APIs zenye uwezo wa kukua.',
    durationMinutes: 45,
    defaultMeetingType: 'both',
    isActive: true,
  },
  {
    id: 'mobile-apps',
    name: 'Mobile Application Development',
    nameSw: 'Utengenezaji wa Apps za Simu',
    description: 'High-performance Android and iOS mobile applications tailored to your users.',
    descriptionSw:
      'Programu za simu za Android na iOS zenye kasi kubwa zilizoundwa kwa ajili ya watumiaji wako.',
    durationMinutes: 45,
    defaultMeetingType: 'online',
    isActive: true,
  },
  {
    id: 'digital-marketing',
    name: 'Digital Marketing',
    nameSw: 'Masoko ya Kidijitali',
    description: 'Targeted digital growth campaigns, technical SEO, and conversion optimization.',
    descriptionSw: 'Kampeni za ukuaji wa kidijitali, SEO ya kiufundi, na uboreshaji wa mauzo.',
    durationMinutes: 30,
    defaultMeetingType: 'online',
    isActive: true,
  },
  {
    id: 'ecommerce',
    name: 'E-commerce Development',
    nameSw: 'Ujenzi wa Maduka ya Mtandaoni',
    description:
      'Online shopping platforms with product catalogs, shopping carts, and M-Pesa / Paystack checkout.',
    descriptionSw:
      'Mifumo ya maduka ya mtandaoni yenye katalogi za bidhaa, mikokoteni, na malipo ya M-Pesa.',
    durationMinutes: 45,
    defaultMeetingType: 'both',
    isActive: true,
  },
  {
    id: 'general-consultation',
    name: 'General Business Consultation',
    nameSw: 'Ushauri wa Jumla wa Biashara',
    description:
      'Strategic digital advisory session to map out your technology roadmap and growth strategy.',
    descriptionSw:
      'Kikao cha ushauri wa kimkakati wa kidijitali ili kupanga mwongozo wako wa teknolojia na ukuaji.',
    durationMinutes: 30,
    defaultMeetingType: 'both',
    isActive: true,
  },
];

const DEFAULT_SETTINGS: AppointmentSettings = {
  workingDays: [1, 2, 3, 4, 5],
  startHour: '09:00',
  endHour: '17:00',
  slotDuration: 30,
  bufferMinutes: 15,
  minAdvanceHours: 2,
  maxBookingDays: 60,
  physicalLocation: 'Charles Websites Studio, Nairobi, Kenya',
  whatsappNumber: SITE_CONFIG.whatsappNumber || '254184648538',
  adminNotificationEmail: 'ramoyacharles920@gmail.com',
  businessEmail: SITE_CONFIG.email || 'info@charleswebsites.tech',
};

export function normalizeStatus(raw: string | undefined | null): AppointmentStatus {
  const upper = String(raw || 'PENDING').trim().toUpperCase();
  if (upper === 'CONFIRMED' || upper === 'APPROVED') return 'APPROVED';
  if (upper === 'REJECTED') return 'REJECTED';
  if (upper === 'RESCHEDULED') return 'RESCHEDULED';
  if (upper === 'COMPLETED') return 'COMPLETED';
  if (upper === 'CANCELLED') return 'CANCELLED';
  return 'PENDING';
}

export function getNairobiDateTimeParts(date = new Date()): {
  dateStr: string;
  minutesSinceMidnight: number;
  dayOfWeek: number;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const hour = Number(map.hour === '24' ? '0' : map.hour);
  const minute = Number(map.minute);
  const dow = new Date(`${dateStr}T12:00:00+03:00`).getDay();
  return {
    dateStr,
    minutesSinceMidnight: hour * 60 + minute,
    dayOfWeek: dow,
  };
}

export function getDayOfWeekNairobi(dateStr: string): number {
  return new Date(`${dateStr}T12:00:00+03:00`).getDay();
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00+03:00`);
  d.setUTCDate(d.getUTCDate() + days);
  return getNairobiDateTimeParts(d).dateStr;
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function formatMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatPhoneNormalized(phone: string): string {
  return phone.replace(/\D/g, '').slice(-9);
}

function toMysqlDate(val: unknown): string {
  if (val instanceof Date) {
    return getNairobiDateTimeParts(val).dateStr;
  }
  const s = String(val || '');
  return s.includes('T') ? s.split('T')[0] : s.slice(0, 10);
}

function toMysqlDatetime(iso: string): string {
  return new Date(iso).toISOString().slice(0, 19).replace('T', ' ');
}

async function ensureDataDir(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function readJson<T>(filePath: string, fallback: T): Promise<T> {
  try {
    await ensureDataDir();
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(filePath: string, data: unknown): Promise<void> {
  await ensureDataDir();
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

// ======================= SERVICES =======================

export async function getAllServices(includeInactive = true): Promise<ServiceItem[]> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute('SELECT * FROM services ORDER BY id ASC');
    const items = Array.isArray(rows)
      ? rows.map((r) => {
          const row = r as Record<string, unknown>;
          return {
            id: String(row.id),
            name: String(row.name_en),
            nameSw: String(row.name_sw),
            description: String(row.description_en),
            descriptionSw: String(row.description_sw),
            durationMinutes: Number(row.duration_minutes || 30),
            defaultMeetingType:
              row.default_meeting_type === 'online' || row.default_meeting_type === 'physical'
                ? row.default_meeting_type
                : 'both',
            isActive: Boolean(row.is_active),
          } as ServiceItem;
        })
      : [];
    if (items.length > 0) {
      return includeInactive ? items : items.filter((s) => s.isActive);
    }
    // Seed if empty
    for (const s of DEFAULT_SERVICES) {
      await pool.execute(
        `INSERT IGNORE INTO services (id, name_en, name_sw, description_en, description_sw, duration_minutes, default_meeting_type, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [s.id, s.name, s.nameSw, s.description, s.descriptionSw, s.durationMinutes, s.defaultMeetingType, s.isActive]
      );
    }
    return includeInactive ? DEFAULT_SERVICES : DEFAULT_SERVICES.filter((s) => s.isActive);
  }

  const parsed = await readJson<ServiceItem[]>(SERVICES_FILE, []);
  const list = Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_SERVICES;
  if (parsed.length === 0) {
    await writeJson(SERVICES_FILE, DEFAULT_SERVICES).catch(() => {});
  }
  return includeInactive ? list : list.filter((s) => s.isActive);
}

export async function saveServices(services: ServiceItem[]): Promise<ServiceItem[]> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    for (const s of services) {
      await pool.execute(
        `INSERT INTO services (id, name_en, name_sw, description_en, description_sw, duration_minutes, default_meeting_type, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           name_en = VALUES(name_en),
           name_sw = VALUES(name_sw),
           description_en = VALUES(description_en),
           description_sw = VALUES(description_sw),
           duration_minutes = VALUES(duration_minutes),
           default_meeting_type = VALUES(default_meeting_type),
           is_active = VALUES(is_active)`,
        [s.id, s.name, s.nameSw, s.description, s.descriptionSw, s.durationMinutes, s.defaultMeetingType, s.isActive]
      );
    }
    return getAllServices(true);
  }
  await writeJson(SERVICES_FILE, services);
  return services;
}

export async function upsertService(
  service: Partial<ServiceItem> & { id?: string; name: string }
): Promise<ServiceItem> {
  const all = await getAllServices(true);
  const id =
    service.id?.trim() ||
    service.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) ||
    `service-${Date.now().toString(36)}`;
  const existing = all.find((s) => s.id === id);
  const validDurations = [15, 30, 45, 60];
  const rawDuration = Number(service.durationMinutes || existing?.durationMinutes || 30);
  const durationMinutes = validDurations.includes(rawDuration) ? rawDuration : 30;

  const next: ServiceItem = {
    id,
    name: service.name.trim(),
    nameSw: service.nameSw?.trim() || existing?.nameSw || service.name.trim(),
    description: service.description?.trim() || existing?.description || '',
    descriptionSw: service.descriptionSw?.trim() || existing?.descriptionSw || service.description?.trim() || '',
    durationMinutes,
    defaultMeetingType:
      service.defaultMeetingType === 'online' ||
      service.defaultMeetingType === 'physical' ||
      service.defaultMeetingType === 'both'
        ? service.defaultMeetingType
        : existing?.defaultMeetingType || 'both',
    isActive: service.isActive !== undefined ? Boolean(service.isActive) : existing?.isActive ?? true,
  };

  const updatedList = existing
    ? all.map((s) => (s.id === id ? next : s))
    : [...all, next];
  await saveServices(updatedList);
  return next;
}

export async function deleteService(serviceId: string): Promise<boolean> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [apps] = await pool.execute(
      'SELECT COUNT(*) AS cnt FROM appointments WHERE service_id = ?',
      [serviceId]
    );
    const cnt = Number((Array.isArray(apps) ? (apps[0] as { cnt?: number })?.cnt : 0) || 0);
    if (cnt > 0) {
      await pool.execute('UPDATE services SET is_active = FALSE WHERE id = ?', [serviceId]);
      return true;
    }
    const [res] = await pool.execute('DELETE FROM services WHERE id = ?', [serviceId]);
    return Boolean((res as { affectedRows?: number }).affectedRows);
  }

  const all = await getAllServices(true);
  const filtered = all.filter((s) => s.id !== serviceId);
  if (filtered.length === all.length) return false;
  await writeJson(SERVICES_FILE, filtered);
  return true;
}

// ======================= SETTINGS =======================

export async function getAppointmentSettings(): Promise<AppointmentSettings> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute('SELECT setting_key, setting_value FROM appointment_settings');
    const map: Record<string, string> = {};
    if (Array.isArray(rows)) {
      for (const r of rows) {
        const row = r as { setting_key: string; setting_value: string };
        map[row.setting_key] = row.setting_value;
      }
    }
    const workingDays = map.working_days
      ? map.working_days
          .split(',')
          .map((n) => Number(n.trim()))
          .filter((n) => !Number.isNaN(n) && n >= 0 && n <= 6)
      : DEFAULT_SETTINGS.workingDays;

    return {
      workingDays: workingDays.length > 0 ? workingDays : DEFAULT_SETTINGS.workingDays,
      startHour: map.start_hour || DEFAULT_SETTINGS.startHour,
      endHour: map.end_hour || DEFAULT_SETTINGS.endHour,
      slotDuration: Number(map.slot_duration || DEFAULT_SETTINGS.slotDuration),
      bufferMinutes: Number(map.buffer_minutes ?? DEFAULT_SETTINGS.bufferMinutes),
      minAdvanceHours: Number(map.min_advance_hours ?? DEFAULT_SETTINGS.minAdvanceHours),
      maxBookingDays: Number(map.max_booking_days ?? DEFAULT_SETTINGS.maxBookingDays),
      physicalLocation: map.physical_location || DEFAULT_SETTINGS.physicalLocation,
      whatsappNumber: map.whatsapp_number || DEFAULT_SETTINGS.whatsappNumber,
      adminNotificationEmail: map.admin_notification_email || getAdminNotificationEmail(),
      businessEmail: map.business_email || getBusinessEmail(),
    };
  }

  const parsed = await readJson<Partial<AppointmentSettings>>(SETTINGS_FILE, {});
  return { ...DEFAULT_SETTINGS, ...parsed };
}

export async function saveAppointmentSettings(
  updates: Partial<AppointmentSettings>,
  adminId?: string
): Promise<AppointmentSettings> {
  const current = await getAppointmentSettings();
  const next: AppointmentSettings = {
    ...current,
    ...updates,
    workingDays: Array.isArray(updates.workingDays)
      ? updates.workingDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : current.workingDays,
    slotDuration: updates.slotDuration ? Number(updates.slotDuration) : current.slotDuration,
    bufferMinutes:
      updates.bufferMinutes !== undefined ? Math.max(0, Number(updates.bufferMinutes)) : current.bufferMinutes,
    minAdvanceHours:
      updates.minAdvanceHours !== undefined
        ? Math.max(0, Number(updates.minAdvanceHours))
        : current.minAdvanceHours,
    maxBookingDays:
      updates.maxBookingDays !== undefined
        ? Math.max(1, Math.min(365, Number(updates.maxBookingDays)))
        : current.maxBookingDays,
  };

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const pairs: Array<[string, string]> = [
      ['working_days', next.workingDays.join(',')],
      ['start_hour', next.startHour],
      ['end_hour', next.endHour],
      ['slot_duration', String(next.slotDuration)],
      ['buffer_minutes', String(next.bufferMinutes)],
      ['min_advance_hours', String(next.minAdvanceHours)],
      ['max_booking_days', String(next.maxBookingDays)],
      ['physical_location', next.physicalLocation],
      ['whatsapp_number', next.whatsappNumber],
      ['admin_notification_email', next.adminNotificationEmail],
      ['business_email', next.businessEmail],
    ];
    for (const [k, v] of pairs) {
      await pool.execute(
        `INSERT INTO appointment_settings (setting_key, setting_value)
         VALUES (?, ?)
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
        [k, v]
      );
    }
  } else {
    await writeJson(SETTINGS_FILE, next);
  }

  if (adminId) {
    await logAdminActivity(
      adminId,
      'SETTINGS_UPDATED',
      `Updated availability hours (${next.startHour}-${next.endHour}), buffer (${next.bufferMinutes}m), location (${next.physicalLocation}).`
    );
  }
  return next;
}

// ======================= BLOCKED DATES & TIME SLOTS =======================

export async function getBlockedDateRecords(): Promise<BlockedDateRecord[]> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute('SELECT * FROM blocked_dates ORDER BY blocked_date ASC');
    return Array.isArray(rows)
      ? rows.map((r) => {
          const row = r as Record<string, unknown>;
          return {
            id: String(row.id),
            blockedDate: toMysqlDate(row.blocked_date),
            reason: row.reason ? String(row.reason) : undefined,
            createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
          };
        })
      : [];
  }

  const raw = await readJson<Array<BlockedDateRecord | string>>(BLOCKED_DATES_FILE, []);
  return raw.map((item) =>
    typeof item === 'string'
      ? { id: `blk_${item}`, blockedDate: item, createdAt: new Date().toISOString() }
      : item
  );
}

export async function getBlockedDates(): Promise<string[]> {
  const records = await getBlockedDateRecords();
  return records.map((r) => r.blockedDate);
}

export async function addBlockedDate(
  date: string,
  reason?: string,
  adminId?: string
): Promise<BlockedDateRecord> {
  const cleanDate = date.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error('Invalid date format. Expected YYYY-MM-DD.');
  }

  const record: BlockedDateRecord = {
    id: `blk_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    blockedDate: cleanDate,
    reason: reason?.trim() || 'Unavailable (Blocked by Administrator)',
    createdAt: new Date().toISOString(),
  };

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      `INSERT INTO blocked_dates (id, blocked_date, reason)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE reason = VALUES(reason)`,
      [record.id, record.blockedDate, record.reason || null]
    );
  } else {
    const existing = await getBlockedDateRecords();
    const filtered = existing.filter((d) => d.blockedDate !== cleanDate);
    filtered.push(record);
    await writeJson(BLOCKED_DATES_FILE, filtered);
  }

  if (adminId) {
    await logAdminActivity(adminId, 'DATE_BLOCKED', `Blocked date ${cleanDate}${reason ? `: ${reason}` : ''}.`);
  }
  return record;
}

export async function removeBlockedDate(dateOrId: string, adminId?: string): Promise<boolean> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [res] = await pool.execute(
      'DELETE FROM blocked_dates WHERE id = ? OR blocked_date = ?',
      [dateOrId, dateOrId]
    );
    const removed = Boolean((res as { affectedRows?: number }).affectedRows);
    if (removed && adminId) {
      await logAdminActivity(adminId, 'DATE_UNBLOCKED', `Unblocked date (${dateOrId}).`);
    }
    return removed;
  }

  const existing = await getBlockedDateRecords();
  const filtered = existing.filter((d) => d.id !== dateOrId && d.blockedDate !== dateOrId);
  if (filtered.length === existing.length) return false;
  await writeJson(BLOCKED_DATES_FILE, filtered);
  if (adminId) {
    await logAdminActivity(adminId, 'DATE_UNBLOCKED', `Unblocked date (${dateOrId}).`);
  }
  return true;
}

export async function getBlockedTimeSlots(date?: string): Promise<BlockedTimeSlotRecord[]> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = date
      ? await pool.execute('SELECT * FROM blocked_time_slots WHERE slot_date = ? ORDER BY start_time ASC', [date])
      : await pool.execute('SELECT * FROM blocked_time_slots ORDER BY slot_date ASC, start_time ASC');
    return Array.isArray(rows)
      ? rows.map((r) => {
          const row = r as Record<string, unknown>;
          return {
            id: String(row.id),
            slotDate: toMysqlDate(row.slot_date),
            startTime: String(row.start_time),
            endTime: String(row.end_time),
            reason: row.reason ? String(row.reason) : undefined,
            createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
          };
        })
      : [];
  }

  const all = await readJson<BlockedTimeSlotRecord[]>(BLOCKED_SLOTS_FILE, []);
  return date ? all.filter((s) => s.slotDate === date) : all;
}

export async function addBlockedTimeSlot(
  input: { slotDate: string; startTime: string; endTime: string; reason?: string },
  adminId?: string
): Promise<BlockedTimeSlotRecord> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.slotDate)) throw new Error('Invalid slot date.');
  if (!/^\d{2}:\d{2}$/.test(input.startTime) || !/^\d{2}:\d{2}$/.test(input.endTime)) {
    throw new Error('Invalid time format (HH:mm).');
  }
  if (input.endTime <= input.startTime) {
    throw new Error('End time must be after start time.');
  }

  const record: BlockedTimeSlotRecord = {
    id: `bslot_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    slotDate: input.slotDate,
    startTime: input.startTime,
    endTime: input.endTime,
    reason: input.reason?.trim() || 'Blocked slot',
    createdAt: new Date().toISOString(),
  };

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      `INSERT INTO blocked_time_slots (id, slot_date, start_time, end_time, reason)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE end_time = VALUES(end_time), reason = VALUES(reason)`,
      [record.id, record.slotDate, record.startTime, record.endTime, record.reason || null]
    );
  } else {
    const all = await getBlockedTimeSlots();
    const filtered = all.filter(
      (s) => !(s.slotDate === record.slotDate && s.startTime === record.startTime)
    );
    filtered.push(record);
    await writeJson(BLOCKED_SLOTS_FILE, filtered);
  }

  if (adminId) {
    await logAdminActivity(
      adminId,
      'SLOT_BLOCKED',
      `Blocked time slot ${record.slotDate} ${record.startTime}-${record.endTime}.`
    );
  }
  return record;
}

export async function removeBlockedTimeSlot(id: string, adminId?: string): Promise<boolean> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [res] = await pool.execute('DELETE FROM blocked_time_slots WHERE id = ?', [id]);
    const ok = Boolean((res as { affectedRows?: number }).affectedRows);
    if (ok && adminId) await logAdminActivity(adminId, 'SLOT_UNBLOCKED', `Unblocked time slot (${id}).`);
    return ok;
  }

  const all = await getBlockedTimeSlots();
  const filtered = all.filter((s) => s.id !== id);
  if (filtered.length === all.length) return false;
  await writeJson(BLOCKED_SLOTS_FILE, filtered);
  if (adminId) await logAdminActivity(adminId, 'SLOT_UNBLOCKED', `Unblocked time slot (${id}).`);
  return true;
}

// ======================= CLIENTS =======================

export async function getAllClients(): Promise<ClientRecord[]> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute('SELECT * FROM clients ORDER BY updated_at DESC');
    return Array.isArray(rows)
      ? rows.map((r) => {
          const row = r as Record<string, unknown>;
          return {
            id: String(row.id),
            fullName: String(row.full_name),
            email: String(row.email),
            phone: String(row.phone),
            company: row.company ? String(row.company) : undefined,
            notes: row.notes ? String(row.notes) : undefined,
            createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
            updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : undefined,
          };
        })
      : [];
  }

  return readJson<ClientRecord[]>(CLIENTS_FILE, []);
}

async function upsertClientRecord(input: {
  fullName: string;
  email: string;
  phone: string;
  company?: string;
}): Promise<ClientRecord> {
  const cleanEmail = input.email.trim().toLowerCase();
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [existingRows] = await pool.execute('SELECT * FROM clients WHERE LOWER(email) = ? LIMIT 1', [
      cleanEmail,
    ]);
    const existing = Array.isArray(existingRows)
      ? (existingRows[0] as Record<string, unknown> | undefined)
      : undefined;

    if (existing) {
      const id = String(existing.id);
      await pool.execute(
        'UPDATE clients SET full_name = ?, phone = ?, company = ? WHERE id = ?',
        [input.fullName.trim(), input.phone.trim(), input.company?.trim() || null, id]
      );
      return {
        id,
        fullName: input.fullName.trim(),
        email: cleanEmail,
        phone: input.phone.trim(),
        company: input.company?.trim() || undefined,
        notes: existing.notes ? String(existing.notes) : undefined,
        createdAt: existing.created_at
          ? new Date(String(existing.created_at)).toISOString()
          : new Date().toISOString(),
      };
    }

    const id = `cli_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    await pool.execute(
      'INSERT INTO clients (id, full_name, email, phone, company) VALUES (?, ?, ?, ?, ?)',
      [id, input.fullName.trim(), cleanEmail, input.phone.trim(), input.company?.trim() || null]
    );
    return {
      id,
      fullName: input.fullName.trim(),
      email: cleanEmail,
      phone: input.phone.trim(),
      company: input.company?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
  }

  const clients = await getAllClients();
  const idx = clients.findIndex((c) => c.email.toLowerCase() === cleanEmail);
  const now = new Date().toISOString();
  if (idx >= 0) {
    const updated: ClientRecord = {
      ...clients[idx],
      fullName: input.fullName.trim(),
      email: cleanEmail,
      phone: input.phone.trim(),
      company: input.company?.trim() || clients[idx].company,
      updatedAt: now,
    };
    clients[idx] = updated;
    await writeJson(CLIENTS_FILE, clients);
    return updated;
  }

  const created: ClientRecord = {
    id: `cli_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
    fullName: input.fullName.trim(),
    email: cleanEmail,
    phone: input.phone.trim(),
    company: input.company?.trim() || undefined,
    createdAt: now,
    updatedAt: now,
  };
  clients.unshift(created);
  await writeJson(CLIENTS_FILE, clients);
  return created;
}

export async function updateClientNotes(
  clientId: string,
  notes: string,
  adminId?: string
): Promise<ClientRecord | null> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute('UPDATE clients SET notes = ? WHERE id = ?', [notes, clientId]);
    const clients = await getAllClients();
    const found = clients.find((c) => c.id === clientId) || null;
    if (found && adminId) {
      await logAdminActivity(adminId, 'CLIENT_NOTES_UPDATED', `Updated notes for client ${found.fullName}.`);
    }
    return found;
  }

  const clients = await getAllClients();
  const idx = clients.findIndex((c) => c.id === clientId);
  if (idx < 0) return null;
  clients[idx] = { ...clients[idx], notes, updatedAt: new Date().toISOString() };
  await writeJson(CLIENTS_FILE, clients);
  if (adminId) {
    await logAdminActivity(
      adminId,
      'CLIENT_NOTES_UPDATED',
      `Updated notes for client ${clients[idx].fullName}.`
    );
  }
  return clients[idx];
}

// ======================= APPOINTMENTS =======================

function mapMysqlAppointment(row: Record<string, unknown>): AppointmentRecord {
  const client: ClientRecord | undefined = row.c_id
    ? {
        id: String(row.c_id),
        fullName: String(row.c_full_name || 'Client'),
        email: String(row.c_email || ''),
        phone: String(row.c_phone || ''),
        company: row.c_company ? String(row.c_company) : undefined,
        notes: row.c_notes ? String(row.c_notes) : undefined,
        createdAt: row.c_created_at
          ? new Date(String(row.c_created_at)).toISOString()
          : new Date().toISOString(),
      }
    : undefined;

  return {
    id: String(row.id),
    referenceNumber: String(row.reference_number),
    clientId: String(row.client_id),
    client,
    serviceId: String(row.service_id),
    serviceName: row.s_name_en ? String(row.s_name_en) : undefined,
    appointmentDate: toMysqlDate(row.appointment_date),
    startTime: String(row.start_time),
    endTime: String(row.end_time),
    timezone: String(row.timezone || 'Africa/Nairobi'),
    meetingType: row.meeting_type === 'physical' ? 'physical' : 'online',
    meetingLink: row.meeting_link ? String(row.meeting_link) : undefined,
    meetingLocation: row.meeting_location ? String(row.meeting_location) : undefined,
    googleEventId: row.google_event_id ? String(row.google_event_id) : undefined,
    status: normalizeStatus(row.status as string),
    budgetRange: row.budget_range ? String(row.budget_range) : undefined,
    projectDescription: row.project_description ? String(row.project_description) : undefined,
    additionalNotes: row.additional_notes ? String(row.additional_notes) : undefined,
    adminNotes: row.admin_notes ? String(row.admin_notes) : undefined,
    approvedBy: row.approved_by ? String(row.approved_by) : null,
    rejectedBy: row.rejected_by ? String(row.rejected_by) : null,
    approvedAt: row.approved_at ? new Date(String(row.approved_at)).toISOString() : null,
    rejectedAt: row.rejected_at ? new Date(String(row.rejected_at)).toISOString() : null,
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : null,
    createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : new Date().toISOString(),
  };
}

export async function getAllAppointments(): Promise<AppointmentRecord[]> {
  const services = await getAllServices(true);
  const serviceMap = new Map(services.map((s) => [s.id, s.name]));

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute(
      `SELECT a.*,
              c.id AS c_id, c.full_name AS c_full_name, c.email AS c_email, c.phone AS c_phone, c.company AS c_company, c.notes AS c_notes, c.created_at AS c_created_at,
              s.name_en AS s_name_en
       FROM appointments a
       LEFT JOIN clients c ON c.id = a.client_id
       LEFT JOIN services s ON s.id = a.service_id
       ORDER BY a.appointment_date DESC, a.start_time DESC, a.created_at DESC`
    );
    return Array.isArray(rows)
      ? rows.map((r) => mapMysqlAppointment(r as Record<string, unknown>))
      : [];
  }

  const raw = await readJson<AppointmentRecord[]>(APPOINTMENTS_FILE, []);
  const clients = await getAllClients();
  return raw
    .map((app) => ({
      ...app,
      status: normalizeStatus(app.status),
      serviceName: app.serviceName || serviceMap.get(app.serviceId) || app.serviceId,
      client:
        app.client ||
        clients.find((c) => c.id === app.clientId) || {
          id: app.clientId,
          fullName: 'Client',
          email: '',
          phone: '',
          createdAt: app.createdAt || new Date().toISOString(),
        },
    }))
    .sort((a, b) =>
      `${b.appointmentDate} ${b.startTime} ${b.createdAt}`.localeCompare(
        `${a.appointmentDate} ${a.startTime} ${a.createdAt}`
      )
    );
}

export async function saveAppointments(appointments: AppointmentRecord[]): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    for (const app of appointments) {
      await pool.execute(
        `UPDATE appointments SET
           appointment_date = ?, start_time = ?, end_time = ?, meeting_type = ?,
           meeting_link = ?, meeting_location = ?, google_event_id = ?,
           status = ?, admin_notes = ?, rejection_reason = ?,
           approved_by = ?, rejected_by = ?, approved_at = ?, rejected_at = ?
         WHERE id = ?`,
        [
          app.appointmentDate,
          app.startTime,
          app.endTime,
          app.meetingType,
          app.meetingLink || null,
          app.meetingLocation || null,
          app.googleEventId || null,
          normalizeStatus(app.status),
          app.adminNotes || null,
          app.rejectionReason || null,
          app.approvedBy || null,
          app.rejectedBy || null,
          app.approvedAt ? toMysqlDatetime(app.approvedAt) : null,
          app.rejectedAt ? toMysqlDatetime(app.rejectedAt) : null,
          app.id,
        ]
      );
    }
    return;
  }

  await writeJson(APPOINTMENTS_FILE, appointments);
}

export async function getAppointmentById(id: string): Promise<AppointmentRecord | null> {
  const all = await getAllAppointments();
  return all.find((a) => a.id === id) || null;
}

export async function getAppointmentByReference(ref: string): Promise<AppointmentRecord | null> {
  const clean = ref.trim().toUpperCase();
  const all = await getAllAppointments();
  return all.find((a) => a.referenceNumber.toUpperCase() === clean) || null;
}

export async function lookupClientAppointmentStatus(
  referenceNumber: string,
  emailOrPhone: string
): Promise<{
  referenceNumber: string;
  clientName: string;
  serviceName: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  timezone: string;
  meetingType: 'online' | 'physical';
  meetingLink?: string;
  meetingLocation?: string;
  status: AppointmentStatus;
  rejectionReason?: string | null;
  createdAt: string;
  updatedAt: string;
} | null> {
  const ref = referenceNumber.trim().toUpperCase();
  const contact = emailOrPhone.trim().toLowerCase();
  if (!ref || !contact) return null;

  const app = await getAppointmentByReference(ref);
  if (!app || !app.client) return null;

  const emailMatches = app.client.email.trim().toLowerCase() === contact;
  const inputDigits = formatPhoneNormalized(contact);
  const storedDigits = formatPhoneNormalized(app.client.phone);
  const phoneMatches = inputDigits.length >= 9 && storedDigits === inputDigits;

  if (!emailMatches && !phoneMatches) return null;

  const services = await getAllServices(true);
  const serviceName =
    services.find((s) => s.id === app.serviceId)?.name || app.serviceName || app.serviceId;

  return {
    referenceNumber: app.referenceNumber,
    clientName: app.client.fullName,
    serviceName,
    appointmentDate: app.appointmentDate,
    startTime: app.startTime,
    endTime: app.endTime,
    timezone: app.timezone,
    meetingType: app.meetingType,
    meetingLink: app.status === 'APPROVED' || app.status === 'RESCHEDULED' ? app.meetingLink : undefined,
    meetingLocation: app.meetingLocation,
    status: app.status,
    rejectionReason: app.status === 'REJECTED' ? app.rejectionReason : null,
    createdAt: app.createdAt,
    updatedAt: app.updatedAt,
  };
}

// ======================= SLOT AVAILABILITY =======================

export async function getAvailableSlotsForDate(
  date: string,
  serviceId?: string,
  ignoreAppointmentId?: string
): Promise<{
  date: string;
  blocked: boolean;
  reason?: string;
  slots: TimeSlotOption[];
  settings: AppointmentSettings;
}> {
  const settings = await getAppointmentSettings();
  const services = await getAllServices(true);
  const selectedService = services.find((s) => s.id === serviceId) || services[0];
  const duration = selectedService?.durationMinutes || settings.slotDuration || 30;
  const buffer = settings.bufferMinutes || 0;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { date, blocked: true, reason: 'Invalid date', slots: [], settings };
  }

  const nairobiNow = getNairobiDateTimeParts();
  if (date < nairobiNow.dateStr) {
    return { date, blocked: true, reason: 'Past date cannot be booked', slots: [], settings };
  }

  const maxDate = addDaysToDateStr(nairobiNow.dateStr, settings.maxBookingDays || 60);
  if (date > maxDate) {
    return {
      date,
      blocked: true,
      reason: `Bookings are limited to ${settings.maxBookingDays} days in advance`,
      slots: [],
      settings,
    };
  }

  const dow = getDayOfWeekNairobi(date);
  if (!settings.workingDays.includes(dow)) {
    return { date, blocked: true, reason: 'Non-working day', slots: [], settings };
  }

  const blockedDates = await getBlockedDates();
  if (blockedDates.includes(date)) {
    return { date, blocked: true, reason: 'Date blocked by administrator', slots: [], settings };
  }

  const startMins = parseMinutes(settings.startHour || '09:00');
  const endMins = parseMinutes(settings.endHour || '17:00');
  const step = Math.max(15, duration + buffer);

  const [allApps, blockedSlots, calendarBusy] = await Promise.all([
    getAllAppointments(),
    getBlockedTimeSlots(date),
    getCalendarBusySlots(date),
  ]);

  const activeDayApps = allApps.filter(
    (a) =>
      a.id !== ignoreAppointmentId &&
      a.appointmentDate === date &&
      a.status !== 'CANCELLED' &&
      a.status !== 'REJECTED'
  );

  const minAdvanceMins = (settings.minAdvanceHours || 0) * 60;
  const slots: TimeSlotOption[] = [];

  for (let current = startMins; current + duration <= endMins; current += step) {
    const slotStart = formatMinutes(current);
    const slotEnd = formatMinutes(current + duration);

    let unavailableReason: string | undefined;

    if (date === nairobiNow.dateStr && current < nairobiNow.minutesSinceMidnight + minAdvanceMins) {
      unavailableReason = 'Too close to current time or in the past';
    }

    if (!unavailableReason) {
      const overlapsBlockedSlot = blockedSlots.some(
        (bs) => !(slotEnd <= bs.startTime || slotStart >= bs.endTime)
      );
      if (overlapsBlockedSlot) {
        unavailableReason = 'Blocked by administrator';
      }
    }

    if (!unavailableReason) {
      const overlapsApp = activeDayApps.some((app) => {
        const appStart = parseMinutes(app.startTime);
        const appEndWithBuffer = parseMinutes(app.endTime) + buffer;
        return !(current + duration <= appStart - buffer || current >= appEndWithBuffer);
      });
      if (overlapsApp) {
        unavailableReason = 'Already booked';
      }
    }

    if (!unavailableReason && calendarBusy.length > 0) {
      const overlapsCalendar = calendarBusy.some(
        (b) => !(current + duration <= b.startMinutes || current >= b.endMinutes)
      );
      if (overlapsCalendar) {
        unavailableReason = 'Busy on Google Calendar';
      }
    }

    slots.push({
      startTime: slotStart,
      endTime: slotEnd,
      available: !unavailableReason,
      reason: unavailableReason,
    });
  }

  return { date, blocked: false, slots, settings };
}

export async function getMonthAvailability(
  yearMonth: string, // YYYY-MM
  serviceId?: string
): Promise<{
  month: string;
  timezone: string;
  workingDays: number[];
  dates: Array<{
    date: string;
    available: boolean;
    availableSlotCount: number;
    reason?: string;
  }>;
}> {
  if (!/^\d{4}-\d{2}$/.test(yearMonth)) {
    throw new Error('Invalid month format. Expected YYYY-MM.');
  }

  const [year, month] = yearMonth.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const settings = await getAppointmentSettings();
  const services = await getAllServices(true);
  const selectedService = services.find((s) => s.id === serviceId) || services[0];
  const duration = selectedService?.durationMinutes || settings.slotDuration || 30;
  const buffer = settings.bufferMinutes || 0;
  const step = Math.max(15, duration + buffer);
  const startMins = parseMinutes(settings.startHour || '09:00');
  const endMins = parseMinutes(settings.endHour || '17:00');
  const minAdvanceMins = (settings.minAdvanceHours || 0) * 60;

  const nairobiNow = getNairobiDateTimeParts();
  const maxDate = addDaysToDateStr(nairobiNow.dateStr, settings.maxBookingDays || 60);
  const [blockedDates, allBlockedSlots, allApps] = await Promise.all([
    getBlockedDates(),
    getBlockedTimeSlots(),
    getAllAppointments(),
  ]);

  const dates: Array<{
    date: string;
    available: boolean;
    availableSlotCount: number;
    reason?: string;
  }> = [];

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${yearMonth}-${String(day).padStart(2, '0')}`;
    if (dateStr < nairobiNow.dateStr) {
      dates.push({ date: dateStr, available: false, availableSlotCount: 0, reason: 'Past date' });
      continue;
    }
    if (dateStr > maxDate) {
      dates.push({ date: dateStr, available: false, availableSlotCount: 0, reason: 'Outside window' });
      continue;
    }
    if (!settings.workingDays.includes(getDayOfWeekNairobi(dateStr))) {
      dates.push({ date: dateStr, available: false, availableSlotCount: 0, reason: 'Non-working day' });
      continue;
    }
    if (blockedDates.includes(dateStr)) {
      dates.push({ date: dateStr, available: false, availableSlotCount: 0, reason: 'Blocked' });
      continue;
    }

    const dayApps = allApps.filter(
      (a) =>
        a.appointmentDate === dateStr &&
        a.status !== 'CANCELLED' &&
        a.status !== 'REJECTED'
    );
    const dayBlockedSlots = allBlockedSlots.filter((b) => b.slotDate === dateStr);

    let freeCount = 0;
    for (let current = startMins; current + duration <= endMins; current += step) {
      const slotStart = formatMinutes(current);
      const slotEnd = formatMinutes(current + duration);
      if (dateStr === nairobiNow.dateStr && current < nairobiNow.minutesSinceMidnight + minAdvanceMins) {
        continue;
      }
      if (dayBlockedSlots.some((bs) => !(slotEnd <= bs.startTime || slotStart >= bs.endTime))) {
        continue;
      }
      const overlaps = dayApps.some((app) => {
        const appStart = parseMinutes(app.startTime);
        const appEndWithBuffer = parseMinutes(app.endTime) + buffer;
        return !(current + duration <= appStart - buffer || current >= appEndWithBuffer);
      });
      if (!overlaps) freeCount += 1;
    }

    dates.push({
      date: dateStr,
      available: freeCount > 0,
      availableSlotCount: freeCount,
      reason: freeCount === 0 ? 'Fully booked' : undefined,
    });
  }

  return {
    month: yearMonth,
    timezone: 'Africa/Nairobi',
    workingDays: settings.workingDays,
    dates,
  };
}

// ======================= NOTIFICATIONS =======================

export async function getNotificationLogs(limit = 100): Promise<NotificationLogRecord[]> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const safeLimit = Math.max(1, Math.min(300, Math.floor(limit)));
    const [rows] = await pool.execute(
      `SELECT * FROM appointment_notifications ORDER BY sent_at DESC LIMIT ${safeLimit}`
    );
    return Array.isArray(rows)
      ? rows.map((r) => {
          const row = r as Record<string, unknown>;
          return {
            id: String(row.id),
            appointmentId: String(row.appointment_id),
            recipientEmail: String(row.recipient_email),
            notificationType: String(row.notification_type),
            status:
              row.status === 'failed' || row.status === 'skipped' ? row.status : 'sent',
            errorMessage: row.error_message ? String(row.error_message) : undefined,
            sentAt: row.sent_at ? new Date(String(row.sent_at)).toISOString() : new Date().toISOString(),
          };
        })
      : [];
  }

  const all = await readJson<NotificationLogRecord[]>(NOTIFICATIONS_FILE, []);
  return all.slice(0, limit);
}

async function recordNotification(entry: Omit<NotificationLogRecord, 'id' | 'sentAt'>): Promise<void> {
  const full: NotificationLogRecord = {
    id: `ntf_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
    ...entry,
    sentAt: new Date().toISOString(),
  };

  try {
    const pool = getMysqlPool();
    if (pool) {
      await ensureMysqlSchema();
      await pool.execute(
        `INSERT INTO appointment_notifications (id, appointment_id, recipient_email, notification_type, status, error_message)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE status = VALUES(status), error_message = VALUES(error_message), sent_at = NOW()`,
        [
          full.id,
          full.appointmentId,
          full.recipientEmail,
          full.notificationType,
          full.status,
          full.errorMessage || null,
        ]
      );
      return;
    }

    const existing = await readJson<NotificationLogRecord[]>(NOTIFICATIONS_FILE, []);
    const filtered = existing.filter(
      (n) =>
        !(n.appointmentId === full.appointmentId && n.notificationType === full.notificationType)
    );
    filtered.unshift(full);
    await writeJson(NOTIFICATIONS_FILE, filtered.slice(0, 500));
  } catch (err) {
    console.error('Notification log save failed:', err);
  }
}

async function deliverAndLogEmail(params: {
  appointmentId: string;
  notificationType: string;
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
}): Promise<boolean> {
  const res = await sendEmail({
    to: params.to,
    subject: params.subject,
    html: params.html,
    replyTo: params.replyTo,
  });

  await recordNotification({
    appointmentId: params.appointmentId,
    recipientEmail: params.to,
    notificationType: params.notificationType,
    status: res.sent ? 'sent' : res.provider === 'none' ? 'skipped' : 'failed',
    errorMessage: res.error,
  });

  return res.sent;
}

function getStatusCheckLink(referenceNumber: string): string {
  const base =
    process.env.APP_URL?.replace(/\/$/, '') ||
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') ||
    'https://charleswebsites.tech';
  return `${base}/appointment-status?ref=${encodeURIComponent(referenceNumber)}`;
}

function normalizeMeetingLink(url?: string | null): string | undefined {
  if (!isRealGoogleMeetLink(url)) return undefined;
  return url!.trim();
}

function renderMeetButtonHtml(meetLink?: string): string {
  const safeUrl = normalizeMeetingLink(meetLink);
  if (!safeUrl) return '';
  const escaped = escapeEmailHtml(safeUrl);
  return `
    <div style="margin:18px 0;padding:16px;border-radius:12px;background-color:#F5F3FF;border:1px solid #DDD6FE;">
      <p style="margin:0 0 10px 0;font-size:13px;font-weight:700;color:#4C1D95;">Google Meet Video Consultation Ready</p>
      <p style="margin:0 0 12px 0;">
        <a href="${escaped}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 22px;border-radius:10px;background-color:#7137D8;color:#FFFFFF;font-size:13px;font-weight:700;text-decoration:none;">
          Join Google Meet Consultation
        </a>
      </p>
      <p style="margin:0;font-size:12px;color:#5B21B6;word-break:break-all;">Direct link: <a href="${escaped}" style="color:#7137D8;">${escaped}</a></p>
    </div>
  `;
}

// ======================= BOOKING CREATION & ACTIONS =======================

export class BookingConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BookingConflictError';
  }
}

export async function createAppointment(data: {
  fullName: string;
  email: string;
  phone: string;
  company?: string;
  serviceId: string;
  appointmentDate: string;
  startTime: string;
  meetingType: 'online' | 'physical';
  budgetRange?: string;
  projectDescription?: string;
  additionalNotes?: string;
  initialStatus?: AppointmentStatus;
  createdByAdminId?: string;
  googleAccessToken?: string;
}): Promise<AppointmentRecord> {
  return withBookingLock(async () => {
    const settings = await getAppointmentSettings();
    const services = await getAllServices(true);
    const service = services.find((s) => s.id === data.serviceId);
    if (!service || !service.isActive) {
      throw new Error('Selected consultation service is unavailable.');
    }

    // Re-check real-time availability immediately before saving
    const avail = await getAvailableSlotsForDate(data.appointmentDate, service.id);
    if (avail.blocked) {
      throw new BookingConflictError(avail.reason || 'Selected date is unavailable.');
    }

    const matchingSlot = avail.slots.find((s) => s.startTime === data.startTime);
    if (!matchingSlot || !matchingSlot.available) {
      throw new BookingConflictError(
        matchingSlot?.reason || 'The selected time slot is no longer available. Please pick another slot.'
      );
    }

    const client = await upsertClientRecord({
      fullName: data.fullName,
      email: data.email,
      phone: data.phone,
      company: data.company,
    });

    const referenceNumber = `CW-${crypto.randomBytes(2).toString('hex').toUpperCase()}-${Date.now()
      .toString(36)
      .slice(-4)
      .toUpperCase()}`;
    const appointmentId = `app_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const now = new Date().toISOString();
    const status = data.initialStatus || 'PENDING';
    const meetingLocation =
      data.meetingType === 'physical' ? settings.physicalLocation : undefined;
    let meetingLink: string | undefined;
    let googleEventId: string | undefined;

    // If an admin directly creates an APPROVED appointment with a Google Bearer token, create Calendar event
    if (status === 'APPROVED' && data.googleAccessToken) {
      const calRes = await createAppointmentCalendarEvent(
        {
          referenceNumber,
          serviceName: service.name,
          clientName: client.fullName,
          clientEmail: client.email,
          clientPhone: client.phone,
          appointmentDate: data.appointmentDate,
          startTime: matchingSlot.startTime,
          endTime: matchingSlot.endTime,
          meetingType: data.meetingType,
          meetingLocation,
          projectDescription: data.projectDescription,
        },
        data.googleAccessToken
      );
      if (calRes.googleEventId) googleEventId = calRes.googleEventId;
      if (calRes.meetLink) meetingLink = calRes.meetLink;
    }

    const record: AppointmentRecord = {
      id: appointmentId,
      referenceNumber,
      clientId: client.id,
      client,
      serviceId: service.id,
      serviceName: service.name,
      appointmentDate: data.appointmentDate,
      startTime: matchingSlot.startTime,
      endTime: matchingSlot.endTime,
      timezone: 'Africa/Nairobi',
      meetingType: data.meetingType,
      meetingLink,
      meetingLocation,
      googleEventId,
      status,
      budgetRange: data.budgetRange?.trim() || undefined,
      projectDescription: data.projectDescription?.trim() || undefined,
      additionalNotes: data.additionalNotes?.trim() || undefined,
      approvedBy: status === 'APPROVED' ? data.createdByAdminId || null : null,
      approvedAt: status === 'APPROVED' ? now : null,
      createdAt: now,
      updatedAt: now,
    };

    const pool = getMysqlPool();
    if (pool) {
      await ensureMysqlSchema();
      await pool.execute(
        `INSERT INTO appointments (
           id, reference_number, client_id, service_id, appointment_date, start_time, end_time,
           timezone, meeting_type, meeting_link, meeting_location, google_event_id,
           status, budget_range, project_description, additional_notes, approved_by, approved_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          record.id,
          record.referenceNumber,
          record.clientId,
          record.serviceId,
          record.appointmentDate,
          record.startTime,
          record.endTime,
          record.timezone,
          record.meetingType,
          record.meetingLink || null,
          record.meetingLocation || null,
          record.googleEventId || null,
          record.status,
          record.budgetRange || null,
          record.projectDescription || null,
          record.additionalNotes || null,
          record.approvedBy || null,
          record.approvedAt ? toMysqlDatetime(record.approvedAt) : null,
        ]
      );
    } else {
      const raw = await readJson<AppointmentRecord[]>(APPOINTMENTS_FILE, []);
      raw.unshift(record);
      await writeJson(APPOINTMENTS_FILE, raw);
    }

    if (data.createdByAdminId) {
      await logAdminActivity(
        data.createdByAdminId,
        'APPOINTMENT_CREATED',
        `Manually created appointment ${record.referenceNumber} for ${client.fullName} (${record.appointmentDate} ${record.startTime}).`
      );
    }

    // Fire emails safely (never block booking creation if email fails)
    const adminEmail = settings.adminNotificationEmail || getAdminNotificationEmail();
    const statusUrl = getStatusCheckLink(record.referenceNumber);
    const realMeetLink = normalizeMeetingLink(record.meetingLink);

    await deliverAndLogEmail({
      appointmentId: record.id,
      notificationType: 'BOOKING_ADMIN_ALERT',
      to: adminEmail,
      replyTo: client.email,
      subject: `[${record.status === 'APPROVED' ? 'Confirmed' : 'New'} Consultation ${record.referenceNumber}] ${service.name} — ${client.fullName}`,
      html: renderEmailLayout({
        title:
          record.status === 'APPROVED'
            ? 'New Approved Consultation Scheduled'
            : 'New Consultation Appointment Request',
        preheader: `${client.fullName} — ${service.name} on ${record.appointmentDate}`,
        badge: record.status,
        badgeColor: record.status === 'APPROVED' ? '#059669' : '#7137D8',
        bodyHtml: `
          <p style="margin:0 0 12px 0;font-size:14px;">A consultation has been ${record.status === 'APPROVED' ? 'created and approved' : 'submitted'} on Charles Websites.</p>
          ${renderDetailsTable([
            ['Reference Number', record.referenceNumber],
            ['Client Name', client.fullName],
            ['Email', client.email],
            ['Phone', client.phone],
            ['Company', client.company || 'Not specified'],
            ['Service', service.name],
            ['Date & Time', `${record.appointmentDate} (${record.startTime} – ${record.endTime} EAT)`],
            ['Meeting Type', record.meetingType === 'online' ? 'Online (Google Meet)' : 'Physical Meeting'],
            ...(record.meetingType === 'online' && realMeetLink
              ? ([['Google Meet Link', realMeetLink]] as Array<[string, string]>)
              : record.meetingType === 'physical'
              ? ([['Location', record.meetingLocation || settings.physicalLocation]] as Array<[string, string]>)
              : []),
            ['Budget Range', record.budgetRange || 'Not specified'],
          ])}
          ${record.meetingType === 'online' ? renderMeetButtonHtml(realMeetLink) : ''}
          <p style="margin:12px 0 4px 0;font-size:13px;font-weight:700;">Project Description:</p>
          <p style="margin:0 0 12px 0;padding:12px;border-radius:8px;background:#F7F7F9;font-size:13px;">${escapeEmailHtml(record.projectDescription || 'No description provided.')}</p>
        `,
      }),
    }).catch(() => {});

    const isApprovedAtCreate = record.status === 'APPROVED';
    await deliverAndLogEmail({
      appointmentId: record.id,
      notificationType: isApprovedAtCreate ? 'APPOINTMENT_APPROVED_CLIENT' : 'BOOKING_RECEIVED_CLIENT',
      to: client.email,
      subject: isApprovedAtCreate
        ? `Appointment Confirmed — Charles Websites (${record.referenceNumber})`
        : `Consultation Request Received — Charles Websites (${record.referenceNumber})`,
      html: renderEmailLayout({
        title: isApprovedAtCreate ? 'Your Consultation Is Confirmed' : 'Consultation Request Received',
        preheader: isApprovedAtCreate
          ? `Confirmed for ${record.appointmentDate} at ${record.startTime} EAT`
          : `Reference ${record.referenceNumber} is pending administrator review`,
        badge: record.status,
        badgeColor: isApprovedAtCreate ? '#059669' : '#D97706',
        bodyHtml: `
          <p style="margin:0 0 12px 0;font-size:14px;">Dear <strong>${escapeEmailHtml(client.fullName)}</strong>,</p>
          <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">${
            isApprovedAtCreate
              ? 'Your consultation appointment with <strong>Charles Websites</strong> is confirmed.'
              : 'Thank you for choosing Charles Websites. Your consultation request has been received. You will receive an email confirmation once your appointment is approved.'
          }</p>
          ${renderDetailsTable([
            ['Reference Number', record.referenceNumber],
            ['Service', service.name],
            ['Date & Time', `${record.appointmentDate} (${record.startTime} – ${record.endTime} EAT)`],
            ['Meeting Type', record.meetingType === 'online' ? 'Online Consultation (Google Meet)' : `Physical (${record.meetingLocation || settings.physicalLocation})`],
            ...(isApprovedAtCreate && record.meetingType === 'online'
              ? ([['Google Meet Link', realMeetLink || 'Will be shared prior to the meeting']] as Array<[string, string]>)
              : []),
            ['Current Status', isApprovedAtCreate ? 'Approved' : 'Pending Administrator Approval'],
          ])}
          ${isApprovedAtCreate && record.meetingType === 'online' ? renderMeetButtonHtml(realMeetLink) : ''}
          <p style="margin:14px 0 0 0;font-size:13px;">Check live appointment status anytime: <a href="${statusUrl}" style="color:#7137D8;font-weight:700;">View Appointment Status</a></p>
        `,
      }),
    }).catch(() => {});

    return record;
  });
}

async function persistSingleAppointmentUpdate(app: AppointmentRecord): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      `UPDATE appointments SET
         appointment_date = ?, start_time = ?, end_time = ?,
         meeting_type = ?, meeting_link = ?, meeting_location = ?, google_event_id = ?,
         status = ?, admin_notes = ?, rejection_reason = ?,
         approved_by = ?, rejected_by = ?, approved_at = ?, rejected_at = ?
       WHERE id = ?`,
      [
        app.appointmentDate,
        app.startTime,
        app.endTime,
        app.meetingType,
        app.meetingLink || null,
        app.meetingLocation || null,
        app.googleEventId || null,
        app.status,
        app.adminNotes || null,
        app.rejectionReason || null,
        app.approvedBy || null,
        app.rejectedBy || null,
        app.approvedAt ? toMysqlDatetime(app.approvedAt) : null,
        app.rejectedAt ? toMysqlDatetime(app.rejectedAt) : null,
        app.id,
      ]
    );
    return;
  }

  const raw = await readJson<AppointmentRecord[]>(APPOINTMENTS_FILE, []);
  const idx = raw.findIndex((a) => a.id === app.id);
  if (idx >= 0) {
    raw[idx] = app;
    await writeJson(APPOINTMENTS_FILE, raw);
  }
}

export async function approveAppointment(
  id: string,
  adminId: string,
  options?: {
    adminNotes?: string;
    meetingLink?: string;
    meetingLocation?: string;
    googleAccessToken?: string;
  }
): Promise<AppointmentRecord> {
  const app = await getAppointmentById(id);
  if (!app) throw new Error('Appointment not found.');

  const settings = await getAppointmentSettings();
  const services = await getAllServices(true);
  const serviceName = services.find((s) => s.id === app.serviceId)?.name || app.serviceName || app.serviceId;
  const now = new Date().toISOString();

  let meetingLink =
    normalizeMeetingLink(options?.meetingLink) || normalizeMeetingLink(app.meetingLink);
  const meetingLocation =
    app.meetingType === 'physical'
      ? options?.meetingLocation?.trim() || app.meetingLocation || settings.physicalLocation
      : undefined;

  let googleEventId = app.googleEventId;
  if (!googleEventId && app.client && options?.googleAccessToken) {
    const calRes = await createAppointmentCalendarEvent(
      {
        referenceNumber: app.referenceNumber,
        serviceName,
        clientName: app.client.fullName,
        clientEmail: app.client.email,
        clientPhone: app.client.phone,
        appointmentDate: app.appointmentDate,
        startTime: app.startTime,
        endTime: app.endTime,
        meetingType: app.meetingType,
        meetingLocation,
        projectDescription: app.projectDescription,
      },
      options.googleAccessToken
    );
    if (calRes.googleEventId) googleEventId = calRes.googleEventId;
    if (calRes.meetLink) meetingLink = calRes.meetLink;
  }

  const updated: AppointmentRecord = {
    ...app,
    status: 'APPROVED',
    approvedBy: adminId,
    approvedAt: now,
    rejectionReason: null,
    meetingLink,
    meetingLocation,
    googleEventId,
    adminNotes: options?.adminNotes !== undefined ? options.adminNotes : app.adminNotes,
    updatedAt: now,
  };

  await persistSingleAppointmentUpdate(updated);
  await logAdminActivity(
    adminId,
    'APPOINTMENT_APPROVED',
    `Approved appointment ${updated.referenceNumber} for ${updated.client?.fullName || 'client'} (${updated.appointmentDate} ${updated.startTime}).`
  );

  if (updated.client?.email) {
    const statusUrl = getStatusCheckLink(updated.referenceNumber);
    const adminEmail = settings.adminNotificationEmail || getAdminNotificationEmail();
    const realMeetLink = normalizeMeetingLink(updated.meetingLink);
    const emailRows: Array<[string, string]> = [
      ['Reference Number', updated.referenceNumber],
      ['Service', serviceName],
      ['Date', updated.appointmentDate],
      ['Time', `${updated.startTime} – ${updated.endTime} EAT`],
      [
        'Meeting Type',
        updated.meetingType === 'online'
          ? 'Online Consultation (Google Meet)'
          : 'Physical In-Person Meeting',
      ],
      updated.meetingType === 'online'
        ? ['Google Meet Link', realMeetLink || 'Link shared prior to meeting']
        : ['Meeting Location', updated.meetingLocation || settings.physicalLocation],
    ];

    await deliverAndLogEmail({
      appointmentId: updated.id,
      notificationType: 'APPOINTMENT_APPROVED_CLIENT',
      to: updated.client.email,
      subject: `Appointment Approved — Charles Websites (${updated.referenceNumber})`,
      html: renderEmailLayout({
        title: 'Your Consultation Is Approved',
        preheader: `Confirmed for ${updated.appointmentDate} at ${updated.startTime} EAT`,
        badge: 'APPROVED',
        badgeColor: '#059669',
        bodyHtml: `
          <p style="margin:0 0 12px 0;font-size:14px;">Dear <strong>${escapeEmailHtml(updated.client.fullName)}</strong>,</p>
          <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">Good news! Your consultation appointment with <strong>Charles Websites</strong> has been approved.</p>
          ${renderDetailsTable(emailRows)}
          ${updated.meetingType === 'online' ? renderMeetButtonHtml(realMeetLink) : ''}
          <p style="margin:12px 0 0 0;font-size:12px;color:#686868;">Check appointment status anytime: <a href="${statusUrl}" style="color:#7137D8;">${statusUrl}</a></p>
        `,
      }),
    }).catch(() => {});

    await sendEmail({
      to: adminEmail,
      replyTo: updated.client.email,
      subject: `[Approved Copy] ${updated.referenceNumber} — ${updated.client.fullName}`,
      html: renderEmailLayout({
        title: 'Appointment Approved & Scheduled',
        preheader: `${updated.client.fullName} confirmed for ${updated.appointmentDate} ${updated.startTime} EAT`,
        badge: 'APPROVED',
        badgeColor: '#059669',
        bodyHtml: `
          <p style="margin:0 0 12px 0;font-size:14px;">Admin confirmation copy for <strong>${escapeEmailHtml(updated.client.fullName)}</strong> (${escapeEmailHtml(updated.client.email)}).</p>
          ${renderDetailsTable(emailRows)}
          ${updated.meetingType === 'online' ? renderMeetButtonHtml(realMeetLink) : ''}
        `,
      }),
    }).catch(() => {});
  }

  return updated;
}

export async function rejectAppointment(
  id: string,
  adminId: string,
  rejectionReason?: string,
  adminNotes?: string,
  googleAccessToken?: string
): Promise<AppointmentRecord> {
  const app = await getAppointmentById(id);
  if (!app) throw new Error('Appointment not found.');

  if (app.googleEventId && googleAccessToken) {
    await deleteAppointmentCalendarEvent(app.googleEventId, googleAccessToken).catch(() => {});
  }

  const services = await getAllServices(true);
  const serviceName = services.find((s) => s.id === app.serviceId)?.name || app.serviceName || app.serviceId;
  const now = new Date().toISOString();

  const updated: AppointmentRecord = {
    ...app,
    status: 'REJECTED',
    rejectedBy: adminId,
    rejectedAt: now,
    rejectionReason: rejectionReason?.trim() || null,
    googleEventId: undefined,
    adminNotes: adminNotes !== undefined ? adminNotes : app.adminNotes,
    updatedAt: now,
  };

  await persistSingleAppointmentUpdate(updated);
  await logAdminActivity(
    adminId,
    'APPOINTMENT_REJECTED',
    `Rejected appointment ${updated.referenceNumber} for ${updated.client?.fullName || 'client'}${
      updated.rejectionReason ? ` (Reason: ${updated.rejectionReason})` : ''
    }.`
  );

  if (updated.client?.email) {
    const base =
      process.env.APP_URL?.replace(/\/$/, '') ||
      process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') ||
      'https://charleswebsites.tech';
    await deliverAndLogEmail({
      appointmentId: updated.id,
      notificationType: 'APPOINTMENT_REJECTED_CLIENT',
      to: updated.client.email,
      subject: `Appointment Update — Charles Websites (${updated.referenceNumber})`,
      html: renderEmailLayout({
        title: 'Consultation Request Update',
        preheader: `Update on consultation request ${updated.referenceNumber}`,
        badge: 'REJECTED',
        badgeColor: '#E5092F',
        bodyHtml: `
          <p style="margin:0 0 12px 0;font-size:14px;">Dear <strong>${escapeEmailHtml(updated.client.fullName)}</strong>,</p>
          <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">Thank you for reaching out to Charles Websites. Unfortunately, we are unable to accommodate your requested consultation slot on <strong>${updated.appointmentDate} at ${updated.startTime} EAT</strong>.</p>
          ${
            updated.rejectionReason
              ? `<div style="margin:14px 0;padding:12px 14px;border-radius:10px;background:#FFF1F2;border:1px solid #FECDD3;font-size:13px;color:#9F1239;"><strong>Administrator Note:</strong> ${escapeEmailHtml(updated.rejectionReason)}</div>`
              : ''
          }
          ${renderDetailsTable([
            ['Reference Number', updated.referenceNumber],
            ['Requested Service', serviceName],
            ['Requested Slot', `${updated.appointmentDate} at ${updated.startTime} EAT`],
          ])}
          <p style="margin:14px 0 0 0;font-size:13px;">You are welcome to pick a different available time on our <a href="${base}/book-appointment" style="color:#7137D8;font-weight:700;">Booking Calendar</a> or contact us via WhatsApp (${SITE_CONFIG.whatsappDisplay}).</p>
        `,
      }),
    }).catch(() => {});
  }

  return updated;
}

export async function rescheduleAppointment(
  id: string,
  adminId: string,
  newDate: string,
  newStartTime: string,
  adminNotes?: string,
  googleAccessToken?: string
): Promise<AppointmentRecord> {
  return withBookingLock(async () => {
    const app = await getAppointmentById(id);
    if (!app) throw new Error('Appointment not found.');

    const services = await getAllServices(true);
    const service = services.find((s) => s.id === app.serviceId);
    const duration = service?.durationMinutes || 30;
    const avail = await getAvailableSlotsForDate(newDate, app.serviceId, app.id);
    if (avail.blocked) {
      throw new BookingConflictError(avail.reason || 'Target date is blocked or non-working.');
    }

    const slot = avail.slots.find((s) => s.startTime === newStartTime);
    if (!slot || !slot.available) {
      throw new BookingConflictError(slot?.reason || 'Target time slot is unavailable.');
    }

    const serviceName = service?.name || app.serviceName || app.serviceId;
    let meetingLink = normalizeMeetingLink(app.meetingLink);
    if (app.googleEventId && app.client && googleAccessToken) {
      const calPatch = await updateAppointmentCalendarEvent(
        {
          googleEventId: app.googleEventId,
          appointmentDate: newDate,
          startTime: slot.startTime,
          endTime: slot.endTime,
          serviceName,
          clientName: app.client.fullName,
          referenceNumber: app.referenceNumber,
          meetingType: app.meetingType,
          needsMeetLink: app.meetingType === 'online' && !meetingLink,
        },
        googleAccessToken
      ).catch(() => ({ ok: false, meetLink: undefined }));
      if (calPatch.meetLink) meetingLink = calPatch.meetLink;
    }

    const now = new Date().toISOString();
    const updated: AppointmentRecord = {
      ...app,
      appointmentDate: newDate,
      startTime: slot.startTime,
      endTime: slot.endTime || formatMinutes(parseMinutes(newStartTime) + duration),
      meetingLink,
      status: 'RESCHEDULED',
      adminNotes: adminNotes !== undefined ? adminNotes : app.adminNotes,
      updatedAt: now,
    };

    await persistSingleAppointmentUpdate(updated);
    await logAdminActivity(
      adminId,
      'APPOINTMENT_RESCHEDULED',
      `Rescheduled ${updated.referenceNumber} to ${newDate} ${slot.startTime}-${slot.endTime} EAT.`
    );

    if (updated.client?.email) {
      await deliverAndLogEmail({
        appointmentId: updated.id,
        notificationType: `APPOINTMENT_RESCHEDULED_${newDate}_${slot.startTime}`,
        to: updated.client.email,
        subject: `Appointment Rescheduled — Charles Websites (${updated.referenceNumber})`,
        html: renderEmailLayout({
          title: 'Consultation Appointment Rescheduled',
          preheader: `New schedule: ${newDate} at ${slot.startTime} EAT`,
          badge: 'RESCHEDULED',
          badgeColor: '#7137D8',
          bodyHtml: `
            <p style="margin:0 0 12px 0;font-size:14px;">Dear <strong>${escapeEmailHtml(updated.client.fullName)}</strong>,</p>
            <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">Your consultation appointment has been rescheduled to a new date and time.</p>
            ${renderDetailsTable([
              ['Reference Number', updated.referenceNumber],
              ['Service', serviceName],
              ['New Date', updated.appointmentDate],
              ['New Time', `${updated.startTime} – ${updated.endTime} EAT`],
              ['Meeting Type', updated.meetingType === 'online' ? 'Online (Google Meet)' : `Physical (${updated.meetingLocation || ''})`],
              ...(updated.meetingType === 'online' && meetingLink
                ? ([['Google Meet Link', meetingLink]] as Array<[string, string]>)
                : []),
            ])}
            ${updated.meetingType === 'online' ? renderMeetButtonHtml(meetingLink) : ''}
          `,
        }),
      }).catch(() => {});
    }

    return updated;
  });
}

export async function completeAppointment(
  id: string,
  adminId: string,
  adminNotes?: string
): Promise<AppointmentRecord> {
  const app = await getAppointmentById(id);
  if (!app) throw new Error('Appointment not found.');
  const updated: AppointmentRecord = {
    ...app,
    status: 'COMPLETED',
    adminNotes: adminNotes !== undefined ? adminNotes : app.adminNotes,
    updatedAt: new Date().toISOString(),
  };
  await persistSingleAppointmentUpdate(updated);
  await logAdminActivity(adminId, 'APPOINTMENT_COMPLETED', `Marked ${updated.referenceNumber} as COMPLETED.`);
  return updated;
}

export async function cancelAppointment(
  id: string,
  adminId: string,
  reason?: string,
  googleAccessToken?: string
): Promise<AppointmentRecord> {
  const app = await getAppointmentById(id);
  if (!app) throw new Error('Appointment not found.');

  if (app.googleEventId && googleAccessToken) {
    await deleteAppointmentCalendarEvent(app.googleEventId, googleAccessToken).catch(() => {});
  }

  const services = await getAllServices(true);
  const serviceName = services.find((s) => s.id === app.serviceId)?.name || app.serviceName || app.serviceId;
  const updated: AppointmentRecord = {
    ...app,
    status: 'CANCELLED',
    googleEventId: undefined,
    rejectionReason: reason?.trim() || app.rejectionReason,
    updatedAt: new Date().toISOString(),
  };
  await persistSingleAppointmentUpdate(updated);
  await logAdminActivity(adminId, 'APPOINTMENT_CANCELLED', `Cancelled appointment ${updated.referenceNumber}.`);

  if (updated.client?.email) {
    await deliverAndLogEmail({
      appointmentId: updated.id,
      notificationType: 'APPOINTMENT_CANCELLED_CLIENT',
      to: updated.client.email,
      subject: `Appointment Cancelled — Charles Websites (${updated.referenceNumber})`,
      html: renderEmailLayout({
        title: 'Consultation Appointment Cancelled',
        preheader: `Appointment ${updated.referenceNumber} has been cancelled`,
        badge: 'CANCELLED',
        badgeColor: '#52525B',
        bodyHtml: `
          <p style="margin:0 0 12px 0;font-size:14px;">Dear <strong>${escapeEmailHtml(updated.client.fullName)}</strong>,</p>
          <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">This is to confirm that your consultation (${updated.referenceNumber}) for <strong>${escapeEmailHtml(serviceName)}</strong> on ${updated.appointmentDate} at ${updated.startTime} EAT has been cancelled.</p>
          ${reason ? `<p style="font-size:13px;"><strong>Reason:</strong> ${escapeEmailHtml(reason)}</p>` : ''}
        `,
      }),
    }).catch(() => {});
  }

  return updated;
}

export async function updateAppointmentNotes(
  id: string,
  adminId: string,
  adminNotes: string
): Promise<AppointmentRecord> {
  const app = await getAppointmentById(id);
  if (!app) throw new Error('Appointment not found.');
  const updated: AppointmentRecord = {
    ...app,
    adminNotes,
    updatedAt: new Date().toISOString(),
  };
  await persistSingleAppointmentUpdate(updated);
  await logAdminActivity(adminId, 'APPOINTMENT_NOTES_SAVED', `Updated internal notes on ${updated.referenceNumber}.`);
  return updated;
}

export async function syncAppointmentToGoogleCalendar(
  id: string,
  adminId: string,
  googleAccessToken: string
): Promise<AppointmentRecord> {
  const app = await getAppointmentById(id);
  if (!app || !app.client) throw new Error('Appointment not found.');

  const settings = await getAppointmentSettings();
  const services = await getAllServices(true);
  const serviceName =
    services.find((s) => s.id === app.serviceId)?.name || app.serviceName || app.serviceId;
  const meetingLocation =
    app.meetingType === 'physical'
      ? app.meetingLocation || settings.physicalLocation
      : undefined;

  const existingMeetLink = normalizeMeetingLink(app.meetingLink);

  const notifyMeetReady = async (updated: AppointmentRecord, newMeetLink?: string) => {
    if (!newMeetLink || newMeetLink === existingMeetLink || !updated.client?.email) return;
    const statusUrl = getStatusCheckLink(updated.referenceNumber);
    const adminEmail = settings.adminNotificationEmail || getAdminNotificationEmail();
    await deliverAndLogEmail({
      appointmentId: updated.id,
      notificationType: 'APPOINTMENT_MEET_LINK_SENT',
      to: updated.client.email,
      subject: `Google Meet Link Ready — Charles Websites (${updated.referenceNumber})`,
      html: renderEmailLayout({
        title: 'Your Google Meet Link Is Ready',
        preheader: `Join link for ${updated.appointmentDate} at ${updated.startTime} EAT`,
        badge: updated.status,
        badgeColor: '#059669',
        bodyHtml: `
          <p style="margin:0 0 12px 0;font-size:14px;">Dear <strong>${escapeEmailHtml(updated.client.fullName)}</strong>,</p>
          <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">Your consultation with <strong>Charles Websites</strong> has been scheduled on Google Calendar with a dedicated video meeting room.</p>
          ${renderDetailsTable([
            ['Reference Number', updated.referenceNumber],
            ['Service', serviceName],
            ['Date & Time', `${updated.appointmentDate} (${updated.startTime} – ${updated.endTime} EAT)`],
            ['Google Meet Link', newMeetLink],
          ])}
          ${renderMeetButtonHtml(newMeetLink)}
          <p style="margin:12px 0 0 0;font-size:12px;color:#686868;">Check appointment status anytime: <a href="${statusUrl}" style="color:#7137D8;">${statusUrl}</a></p>
        `,
      }),
    }).catch(() => {});

    await sendEmail({
      to: adminEmail,
      replyTo: updated.client.email,
      subject: `[Google Meet Created] ${updated.referenceNumber} — ${updated.client.fullName}`,
      html: renderEmailLayout({
        title: 'Google Meet Link Generated',
        preheader: `${updated.client.fullName} — ${updated.appointmentDate} ${updated.startTime} EAT`,
        badge: 'CALENDAR SYNCED',
        badgeColor: '#7137D8',
        bodyHtml: `
          ${renderDetailsTable([
            ['Reference Number', updated.referenceNumber],
            ['Client', `${updated.client.fullName} (${updated.client.email})`],
            ['Service', serviceName],
            ['Date & Time', `${updated.appointmentDate} (${updated.startTime} – ${updated.endTime} EAT)`],
            ['Google Meet Link', newMeetLink],
          ])}
          ${renderMeetButtonHtml(newMeetLink)}
        `,
      }),
    }).catch(() => {});
  };

  if (app.googleEventId) {
    const patchRes = await updateAppointmentCalendarEvent(
      {
        googleEventId: app.googleEventId,
        appointmentDate: app.appointmentDate,
        startTime: app.startTime,
        endTime: app.endTime,
        serviceName,
        clientName: app.client.fullName,
        referenceNumber: app.referenceNumber,
        meetingType: app.meetingType,
        needsMeetLink: app.meetingType === 'online' && !existingMeetLink,
      },
      googleAccessToken
    );

    const updatedApp: AppointmentRecord =
      patchRes.meetLink && patchRes.meetLink !== app.meetingLink
        ? { ...app, meetingLink: patchRes.meetLink, updatedAt: new Date().toISOString() }
        : app;

    if (updatedApp !== app) {
      await persistSingleAppointmentUpdate(updatedApp);
      await notifyMeetReady(updatedApp, patchRes.meetLink);
    }

    await logAdminActivity(
      adminId,
      'CALENDAR_EVENT_UPDATED',
      `Updated Google Calendar event for ${app.referenceNumber}.`
    );
    return updatedApp;
  }

  const calRes = await createAppointmentCalendarEvent(
    {
      referenceNumber: app.referenceNumber,
      serviceName,
      clientName: app.client.fullName,
      clientEmail: app.client.email,
      clientPhone: app.client.phone,
      appointmentDate: app.appointmentDate,
      startTime: app.startTime,
      endTime: app.endTime,
      meetingType: app.meetingType,
      meetingLocation,
      projectDescription: app.projectDescription,
    },
    googleAccessToken
  );

  if (!calRes.googleEventId) {
    throw new Error(calRes.error || 'Could not create Google Calendar event.');
  }

  const newMeetLink = calRes.meetLink || existingMeetLink;
  const updated: AppointmentRecord = {
    ...app,
    googleEventId: calRes.googleEventId,
    meetingLink: newMeetLink,
    updatedAt: new Date().toISOString(),
  };

  await persistSingleAppointmentUpdate(updated);
  await logAdminActivity(
    adminId,
    'CALENDAR_EVENT_CREATED',
    `Synced ${updated.referenceNumber} to Google Calendar.`
  );

  await notifyMeetReady(updated, newMeetLink);

  return updated;
}

export async function unsyncAppointmentFromGoogleCalendar(
  id: string,
  adminId: string,
  googleAccessToken: string
): Promise<AppointmentRecord> {
  const app = await getAppointmentById(id);
  if (!app) throw new Error('Appointment not found.');

  if (app.googleEventId) {
    const ok = await deleteAppointmentCalendarEvent(app.googleEventId, googleAccessToken);
    if (!ok) {
      throw new Error('Could not remove the event from Google Calendar.');
    }
  }

  const updated: AppointmentRecord = {
    ...app,
    googleEventId: undefined,
    updatedAt: new Date().toISOString(),
  };

  await persistSingleAppointmentUpdate(updated);
  await logAdminActivity(
    adminId,
    'CALENDAR_EVENT_REMOVED',
    `Removed Google Calendar event for ${updated.referenceNumber}.`
  );
  return updated;
}

export async function deleteAppointmentRecord(
  id: string,
  adminId: string,
  googleAccessToken?: string
): Promise<boolean> {
  const app = await getAppointmentById(id);
  if (!app) return false;

  if (app.googleEventId && googleAccessToken) {
    await deleteAppointmentCalendarEvent(app.googleEventId, googleAccessToken).catch(() => {});
  }

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [res] = await pool.execute('DELETE FROM appointments WHERE id = ?', [id]);
    const deleted = Boolean((res as { affectedRows?: number }).affectedRows);
    if (deleted) {
      await logAdminActivity(
        adminId,
        'APPOINTMENT_DELETED',
        `Permanently deleted appointment ${app.referenceNumber}.`
      );
    }
    return deleted;
  }

  const raw = await readJson<AppointmentRecord[]>(APPOINTMENTS_FILE, []);
  const filtered = raw.filter((a) => a.id !== id);
  if (filtered.length === raw.length) return false;
  await writeJson(APPOINTMENTS_FILE, filtered);
  await logAdminActivity(
    adminId,
    'APPOINTMENT_DELETED',
    `Permanently deleted appointment ${app.referenceNumber}.`
  );
  return true;
}

// ======================= ANALYTICS & REMINDERS =======================

export async function getDashboardAnalytics(from?: string, to?: string): Promise<{
  stats: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
    completed: number;
    rescheduled: number;
    cancelled: number;
    todayCount: number;
  };
  byService: Array<{ serviceId: string; serviceName: string; count: number }>;
  monthlyTrend: Array<{ month: string; count: number }>;
}> {
  const [allApps, services] = await Promise.all([getAllAppointments(), getAllServices(true)]);
  const serviceMap = new Map(services.map((s) => [s.id, s.name]));
  const todayStr = getNairobiDateTimeParts().dateStr;

  const filtered = allApps.filter((a) => {
    if (from && a.appointmentDate < from) return false;
    if (to && a.appointmentDate > to) return false;
    return true;
  });

  const stats = {
    total: filtered.length,
    pending: filtered.filter((a) => a.status === 'PENDING').length,
    approved: filtered.filter((a) => a.status === 'APPROVED').length,
    rejected: filtered.filter((a) => a.status === 'REJECTED').length,
    completed: filtered.filter((a) => a.status === 'COMPLETED').length,
    rescheduled: filtered.filter((a) => a.status === 'RESCHEDULED').length,
    cancelled: filtered.filter((a) => a.status === 'CANCELLED').length,
    todayCount: filtered.filter(
      (a) => a.appointmentDate === todayStr && a.status !== 'CANCELLED' && a.status !== 'REJECTED'
    ).length,
  };

  const serviceCounts = new Map<string, number>();
  const monthCounts = new Map<string, number>();

  for (const app of filtered) {
    serviceCounts.set(app.serviceId, (serviceCounts.get(app.serviceId) || 0) + 1);
    const monthKey = app.appointmentDate.slice(0, 7);
    monthCounts.set(monthKey, (monthCounts.get(monthKey) || 0) + 1);
  }

  const byService = Array.from(serviceCounts.entries())
    .map(([serviceId, count]) => ({
      serviceId,
      serviceName: serviceMap.get(serviceId) || serviceId,
      count,
    }))
    .sort((a, b) => b.count - a.count);

  const monthlyTrend = Array.from(monthCounts.entries())
    .map(([month, count]) => ({ month, count }))
    .sort((a, b) => a.month.localeCompare(b.month));

  return { stats, byService, monthlyTrend };
}

export async function runReminderJob(): Promise<{
  checked: number;
  sent24h: number;
  sent1h: number;
}> {
  const [allApps, services, logs, settings] = await Promise.all([
    getAllAppointments(),
    getAllServices(true),
    getNotificationLogs(300),
    getAppointmentSettings(),
  ]);
  const serviceMap = new Map(services.map((s) => [s.id, s.name]));
  const alreadySent = new Set(
    logs.filter((l) => l.status === 'sent').map((l) => `${l.appointmentId}:${l.notificationType}`)
  );

  const nowMs = Date.now();
  let sent24h = 0;
  let sent1h = 0;

  const active = allApps.filter((a) => a.status === 'APPROVED' || a.status === 'RESCHEDULED');

  for (const app of active) {
    if (!app.client?.email) continue;
    const startMs = new Date(`${app.appointmentDate}T${app.startTime}:00+03:00`).getTime();
    if (!Number.isFinite(startMs) || startMs <= nowMs) continue;

    const hoursUntil = (startMs - nowMs) / (1000 * 60 * 60);
    const serviceName = serviceMap.get(app.serviceId) || app.serviceId;
    const adminEmail = settings.adminNotificationEmail || getAdminNotificationEmail();

    if (hoursUntil <= 24.5 && hoursUntil > 1.5 && !alreadySent.has(`${app.id}:REMINDER_24H`)) {
      const realMeetLink = normalizeMeetingLink(app.meetingLink);
      const sent = await deliverAndLogEmail({
        appointmentId: app.id,
        notificationType: 'REMINDER_24H',
        to: app.client.email,
        subject: `Reminder: Consultation Tomorrow (${app.referenceNumber}) — Charles Websites`,
        html: renderEmailLayout({
          title: '24-Hour Consultation Reminder',
          preheader: `Reminder for your consultation on ${app.appointmentDate} at ${app.startTime} EAT`,
          badge: 'REMINDER',
          badgeColor: '#7137D8',
          bodyHtml: `
            <p style="margin:0 0 12px 0;font-size:14px;">Dear <strong>${escapeEmailHtml(app.client.fullName)}</strong>,</p>
            <p style="margin:0 0 14px 0;font-size:14px;">This is a friendly reminder of your upcoming consultation scheduled within 24 hours.</p>
            ${renderDetailsTable([
              ['Reference Number', app.referenceNumber],
              ['Service', serviceName],
              ['Date & Time', `${app.appointmentDate} (${app.startTime} – ${app.endTime} EAT)`],
              [
                app.meetingType === 'online' ? 'Google Meet' : 'Location',
                app.meetingType === 'online'
                  ? realMeetLink || 'Link shared prior to meeting'
                  : app.meetingLocation || settings.physicalLocation,
              ],
            ])}
            ${app.meetingType === 'online' ? renderMeetButtonHtml(realMeetLink) : ''}
          `,
        }),
      });
      await sendEmail({
        to: adminEmail,
        subject: `[24h Reminder] ${app.referenceNumber} — ${app.client.fullName} (${app.appointmentDate} ${app.startTime})`,
        html: `<p>Upcoming appointment in 24h: <strong>${escapeEmailHtml(app.client.fullName)}</strong> (${escapeEmailHtml(serviceName)}) at ${app.appointmentDate} ${app.startTime} EAT.${realMeetLink ? ` Meet: <a href="${escapeEmailHtml(realMeetLink)}">${escapeEmailHtml(realMeetLink)}</a>` : ''}</p>`,
      }).catch(() => {});
      if (sent) sent24h += 1;
    }

    if (hoursUntil <= 1.25 && hoursUntil > 0 && !alreadySent.has(`${app.id}:REMINDER_1H`)) {
      const realMeetLink = normalizeMeetingLink(app.meetingLink);
      const sent = await deliverAndLogEmail({
        appointmentId: app.id,
        notificationType: 'REMINDER_1H',
        to: app.client.email,
        subject: `Starting Soon (1 Hour): Consultation ${app.referenceNumber} — Charles Websites`,
        html: renderEmailLayout({
          title: 'Your Consultation Starts in ~1 Hour',
          preheader: `Starting at ${app.startTime} EAT`,
          badge: 'STARTING SOON',
          badgeColor: '#059669',
          bodyHtml: `
            <p style="margin:0 0 12px 0;font-size:14px;">Dear <strong>${escapeEmailHtml(app.client.fullName)}</strong>,</p>
            <p style="margin:0 0 14px 0;font-size:14px;">Your consultation with Charles Websites begins at <strong>${app.startTime} EAT</strong> today.</p>
            ${renderDetailsTable([
              ['Reference Number', app.referenceNumber],
              ['Service', serviceName],
              [
                app.meetingType === 'online' ? 'Google Meet Link' : 'Location',
                app.meetingType === 'online'
                  ? realMeetLink || 'Online Meet'
                  : app.meetingLocation || settings.physicalLocation,
              ],
            ])}
            ${app.meetingType === 'online' ? renderMeetButtonHtml(realMeetLink) : ''}
          `,
        }),
      });
      if (sent) sent1h += 1;
    }
  }

  return { checked: active.length, sent24h, sent1h };
}
