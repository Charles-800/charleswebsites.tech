import crypto from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { SITE_CONFIG } from '@/lib/config/site';
import { ensureMysqlSchema, getMysqlPool, withBookingLock } from './db';
import {
  escapeEmailHtml,
  getAdminNotificationEmail,
  getBusinessEmail,
  getConfiguredTimezone,
  getSiteUrl,
  renderDetailsTable,
  renderEmailLayout,
  sendEmail,
  type EmailSendResult,
} from './emailService';
import {
  createAppointmentCalendarEvent,
  deleteAppointmentCalendarEvent,
  getCalendarBusySlots,
  isRealGoogleMeetLink,
  isServerGoogleCalendarReady,
  updateAppointmentCalendarEvent,
} from './googleCalendar';
import { logAdminActivity } from './adminAuth';
import { sendSmsMessage, type SmsSendResult } from './smsService';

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

export type GoogleMeetStatus = 'generated' | 'failed' | 'pending' | 'not_applicable';
export type DeliveryEmailStatus = 'sent' | 'failed' | 'pending' | 'skipped';
export type AppointmentSource = 'client_online' | 'admin_manual';
export type MeetingMethod = 'google_meet' | 'phone_call' | 'physical';
export type NotificationPreference = 'both' | 'email' | 'sms' | 'none';
export type ReminderDeliveryStatus =
  | 'scheduled'
  | 'sent'
  | 'failed'
  | 'skipped'
  | 'cancelled'
  | 'pending';

export interface AppointmentRecord {
  id: string;
  referenceNumber: string;
  clientId: string;
  client?: ClientRecord;
  serviceId: string;
  serviceName?: string;
  appointmentTitle?: string;
  appointmentSource?: AppointmentSource;
  meetingMethod?: MeetingMethod;
  createdByAdminId?: string | null;
  updatedByAdminId?: string | null;
  notificationPreference?: NotificationPreference;
  smsConsent?: boolean;
  smsConfirmationStatus?: DeliveryEmailStatus;
  smsConfirmationError?: string;
  smsReminderStatus?: ReminderDeliveryStatus;
  smsReminderError?: string;
  appointmentDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  timezone: string;
  appointmentTimezone?: string;
  meetingType: 'online' | 'physical';
  meetingLink?: string;
  meetingLocation?: string;
  googleEventId?: string;
  googleMeetLink?: string;
  googleCalendarEventId?: string;
  googleMeetConferenceId?: string;
  googleMeetStatus?: GoogleMeetStatus;
  googleMeetError?: string;
  adminConfirmationEmailStatus?: DeliveryEmailStatus;
  clientConfirmationEmailStatus?: DeliveryEmailStatus;
  adminConfirmationEmailError?: string;
  clientConfirmationEmailError?: string;
  adminReminderStatus?: ReminderDeliveryStatus;
  clientReminderStatus?: ReminderDeliveryStatus;
  adminReminderError?: string;
  clientReminderError?: string;
  adminReminderSentAt?: string | null;
  clientReminderSentAt?: string | null;
  reminderScheduledAt?: string | null;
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
  appointmentUpdatedAt?: string;
}

export interface TimeRange {
  start: string; // HH:mm
  end: string; // HH:mm
}

export interface BreakRange extends TimeRange {
  label?: string;
}

export interface DaySchedule {
  enabled: boolean;
  sessions: TimeRange[];
  breaks: BreakRange[];
}

export type WeeklySchedule = Record<string, DaySchedule>; // keys '0'..'6' (0=Sun..6=Sat)

export interface AvailabilitySettingsSnapshot {
  savedAt: string;
  workingDays: number[];
  startHour: string;
  endHour: string;
  slotDuration: number;
  bookingIntervalMinutes: number;
  bufferMinutes: number;
  minAdvanceHours: number;
  maxBookingDays: number;
  onlineBookingEnabled: boolean;
  onlineBookingDisabledMessage: string;
  weeklySchedule: WeeklySchedule;
}

export interface AppointmentSettings {
  workingDays: number[]; // 0=Sun..6=Sat (kept synced with weeklySchedule)
  startHour: string; // '09:00' (derived earliest opening time)
  endHour: string; // '17:00' (derived latest closing time)
  slotDuration: number; // minutes (15, 30, 45, 60, 90, or custom)
  bookingIntervalMinutes: number; // minutes (15, 30, or 60)
  bufferMinutes: number; // minutes
  minAdvanceHours: number;
  maxBookingDays: number;
  onlineBookingEnabled: boolean;
  onlineBookingDisabledMessage: string;
  weeklySchedule: WeeklySchedule;
  hasPreviousSnapshot?: boolean;
  previousSnapshotSavedAt?: string | null;
  physicalLocation: string;
  whatsappNumber: string;
  adminNotificationEmail: string;
  businessEmail: string;
}

export type SpecialOverrideMode = 'blocked' | 'custom_hours';
export type SpecialOverrideCategory = 'blocked' | 'holiday' | 'vacation' | 'custom';

export interface SpecialDateOverrideRecord {
  id: string;
  overrideDate: string; // YYYY-MM-DD
  mode: SpecialOverrideMode;
  category: SpecialOverrideCategory;
  label: string;
  sessions: TimeRange[];
  breaks: BreakRange[];
  reason?: string;
  createdByAdminId?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface AnnualHolidayRecord {
  id: string;
  month: number; // 1..12
  day: number; // 1..31
  name: string;
  reason?: string;
  isActive: boolean;
  createdAt: string;
}

export interface VacationPeriodRecord {
  id: string;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  reason?: string;
  isActive: boolean;
  createdAt: string;
}

export interface AvailabilityConflictRecord {
  appointmentId: string;
  referenceNumber: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  appointmentTitle?: string;
  appointmentSource?: AppointmentSource;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  category: 'non_working_day' | 'outside_hours' | 'during_break' | 'blocked_date' | 'holiday' | 'vacation' | 'blocked_slot';
  reason: string;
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
  attempts?: number;
  lastAttemptAt?: string;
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
const SPECIAL_OVERRIDES_FILE = path.join(DATA_DIR, 'appointment_special_overrides.json');
const ANNUAL_HOLIDAYS_FILE = path.join(DATA_DIR, 'appointment_annual_holidays.json');
const VACATION_PERIODS_FILE = path.join(DATA_DIR, 'appointment_vacation_periods.json');
const PREVIOUS_AVAILABILITY_FILE = path.join(DATA_DIR, 'appointment_previous_availability.json');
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

function buildDefaultWeeklySchedule(
  workingDays: number[],
  startHour: string,
  endHour: string
): WeeklySchedule {
  const safeStart = /^\d{2}:\d{2}$/.test(startHour) ? startHour : '09:00';
  const safeEnd = /^\d{2}:\d{2}$/.test(endHour) && endHour > safeStart ? endHour : '17:00';
  const schedule: WeeklySchedule = {};
  for (let d = 0; d <= 6; d++) {
    schedule[String(d)] = {
      enabled: workingDays.includes(d),
      sessions: [{ start: safeStart, end: safeEnd }],
      breaks: [],
    };
  }
  return schedule;
}

const DEFAULT_SETTINGS: AppointmentSettings = {
  workingDays: [1, 2, 3, 4, 5],
  startHour: '09:00',
  endHour: '17:00',
  slotDuration: 30,
  bookingIntervalMinutes: 30,
  bufferMinutes: 15,
  minAdvanceHours: 2,
  maxBookingDays: 60,
  onlineBookingEnabled: true,
  onlineBookingDisabledMessage:
    'Online consultations are temporarily paused. Please contact us on WhatsApp or check back soon.',
  weeklySchedule: buildDefaultWeeklySchedule([1, 2, 3, 4, 5], '09:00', '17:00'),
  hasPreviousSnapshot: false,
  previousSnapshotSavedAt: null,
  physicalLocation: 'Charles Websites Studio, Nairobi, Kenya',
  whatsappNumber: SITE_CONFIG.whatsappNumber || '254184648538',
  adminNotificationEmail: 'info@charleswebsites.tech',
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
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return new Date(`${dateStr}T12:00:00+03:00`).getUTCDay();
  }
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0)).getUTCDay();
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

function normalizeTimeHHMM(raw: unknown): string {
  const s = String(raw || '').trim();
  const match = s.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return s.slice(0, 5);
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

/**
 * Formats an ISO timestamp as Africa/Nairobi (+03:00) wall-clock DATETIME for MySQL.
 * Matches the mysql2 pool configuration (`timezone: '+03:00'`) so stored reminder
 * schedules and sent timestamps never shift by 3 hours on round-trip.
 */
function toMysqlDatetime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) {
    return toMysqlDatetime(new Date().toISOString());
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day} ${hour}:${map.minute}:${map.second}`;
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

function normalizeTimeRangeList(raw: unknown, strict = false): TimeRange[] {
  if (!Array.isArray(raw)) return [];
  const list: TimeRange[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { start?: unknown; end?: unknown };
    const start = normalizeTimeHHMM(obj.start);
    const end = normalizeTimeHHMM(obj.end);
    if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) continue;
    if (end <= start) {
      if (strict) {
        throw new Error(`Invalid time period ${start}–${end}: end time must be after start time.`);
      }
      continue;
    }
    list.push({ start, end });
  }
  list.sort((a, b) => a.start.localeCompare(b.start));
  if (strict) {
    for (let i = 1; i < list.length; i++) {
      if (list[i].start < list[i - 1].end) {
        throw new Error(
          `Overlapping working periods detected: ${list[i - 1].start}–${list[i - 1].end} overlaps ${list[i].start}–${list[i].end}.`
        );
      }
    }
  }
  return list;
}

function normalizeBreakRangeList(raw: unknown, strict = false): BreakRange[] {
  if (!Array.isArray(raw)) return [];
  const list: BreakRange[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { start?: unknown; end?: unknown; label?: unknown };
    const start = normalizeTimeHHMM(obj.start);
    const end = normalizeTimeHHMM(obj.end);
    if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) continue;
    if (end <= start) {
      if (strict) {
        throw new Error(`Invalid break ${start}–${end}: end time must be after start time.`);
      }
      continue;
    }
    const label = obj.label ? String(obj.label).trim().slice(0, 80) : undefined;
    list.push({ start, end, ...(label ? { label } : {}) });
  }
  list.sort((a, b) => a.start.localeCompare(b.start));
  return list;
}

function normalizeWeeklySchedule(
  raw: unknown,
  fallbackWorkingDays: number[],
  fallbackStart: string,
  fallbackEnd: string,
  strict = false
): WeeklySchedule {
  const base = buildDefaultWeeklySchedule(fallbackWorkingDays, fallbackStart, fallbackEnd);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  const result: WeeklySchedule = {};
  for (let d = 0; d <= 6; d++) {
    const key = String(d);
    const entry = obj[key];
    if (!entry || typeof entry !== 'object') {
      result[key] = base[key];
      continue;
    }
    const e = entry as { enabled?: unknown; sessions?: unknown; breaks?: unknown };
    const enabled = Boolean(e.enabled);
    const sessions = normalizeTimeRangeList(e.sessions, strict && enabled);
    const breaks = normalizeBreakRangeList(e.breaks, strict && enabled);
    if (strict && enabled && sessions.length === 0) {
      const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      throw new Error(`${dayNames[d]} is enabled but has no valid working hours configured.`);
    }
    result[key] = {
      enabled,
      sessions: sessions.length > 0 ? sessions : base[key].sessions,
      breaks,
    };
  }
  return result;
}

function deriveLegacyFromWeekly(schedule: WeeklySchedule, fallbackStart: string, fallbackEnd: string): {
  workingDays: number[];
  startHour: string;
  endHour: string;
} {
  const workingDays: number[] = [];
  let earliest = '23:59';
  let latest = '00:00';
  for (let d = 0; d <= 6; d++) {
    const day = schedule[String(d)];
    if (!day || !day.enabled) continue;
    workingDays.push(d);
    for (const s of day.sessions || []) {
      if (s.start < earliest) earliest = s.start;
      if (s.end > latest) latest = s.end;
    }
  }
  return {
    workingDays,
    startHour: earliest <= latest ? earliest : fallbackStart || '09:00',
    endHour: earliest <= latest ? latest : fallbackEnd || '17:00',
  };
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function buildSnapshotFromSettings(s: AppointmentSettings): AvailabilitySettingsSnapshot {
  return {
    savedAt: new Date().toISOString(),
    workingDays: [...s.workingDays],
    startHour: s.startHour,
    endHour: s.endHour,
    slotDuration: s.slotDuration,
    bookingIntervalMinutes: s.bookingIntervalMinutes,
    bufferMinutes: s.bufferMinutes,
    minAdvanceHours: s.minAdvanceHours,
    maxBookingDays: s.maxBookingDays,
    onlineBookingEnabled: s.onlineBookingEnabled,
    onlineBookingDisabledMessage: s.onlineBookingDisabledMessage,
    weeklySchedule: JSON.parse(JSON.stringify(s.weeklySchedule)) as WeeklySchedule,
  };
}

async function readPreviousSnapshot(): Promise<AvailabilitySettingsSnapshot | null> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute(
      `SELECT setting_value FROM appointment_settings WHERE setting_key = 'previous_availability_snapshot_json' LIMIT 1`
    );
    const row = Array.isArray(rows) ? (rows[0] as { setting_value?: string } | undefined) : undefined;
    return safeParseJson<AvailabilitySettingsSnapshot | null>(row?.setting_value, null);
  }
  return await readJson<AvailabilitySettingsSnapshot | null>(PREVIOUS_AVAILABILITY_FILE, null);
}

async function writePreviousSnapshot(snapshot: AvailabilitySettingsSnapshot): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      `INSERT INTO appointment_settings (setting_key, setting_value)
       VALUES ('previous_availability_snapshot_json', ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
      [JSON.stringify(snapshot)]
    );
    return;
  }
  await writeJson(PREVIOUS_AVAILABILITY_FILE, snapshot);
}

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
    const workingDays = map.working_days !== undefined
      ? map.working_days
          .split(',')
          .map((n) => n.trim())
          .filter((n) => n !== '')
          .map((n) => Number(n))
          .filter((n) => !Number.isNaN(n) && n >= 0 && n <= 6)
      : DEFAULT_SETTINGS.workingDays;

    const startHour = map.start_hour || DEFAULT_SETTINGS.startHour;
    const endHour = map.end_hour || DEFAULT_SETTINGS.endHour;
    const parsedWeekly = safeParseJson<unknown>(map.weekly_schedule_json, null);
    const weeklySchedule = normalizeWeeklySchedule(parsedWeekly, workingDays, startHour, endHour, false);
    const derived = parsedWeekly
      ? deriveLegacyFromWeekly(weeklySchedule, startHour, endHour)
      : { workingDays, startHour, endHour };
    const prevSnapshot = safeParseJson<AvailabilitySettingsSnapshot | null>(
      map.previous_availability_snapshot_json,
      null
    );

    const intervalRaw = Number(map.booking_interval_minutes || DEFAULT_SETTINGS.bookingIntervalMinutes);
    const bookingIntervalMinutes = [15, 30, 60].includes(intervalRaw)
      ? intervalRaw
      : DEFAULT_SETTINGS.bookingIntervalMinutes;

    return {
      workingDays: derived.workingDays,
      startHour: derived.startHour,
      endHour: derived.endHour,
      slotDuration: Math.max(10, Math.min(240, Number(map.slot_duration || DEFAULT_SETTINGS.slotDuration))),
      bookingIntervalMinutes,
      bufferMinutes: Math.max(0, Number(map.buffer_minutes ?? DEFAULT_SETTINGS.bufferMinutes)),
      minAdvanceHours: Math.max(0, Number(map.min_advance_hours ?? DEFAULT_SETTINGS.minAdvanceHours)),
      maxBookingDays: Math.max(1, Math.min(365, Number(map.max_booking_days ?? DEFAULT_SETTINGS.maxBookingDays))),
      onlineBookingEnabled: map.online_booking_enabled !== 'false',
      onlineBookingDisabledMessage:
        map.online_booking_disabled_message || DEFAULT_SETTINGS.onlineBookingDisabledMessage,
      weeklySchedule,
      hasPreviousSnapshot: Boolean(prevSnapshot),
      previousSnapshotSavedAt: prevSnapshot?.savedAt || null,
      physicalLocation: map.physical_location || DEFAULT_SETTINGS.physicalLocation,
      whatsappNumber: map.whatsapp_number || DEFAULT_SETTINGS.whatsappNumber,
      adminNotificationEmail: map.admin_notification_email || getAdminNotificationEmail(),
      businessEmail: map.business_email || getBusinessEmail(),
    };
  }

  const parsed = await readJson<Partial<AppointmentSettings>>(SETTINGS_FILE, {});
  const prevSnapshot = await readJson<AvailabilitySettingsSnapshot | null>(PREVIOUS_AVAILABILITY_FILE, null);
  const workingDays = Array.isArray(parsed.workingDays)
    ? parsed.workingDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    : DEFAULT_SETTINGS.workingDays;
  const startHour = parsed.startHour || DEFAULT_SETTINGS.startHour;
  const endHour = parsed.endHour || DEFAULT_SETTINGS.endHour;
  const weeklySchedule = normalizeWeeklySchedule(parsed.weeklySchedule, workingDays, startHour, endHour, false);
  const derived = parsed.weeklySchedule
    ? deriveLegacyFromWeekly(weeklySchedule, startHour, endHour)
    : { workingDays, startHour, endHour };
  const intervalRaw = Number(parsed.bookingIntervalMinutes || DEFAULT_SETTINGS.bookingIntervalMinutes);
  const bookingIntervalMinutes = [15, 30, 60].includes(intervalRaw)
    ? intervalRaw
    : DEFAULT_SETTINGS.bookingIntervalMinutes;

  return {
    ...DEFAULT_SETTINGS,
    ...parsed,
    workingDays: derived.workingDays,
    startHour: derived.startHour,
    endHour: derived.endHour,
    slotDuration: Math.max(10, Math.min(240, Number(parsed.slotDuration || DEFAULT_SETTINGS.slotDuration))),
    bookingIntervalMinutes,
    bufferMinutes: Math.max(0, Number(parsed.bufferMinutes ?? DEFAULT_SETTINGS.bufferMinutes)),
    minAdvanceHours: Math.max(0, Number(parsed.minAdvanceHours ?? DEFAULT_SETTINGS.minAdvanceHours)),
    maxBookingDays: Math.max(1, Math.min(365, Number(parsed.maxBookingDays ?? DEFAULT_SETTINGS.maxBookingDays))),
    onlineBookingEnabled: parsed.onlineBookingEnabled !== false,
    onlineBookingDisabledMessage:
      parsed.onlineBookingDisabledMessage || DEFAULT_SETTINGS.onlineBookingDisabledMessage,
    weeklySchedule,
    hasPreviousSnapshot: Boolean(prevSnapshot),
    previousSnapshotSavedAt: prevSnapshot?.savedAt || null,
  };
}

export async function saveAppointmentSettings(
  updates: Partial<AppointmentSettings>,
  adminId?: string,
  options?: { skipSnapshot?: boolean; actionName?: string }
): Promise<AppointmentSettings> {
  const current = await getAppointmentSettings();

  if (!options?.skipSnapshot) {
    await writePreviousSnapshot(buildSnapshotFromSettings(current));
  }

  let nextWeekly = current.weeklySchedule;
  let nextWorkingDays = Array.isArray(updates.workingDays)
    ? updates.workingDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    : current.workingDays;
  let nextStartHour = updates.startHour ? normalizeTimeHHMM(updates.startHour) : current.startHour;
  let nextEndHour = updates.endHour ? normalizeTimeHHMM(updates.endHour) : current.endHour;

  if (updates.weeklySchedule) {
    nextWeekly = normalizeWeeklySchedule(
      updates.weeklySchedule,
      nextWorkingDays,
      nextStartHour,
      nextEndHour,
      true
    );
    const derived = deriveLegacyFromWeekly(nextWeekly, nextStartHour, nextEndHour);
    nextWorkingDays = derived.workingDays;
    nextStartHour = derived.startHour;
    nextEndHour = derived.endHour;
  } else if (
    Array.isArray(updates.workingDays) ||
    updates.startHour !== undefined ||
    updates.endHour !== undefined
  ) {
    nextWeekly = buildDefaultWeeklySchedule(nextWorkingDays, nextStartHour, nextEndHour);
    // Preserve any existing breaks on days that stayed enabled
    for (let d = 0; d <= 6; d++) {
      const prevDay = current.weeklySchedule[String(d)];
      if (prevDay && prevDay.breaks?.length > 0 && nextWeekly[String(d)]) {
        nextWeekly[String(d)].breaks = prevDay.breaks;
      }
    }
  }

  const slotDurationRaw = updates.slotDuration !== undefined ? Number(updates.slotDuration) : current.slotDuration;
  if (!Number.isFinite(slotDurationRaw) || slotDurationRaw < 10 || slotDurationRaw > 240) {
    throw new Error('Default appointment duration must be between 10 and 240 minutes.');
  }

  const intervalRaw =
    updates.bookingIntervalMinutes !== undefined
      ? Number(updates.bookingIntervalMinutes)
      : current.bookingIntervalMinutes;
  const bookingIntervalMinutes = [15, 30, 60].includes(intervalRaw)
    ? intervalRaw
    : current.bookingIntervalMinutes;

  const onlineBookingEnabled =
    updates.onlineBookingEnabled !== undefined
      ? Boolean(updates.onlineBookingEnabled)
      : current.onlineBookingEnabled;

  const onlineBookingDisabledMessage =
    updates.onlineBookingDisabledMessage !== undefined
      ? String(updates.onlineBookingDisabledMessage).trim().slice(0, 400) ||
        DEFAULT_SETTINGS.onlineBookingDisabledMessage
      : current.onlineBookingDisabledMessage;

  const next: AppointmentSettings = {
    ...current,
    ...updates,
    workingDays: nextWorkingDays,
    startHour: nextStartHour,
    endHour: nextEndHour,
    slotDuration: Math.round(slotDurationRaw),
    bookingIntervalMinutes,
    bufferMinutes:
      updates.bufferMinutes !== undefined
        ? Math.max(0, Math.min(180, Math.round(Number(updates.bufferMinutes))))
        : current.bufferMinutes,
    minAdvanceHours:
      updates.minAdvanceHours !== undefined
        ? Math.max(0, Math.min(720, Number(updates.minAdvanceHours)))
        : current.minAdvanceHours,
    maxBookingDays:
      updates.maxBookingDays !== undefined
        ? Math.max(1, Math.min(365, Math.round(Number(updates.maxBookingDays))))
        : current.maxBookingDays,
    onlineBookingEnabled,
    onlineBookingDisabledMessage,
    weeklySchedule: nextWeekly,
  };

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const pairs: Array<[string, string]> = [
      ['working_days', next.workingDays.join(',')],
      ['start_hour', next.startHour],
      ['end_hour', next.endHour],
      ['slot_duration', String(next.slotDuration)],
      ['booking_interval_minutes', String(next.bookingIntervalMinutes)],
      ['buffer_minutes', String(next.bufferMinutes)],
      ['min_advance_hours', String(next.minAdvanceHours)],
      ['max_booking_days', String(next.maxBookingDays)],
      ['online_booking_enabled', next.onlineBookingEnabled ? 'true' : 'false'],
      ['online_booking_disabled_message', next.onlineBookingDisabledMessage],
      ['weekly_schedule_json', JSON.stringify(next.weeklySchedule)],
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
    const toPersist = { ...next };
    delete toPersist.hasPreviousSnapshot;
    delete toPersist.previousSnapshotSavedAt;
    await writeJson(SETTINGS_FILE, toPersist);
  }

  const prevMeta = await readPreviousSnapshot();
  next.hasPreviousSnapshot = Boolean(prevMeta);
  next.previousSnapshotSavedAt = prevMeta?.savedAt || null;

  if (adminId) {
    await logAdminActivity(
      adminId,
      options?.actionName || 'AVAILABILITY_UPDATED',
      `Updated availability settings (online booking: ${next.onlineBookingEnabled ? 'enabled' : 'disabled'}, duration: ${next.slotDuration}m, interval: ${next.bookingIntervalMinutes}m, buffer: ${next.bufferMinutes}m, days: ${next.workingDays.join(',')}).`
    );
  }
  return next;
}

export async function resetAvailabilityToPrevious(adminId?: string): Promise<AppointmentSettings> {
  const prev = await readPreviousSnapshot();
  if (!prev) {
    throw new Error('No previous availability schedule snapshot is saved yet.');
  }
  const restored = await saveAppointmentSettings(
    {
      workingDays: prev.workingDays,
      startHour: prev.startHour,
      endHour: prev.endHour,
      slotDuration: prev.slotDuration,
      bookingIntervalMinutes: prev.bookingIntervalMinutes,
      bufferMinutes: prev.bufferMinutes,
      minAdvanceHours: prev.minAdvanceHours,
      maxBookingDays: prev.maxBookingDays,
      onlineBookingEnabled: prev.onlineBookingEnabled,
      onlineBookingDisabledMessage: prev.onlineBookingDisabledMessage,
      weeklySchedule: prev.weeklySchedule,
    },
    adminId,
    { actionName: 'AVAILABILITY_RESET_PREVIOUS' }
  );
  return restored;
}

// ======================= SPECIAL DATES, HOLIDAYS & VACATIONS =======================

export async function getSpecialDateOverrides(): Promise<SpecialDateOverrideRecord[]> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute('SELECT * FROM special_date_overrides ORDER BY override_date ASC');
    return Array.isArray(rows)
      ? rows.map((r) => {
          const row = r as Record<string, unknown>;
          return {
            id: String(row.id),
            overrideDate: toMysqlDate(row.override_date),
            mode: row.mode === 'custom_hours' ? 'custom_hours' : 'blocked',
            category: (['blocked', 'holiday', 'vacation', 'custom'].includes(String(row.category))
              ? String(row.category)
              : 'custom') as SpecialOverrideCategory,
            label: String(row.label || row.reason || 'Special Date'),
            sessions: normalizeTimeRangeList(safeParseJson(row.sessions_json ? String(row.sessions_json) : undefined, []), false),
            breaks: normalizeBreakRangeList(safeParseJson(row.breaks_json ? String(row.breaks_json) : undefined, []), false),
            reason: row.reason ? String(row.reason) : undefined,
            createdByAdminId: row.created_by_admin_id ? String(row.created_by_admin_id) : null,
            createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
            updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : undefined,
          };
        })
      : [];
  }

  const raw = await readJson<SpecialDateOverrideRecord[]>(SPECIAL_OVERRIDES_FILE, []);
  return raw
    .map((item) => ({
      ...item,
      sessions: normalizeTimeRangeList(item.sessions || [], false),
      breaks: normalizeBreakRangeList(item.breaks || [], false),
    }))
    .sort((a, b) => a.overrideDate.localeCompare(b.overrideDate));
}

export async function upsertSpecialDateOverride(
  input: {
    overrideDate: string;
    mode: SpecialOverrideMode;
    category?: SpecialOverrideCategory;
    label?: string;
    sessions?: TimeRange[];
    breaks?: BreakRange[];
    reason?: string;
  },
  adminId?: string
): Promise<SpecialDateOverrideRecord> {
  const cleanDate = String(input.overrideDate || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error('Invalid date format. Expected YYYY-MM-DD.');
  }
  const mode: SpecialOverrideMode = input.mode === 'custom_hours' ? 'custom_hours' : 'blocked';
  const category: SpecialOverrideCategory =
    input.category && ['blocked', 'holiday', 'vacation', 'custom'].includes(input.category)
      ? input.category
      : mode === 'blocked'
      ? 'blocked'
      : 'custom';
  const sessions = mode === 'custom_hours' ? normalizeTimeRangeList(input.sessions || [], true) : [];
  if (mode === 'custom_hours' && sessions.length === 0) {
    throw new Error('Custom hours override requires at least one valid working session.');
  }
  const breaks = mode === 'custom_hours' ? normalizeBreakRangeList(input.breaks || [], true) : [];
  const label = (input.label || '').trim().slice(0, 160) || (mode === 'blocked' ? 'Blocked Date' : 'Custom Hours');
  const reason = (input.reason || '').trim().slice(0, 255) || undefined;
  const nowIso = new Date().toISOString();

  const existingAll = await getSpecialDateOverrides();
  const existing = existingAll.find((r) => r.overrideDate === cleanDate);

  const record: SpecialDateOverrideRecord = {
    id: existing?.id || `ovr_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    overrideDate: cleanDate,
    mode,
    category,
    label,
    sessions,
    breaks,
    reason,
    createdByAdminId: adminId || existing?.createdByAdminId || null,
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      `INSERT INTO special_date_overrides
        (id, override_date, mode, category, label, sessions_json, breaks_json, reason, created_by_admin_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         mode = VALUES(mode),
         category = VALUES(category),
         label = VALUES(label),
         sessions_json = VALUES(sessions_json),
         breaks_json = VALUES(breaks_json),
         reason = VALUES(reason),
         created_by_admin_id = VALUES(created_by_admin_id)`,
      [
        record.id,
        record.overrideDate,
        record.mode,
        record.category,
        record.label,
        record.mode === 'custom_hours' ? JSON.stringify(record.sessions) : null,
        record.mode === 'custom_hours' ? JSON.stringify(record.breaks) : null,
        record.reason || null,
        record.createdByAdminId || null,
      ]
    );
  } else {
    const filtered = existingAll.filter((r) => r.overrideDate !== cleanDate);
    filtered.push(record);
    filtered.sort((a, b) => a.overrideDate.localeCompare(b.overrideDate));
    await writeJson(SPECIAL_OVERRIDES_FILE, filtered);
  }

  if (adminId) {
    await logAdminActivity(
      adminId,
      'SPECIAL_DATE_SAVED',
      `Set special availability for ${cleanDate} (${record.mode}: ${record.label}).`
    );
  }
  return record;
}

export async function deleteSpecialDateOverride(idOrDate: string, adminId?: string): Promise<boolean> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [res] = await pool.execute(
      'DELETE FROM special_date_overrides WHERE id = ? OR override_date = ?',
      [idOrDate, idOrDate]
    );
    const removed = Boolean((res as { affectedRows?: number }).affectedRows);
    if (removed && adminId) {
      await logAdminActivity(adminId, 'SPECIAL_DATE_REMOVED', `Removed special date override (${idOrDate}).`);
    }
    return removed;
  }

  const all = await getSpecialDateOverrides();
  const filtered = all.filter((r) => r.id !== idOrDate && r.overrideDate !== idOrDate);
  if (filtered.length === all.length) return false;
  await writeJson(SPECIAL_OVERRIDES_FILE, filtered);
  if (adminId) {
    await logAdminActivity(adminId, 'SPECIAL_DATE_REMOVED', `Removed special date override (${idOrDate}).`);
  }
  return true;
}

export async function getAnnualHolidays(): Promise<AnnualHolidayRecord[]> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute('SELECT * FROM annual_holidays ORDER BY month_num ASC, day_num ASC');
    return Array.isArray(rows)
      ? rows.map((r) => {
          const row = r as Record<string, unknown>;
          return {
            id: String(row.id),
            month: Number(row.month_num),
            day: Number(row.day_num),
            name: String(row.name),
            reason: row.reason ? String(row.reason) : undefined,
            isActive: Boolean(row.is_active),
            createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
          };
        })
      : [];
  }

  const raw = await readJson<AnnualHolidayRecord[]>(ANNUAL_HOLIDAYS_FILE, []);
  return raw.sort((a, b) => a.month - b.month || a.day - b.day);
}

export async function addAnnualHoliday(
  input: { month: number; day: number; name: string; reason?: string; isActive?: boolean },
  adminId?: string
): Promise<AnnualHolidayRecord> {
  const month = Math.round(Number(input.month));
  const day = Math.round(Number(input.day));
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error('Holiday month must be between 1 and 12.');
  }
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    throw new Error('Holiday day must be between 1 and 31.');
  }
  const name = String(input.name || '').trim().slice(0, 160);
  if (!name) throw new Error('Holiday name is required.');

  const all = await getAnnualHolidays();
  const existing = all.find((h) => h.month === month && h.day === day);
  const record: AnnualHolidayRecord = {
    id: existing?.id || `hol_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    month,
    day,
    name,
    reason: input.reason?.trim().slice(0, 255) || undefined,
    isActive: input.isActive !== undefined ? Boolean(input.isActive) : true,
    createdAt: existing?.createdAt || new Date().toISOString(),
  };

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      `INSERT INTO annual_holidays (id, month_num, day_num, name, reason, is_active)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), reason = VALUES(reason), is_active = VALUES(is_active)`,
      [record.id, record.month, record.day, record.name, record.reason || null, record.isActive ? 1 : 0]
    );
  } else {
    const filtered = all.filter((h) => !(h.month === month && h.day === day));
    filtered.push(record);
    filtered.sort((a, b) => a.month - b.month || a.day - b.day);
    await writeJson(ANNUAL_HOLIDAYS_FILE, filtered);
  }

  if (adminId) {
    await logAdminActivity(
      adminId,
      'ANNUAL_HOLIDAY_SAVED',
      `Saved annual holiday ${name} (${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}).`
    );
  }
  return record;
}

export async function deleteAnnualHoliday(id: string, adminId?: string): Promise<boolean> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [res] = await pool.execute('DELETE FROM annual_holidays WHERE id = ?', [id]);
    const removed = Boolean((res as { affectedRows?: number }).affectedRows);
    if (removed && adminId) {
      await logAdminActivity(adminId, 'ANNUAL_HOLIDAY_REMOVED', `Removed annual holiday (${id}).`);
    }
    return removed;
  }

  const all = await getAnnualHolidays();
  const filtered = all.filter((h) => h.id !== id);
  if (filtered.length === all.length) return false;
  await writeJson(ANNUAL_HOLIDAYS_FILE, filtered);
  if (adminId) {
    await logAdminActivity(adminId, 'ANNUAL_HOLIDAY_REMOVED', `Removed annual holiday (${id}).`);
  }
  return true;
}

export async function getVacationPeriods(): Promise<VacationPeriodRecord[]> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute('SELECT * FROM vacation_periods ORDER BY start_date ASC');
    return Array.isArray(rows)
      ? rows.map((r) => {
          const row = r as Record<string, unknown>;
          return {
            id: String(row.id),
            name: String(row.name),
            startDate: toMysqlDate(row.start_date),
            endDate: toMysqlDate(row.end_date),
            reason: row.reason ? String(row.reason) : undefined,
            isActive: Boolean(row.is_active),
            createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
          };
        })
      : [];
  }

  const raw = await readJson<VacationPeriodRecord[]>(VACATION_PERIODS_FILE, []);
  return raw.sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export async function addVacationPeriod(
  input: { name: string; startDate: string; endDate: string; reason?: string; isActive?: boolean },
  adminId?: string
): Promise<VacationPeriodRecord> {
  const name = String(input.name || '').trim().slice(0, 160);
  const startDate = String(input.startDate || '').trim().slice(0, 10);
  const endDate = String(input.endDate || '').trim().slice(0, 10);
  if (!name) throw new Error('Vacation period name is required.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    throw new Error('Vacation start and end dates must use YYYY-MM-DD format.');
  }
  if (endDate < startDate) {
    throw new Error('Vacation end date must be on or after the start date.');
  }

  const record: VacationPeriodRecord = {
    id: `vac_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    name,
    startDate,
    endDate,
    reason: input.reason?.trim().slice(0, 255) || undefined,
    isActive: input.isActive !== undefined ? Boolean(input.isActive) : true,
    createdAt: new Date().toISOString(),
  };

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      `INSERT INTO vacation_periods (id, name, start_date, end_date, reason, is_active)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [record.id, record.name, record.startDate, record.endDate, record.reason || null, record.isActive ? 1 : 0]
    );
  } else {
    const all = await getVacationPeriods();
    all.push(record);
    all.sort((a, b) => a.startDate.localeCompare(b.startDate));
    await writeJson(VACATION_PERIODS_FILE, all);
  }

  if (adminId) {
    await logAdminActivity(adminId, 'VACATION_ADDED', `Added vacation period ${name} (${startDate} to ${endDate}).`);
  }
  return record;
}

export async function deleteVacationPeriod(id: string, adminId?: string): Promise<boolean> {
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [res] = await pool.execute('DELETE FROM vacation_periods WHERE id = ?', [id]);
    const removed = Boolean((res as { affectedRows?: number }).affectedRows);
    if (removed && adminId) {
      await logAdminActivity(adminId, 'VACATION_REMOVED', `Removed vacation period (${id}).`);
    }
    return removed;
  }

  const all = await getVacationPeriods();
  const filtered = all.filter((v) => v.id !== id);
  if (filtered.length === all.length) return false;
  await writeJson(VACATION_PERIODS_FILE, filtered);
  if (adminId) {
    await logAdminActivity(adminId, 'VACATION_REMOVED', `Removed vacation period (${id}).`);
  }
  return true;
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

function toIsoOrNull(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    return Number.isFinite(val.getTime()) ? val.toISOString() : null;
  }
  const raw = String(val).trim();
  if (!raw) return null;
  // Bare MySQL DATETIME strings in this app are stored in Africa/Nairobi (+03:00)
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(raw)) {
    const normalized = `${raw.replace(' ', 'T')}+03:00`;
    const d = new Date(normalized);
    return Number.isFinite(d.getTime()) ? d.toISOString() : null;
  }
  const d = new Date(raw);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

function normalizeMeetStatus(
  raw: unknown,
  meetingType: 'online' | 'physical',
  meetLink?: string
): GoogleMeetStatus {
  if (meetingType === 'physical') return 'not_applicable';
  if (isRealGoogleMeetLink(meetLink)) return 'generated';
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'generated' || v === 'failed' || v === 'pending' || v === 'not_applicable') {
    return v === 'generated' && !isRealGoogleMeetLink(meetLink) ? 'failed' : v;
  }
  return 'pending';
}

function normalizeEmailStatus(raw: unknown): DeliveryEmailStatus {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'sent' || v === 'failed' || v === 'skipped' || v === 'pending') return v;
  return 'pending';
}

function normalizeReminderStatus(raw: unknown): ReminderDeliveryStatus {
  const v = String(raw || '').trim().toLowerCase();
  if (
    v === 'scheduled' ||
    v === 'sent' ||
    v === 'failed' ||
    v === 'skipped' ||
    v === 'cancelled' ||
    v === 'pending'
  ) {
    return v;
  }
  return 'pending';
}

function normalizeAppointmentSource(raw: unknown): AppointmentSource {
  return String(raw || '').trim().toLowerCase() === 'admin_manual' ? 'admin_manual' : 'client_online';
}

function normalizeMeetingMethod(
  raw: unknown,
  legacyMeetingType: 'online' | 'physical'
): MeetingMethod {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'google_meet' || v === 'phone_call' || v === 'physical') return v;
  return legacyMeetingType === 'physical' ? 'physical' : 'google_meet';
}

function meetingMethodToLegacyType(method: MeetingMethod): 'online' | 'physical' {
  return method === 'google_meet' ? 'online' : 'physical';
}

function normalizeNotificationPreference(raw: unknown): NotificationPreference {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'both' || v === 'email' || v === 'sms' || v === 'none') return v;
  return 'both';
}

export function isDeliverableEmail(email?: string | null): boolean {
  if (!email) return false;
  const trimmed = email.trim().toLowerCase();
  if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return false;
  return !trimmed.endsWith('.invalid');
}

function buildPlaceholderEmail(fullName: string, phone: string): string {
  const slug = `${fullName} ${phone}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'client';
  return `no-email+${slug}-${crypto.randomBytes(3).toString('hex')}@placeholder.invalid`;
}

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

  const legacyMeetingType: 'online' | 'physical' =
    row.meeting_type === 'physical' ? 'physical' : 'online';
  const meetingMethod = normalizeMeetingMethod(row.meeting_method, legacyMeetingType);
  const meetingType = meetingMethodToLegacyType(meetingMethod);
  const rawMeetLink = row.google_meet_link
    ? String(row.google_meet_link)
    : row.meeting_link
    ? String(row.meeting_link)
    : undefined;
  const safeMeetLink =
    meetingMethod === 'google_meet' && isRealGoogleMeetLink(rawMeetLink)
      ? rawMeetLink!.trim()
      : undefined;
  const googleEventId = row.google_calendar_event_id
    ? String(row.google_calendar_event_id)
    : row.google_event_id
    ? String(row.google_event_id)
    : undefined;
  const timezone = String(row.appointment_timezone || row.timezone || getConfiguredTimezone());
  const updatedAt = row.appointment_updated_at
    ? toIsoOrNull(row.appointment_updated_at) || new Date().toISOString()
    : row.updated_at
    ? new Date(String(row.updated_at)).toISOString()
    : new Date().toISOString();

  return {
    id: String(row.id),
    referenceNumber: String(row.reference_number),
    clientId: String(row.client_id),
    client,
    serviceId: String(row.service_id),
    serviceName: row.s_name_en ? String(row.s_name_en) : undefined,
    appointmentTitle: row.appointment_title ? String(row.appointment_title) : undefined,
    appointmentSource: normalizeAppointmentSource(row.appointment_source),
    meetingMethod,
    createdByAdminId: row.created_by_admin_id ? String(row.created_by_admin_id) : null,
    updatedByAdminId: row.updated_by_admin_id ? String(row.updated_by_admin_id) : null,
    notificationPreference: normalizeNotificationPreference(row.notification_preference),
    smsConsent: Boolean(row.sms_consent),
    smsConfirmationStatus: normalizeEmailStatus(row.sms_confirmation_status),
    smsConfirmationError: row.sms_confirmation_error
      ? String(row.sms_confirmation_error)
      : undefined,
    smsReminderStatus: normalizeReminderStatus(row.sms_reminder_status),
    smsReminderError: row.sms_reminder_error ? String(row.sms_reminder_error) : undefined,
    appointmentDate: toMysqlDate(row.appointment_date),
    startTime: normalizeTimeHHMM(row.start_time),
    endTime: normalizeTimeHHMM(row.end_time),
    timezone,
    appointmentTimezone: timezone,
    meetingType,
    meetingLink: safeMeetLink,
    googleMeetLink: safeMeetLink,
    meetingLocation: row.meeting_location ? String(row.meeting_location) : undefined,
    googleEventId,
    googleCalendarEventId: googleEventId,
    googleMeetConferenceId: row.google_meet_conference_id
      ? String(row.google_meet_conference_id)
      : undefined,
    googleMeetStatus: normalizeMeetStatus(row.google_meet_status, meetingType, safeMeetLink),
    googleMeetError: row.google_meet_error ? String(row.google_meet_error) : undefined,
    adminConfirmationEmailStatus: normalizeEmailStatus(row.admin_confirmation_email_status),
    clientConfirmationEmailStatus: normalizeEmailStatus(row.client_confirmation_email_status),
    adminConfirmationEmailError: row.admin_confirmation_email_error
      ? String(row.admin_confirmation_email_error)
      : undefined,
    clientConfirmationEmailError: row.client_confirmation_email_error
      ? String(row.client_confirmation_email_error)
      : undefined,
    adminReminderStatus: normalizeReminderStatus(row.admin_reminder_status),
    clientReminderStatus: normalizeReminderStatus(row.client_reminder_status),
    adminReminderError: row.admin_reminder_error ? String(row.admin_reminder_error) : undefined,
    clientReminderError: row.client_reminder_error ? String(row.client_reminder_error) : undefined,
    adminReminderSentAt: toIsoOrNull(row.admin_reminder_sent_at),
    clientReminderSentAt: toIsoOrNull(row.client_reminder_sent_at),
    reminderScheduledAt: toIsoOrNull(row.reminder_scheduled_at),
    status: normalizeStatus(row.status as string),
    budgetRange: row.budget_range ? String(row.budget_range) : undefined,
    projectDescription: row.project_description ? String(row.project_description) : undefined,
    additionalNotes: row.additional_notes ? String(row.additional_notes) : undefined,
    adminNotes: row.admin_notes ? String(row.admin_notes) : undefined,
    approvedBy: row.approved_by ? String(row.approved_by) : null,
    rejectedBy: row.rejected_by ? String(row.rejected_by) : null,
    approvedAt: toIsoOrNull(row.approved_at),
    rejectedAt: toIsoOrNull(row.rejected_at),
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : null,
    createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
    updatedAt,
    appointmentUpdatedAt: updatedAt,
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
    .map((app) => {
      const legacyMeetingType: 'online' | 'physical' =
        app.meetingType === 'physical' ? 'physical' : 'online';
      const meetingMethod = normalizeMeetingMethod(app.meetingMethod, legacyMeetingType);
      const meetingType = meetingMethodToLegacyType(meetingMethod);
      const candidateLink = app.googleMeetLink || app.meetingLink;
      const safeMeetLink =
        meetingMethod === 'google_meet' && isRealGoogleMeetLink(candidateLink)
          ? candidateLink!.trim()
          : undefined;
      const googleEventId = app.googleCalendarEventId || app.googleEventId;
      const timezone = app.appointmentTimezone || app.timezone || getConfiguredTimezone();
      return {
        ...app,
        status: normalizeStatus(app.status),
        appointmentSource: normalizeAppointmentSource(app.appointmentSource),
        meetingMethod,
        notificationPreference: normalizeNotificationPreference(app.notificationPreference),
        smsConsent: Boolean(app.smsConsent),
        smsConfirmationStatus: normalizeEmailStatus(app.smsConfirmationStatus),
        smsReminderStatus: normalizeReminderStatus(app.smsReminderStatus),
        timezone,
        appointmentTimezone: timezone,
        meetingType,
        meetingLink: safeMeetLink,
        googleMeetLink: safeMeetLink,
        googleEventId,
        googleCalendarEventId: googleEventId,
        googleMeetStatus: normalizeMeetStatus(app.googleMeetStatus, meetingType, safeMeetLink),
        adminConfirmationEmailStatus: normalizeEmailStatus(app.adminConfirmationEmailStatus),
        clientConfirmationEmailStatus: normalizeEmailStatus(app.clientConfirmationEmailStatus),
        adminReminderStatus: normalizeReminderStatus(app.adminReminderStatus),
        clientReminderStatus: normalizeReminderStatus(app.clientReminderStatus),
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
      };
    })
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
      await persistSingleAppointmentUpdate(app);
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
    meetingLink: isRealGoogleMeetLink(app.googleMeetLink || app.meetingLink)
      ? (app.googleMeetLink || app.meetingLink)
      : undefined,
    meetingLocation: app.meetingLocation,
    status: app.status,
    rejectionReason: app.status === 'REJECTED' ? app.rejectionReason : null,
    createdAt: app.createdAt,
    updatedAt: app.updatedAt,
  };
}

// ======================= SLOT AVAILABILITY =======================

interface ResolvedDaySchedule {
  open: boolean;
  source: 'paused' | 'blocked_override' | 'blocked_date' | 'holiday' | 'vacation' | 'custom_override' | 'weekly' | 'non_working_day';
  reason?: string;
  publicReason?: string;
  sessions: TimeRange[];
  breaks: BreakRange[];
}

function resolveEffectiveDaySchedule(
  dateStr: string,
  settings: AppointmentSettings,
  blockedDates: string[],
  overrides: SpecialDateOverrideRecord[],
  holidays: AnnualHolidayRecord[],
  vacations: VacationPeriodRecord[],
  ignoreGlobalPause = false
): ResolvedDaySchedule {
  if (!ignoreGlobalPause && settings.onlineBookingEnabled === false) {
    return {
      open: false,
      source: 'paused',
      reason: settings.onlineBookingDisabledMessage || 'Online bookings are temporarily paused.',
      publicReason: settings.onlineBookingDisabledMessage || 'Online bookings are temporarily paused.',
      sessions: [],
      breaks: [],
    };
  }

  const override = overrides.find((o) => o.overrideDate === dateStr);
  if (override && override.mode === 'blocked') {
    return {
      open: false,
      source: 'blocked_override',
      reason: override.reason || override.label || 'Date blocked by administrator',
      publicReason: override.label || 'Unavailable',
      sessions: [],
      breaks: [],
    };
  }

  if (blockedDates.includes(dateStr)) {
    return {
      open: false,
      source: 'blocked_date',
      reason: 'Date blocked by administrator',
      publicReason: 'Unavailable',
      sessions: [],
      breaks: [],
    };
  }

  const [, mmStr, ddStr] = dateStr.split('-');
  const monthNum = Number(mmStr);
  const dayNum = Number(ddStr);
  const holiday = holidays.find((h) => h.isActive && h.month === monthNum && h.day === dayNum);
  if (holiday) {
    return {
      open: false,
      source: 'holiday',
      reason: `Holiday: ${holiday.name}`,
      publicReason: holiday.name,
      sessions: [],
      breaks: [],
    };
  }

  const vacation = vacations.find(
    (v) => v.isActive && dateStr >= v.startDate && dateStr <= v.endDate
  );
  if (vacation) {
    return {
      open: false,
      source: 'vacation',
      reason: `Vacation: ${vacation.name}`,
      publicReason: 'Unavailable',
      sessions: [],
      breaks: [],
    };
  }

  if (override && override.mode === 'custom_hours' && override.sessions.length > 0) {
    return {
      open: true,
      source: 'custom_override',
      reason: override.label,
      publicReason: override.label,
      sessions: override.sessions,
      breaks: override.breaks || [],
    };
  }

  const dow = getDayOfWeekNairobi(dateStr);
  const daySchedule = settings.weeklySchedule?.[String(dow)];
  if (!daySchedule || !daySchedule.enabled || !daySchedule.sessions?.length) {
    return {
      open: false,
      source: 'non_working_day',
      reason: 'Non-working day',
      publicReason: 'Closed',
      sessions: [],
      breaks: [],
    };
  }

  return {
    open: true,
    source: 'weekly',
    sessions: daySchedule.sessions,
    breaks: daySchedule.breaks || [],
  };
}

function generateCandidateSlots(
  sessions: TimeRange[],
  breaks: BreakRange[],
  duration: number,
  stepMinutes: number
): Array<{ startMinutes: number; endMinutes: number; startTime: string; endTime: string; inBreak?: string }> {
  const step = Math.max(15, stepMinutes);
  const results: Array<{
    startMinutes: number;
    endMinutes: number;
    startTime: string;
    endTime: string;
    inBreak?: string;
  }> = [];
  const seenStarts = new Set<number>();

  for (const session of sessions) {
    const startMins = parseMinutes(session.start);
    const endMins = parseMinutes(session.end);
    for (let current = startMins; current + duration <= endMins; current += step) {
      if (seenStarts.has(current)) continue;
      const slotEndMins = current + duration;
      const hitBreak = breaks.find(
        (b) => !(slotEndMins <= parseMinutes(b.start) || current >= parseMinutes(b.end))
      );
      seenStarts.add(current);
      results.push({
        startMinutes: current,
        endMinutes: slotEndMins,
        startTime: formatMinutes(current),
        endTime: formatMinutes(slotEndMins),
        inBreak: hitBreak ? hitBreak.label || 'Break' : undefined,
      });
    }
  }

  results.sort((a, b) => a.startMinutes - b.startMinutes);
  return results;
}

export async function getAvailableSlotsForDate(
  date: string,
  serviceId?: string,
  ignoreAppointmentId?: string,
  options?: { publicView?: boolean; ignoreGlobalPause?: boolean }
): Promise<{
  date: string;
  blocked: boolean;
  reason?: string;
  source?: ResolvedDaySchedule['source'];
  onlineBookingEnabled: boolean;
  slots: TimeSlotOption[];
  settings: AppointmentSettings;
}> {
  const settings = await getAppointmentSettings();
  const services = await getAllServices(true);
  const selectedService = services.find((s) => s.id === serviceId) || services[0];
  const duration = selectedService?.durationMinutes || settings.slotDuration || 30;
  const buffer = settings.bufferMinutes || 0;
  const step = settings.bookingIntervalMinutes || 30;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return {
      date,
      blocked: true,
      reason: 'Invalid date',
      onlineBookingEnabled: settings.onlineBookingEnabled,
      slots: [],
      settings,
    };
  }

  const nairobiNow = getNairobiDateTimeParts();
  if (date < nairobiNow.dateStr) {
    return {
      date,
      blocked: true,
      reason: 'Past date cannot be booked',
      onlineBookingEnabled: settings.onlineBookingEnabled,
      slots: [],
      settings,
    };
  }

  const maxDate = addDaysToDateStr(nairobiNow.dateStr, settings.maxBookingDays || 60);
  if (date > maxDate) {
    return {
      date,
      blocked: true,
      reason: `Bookings are limited to ${settings.maxBookingDays} days in advance`,
      onlineBookingEnabled: settings.onlineBookingEnabled,
      slots: [],
      settings,
    };
  }

  const [blockedDates, overrides, holidays, vacations, allApps, blockedSlots, calendarBusy] =
    await Promise.all([
      getBlockedDates(),
      getSpecialDateOverrides(),
      getAnnualHolidays(),
      getVacationPeriods(),
      getAllAppointments(),
      getBlockedTimeSlots(date),
      getCalendarBusySlots(date),
    ]);

  const resolved = resolveEffectiveDaySchedule(
    date,
    settings,
    blockedDates,
    overrides,
    holidays,
    vacations,
    Boolean(options?.ignoreGlobalPause)
  );

  if (!resolved.open) {
    return {
      date,
      blocked: true,
      source: resolved.source,
      reason: options?.publicView ? resolved.publicReason || 'Unavailable' : resolved.reason,
      onlineBookingEnabled: settings.onlineBookingEnabled,
      slots: [],
      settings,
    };
  }

  const activeDayApps = allApps.filter(
    (a) =>
      a.id !== ignoreAppointmentId &&
      a.appointmentDate === date &&
      a.status !== 'CANCELLED' &&
      a.status !== 'REJECTED'
  );

  const minAdvanceMins = (settings.minAdvanceHours || 0) * 60;
  const candidates = generateCandidateSlots(resolved.sessions, resolved.breaks, duration, step);
  const slots: TimeSlotOption[] = [];

  for (const cand of candidates) {
    const { startMinutes: current, endMinutes: slotEndMins, startTime: slotStart, endTime: slotEnd } = cand;

    if (cand.inBreak) {
      // Breaks are completely excluded from selectable slots (not returned as open)
      continue;
    }

    let unavailableReason: string | undefined;

    if (date === nairobiNow.dateStr && current < nairobiNow.minutesSinceMidnight + minAdvanceMins) {
      unavailableReason = options?.publicView ? 'Unavailable' : 'Too close to current time or in the past';
    }

    if (!unavailableReason) {
      const overlapsBlockedSlot = blockedSlots.some(
        (bs) => !(slotEnd <= bs.startTime || slotStart >= bs.endTime)
      );
      if (overlapsBlockedSlot) {
        unavailableReason = options?.publicView ? 'Unavailable' : 'Blocked by administrator';
      }
    }

    if (!unavailableReason) {
      const overlapsApp = activeDayApps.some((app) => {
        const appStart = parseMinutes(app.startTime);
        const appEndWithBuffer = parseMinutes(app.endTime) + buffer;
        return !(slotEndMins <= appStart - buffer || current >= appEndWithBuffer);
      });
      if (overlapsApp) {
        unavailableReason = options?.publicView ? 'Unavailable' : 'Already booked';
      }
    }

    if (!unavailableReason && calendarBusy.length > 0) {
      const overlapsCalendar = calendarBusy.some(
        (b) => !(slotEndMins <= b.startMinutes || current >= b.endMinutes)
      );
      if (overlapsCalendar) {
        // Never leak private Google Calendar event titles or details to public visitors
        unavailableReason = options?.publicView ? 'Unavailable' : 'Busy on Google Calendar';
      }
    }

    slots.push({
      startTime: slotStart,
      endTime: slotEnd,
      available: !unavailableReason,
      reason: unavailableReason,
    });
  }

  return {
    date,
    blocked: false,
    source: resolved.source,
    onlineBookingEnabled: settings.onlineBookingEnabled,
    slots,
    settings,
  };
}

export async function getMonthAvailability(
  yearMonth: string, // YYYY-MM
  serviceId?: string,
  options?: { publicView?: boolean; ignoreGlobalPause?: boolean }
): Promise<{
  month: string;
  timezone: string;
  workingDays: number[];
  onlineBookingEnabled: boolean;
  onlineBookingDisabledMessage?: string;
  dates: Array<{
    date: string;
    available: boolean;
    availableSlotCount: number;
    reason?: string;
    overrideLabel?: string;
  }>;
}> {
  if (!/^\d{4}-\d{2}$/.test(yearMonth)) {
    throw new Error('Invalid month format. Expected YYYY-MM.');
  }

  const [year, month] = yearMonth.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const settings = await getAppointmentSettings();
  const services = await getAllServices(true);
  const selectedService = services.find((s) => s.id === serviceId) || services[0];
  const duration = selectedService?.durationMinutes || settings.slotDuration || 30;
  const buffer = settings.bufferMinutes || 0;
  const step = settings.bookingIntervalMinutes || 30;
  const minAdvanceMins = (settings.minAdvanceHours || 0) * 60;

  const nairobiNow = getNairobiDateTimeParts();
  const maxDate = addDaysToDateStr(nairobiNow.dateStr, settings.maxBookingDays || 60);
  const [blockedDates, overrides, holidays, vacations, allBlockedSlots, allApps] = await Promise.all([
    getBlockedDates(),
    getSpecialDateOverrides(),
    getAnnualHolidays(),
    getVacationPeriods(),
    getBlockedTimeSlots(),
    getAllAppointments(),
  ]);

  const dates: Array<{
    date: string;
    available: boolean;
    availableSlotCount: number;
    reason?: string;
    overrideLabel?: string;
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

    const resolved = resolveEffectiveDaySchedule(
      dateStr,
      settings,
      blockedDates,
      overrides,
      holidays,
      vacations,
      Boolean(options?.ignoreGlobalPause)
    );

    if (!resolved.open) {
      dates.push({
        date: dateStr,
        available: false,
        availableSlotCount: 0,
        reason: options?.publicView ? resolved.publicReason || 'Unavailable' : resolved.reason,
      });
      continue;
    }

    const dayApps = allApps.filter(
      (a) =>
        a.appointmentDate === dateStr &&
        a.status !== 'CANCELLED' &&
        a.status !== 'REJECTED'
    );
    const dayBlockedSlots = allBlockedSlots.filter((b) => b.slotDate === dateStr);
    const candidates = generateCandidateSlots(resolved.sessions, resolved.breaks, duration, step);

    let freeCount = 0;
    for (const cand of candidates) {
      if (cand.inBreak) continue;
      if (dateStr === nairobiNow.dateStr && cand.startMinutes < nairobiNow.minutesSinceMidnight + minAdvanceMins) {
        continue;
      }
      if (dayBlockedSlots.some((bs) => !(cand.endTime <= bs.startTime || cand.startTime >= bs.endTime))) {
        continue;
      }
      const overlaps = dayApps.some((app) => {
        const appStart = parseMinutes(app.startTime);
        const appEndWithBuffer = parseMinutes(app.endTime) + buffer;
        return !(cand.endMinutes <= appStart - buffer || cand.startMinutes >= appEndWithBuffer);
      });
      if (!overlaps) freeCount += 1;
    }

    dates.push({
      date: dateStr,
      available: freeCount > 0,
      availableSlotCount: freeCount,
      reason: freeCount === 0 ? 'Fully booked' : undefined,
      overrideLabel: resolved.source === 'custom_override' ? resolved.reason : undefined,
    });
  }

  return {
    month: yearMonth,
    timezone: 'Africa/Nairobi',
    workingDays: settings.workingDays,
    onlineBookingEnabled: settings.onlineBookingEnabled,
    onlineBookingDisabledMessage: settings.onlineBookingEnabled
      ? undefined
      : settings.onlineBookingDisabledMessage,
    dates,
  };
}

/**
 * Detects existing active appointments that fall outside the current availability rules.
 * NEVER deletes, cancels, or modifies appointments — only flags them for administrator review.
 */
export async function getAvailabilityConflicts(): Promise<AvailabilityConflictRecord[]> {
  const nairobiNow = getNairobiDateTimeParts();
  const [settings, blockedDates, overrides, holidays, vacations, allBlockedSlots, allApps] =
    await Promise.all([
      getAppointmentSettings(),
      getBlockedDates(),
      getSpecialDateOverrides(),
      getAnnualHolidays(),
      getVacationPeriods(),
      getBlockedTimeSlots(),
      getAllAppointments(),
    ]);

  const activeFutureApps = allApps.filter(
    (a) =>
      a.appointmentDate >= nairobiNow.dateStr &&
      (a.status === 'PENDING' || a.status === 'APPROVED' || a.status === 'RESCHEDULED')
  );

  const conflicts: AvailabilityConflictRecord[] = [];

  for (const app of activeFutureApps) {
    const resolved = resolveEffectiveDaySchedule(
      app.appointmentDate,
      settings,
      blockedDates,
      overrides,
      holidays,
      vacations,
      true // global online pause doesn't invalidate already-confirmed bookings
    );

    const base = {
      appointmentId: app.id,
      referenceNumber: app.referenceNumber,
      clientName: app.client?.fullName || 'Client',
      clientEmail: app.client?.email || '',
      clientPhone: app.client?.phone || '',
      appointmentTitle: app.appointmentTitle || app.serviceName,
      appointmentSource: app.appointmentSource,
      appointmentDate: app.appointmentDate,
      startTime: app.startTime,
      endTime: app.endTime,
      status: app.status,
    };

    if (!resolved.open) {
      const cat: AvailabilityConflictRecord['category'] =
        resolved.source === 'holiday'
          ? 'holiday'
          : resolved.source === 'vacation'
          ? 'vacation'
          : resolved.source === 'blocked_override' || resolved.source === 'blocked_date'
          ? 'blocked_date'
          : 'non_working_day';
      conflicts.push({
        ...base,
        category: cat,
        reason: resolved.reason || 'Falls on an unavailable day',
      });
      continue;
    }

    const appStart = parseMinutes(app.startTime);
    const appEnd = parseMinutes(app.endTime);

    const fitsInSession = resolved.sessions.some(
      (s) => appStart >= parseMinutes(s.start) && appEnd <= parseMinutes(s.end)
    );
    if (!fitsInSession) {
      const hoursSummary = resolved.sessions.map((s) => `${s.start}–${s.end}`).join(', ');
      conflicts.push({
        ...base,
        category: 'outside_hours',
        reason: `Outside configured working hours (${hoursSummary} EAT)`,
      });
      continue;
    }

    const hitBreak = resolved.breaks.find(
      (b) => !(appEnd <= parseMinutes(b.start) || appStart >= parseMinutes(b.end))
    );
    if (hitBreak) {
      conflicts.push({
        ...base,
        category: 'during_break',
        reason: `Overlaps configured break (${hitBreak.label || 'Break'}: ${hitBreak.start}–${hitBreak.end} EAT)`,
      });
      continue;
    }

    const hitBlockedSlot = allBlockedSlots.find(
      (bs) =>
        bs.slotDate === app.appointmentDate &&
        !(app.endTime <= bs.startTime || app.startTime >= bs.endTime)
    );
    if (hitBlockedSlot) {
      conflicts.push({
        ...base,
        category: 'blocked_slot',
        reason: `Overlaps blocked time slot (${hitBlockedSlot.startTime}–${hitBlockedSlot.endTime} EAT)`,
      });
    }
  }

  return conflicts.sort((a, b) =>
    `${a.appointmentDate} ${a.startTime}`.localeCompare(`${b.appointmentDate} ${b.startTime}`)
  );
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
            attempts: row.attempts !== undefined ? Number(row.attempts) : 1,
            lastAttemptAt: toIsoOrNull(row.last_attempt_at) || undefined,
            sentAt: row.sent_at ? new Date(String(row.sent_at)).toISOString() : new Date().toISOString(),
          };
        })
      : [];
  }

  const all = await readJson<NotificationLogRecord[]>(NOTIFICATIONS_FILE, []);
  return all.slice(0, limit);
}

let notificationLogLock: Promise<unknown> = Promise.resolve();

function withNotificationLogLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = notificationLogLock.then(fn, fn);
  notificationLogLock = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function recordNotification(entry: Omit<NotificationLogRecord, 'id' | 'sentAt'>): Promise<void> {
  const nowIso = new Date().toISOString();
  const full: NotificationLogRecord = {
    id: `ntf_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
    ...entry,
    attempts: entry.attempts ?? 1,
    lastAttemptAt: nowIso,
    sentAt: nowIso,
  };

  try {
    const pool = getMysqlPool();
    if (pool) {
      await ensureMysqlSchema();
      await pool.execute(
        `INSERT INTO appointment_notifications (id, appointment_id, recipient_email, notification_type, status, error_message, attempts, last_attempt_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, NOW())
         ON DUPLICATE KEY UPDATE
           recipient_email = VALUES(recipient_email),
           status = VALUES(status),
           error_message = VALUES(error_message),
           attempts = attempts + 1,
           last_attempt_at = NOW(),
           sent_at = IF(VALUES(status) = 'sent', NOW(), sent_at)`,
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

    await withNotificationLogLock(async () => {
      const existing = await readJson<NotificationLogRecord[]>(NOTIFICATIONS_FILE, []);
      const prior = existing.find(
        (n) =>
          n.appointmentId === full.appointmentId && n.notificationType === full.notificationType
      );
      const nextRecord: NotificationLogRecord = {
        ...full,
        attempts: (prior?.attempts || 0) + 1,
        lastAttemptAt: nowIso,
        sentAt: full.status === 'sent' ? nowIso : prior?.sentAt || nowIso,
      };
      const filtered = existing.filter(
        (n) =>
          !(n.appointmentId === full.appointmentId && n.notificationType === full.notificationType)
      );
      filtered.unshift(nextRecord);
      await writeJson(NOTIFICATIONS_FILE, filtered.slice(0, 500));
    });
  } catch (err) {
    console.error('Notification log save failed:', err);
  }
}

async function clearReminderNotificationLogs(appointmentId: string): Promise<void> {
  const reminderTypes = ['REMINDER_24H', 'REMINDER_24H_ADMIN', 'REMINDER_24H_CLIENT', 'REMINDER_1H'];
  try {
    const pool = getMysqlPool();
    if (pool) {
      await ensureMysqlSchema();
      await pool.execute(
        `DELETE FROM appointment_notifications
         WHERE appointment_id = ? AND notification_type IN (?, ?, ?, ?)`,
        [appointmentId, ...reminderTypes]
      );
      return;
    }
    await withNotificationLogLock(async () => {
      const existing = await readJson<NotificationLogRecord[]>(NOTIFICATIONS_FILE, []);
      const filtered = existing.filter(
        (n) => !(n.appointmentId === appointmentId && reminderTypes.includes(n.notificationType))
      );
      await writeJson(NOTIFICATIONS_FILE, filtered);
    });
  } catch (err) {
    console.error('Clearing old reminder logs failed:', err);
  }
}

async function deleteAllNotificationLogsForAppointment(appointmentId: string): Promise<void> {
  try {
    const pool = getMysqlPool();
    if (pool) {
      await ensureMysqlSchema();
      await pool.execute('DELETE FROM appointment_notifications WHERE appointment_id = ?', [
        appointmentId,
      ]);
      return;
    }
    await withNotificationLogLock(async () => {
      const existing = await readJson<NotificationLogRecord[]>(NOTIFICATIONS_FILE, []);
      await writeJson(
        NOTIFICATIONS_FILE,
        existing.filter((n) => n.appointmentId !== appointmentId)
      );
    });
  } catch (err) {
    console.error('Deleting notification logs failed:', err);
  }
}

async function deliverAndLogEmail(params: {
  appointmentId: string;
  notificationType: string;
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
}): Promise<EmailSendResult> {
  const res = await sendEmail({
    to: params.to,
    subject: params.subject,
    html: params.html,
    replyTo: params.replyTo,
    appointmentId: params.appointmentId,
    operation: params.notificationType,
  });

  await recordNotification({
    appointmentId: params.appointmentId,
    recipientEmail: params.to,
    notificationType: params.notificationType,
    status: res.sent ? 'sent' : 'failed',
    errorMessage: res.error,
  });

  return res;
}

function getStatusCheckLink(referenceNumber: string): string {
  return `${getSiteUrl()}/appointment-status?ref=${encodeURIComponent(referenceNumber)}`;
}

function getAdminDashboardAppointmentUrl(appointmentId: string): string {
  return `${getSiteUrl()}/admin/dashboard?tab=all&appointment=${encodeURIComponent(appointmentId)}`;
}

function normalizeMeetingLink(url?: string | null): string | undefined {
  if (!isRealGoogleMeetLink(url)) return undefined;
  return url!.trim();
}

function calcAppointmentDurationMinutes(startTime: string, endTime: string): number {
  const diff = parseMinutes(endTime) - parseMinutes(startTime);
  return diff > 0 ? diff : 30;
}

export function computeReminderSchedule(
  appointmentDate: string,
  startTime: string,
  nowMs = Date.now()
): { scheduledAt: string | null; status: 'scheduled' | 'skipped'; startMs: number } {
  const normalizedTime = normalizeTimeHHMM(startTime);
  const startMs = new Date(`${appointmentDate}T${normalizedTime}:00+03:00`).getTime();
  if (!Number.isFinite(startMs)) {
    return { scheduledAt: null, status: 'skipped', startMs: NaN };
  }
  const reminderMs = startMs - 24 * 60 * 60 * 1000;
  // If booked less than 24 hours before the meeting, skip the expired 24h reminder
  if (reminderMs <= nowMs) {
    return { scheduledAt: null, status: 'skipped', startMs };
  }
  return {
    scheduledAt: new Date(reminderMs).toISOString(),
    status: 'scheduled',
    startMs,
  };
}

function formatReadableNairobiTimestamp(iso?: string | null): string {
  if (!iso) return 'Not scheduled';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return 'Invalid date';
  return `${new Intl.DateTimeFormat('en-KE', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d)} EAT`;
}

function renderMeetButtonHtml(meetLink?: string, buttonLabel = 'JOIN GOOGLE MEET'): string {
  const safeUrl = normalizeMeetingLink(meetLink);
  if (!safeUrl) return '';
  const escaped = escapeEmailHtml(safeUrl);
  return `
    <div style="margin:18px 0;padding:18px;border-radius:12px;background-color:#F5F3FF;border:1px solid #DDD6FE;">
      <p style="margin:0 0 10px 0;font-size:13px;font-weight:700;color:#4C1D95;">Google Meet Video Consultation Ready</p>
      <p style="margin:0 0 12px 0;">
        <a href="${escaped}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;border-radius:10px;background-color:#7137D8;color:#FFFFFF;font-size:13px;font-weight:800;letter-spacing:0.03em;text-decoration:none;">
          ${escapeEmailHtml(buttonLabel)}
        </a>
      </p>
      <p style="margin:0;font-size:12px;color:#5B21B6;word-break:break-all;">Direct link: <a href="${escaped}" style="color:#7137D8;font-weight:600;">${escaped}</a></p>
    </div>
  `;
}

function renderAdminBookingEmail(app: AppointmentRecord, serviceName: string, settings: AppointmentSettings): {
  subject: string;
  html: string;
} {
  const realMeetLink = normalizeMeetingLink(app.googleMeetLink || app.meetingLink);
  const dashboardUrl = getAdminDashboardAppointmentUrl(app.id);
  const durationMinutes = calcAppointmentDurationMinutes(app.startTime, app.endTime);

  return {
    subject: 'New Appointment Booked – Charles Websites',
    html: renderEmailLayout({
      title: 'New Appointment Booked',
      preheader: `${app.client?.fullName || 'Client'} booked ${serviceName} on ${app.appointmentDate} at ${app.startTime} EAT`,
      badge: 'NEW BOOKING',
      badgeColor: '#E5092F',
      bodyHtml: `
        <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">A new appointment has been booked on <strong>Charles Websites</strong>.</p>
        ${renderDetailsTable([
          ['Reference Number', app.referenceNumber],
          ['Client Name', app.client?.fullName || 'Client'],
          ['Client Email', app.client?.email || 'Not provided'],
          ['Phone Number', app.client?.phone || 'Not provided'],
          ['Company', app.client?.company || 'Not specified'],
          ['Purpose / Service', serviceName],
          ['Appointment Date', app.appointmentDate],
          ['Appointment Time', `${app.startTime} – ${app.endTime} EAT (${durationMinutes} min)`],
          ['Meeting Type', app.meetingType === 'online' ? 'Online (Google Meet)' : 'Physical Meeting'],
          ...(app.meetingType === 'online'
            ? ([
                [
                  'Google Meet Link',
                  realMeetLink || 'Not yet generated — please retry from Admin Dashboard',
                ],
              ] as Array<[string, string]>)
            : ([['Location', app.meetingLocation || settings.physicalLocation]] as Array<[string, string]>)),
          ['24h Reminder Scheduled', app.reminderScheduledAt ? formatReadableNairobiTimestamp(app.reminderScheduledAt) : 'Skipped (booked less than 24h ahead)'],
          ['Budget Range', app.budgetRange || 'Not specified'],
        ])}
        ${
          app.meetingType === 'online' && realMeetLink
            ? renderMeetButtonHtml(realMeetLink, 'JOIN GOOGLE MEET')
            : app.meetingType === 'online'
            ? `<div style="margin:16px 0;padding:14px;border-radius:10px;background-color:#FFF7ED;border:1px solid #FED7AA;font-size:13px;color:#9A3412;"><strong>Action needed:</strong> Google Meet link could not be generated automatically. Open the Admin Dashboard to retry Google Meet link creation.</div>`
            : ''
        }
        <p style="margin:12px 0 4px 0;font-size:13px;font-weight:700;">Project / Appointment Description:</p>
        <p style="margin:0 0 18px 0;padding:12px;border-radius:8px;background:#F7F7F9;font-size:13px;line-height:1.5;">${escapeEmailHtml(app.projectDescription || 'No description provided.')}</p>
        <p style="margin:0;">
          <a href="${escapeEmailHtml(dashboardUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:11px 20px;border-radius:10px;background-color:#111111;color:#FFFFFF;font-size:13px;font-weight:700;text-decoration:none;">
            Open in Admin Dashboard
          </a>
        </p>
      `,
    }),
  };
}

function renderClientBookingEmail(app: AppointmentRecord, serviceName: string, settings: AppointmentSettings): {
  subject: string;
  html: string;
} {
  const realMeetLink = normalizeMeetingLink(app.googleMeetLink || app.meetingLink);
  const statusUrl = getStatusCheckLink(app.referenceNumber);
  const durationMinutes = calcAppointmentDurationMinutes(app.startTime, app.endTime);
  const has24hReminder = Boolean(app.reminderScheduledAt && app.clientReminderStatus !== 'skipped');

  return {
    subject: 'Your Appointment is Confirmed – Charles Websites',
    html: renderEmailLayout({
      title: 'Your Appointment is Confirmed',
      preheader: `Confirmed for ${app.appointmentDate} at ${app.startTime} EAT — Charles Websites`,
      badge: 'CONFIRMED',
      badgeColor: '#059669',
      bodyHtml: `
        <p style="margin:0 0 12px 0;font-size:14px;">Dear <strong>${escapeEmailHtml(app.client?.fullName || 'Client')}</strong>,</p>
        <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">Thank you for booking with <strong>Charles Websites</strong>! Your appointment has been confirmed with the details below.</p>
        ${renderDetailsTable([
          ['Reference Number', app.referenceNumber],
          ['Service / Purpose', serviceName],
          ['Appointment Date', app.appointmentDate],
          ['Appointment Time', `${app.startTime} – ${app.endTime} EAT`],
          ['Duration', `${durationMinutes} minutes`],
          ['Timezone', 'Africa/Nairobi (EAT, UTC+3)'],
          [
            'Meeting Type',
            app.meetingType === 'online'
              ? 'Online Video Call (Google Meet)'
              : `Physical Meeting (${app.meetingLocation || settings.physicalLocation})`,
          ],
          ...(app.meetingType === 'online' && realMeetLink
            ? ([['Google Meet Link', realMeetLink]] as Array<[string, string]>)
            : []),
        ])}
        ${
          app.meetingType === 'online' && realMeetLink
            ? renderMeetButtonHtml(realMeetLink, 'JOIN GOOGLE MEET')
            : app.meetingType === 'online'
            ? `<div style="margin:16px 0;padding:14px;border-radius:10px;background-color:#F5F3FF;border:1px solid #DDD6FE;font-size:13px;color:#4C1D95;">Your unique Google Meet link is being finalized and will be sent to you prior to the meeting.</div>`
            : ''
        }
        <p style="margin:14px 0 10px 0;font-size:13px;color:#3F3F46;line-height:1.6;">
          <strong>Please save this email</strong> for your meeting details. ${
            has24hReminder
              ? 'We will also send you an automatic reminder email <strong>24 hours before your appointment</strong>.'
              : 'Since your appointment is less than 24 hours away, please note the time carefully.'
          }
        </p>
        <p style="margin:10px 0 0 0;font-size:13px;">Check live appointment status anytime: <a href="${escapeEmailHtml(statusUrl)}" style="color:#7137D8;font-weight:700;">View Appointment Status</a></p>
      `,
    }),
  };
}

function renderAdminReminderEmail(app: AppointmentRecord, serviceName: string, settings: AppointmentSettings): {
  subject: string;
  html: string;
} {
  const realMeetLink = normalizeMeetingLink(app.googleMeetLink || app.meetingLink);
  const dashboardUrl = getAdminDashboardAppointmentUrl(app.id);

  return {
    subject: 'Reminder – Appointment Tomorrow',
    html: renderEmailLayout({
      title: 'Reminder: Appointment Tomorrow',
      preheader: `${app.client?.fullName || 'Client'} — ${app.appointmentDate} at ${app.startTime} EAT`,
      badge: '24H REMINDER',
      badgeColor: '#7137D8',
      bodyHtml: `
        <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">You have an upcoming appointment scheduled in approximately 24 hours.</p>
        ${renderDetailsTable([
          ['Reference Number', app.referenceNumber],
          ['Client Name', app.client?.fullName || 'Client'],
          ['Client Email', app.client?.email || 'Not provided'],
          ['Phone Number', app.client?.phone || 'Not provided'],
          ['Appointment Date', app.appointmentDate],
          ['Appointment Time', `${app.startTime} – ${app.endTime} EAT`],
          ['Purpose / Service', serviceName],
          [
            app.meetingType === 'online' ? 'Google Meet Link' : 'Location',
            app.meetingType === 'online'
              ? realMeetLink || 'Not yet generated'
              : app.meetingLocation || settings.physicalLocation,
          ],
        ])}
        ${app.meetingType === 'online' ? renderMeetButtonHtml(realMeetLink, 'JOIN MEETING') : ''}
        <p style="margin:12px 0 0 0;">
          <a href="${escapeEmailHtml(dashboardUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:10px 18px;border-radius:10px;background-color:#111111;color:#FFFFFF;font-size:12px;font-weight:700;text-decoration:none;">
            View Appointment in Dashboard
          </a>
        </p>
      `,
    }),
  };
}

function renderClientReminderEmail(app: AppointmentRecord, serviceName: string, settings: AppointmentSettings): {
  subject: string;
  html: string;
} {
  const realMeetLink = normalizeMeetingLink(app.googleMeetLink || app.meetingLink);
  const durationMinutes = calcAppointmentDurationMinutes(app.startTime, app.endTime);

  return {
    subject: 'Reminder – Your Charles Websites Appointment is Tomorrow',
    html: renderEmailLayout({
      title: 'Your Appointment is Tomorrow',
      preheader: `Reminder: ${app.appointmentDate} at ${app.startTime} EAT — Charles Websites`,
      badge: '24H REMINDER',
      badgeColor: '#7137D8',
      bodyHtml: `
        <p style="margin:0 0 12px 0;font-size:14px;">Dear <strong>${escapeEmailHtml(app.client?.fullName || 'Client')}</strong>,</p>
        <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">This is a friendly reminder that your appointment with <strong>Charles Websites</strong> is coming up tomorrow.</p>
        ${renderDetailsTable([
          ['Reference Number', app.referenceNumber],
          ['Service / Purpose', serviceName],
          ['Appointment Date', app.appointmentDate],
          ['Appointment Time', `${app.startTime} – ${app.endTime} EAT (${durationMinutes} min)`],
          ['Timezone', 'Africa/Nairobi (EAT, UTC+3)'],
          [
            app.meetingType === 'online' ? 'Google Meet Link' : 'Meeting Location',
            app.meetingType === 'online'
              ? realMeetLink || 'Will be shared prior to the meeting'
              : app.meetingLocation || settings.physicalLocation,
          ],
        ])}
        ${app.meetingType === 'online' ? renderMeetButtonHtml(realMeetLink, 'JOIN GOOGLE MEET') : ''}
        <p style="margin:14px 0 0 0;font-size:13px;color:#3F3F46;line-height:1.6;">Please be ready a few minutes before your scheduled start time. If you need to make changes, contact us at <a href="mailto:${escapeEmailHtml(getBusinessEmail())}" style="color:#7137D8;font-weight:600;">${escapeEmailHtml(getBusinessEmail())}</a> or WhatsApp ${escapeEmailHtml(SITE_CONFIG.whatsappDisplay)}.</p>
      `,
    }),
  };
}

// ======================= BOOKING CREATION & ACTIONS =======================

export class BookingConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BookingConflictError';
  }
}

function buildAppointmentSmsBody(
  app: AppointmentRecord,
  serviceName: string,
  kind: 'confirmation' | 'reminder'
): string {
  const title = app.appointmentTitle || serviceName;
  const meetUrl = normalizeMeetingLink(app.googleMeetLink || app.meetingLink);
  const method =
    app.meetingMethod === 'phone_call'
      ? 'Phone Call'
      : app.meetingMethod === 'physical'
      ? `In-person${app.meetingLocation ? ` (${app.meetingLocation})` : ''}`
      : meetUrl
      ? `Google Meet: ${meetUrl}`
      : 'Google Meet (link to follow)';
  const prefix =
    kind === 'reminder' ? 'Reminder: Your appointment with Charles Websites' : 'Confirmed: Appointment with Charles Websites';
  return `${prefix} (${app.referenceNumber}) - ${title} on ${app.appointmentDate} at ${app.startTime}-${app.endTime} EAT. ${method}.`;
}

async function deliverAndLogSms(params: {
  appointmentId: string;
  notificationType: string;
  toPhone: string;
  message: string;
}): Promise<SmsSendResult> {
  const res = await sendSmsMessage({
    to: params.toPhone,
    message: params.message,
  });

  await recordNotification({
    appointmentId: params.appointmentId,
    recipientEmail: params.toPhone || 'no-phone',
    notificationType: params.notificationType,
    status: res.sent ? 'sent' : 'failed',
    errorMessage: res.error,
  });

  return res;
}

async function checkManualSlotConflict(params: {
  appointmentDate: string;
  startTime: string;
  endTime: string;
  ignoreAppointmentId?: string;
  googleAccessToken?: string;
}): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.appointmentDate)) {
    throw new Error('Invalid appointment date format (expected YYYY-MM-DD).');
  }
  const startMins = parseMinutes(params.startTime);
  const endMins = parseMinutes(params.endTime);
  if (!Number.isFinite(startMins) || !Number.isFinite(endMins) || endMins <= startMins) {
    throw new Error('Appointment end time must be after start time.');
  }

  const [blockedDates, blockedSlots, allApps, calendarBusy] = await Promise.all([
    getBlockedDates(),
    getBlockedTimeSlots(params.appointmentDate),
    getAllAppointments(),
    getCalendarBusySlots(params.appointmentDate, params.googleAccessToken),
  ]);

  if (blockedDates.includes(params.appointmentDate)) {
    throw new BookingConflictError(
      `Date ${params.appointmentDate} is blocked by an administrator.`
    );
  }

  const overlapsBlockedSlot = blockedSlots.some(
    (bs) => !(params.endTime <= bs.startTime || params.startTime >= bs.endTime)
  );
  if (overlapsBlockedSlot) {
    throw new BookingConflictError(
      `Time ${params.startTime}–${params.endTime} overlaps a blocked time slot.`
    );
  }

  const conflictingApp = allApps.find(
    (a) =>
      a.id !== params.ignoreAppointmentId &&
      a.appointmentDate === params.appointmentDate &&
      a.status !== 'CANCELLED' &&
      a.status !== 'REJECTED' &&
      !(endMins <= parseMinutes(a.startTime) || startMins >= parseMinutes(a.endTime))
  );
  if (conflictingApp) {
    throw new BookingConflictError(
      `Scheduling conflict with ${conflictingApp.referenceNumber} (${conflictingApp.client?.fullName || 'Client'}, ${conflictingApp.startTime}–${conflictingApp.endTime} EAT).`
    );
  }

  if (calendarBusy.length > 0) {
    const overlapsGoogle = calendarBusy.some(
      (b) => !(endMins <= b.startMinutes || startMins >= b.endMinutes)
    );
    if (overlapsGoogle) {
      throw new BookingConflictError(
        `Scheduling conflict: Google Calendar is busy during ${params.startTime}–${params.endTime} EAT on ${params.appointmentDate}.`
      );
    }
  }
}

async function updateClientById(
  clientId: string,
  input: { fullName?: string; email?: string; phone?: string; company?: string }
): Promise<ClientRecord | undefined> {
  const cleanEmail = input.email?.trim().toLowerCase();
  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    const [rows] = await pool.execute('SELECT * FROM clients WHERE id = ? LIMIT 1', [clientId]);
    const existing = Array.isArray(rows)
      ? (rows[0] as Record<string, unknown> | undefined)
      : undefined;
    if (!existing) return undefined;

    const nextName = input.fullName?.trim() || String(existing.full_name || 'Client');
    const nextPhone = input.phone !== undefined ? input.phone.trim() : String(existing.phone || '');
    const nextCompany =
      input.company !== undefined
        ? input.company.trim() || null
        : existing.company
        ? String(existing.company)
        : null;
    let nextEmail = String(existing.email || '');
    if (cleanEmail && cleanEmail !== nextEmail.toLowerCase()) {
      const [dup] = await pool.execute(
        'SELECT id FROM clients WHERE LOWER(email) = ? AND id <> ? LIMIT 1',
        [cleanEmail, clientId]
      );
      if (!Array.isArray(dup) || dup.length === 0) {
        nextEmail = cleanEmail;
      }
    }

    await pool.execute(
      'UPDATE clients SET full_name = ?, email = ?, phone = ?, company = ? WHERE id = ?',
      [nextName, nextEmail, nextPhone, nextCompany, clientId]
    );
    return {
      id: clientId,
      fullName: nextName,
      email: nextEmail,
      phone: nextPhone,
      company: nextCompany || undefined,
      notes: existing.notes ? String(existing.notes) : undefined,
      createdAt: existing.created_at
        ? new Date(String(existing.created_at)).toISOString()
        : new Date().toISOString(),
    };
  }

  const clients = await getAllClients();
  const idx = clients.findIndex((c) => c.id === clientId);
  if (idx < 0) return undefined;
  const updated: ClientRecord = {
    ...clients[idx],
    fullName: input.fullName?.trim() || clients[idx].fullName,
    email: cleanEmail !== undefined && cleanEmail ? cleanEmail : clients[idx].email,
    phone: input.phone !== undefined ? input.phone.trim() : clients[idx].phone,
    company:
      input.company !== undefined ? input.company.trim() || undefined : clients[idx].company,
    updatedAt: new Date().toISOString(),
  };
  clients[idx] = updated;
  await writeJson(CLIENTS_FILE, clients);
  return updated;
}

export async function createAppointment(data: {
  fullName: string;
  email: string;
  phone: string;
  company?: string;
  serviceId: string;
  appointmentTitle?: string;
  appointmentDate: string;
  startTime: string;
  endTime?: string;
  durationMinutes?: number;
  meetingType: 'online' | 'physical';
  meetingMethod?: MeetingMethod;
  meetingLocation?: string;
  budgetRange?: string;
  projectDescription?: string;
  additionalNotes?: string;
  adminNotes?: string;
  initialStatus?: AppointmentStatus;
  appointmentSource?: AppointmentSource;
  notificationPreference?: NotificationPreference;
  smsConsent?: boolean;
  syncToGoogleCalendar?: boolean;
  createdByAdminId?: string;
  googleAccessToken?: string;
}): Promise<AppointmentRecord> {
  return withBookingLock(async () => {
    const settings = await getAppointmentSettings();
    const services = await getAllServices(true);
    const service =
      services.find((s) => s.id === data.serviceId) ||
      (data.createdByAdminId ? services.find((s) => s.isActive) : undefined);
    if (!service || !service.isActive) {
      throw new Error('Selected consultation service is unavailable.');
    }

    const isAdminManual = Boolean(data.createdByAdminId) || data.appointmentSource === 'admin_manual';
    const appointmentSource: AppointmentSource = isAdminManual ? 'admin_manual' : 'client_online';
    const meetingMethod = normalizeMeetingMethod(data.meetingMethod, data.meetingType);
    const legacyMeetingType = meetingMethodToLegacyType(meetingMethod);
    const status: AppointmentStatus = data.initialStatus || 'PENDING';
    const notificationPreference: NotificationPreference = normalizeNotificationPreference(
      data.notificationPreference || (isAdminManual ? 'email' : 'both')
    );
    const smsConsent = Boolean(data.smsConsent);

    const normalizedStart = normalizeTimeHHMM(data.startTime);
    const requestedDuration =
      data.durationMinutes && data.durationMinutes >= 15 && data.durationMinutes <= 480
        ? Math.round(data.durationMinutes)
        : service.durationMinutes || settings.slotDuration || 30;

    let finalStartTime = normalizedStart;
    let finalEndTime = data.endTime
      ? normalizeTimeHHMM(data.endTime)
      : formatMinutes(parseMinutes(normalizedStart) + requestedDuration);

    // Check real-time availability / conflicts before saving
    if (!isAdminManual) {
      const avail = await getAvailableSlotsForDate(data.appointmentDate, service.id);
      if (avail.blocked) {
        throw new BookingConflictError(avail.reason || 'Selected date is unavailable.');
      }

      const matchingSlot = avail.slots.find((s) => s.startTime === normalizedStart);
      if (!matchingSlot || !matchingSlot.available) {
        throw new BookingConflictError(
          matchingSlot?.reason || 'The selected time slot is no longer available. Please pick another slot.'
        );
      }
      finalStartTime = matchingSlot.startTime;
      finalEndTime = matchingSlot.endTime;
    } else if (status !== 'CANCELLED') {
      await checkManualSlotConflict({
        appointmentDate: data.appointmentDate,
        startTime: finalStartTime,
        endTime: finalEndTime,
        googleAccessToken: data.googleAccessToken,
      });
    }

    const effectiveEmail = isDeliverableEmail(data.email)
      ? data.email.trim().toLowerCase()
      : buildPlaceholderEmail(data.fullName, data.phone || '');

    const client = await upsertClientRecord({
      fullName: data.fullName,
      email: effectiveEmail,
      phone: data.phone || '',
      company: data.company,
    });

    // Guard against accidental duplicate submissions for the same client/date/startTime
    const existingAll = await getAllAppointments();
    const duplicate = existingAll.find(
      (a) =>
        a.clientId === client.id &&
        a.appointmentDate === data.appointmentDate &&
        a.startTime === finalStartTime &&
        a.status !== 'CANCELLED' &&
        a.status !== 'REJECTED'
    );
    if (duplicate) {
      throw new BookingConflictError(
        `Duplicate appointment detected: ${duplicate.referenceNumber} already exists for ${client.fullName} on ${data.appointmentDate} at ${finalStartTime} EAT.`
      );
    }

    const referenceNumber = `CW-${crypto.randomBytes(2).toString('hex').toUpperCase()}-${Date.now()
      .toString(36)
      .slice(-4)
      .toUpperCase()}`;
    const appointmentId = `app_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const now = new Date().toISOString();
    const timezone = getConfiguredTimezone();
    const meetingLocation =
      meetingMethod === 'physical'
        ? data.meetingLocation?.trim() || settings.physicalLocation
        : undefined;
    const appointmentTitle = data.appointmentTitle?.trim() || undefined;

    let googleMeetLink: string | undefined;
    let googleCalendarEventId: string | undefined;
    let googleMeetConferenceId: string | undefined;
    let googleMeetStatus: GoogleMeetStatus =
      meetingMethod === 'google_meet' ? 'pending' : 'not_applicable';
    let googleMeetError: string | undefined;

    const shouldSyncCalendar =
      status !== 'CANCELLED' &&
      (data.syncToGoogleCalendar !== false);

    // Automatically create Google Calendar event (and Meet link ONLY when meetingMethod === 'google_meet').
    if (shouldSyncCalendar && meetingMethod === 'google_meet') {
      const calRes = await createAppointmentCalendarEvent(
        {
          referenceNumber,
          appointmentTitle,
          serviceName: service.name,
          clientName: client.fullName,
          clientEmail: isDeliverableEmail(client.email) ? client.email : undefined,
          clientPhone: client.phone,
          appointmentDate: data.appointmentDate,
          startTime: finalStartTime,
          endTime: finalEndTime,
          meetingType: 'online',
          meetingMethod: 'google_meet',
          projectDescription: data.projectDescription,
        },
        data.googleAccessToken
      );

      if (calRes.googleEventId) googleCalendarEventId = calRes.googleEventId;
      if (calRes.conferenceId) googleMeetConferenceId = calRes.conferenceId;
      if (calRes.meetLink && isRealGoogleMeetLink(calRes.meetLink)) {
        googleMeetLink = calRes.meetLink.trim();
        googleMeetStatus = 'generated';
      } else {
        googleMeetStatus = 'failed';
        googleMeetError = calRes.error || 'Google Meet link could not be generated.';
      }
    } else if (
      shouldSyncCalendar &&
      (data.googleAccessToken || (await isServerGoogleCalendarReady()))
    ) {
      // Calendar event sync for phone call or physical meeting — NEVER generate a Google Meet link
      const calRes = await createAppointmentCalendarEvent(
        {
          referenceNumber,
          appointmentTitle,
          serviceName: service.name,
          clientName: client.fullName,
          clientEmail: isDeliverableEmail(client.email) ? client.email : undefined,
          clientPhone: client.phone,
          appointmentDate: data.appointmentDate,
          startTime: finalStartTime,
          endTime: finalEndTime,
          meetingType: 'physical',
          meetingMethod,
          meetingLocation,
          projectDescription: data.projectDescription,
        },
        data.googleAccessToken
      );
      if (calRes.googleEventId) googleCalendarEventId = calRes.googleEventId;
    }

    const reminderPlan =
      status === 'CANCELLED'
        ? { scheduledAt: null, status: 'cancelled' as ReminderDeliveryStatus }
        : computeReminderSchedule(data.appointmentDate, finalStartTime);

    const record: AppointmentRecord = {
      id: appointmentId,
      referenceNumber,
      clientId: client.id,
      client,
      serviceId: service.id,
      serviceName: service.name,
      appointmentTitle,
      appointmentSource,
      meetingMethod,
      createdByAdminId: data.createdByAdminId || null,
      updatedByAdminId: data.createdByAdminId || null,
      notificationPreference,
      smsConsent,
      smsConfirmationStatus: 'pending',
      smsReminderStatus:
        status === 'CANCELLED'
          ? 'cancelled'
          : (notificationPreference === 'sms' || notificationPreference === 'both') && smsConsent
          ? reminderPlan.status
          : 'skipped',
      appointmentDate: data.appointmentDate,
      startTime: finalStartTime,
      endTime: finalEndTime,
      timezone,
      appointmentTimezone: timezone,
      meetingType: legacyMeetingType,
      meetingLink: googleMeetLink,
      googleMeetLink,
      meetingLocation,
      googleEventId: googleCalendarEventId,
      googleCalendarEventId,
      googleMeetConferenceId,
      googleMeetStatus,
      googleMeetError,
      adminConfirmationEmailStatus: 'pending',
      clientConfirmationEmailStatus: 'pending',
      adminReminderStatus: reminderPlan.status,
      clientReminderStatus:
        notificationPreference === 'email' || notificationPreference === 'both'
          ? reminderPlan.status
          : 'skipped',
      adminReminderSentAt: null,
      clientReminderSentAt: null,
      reminderScheduledAt: reminderPlan.scheduledAt,
      status,
      budgetRange: data.budgetRange?.trim() || undefined,
      projectDescription: data.projectDescription?.trim() || undefined,
      additionalNotes: data.additionalNotes?.trim() || undefined,
      adminNotes: data.adminNotes?.trim() || undefined,
      approvedBy: status === 'APPROVED' ? data.createdByAdminId || null : null,
      approvedAt: status === 'APPROVED' ? now : null,
      createdAt: now,
      updatedAt: now,
      appointmentUpdatedAt: now,
    };

    // Persist appointment before dispatching notifications so no booking is ever lost
    const pool = getMysqlPool();
    if (pool) {
      await ensureMysqlSchema();
      await pool.execute(
        `INSERT INTO appointments (
           id, reference_number, client_id, service_id, appointment_date, start_time, end_time,
           timezone, appointment_timezone, meeting_type, meeting_link, meeting_location, google_event_id,
           google_meet_link, google_calendar_event_id, google_meet_conference_id, google_meet_status, google_meet_error,
           admin_confirmation_email_status, client_confirmation_email_status,
           admin_reminder_status, client_reminder_status, reminder_scheduled_at, appointment_updated_at,
           status, budget_range, project_description, additional_notes, admin_notes, approved_by, approved_at,
           appointment_title, appointment_source, meeting_method, created_by_admin_id, updated_by_admin_id,
           notification_preference, sms_consent, sms_confirmation_status, sms_confirmation_error,
           sms_reminder_status, sms_reminder_error
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          record.id,
          record.referenceNumber,
          record.clientId,
          record.serviceId,
          record.appointmentDate,
          record.startTime,
          record.endTime,
          record.timezone,
          record.appointmentTimezone || record.timezone,
          record.meetingType,
          record.googleMeetLink || null,
          record.meetingLocation || null,
          record.googleCalendarEventId || null,
          record.googleMeetLink || null,
          record.googleCalendarEventId || null,
          record.googleMeetConferenceId || null,
          record.googleMeetStatus || 'pending',
          record.googleMeetError || null,
          record.adminConfirmationEmailStatus || 'pending',
          record.clientConfirmationEmailStatus || 'pending',
          record.adminReminderStatus || 'pending',
          record.clientReminderStatus || 'pending',
          record.reminderScheduledAt ? toMysqlDatetime(record.reminderScheduledAt) : null,
          toMysqlDatetime(now),
          record.status,
          record.budgetRange || null,
          record.projectDescription || null,
          record.additionalNotes || null,
          record.adminNotes || null,
          record.approvedBy || null,
          record.approvedAt ? toMysqlDatetime(record.approvedAt) : null,
          record.appointmentTitle || null,
          record.appointmentSource || 'client_online',
          record.meetingMethod || 'google_meet',
          record.createdByAdminId || null,
          record.updatedByAdminId || null,
          record.notificationPreference || 'both',
          record.smsConsent ? 1 : 0,
          record.smsConfirmationStatus || 'pending',
          record.smsConfirmationError || null,
          record.smsReminderStatus || 'pending',
          record.smsReminderError || null,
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
        `Manually created appointment ${record.referenceNumber}${appointmentTitle ? ` ("${appointmentTitle}")` : ''} for ${client.fullName} (${record.appointmentDate} ${record.startTime}–${record.endTime} EAT, ${meetingMethod}).`
      );
    }

    // Dispatch notifications according to preference & client consent
    const wantsClientEmail =
      notificationPreference === 'email' || notificationPreference === 'both';
    const wantsClientSms =
      notificationPreference === 'sms' || notificationPreference === 'both';
    const canEmailClient = wantsClientEmail && isDeliverableEmail(client.email);

    const adminEmail = getAdminNotificationEmail();
    const adminEmailContent = renderAdminBookingEmail(record, service.name, settings);
    const clientEmailContent = renderClientBookingEmail(record, service.name, settings);

    const adminEmailPromise = deliverAndLogEmail({
      appointmentId: record.id,
      notificationType: 'BOOKING_ADMIN_ALERT',
      to: adminEmail,
      replyTo: isDeliverableEmail(client.email) ? client.email : undefined,
      subject: adminEmailContent.subject,
      html: adminEmailContent.html,
    });

    const clientEmailPromise = canEmailClient
      ? deliverAndLogEmail({
          appointmentId: record.id,
          notificationType: 'BOOKING_CONFIRMED_CLIENT',
          to: client.email,
          subject: clientEmailContent.subject,
          html: clientEmailContent.html,
        })
      : Promise.resolve(null);

    const [adminEmailRes, clientEmailRes] = await Promise.all([
      adminEmailPromise,
      clientEmailPromise,
    ]);

    record.adminConfirmationEmailStatus = adminEmailRes.sent ? 'sent' : 'failed';
    record.adminConfirmationEmailError = adminEmailRes.sent ? undefined : adminEmailRes.error;
    if (clientEmailRes) {
      record.clientConfirmationEmailStatus = clientEmailRes.sent ? 'sent' : 'failed';
      record.clientConfirmationEmailError = clientEmailRes.sent ? undefined : clientEmailRes.error;
    } else {
      record.clientConfirmationEmailStatus = 'skipped';
      record.clientConfirmationEmailError = !wantsClientEmail
        ? 'Client email disabled by notification preference.'
        : 'No deliverable client email address provided.';
    }

    if (wantsClientSms && status !== 'CANCELLED') {
      if (!smsConsent) {
        record.smsConfirmationStatus = 'skipped';
        record.smsConfirmationError = 'Client SMS consent not provided.';
      } else if (!client.phone?.trim()) {
        record.smsConfirmationStatus = 'skipped';
        record.smsConfirmationError = 'No client phone number provided.';
      } else {
        const smsRes = await deliverAndLogSms({
          appointmentId: record.id,
          notificationType: 'BOOKING_CONFIRMED_SMS',
          toPhone: client.phone,
          message: buildAppointmentSmsBody(record, service.name, 'confirmation'),
        });
        record.smsConfirmationStatus = smsRes.sent ? 'sent' : 'failed';
        record.smsConfirmationError = smsRes.sent ? undefined : smsRes.error;
      }
    } else {
      record.smsConfirmationStatus = 'skipped';
      record.smsConfirmationError = undefined;
    }

    record.updatedAt = new Date().toISOString();
    record.appointmentUpdatedAt = record.updatedAt;

    await persistSingleAppointmentUpdate(record);

    return record;
  });
}

async function persistSingleAppointmentUpdate(app: AppointmentRecord): Promise<void> {
  const meetingMethod = normalizeMeetingMethod(app.meetingMethod, app.meetingType);
  const legacyMeetingType = meetingMethodToLegacyType(meetingMethod);
  const safeMeetLink =
    meetingMethod === 'google_meet'
      ? normalizeMeetingLink(app.googleMeetLink || app.meetingLink)
      : undefined;
  const googleEventId = app.googleCalendarEventId || app.googleEventId || null;
  const nowIso = app.updatedAt || new Date().toISOString();
  const timezone = app.appointmentTimezone || app.timezone || getConfiguredTimezone();

  const pool = getMysqlPool();
  if (pool) {
    await ensureMysqlSchema();
    await pool.execute(
      `UPDATE appointments SET
         service_id = ?, appointment_date = ?, start_time = ?, end_time = ?,
         timezone = ?, appointment_timezone = ?,
         meeting_type = ?, meeting_link = ?, meeting_location = ?, google_event_id = ?,
         google_meet_link = ?, google_calendar_event_id = ?, google_meet_conference_id = ?,
         google_meet_status = ?, google_meet_error = ?,
         admin_confirmation_email_status = ?, client_confirmation_email_status = ?,
         admin_confirmation_email_error = ?, client_confirmation_email_error = ?,
         admin_reminder_status = ?, client_reminder_status = ?,
         admin_reminder_error = ?, client_reminder_error = ?,
         admin_reminder_sent_at = ?, client_reminder_sent_at = ?,
         reminder_scheduled_at = ?, appointment_updated_at = ?,
         status = ?, project_description = ?, admin_notes = ?, rejection_reason = ?,
         approved_by = ?, rejected_by = ?, approved_at = ?, rejected_at = ?,
         appointment_title = ?, appointment_source = ?, meeting_method = ?,
         created_by_admin_id = ?, updated_by_admin_id = ?,
         notification_preference = ?, sms_consent = ?,
         sms_confirmation_status = ?, sms_confirmation_error = ?,
         sms_reminder_status = ?, sms_reminder_error = ?
       WHERE id = ?`,
      [
        app.serviceId,
        app.appointmentDate,
        app.startTime,
        app.endTime,
        timezone,
        timezone,
        legacyMeetingType,
        safeMeetLink || null,
        app.meetingLocation || null,
        googleEventId,
        safeMeetLink || null,
        googleEventId,
        app.googleMeetConferenceId || null,
        meetingMethod === 'google_meet'
          ? app.googleMeetStatus || normalizeMeetStatus(app.googleMeetStatus, legacyMeetingType, safeMeetLink)
          : 'not_applicable',
        app.googleMeetError || null,
        app.adminConfirmationEmailStatus || 'pending',
        app.clientConfirmationEmailStatus || 'pending',
        app.adminConfirmationEmailError || null,
        app.clientConfirmationEmailError || null,
        app.adminReminderStatus || 'pending',
        app.clientReminderStatus || 'pending',
        app.adminReminderError || null,
        app.clientReminderError || null,
        app.adminReminderSentAt ? toMysqlDatetime(app.adminReminderSentAt) : null,
        app.clientReminderSentAt ? toMysqlDatetime(app.clientReminderSentAt) : null,
        app.reminderScheduledAt ? toMysqlDatetime(app.reminderScheduledAt) : null,
        toMysqlDatetime(nowIso),
        normalizeStatus(app.status),
        app.projectDescription || null,
        app.adminNotes || null,
        app.rejectionReason || null,
        app.approvedBy || null,
        app.rejectedBy || null,
        app.approvedAt ? toMysqlDatetime(app.approvedAt) : null,
        app.rejectedAt ? toMysqlDatetime(app.rejectedAt) : null,
        app.appointmentTitle || null,
        normalizeAppointmentSource(app.appointmentSource),
        meetingMethod,
        app.createdByAdminId || null,
        app.updatedByAdminId || null,
        normalizeNotificationPreference(app.notificationPreference),
        app.smsConsent ? 1 : 0,
        app.smsConfirmationStatus || 'pending',
        app.smsConfirmationError || null,
        app.smsReminderStatus || 'pending',
        app.smsReminderError || null,
        app.id,
      ]
    );
    return;
  }

  const raw = await readJson<AppointmentRecord[]>(APPOINTMENTS_FILE, []);
  const idx = raw.findIndex((a) => a.id === app.id);
  const synced: AppointmentRecord = {
    ...app,
    meetingMethod,
    meetingType: legacyMeetingType,
    timezone,
    appointmentTimezone: timezone,
    meetingLink: safeMeetLink,
    googleMeetLink: safeMeetLink,
    googleMeetStatus:
      meetingMethod === 'google_meet'
        ? app.googleMeetStatus || normalizeMeetStatus(app.googleMeetStatus, legacyMeetingType, safeMeetLink)
        : 'not_applicable',
    googleEventId: googleEventId || undefined,
    googleCalendarEventId: googleEventId || undefined,
    updatedAt: nowIso,
    appointmentUpdatedAt: nowIso,
  };
  if (idx >= 0) {
    raw[idx] = synced;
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

  let googleMeetLink =
    normalizeMeetingLink(options?.meetingLink) || normalizeMeetingLink(app.googleMeetLink || app.meetingLink);
  const meetingLocation =
    app.meetingType === 'physical'
      ? options?.meetingLocation?.trim() || app.meetingLocation || settings.physicalLocation
      : undefined;

  let googleCalendarEventId = app.googleCalendarEventId || app.googleEventId;
  let googleMeetConferenceId = app.googleMeetConferenceId;
  let googleMeetStatus: GoogleMeetStatus =
    app.meetingType === 'physical'
      ? 'not_applicable'
      : googleMeetLink
      ? 'generated'
      : app.googleMeetStatus || 'pending';
  let googleMeetError = googleMeetLink ? undefined : app.googleMeetError;

  if (app.meetingType === 'online' && !googleMeetLink && app.client) {
    if (googleCalendarEventId) {
      const patch = await updateAppointmentCalendarEvent(
        {
          googleEventId: googleCalendarEventId,
          appointmentDate: app.appointmentDate,
          startTime: app.startTime,
          endTime: app.endTime,
          serviceName,
          clientName: app.client.fullName,
          clientEmail: app.client.email,
          referenceNumber: app.referenceNumber,
          meetingType: 'online',
          needsMeetLink: true,
        },
        options?.googleAccessToken
      );
      if (patch.conferenceId) googleMeetConferenceId = patch.conferenceId;
      if (patch.meetLink && isRealGoogleMeetLink(patch.meetLink)) {
        googleMeetLink = patch.meetLink.trim();
        googleMeetStatus = 'generated';
        googleMeetError = undefined;
      } else {
        googleMeetStatus = 'failed';
        googleMeetError = patch.error || googleMeetError || 'Google Meet link generation failed.';
      }
    } else if (options?.googleAccessToken || (await isServerGoogleCalendarReady())) {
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
          meetingType: 'online',
          projectDescription: app.projectDescription,
        },
        options?.googleAccessToken
      );
      if (calRes.googleEventId) googleCalendarEventId = calRes.googleEventId;
      if (calRes.conferenceId) googleMeetConferenceId = calRes.conferenceId;
      if (calRes.meetLink && isRealGoogleMeetLink(calRes.meetLink)) {
        googleMeetLink = calRes.meetLink.trim();
        googleMeetStatus = 'generated';
        googleMeetError = undefined;
      } else {
        googleMeetStatus = 'failed';
        googleMeetError = calRes.error || 'Google Meet link generation failed.';
      }
    }
  }

  // Ensure reminder schedule is active for approved appointment if not already sent
  const reminderPlan = computeReminderSchedule(app.appointmentDate, app.startTime);
  const adminReminderStatus: ReminderDeliveryStatus =
    app.adminReminderStatus === 'sent' ? 'sent' : reminderPlan.status;
  const clientReminderStatus: ReminderDeliveryStatus =
    app.clientReminderStatus === 'sent' ? 'sent' : reminderPlan.status;

  const updated: AppointmentRecord = {
    ...app,
    status: 'APPROVED',
    approvedBy: adminId,
    approvedAt: now,
    rejectionReason: null,
    meetingLink: googleMeetLink,
    googleMeetLink,
    meetingLocation,
    googleEventId: googleCalendarEventId,
    googleCalendarEventId,
    googleMeetConferenceId,
    googleMeetStatus,
    googleMeetError,
    adminReminderStatus,
    clientReminderStatus,
    reminderScheduledAt:
      app.adminReminderStatus === 'sent' && app.clientReminderStatus === 'sent'
        ? app.reminderScheduledAt
        : reminderPlan.scheduledAt,
    adminNotes: options?.adminNotes !== undefined ? options.adminNotes : app.adminNotes,
    updatedAt: now,
    appointmentUpdatedAt: now,
  };

  await persistSingleAppointmentUpdate(updated);
  await logAdminActivity(
    adminId,
    'APPOINTMENT_APPROVED',
    `Approved appointment ${updated.referenceNumber} for ${updated.client?.fullName || 'client'} (${updated.appointmentDate} ${updated.startTime}).`
  );

  if (updated.client?.email) {
    const statusUrl = getStatusCheckLink(updated.referenceNumber);
    const adminEmail = getAdminNotificationEmail();
    const realMeetLink = normalizeMeetingLink(updated.googleMeetLink || updated.meetingLink);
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
        ? ['Google Meet Link', realMeetLink || 'Link pending generation']
        : ['Meeting Location', updated.meetingLocation || settings.physicalLocation],
    ];

    const clientRes = await deliverAndLogEmail({
      appointmentId: updated.id,
      notificationType: 'APPOINTMENT_APPROVED_CLIENT',
      to: updated.client.email,
      subject: `Appointment Approved – Charles Websites (${updated.referenceNumber})`,
      html: renderEmailLayout({
        title: 'Your Consultation Is Approved',
        preheader: `Confirmed for ${updated.appointmentDate} at ${updated.startTime} EAT`,
        badge: 'APPROVED',
        badgeColor: '#059669',
        bodyHtml: `
          <p style="margin:0 0 12px 0;font-size:14px;">Dear <strong>${escapeEmailHtml(updated.client.fullName)}</strong>,</p>
          <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">Good news! Your consultation appointment with <strong>Charles Websites</strong> has been approved.</p>
          ${renderDetailsTable(emailRows)}
          ${updated.meetingType === 'online' ? renderMeetButtonHtml(realMeetLink, 'JOIN GOOGLE MEET') : ''}
          <p style="margin:12px 0 0 0;font-size:12px;color:#686868;">Check appointment status anytime: <a href="${escapeEmailHtml(statusUrl)}" style="color:#7137D8;">${escapeEmailHtml(statusUrl)}</a></p>
        `,
      }),
    });

    await sendEmail({
      to: adminEmail,
      replyTo: updated.client.email,
      subject: `[Approved Copy] ${updated.referenceNumber} – ${updated.client.fullName}`,
      html: renderEmailLayout({
        title: 'Appointment Approved & Scheduled',
        preheader: `${updated.client.fullName} confirmed for ${updated.appointmentDate} ${updated.startTime} EAT`,
        badge: 'APPROVED',
        badgeColor: '#059669',
        bodyHtml: `
          <p style="margin:0 0 12px 0;font-size:14px;">Admin confirmation copy for <strong>${escapeEmailHtml(updated.client.fullName)}</strong> (${escapeEmailHtml(updated.client.email)}).</p>
          ${renderDetailsTable(emailRows)}
          ${updated.meetingType === 'online' ? renderMeetButtonHtml(realMeetLink, 'JOIN GOOGLE MEET') : ''}
        `,
      }),
    }).catch(() => {});

    if (clientRes.sent && updated.clientConfirmationEmailStatus !== 'sent') {
      updated.clientConfirmationEmailStatus = 'sent';
      updated.clientConfirmationEmailError = undefined;
      await persistSingleAppointmentUpdate(updated);
    }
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

  const eventId = app.googleCalendarEventId || app.googleEventId;
  if (eventId) {
    await deleteAppointmentCalendarEvent(eventId, googleAccessToken).catch(() => {});
  }
  await clearReminderNotificationLogs(app.id);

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
    googleCalendarEventId: undefined,
    adminReminderStatus: 'cancelled',
    clientReminderStatus: 'cancelled',
    reminderScheduledAt: null,
    adminNotes: adminNotes !== undefined ? adminNotes : app.adminNotes,
    updatedAt: now,
    appointmentUpdatedAt: now,
  };

  await persistSingleAppointmentUpdate(updated);
  await logAdminActivity(
    adminId,
    'APPOINTMENT_REJECTED',
    `Rejected appointment ${updated.referenceNumber} for ${updated.client?.fullName || 'client'}${
      updated.rejectionReason ? ` (Reason: ${updated.rejectionReason})` : ''
    }. Pending reminders stopped.`
  );

  if (updated.client?.email) {
    const base = getSiteUrl();
    await deliverAndLogEmail({
      appointmentId: updated.id,
      notificationType: 'APPOINTMENT_REJECTED_CLIENT',
      to: updated.client.email,
      subject: `Appointment Update – Charles Websites (${updated.referenceNumber})`,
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
          <p style="margin:14px 0 0 0;font-size:13px;">You are welcome to pick a different available time on our <a href="${escapeEmailHtml(base)}/book-appointment" style="color:#7137D8;font-weight:700;">Booking Calendar</a> or contact us via WhatsApp (${SITE_CONFIG.whatsappDisplay}).</p>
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
    const finalEndTime = slot.endTime || formatMinutes(parseMinutes(newStartTime) + duration);
    let googleMeetLink = normalizeMeetingLink(app.googleMeetLink || app.meetingLink);
    let googleCalendarEventId = app.googleCalendarEventId || app.googleEventId;
    let googleMeetConferenceId = app.googleMeetConferenceId;
    let googleMeetStatus: GoogleMeetStatus =
      app.meetingType === 'physical'
        ? 'not_applicable'
        : googleMeetLink
        ? 'generated'
        : app.googleMeetStatus || 'pending';
    let googleMeetError = googleMeetLink ? undefined : app.googleMeetError;

    // Synchronize Google Calendar event date/time (or create if online and missing event)
    if (googleCalendarEventId && app.client) {
      const calPatch = await updateAppointmentCalendarEvent(
        {
          googleEventId: googleCalendarEventId,
          appointmentDate: newDate,
          startTime: slot.startTime,
          endTime: finalEndTime,
          serviceName,
          clientName: app.client.fullName,
          clientEmail: app.client.email,
          referenceNumber: app.referenceNumber,
          meetingType: app.meetingType,
          needsMeetLink: app.meetingType === 'online' && !googleMeetLink,
        },
        googleAccessToken
      );
      if (calPatch.conferenceId) googleMeetConferenceId = calPatch.conferenceId;
      if (calPatch.meetLink && isRealGoogleMeetLink(calPatch.meetLink)) {
        googleMeetLink = calPatch.meetLink.trim();
        googleMeetStatus = 'generated';
        googleMeetError = undefined;
      } else if (!calPatch.ok && app.meetingType === 'online' && !googleMeetLink) {
        googleMeetStatus = 'failed';
        googleMeetError = calPatch.error || googleMeetError;
      }
    } else if (app.meetingType === 'online' && app.client) {
      const calRes = await createAppointmentCalendarEvent(
        {
          referenceNumber: app.referenceNumber,
          serviceName,
          clientName: app.client.fullName,
          clientEmail: app.client.email,
          clientPhone: app.client.phone,
          appointmentDate: newDate,
          startTime: slot.startTime,
          endTime: finalEndTime,
          meetingType: 'online',
          projectDescription: app.projectDescription,
        },
        googleAccessToken
      );
      if (calRes.googleEventId) googleCalendarEventId = calRes.googleEventId;
      if (calRes.conferenceId) googleMeetConferenceId = calRes.conferenceId;
      if (calRes.meetLink && isRealGoogleMeetLink(calRes.meetLink)) {
        googleMeetLink = calRes.meetLink.trim();
        googleMeetStatus = 'generated';
        googleMeetError = undefined;
      } else {
        googleMeetStatus = 'failed';
        googleMeetError = calRes.error || 'Google Meet link generation failed.';
      }
    }

    // Recalculate 24-hour reminders and clear old reminder log records so old time never fires
    const reminderPlan = computeReminderSchedule(newDate, slot.startTime);
    await clearReminderNotificationLogs(app.id);

    const now = new Date().toISOString();
    const updated: AppointmentRecord = {
      ...app,
      appointmentDate: newDate,
      startTime: slot.startTime,
      endTime: finalEndTime,
      meetingLink: googleMeetLink,
      googleMeetLink,
      googleEventId: googleCalendarEventId,
      googleCalendarEventId,
      googleMeetConferenceId,
      googleMeetStatus,
      googleMeetError,
      adminReminderStatus: reminderPlan.status,
      clientReminderStatus: reminderPlan.status,
      adminReminderError: undefined,
      clientReminderError: undefined,
      adminReminderSentAt: null,
      clientReminderSentAt: null,
      reminderScheduledAt: reminderPlan.scheduledAt,
      status: 'RESCHEDULED',
      adminNotes: adminNotes !== undefined ? adminNotes : app.adminNotes,
      updatedAt: now,
      appointmentUpdatedAt: now,
    };

    await persistSingleAppointmentUpdate(updated);
    await logAdminActivity(
      adminId,
      'APPOINTMENT_RESCHEDULED',
      `Rescheduled ${updated.referenceNumber} to ${newDate} ${slot.startTime}-${finalEndTime} EAT. 24-hour reminders recalculated.`
    );

    if (updated.client?.email) {
      await deliverAndLogEmail({
        appointmentId: updated.id,
        notificationType: `APPOINTMENT_RESCHEDULED_${newDate}_${slot.startTime}`,
        to: updated.client.email,
        subject: `Appointment Rescheduled – Charles Websites (${updated.referenceNumber})`,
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
              ...(updated.meetingType === 'online' && googleMeetLink
                ? ([['Google Meet Link', googleMeetLink]] as Array<[string, string]>)
                : []),
            ])}
            ${updated.meetingType === 'online' ? renderMeetButtonHtml(googleMeetLink, 'JOIN GOOGLE MEET') : ''}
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
  const now = new Date().toISOString();
  const updated: AppointmentRecord = {
    ...app,
    status: 'COMPLETED',
    adminReminderStatus: app.adminReminderStatus === 'sent' ? 'sent' : 'skipped',
    clientReminderStatus: app.clientReminderStatus === 'sent' ? 'sent' : 'skipped',
    reminderScheduledAt: null,
    adminNotes: adminNotes !== undefined ? adminNotes : app.adminNotes,
    updatedAt: now,
    appointmentUpdatedAt: now,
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

  const services = await getAllServices(true);
  const serviceName =
    services.find((s) => s.id === app.serviceId)?.name || app.serviceName || app.serviceId;
  const eventId = app.googleCalendarEventId || app.googleEventId;
  let calendarUpdated = false;
  if (eventId) {
    const patchRes = await updateAppointmentCalendarEvent(
      {
        googleEventId: eventId,
        appointmentDate: app.appointmentDate,
        startTime: app.startTime,
        endTime: app.endTime,
        appointmentTitle: app.appointmentTitle,
        serviceName,
        clientName: app.client?.fullName || 'Client',
        clientEmail: app.client?.email,
        clientPhone: app.client?.phone,
        referenceNumber: app.referenceNumber,
        meetingType: app.meetingType,
        meetingMethod: app.meetingMethod,
        meetingLocation: app.meetingLocation,
        projectDescription: app.projectDescription,
        status: 'cancelled',
        cancellationReason: reason?.trim(),
        needsMeetLink: false,
      },
      googleAccessToken
    ).catch(() => ({ ok: false }));
    calendarUpdated = Boolean(patchRes.ok);
  }
  await clearReminderNotificationLogs(app.id);

  const now = new Date().toISOString();
  const updated: AppointmentRecord = {
    ...app,
    status: 'CANCELLED',
    updatedByAdminId: adminId,
    adminReminderStatus: 'cancelled',
    clientReminderStatus: 'cancelled',
    smsReminderStatus: 'cancelled',
    reminderScheduledAt: null,
    rejectionReason: reason?.trim() || app.rejectionReason,
    updatedAt: now,
    appointmentUpdatedAt: now,
  };
  await persistSingleAppointmentUpdate(updated);
  await logAdminActivity(
    adminId,
    'APPOINTMENT_CANCELLED',
    `Cancelled appointment ${updated.referenceNumber}. Google Calendar event ${
      eventId ? (calendarUpdated ? 'updated as cancelled' : 'update attempted') : 'not linked'
    }; pending reminders cancelled.`
  );

  if (updated.client?.email && isDeliverableEmail(updated.client.email)) {
    await deliverAndLogEmail({
      appointmentId: updated.id,
      notificationType: 'APPOINTMENT_CANCELLED_CLIENT',
      to: updated.client.email,
      subject: `Appointment Cancelled – Charles Websites (${updated.referenceNumber})`,
      html: renderEmailLayout({
        title: 'Consultation Appointment Cancelled',
        preheader: `Appointment ${updated.referenceNumber} has been cancelled`,
        badge: 'CANCELLED',
        badgeColor: '#52525B',
        bodyHtml: `
          <p style="margin:0 0 12px 0;font-size:14px;">Dear <strong>${escapeEmailHtml(updated.client.fullName)}</strong>,</p>
          <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">This is to confirm that your consultation (${updated.referenceNumber}) for <strong>${escapeEmailHtml(updated.appointmentTitle || serviceName)}</strong> on ${updated.appointmentDate} at ${updated.startTime} EAT has been cancelled.</p>
          ${reason ? `<p style="font-size:13px;"><strong>Reason:</strong> ${escapeEmailHtml(reason)}</p>` : ''}
        `,
      }),
    }).catch(() => {});
  }

  return updated;
}

export async function editAppointment(
  id: string,
  adminId: string,
  input: {
    fullName?: string;
    email?: string;
    phone?: string;
    company?: string;
    serviceId?: string;
    appointmentTitle?: string;
    appointmentDate?: string;
    startTime?: string;
    endTime?: string;
    durationMinutes?: number;
    meetingMethod?: MeetingMethod;
    meetingLocation?: string;
    projectDescription?: string;
    adminNotes?: string;
    status?: AppointmentStatus;
    notificationPreference?: NotificationPreference;
    smsConsent?: boolean;
    googleAccessToken?: string;
  }
): Promise<AppointmentRecord> {
  return withBookingLock(async () => {
    const app = await getAppointmentById(id);
    if (!app) throw new Error('Appointment not found.');

    const settings = await getAppointmentSettings();
    const services = await getAllServices(true);
    const nextServiceId = input.serviceId?.trim() || app.serviceId;
    const service = services.find((s) => s.id === nextServiceId);
    if (!service) {
      throw new Error('Selected consultation service is unavailable.');
    }

    const nextDate = input.appointmentDate?.trim() || app.appointmentDate;
    const nextStartTime = input.startTime ? normalizeTimeHHMM(input.startTime) : app.startTime;
    let nextEndTime = input.endTime ? normalizeTimeHHMM(input.endTime) : app.endTime;
    if (!input.endTime && (input.startTime || input.durationMinutes)) {
      const dur =
        input.durationMinutes && input.durationMinutes >= 15 && input.durationMinutes <= 480
          ? Math.round(input.durationMinutes)
          : calcAppointmentDurationMinutes(app.startTime, app.endTime) || service.durationMinutes || 30;
      nextEndTime = formatMinutes(parseMinutes(nextStartTime) + dur);
    }

    const nextStatus = input.status ? normalizeStatus(input.status) : app.status;
    const nextMethod = input.meetingMethod
      ? normalizeMeetingMethod(input.meetingMethod, app.meetingType)
      : normalizeMeetingMethod(app.meetingMethod, app.meetingType);
    const nextLegacyType = meetingMethodToLegacyType(nextMethod);
    const nextTitle =
      input.appointmentTitle !== undefined
        ? input.appointmentTitle.trim() || undefined
        : app.appointmentTitle;
    const nextDescription =
      input.projectDescription !== undefined
        ? input.projectDescription.trim() || undefined
        : app.projectDescription;
    const nextNotes = input.adminNotes !== undefined ? input.adminNotes : app.adminNotes;
    const nextLocation =
      nextMethod === 'physical'
        ? input.meetingLocation !== undefined
          ? input.meetingLocation.trim() || settings.physicalLocation
          : app.meetingLocation || settings.physicalLocation
        : undefined;
    const nextPref = input.notificationPreference
      ? normalizeNotificationPreference(input.notificationPreference)
      : normalizeNotificationPreference(app.notificationPreference);
    const nextSmsConsent = input.smsConsent !== undefined ? Boolean(input.smsConsent) : Boolean(app.smsConsent);

    const scheduleChanged =
      nextDate !== app.appointmentDate ||
      nextStartTime !== app.startTime ||
      nextEndTime !== app.endTime;

    if (scheduleChanged && nextStatus !== 'CANCELLED' && nextStatus !== 'REJECTED') {
      await checkManualSlotConflict({
        appointmentDate: nextDate,
        startTime: nextStartTime,
        endTime: nextEndTime,
        ignoreAppointmentId: app.id,
        googleAccessToken: input.googleAccessToken,
      });
    }

    const updatedClient = await updateClientById(app.clientId, {
      fullName: input.fullName,
      email: input.email,
      phone: input.phone,
      company: input.company,
    });
    const client = updatedClient || app.client;

    // Update existing Google Calendar event in-place (never duplicate!)
    let googleCalendarEventId = app.googleCalendarEventId || app.googleEventId;
    let googleMeetLink =
      nextMethod === 'google_meet'
        ? normalizeMeetingLink(app.googleMeetLink || app.meetingLink)
        : undefined;
    let googleMeetConferenceId = nextMethod === 'google_meet' ? app.googleMeetConferenceId : undefined;
    let googleMeetStatus: GoogleMeetStatus =
      nextMethod === 'google_meet'
        ? googleMeetLink
          ? 'generated'
          : app.googleMeetStatus || 'pending'
        : 'not_applicable';
    let googleMeetError =
      nextMethod === 'google_meet' && !googleMeetLink ? app.googleMeetError : undefined;

    if (googleCalendarEventId && client) {
      const calPatch = await updateAppointmentCalendarEvent(
        {
          googleEventId: googleCalendarEventId,
          appointmentDate: nextDate,
          startTime: nextStartTime,
          endTime: nextEndTime,
          appointmentTitle: nextTitle,
          serviceName: service.name,
          clientName: client.fullName,
          clientEmail: isDeliverableEmail(client.email) ? client.email : undefined,
          clientPhone: client.phone,
          referenceNumber: app.referenceNumber,
          meetingType: nextLegacyType,
          meetingMethod: nextMethod,
          meetingLocation: nextLocation,
          projectDescription: nextDescription,
          status: nextStatus === 'CANCELLED' ? 'cancelled' : nextStatus === 'PENDING' ? 'tentative' : 'confirmed',
          needsMeetLink: nextMethod === 'google_meet' && !googleMeetLink && nextStatus !== 'CANCELLED',
        },
        input.googleAccessToken
      );
      if (nextMethod === 'google_meet') {
        if (calPatch.conferenceId) googleMeetConferenceId = calPatch.conferenceId;
        if (calPatch.meetLink && isRealGoogleMeetLink(calPatch.meetLink)) {
          googleMeetLink = calPatch.meetLink.trim();
          googleMeetStatus = 'generated';
          googleMeetError = undefined;
        } else if (!calPatch.ok && !googleMeetLink) {
          googleMeetStatus = 'failed';
          googleMeetError = calPatch.error || googleMeetError;
        }
      }
    } else if (
      nextStatus !== 'CANCELLED' &&
      client &&
      (nextMethod === 'google_meet' ||
        input.googleAccessToken ||
        (await isServerGoogleCalendarReady()))
    ) {
      const calRes = await createAppointmentCalendarEvent(
        {
          referenceNumber: app.referenceNumber,
          appointmentTitle: nextTitle,
          serviceName: service.name,
          clientName: client.fullName,
          clientEmail: isDeliverableEmail(client.email) ? client.email : undefined,
          clientPhone: client.phone,
          appointmentDate: nextDate,
          startTime: nextStartTime,
          endTime: nextEndTime,
          meetingType: nextLegacyType,
          meetingMethod: nextMethod,
          meetingLocation: nextLocation,
          projectDescription: nextDescription,
        },
        input.googleAccessToken
      );
      if (calRes.googleEventId) googleCalendarEventId = calRes.googleEventId;
      if (nextMethod === 'google_meet') {
        if (calRes.conferenceId) googleMeetConferenceId = calRes.conferenceId;
        if (calRes.meetLink && isRealGoogleMeetLink(calRes.meetLink)) {
          googleMeetLink = calRes.meetLink.trim();
          googleMeetStatus = 'generated';
          googleMeetError = undefined;
        } else {
          googleMeetStatus = 'failed';
          googleMeetError = calRes.error || 'Google Meet link generation failed.';
        }
      }
    }

    // Recalculate or cancel reminders cleanly
    let reminderScheduledAt = app.reminderScheduledAt;
    let adminReminderStatus = app.adminReminderStatus;
    let clientReminderStatus = app.clientReminderStatus;
    let smsReminderStatus = app.smsReminderStatus;
    if (nextStatus === 'CANCELLED' || nextStatus === 'REJECTED') {
      await clearReminderNotificationLogs(app.id);
      reminderScheduledAt = null;
      adminReminderStatus = 'cancelled';
      clientReminderStatus = 'cancelled';
      smsReminderStatus = 'cancelled';
    } else if (scheduleChanged) {
      const plan = computeReminderSchedule(nextDate, nextStartTime);
      await clearReminderNotificationLogs(app.id);
      reminderScheduledAt = plan.scheduledAt;
      adminReminderStatus = plan.status;
      clientReminderStatus =
        nextPref === 'email' || nextPref === 'both' ? plan.status : 'skipped';
      smsReminderStatus =
        (nextPref === 'sms' || nextPref === 'both') && nextSmsConsent ? plan.status : 'skipped';
    }

    const now = new Date().toISOString();
    const updated: AppointmentRecord = {
      ...app,
      client,
      serviceId: service.id,
      serviceName: service.name,
      appointmentTitle: nextTitle,
      appointmentDate: nextDate,
      startTime: nextStartTime,
      endTime: nextEndTime,
      meetingType: nextLegacyType,
      meetingMethod: nextMethod,
      meetingLocation: nextLocation,
      meetingLink: googleMeetLink,
      googleMeetLink,
      googleEventId: googleCalendarEventId,
      googleCalendarEventId,
      googleMeetConferenceId,
      googleMeetStatus,
      googleMeetError,
      projectDescription: nextDescription,
      adminNotes: nextNotes,
      status: nextStatus,
      notificationPreference: nextPref,
      smsConsent: nextSmsConsent,
      reminderScheduledAt,
      adminReminderStatus,
      clientReminderStatus,
      smsReminderStatus,
      approvedBy: nextStatus === 'APPROVED' ? app.approvedBy || adminId : app.approvedBy,
      approvedAt: nextStatus === 'APPROVED' ? app.approvedAt || now : app.approvedAt,
      updatedByAdminId: adminId,
      updatedAt: now,
      appointmentUpdatedAt: now,
    };

    await persistSingleAppointmentUpdate(updated);
    await logAdminActivity(
      adminId,
      'APPOINTMENT_EDITED',
      `Edited appointment ${updated.referenceNumber} (${updated.appointmentDate} ${updated.startTime}–${updated.endTime} EAT, ${nextMethod}, status ${nextStatus}).`
    );

    return updated;
  });
}

export async function sendManualAppointmentNotification(
  id: string,
  adminId: string,
  options: {
    kind: 'confirmation' | 'reminder';
    channel: 'email' | 'sms' | 'both';
  }
): Promise<{
  appointment: AppointmentRecord;
  results: {
    email?: { sent: boolean; skipped?: boolean; error?: string };
    sms?: { sent: boolean; skipped?: boolean; configured?: boolean; error?: string };
  };
}> {
  return withBookingLock(async () => {
    const app = await getAppointmentById(id);
    if (!app || !app.client) throw new Error('Appointment not found.');
    if (options.kind === 'reminder' && (app.status === 'CANCELLED' || app.status === 'REJECTED')) {
      throw new Error(`Cannot send reminders for ${app.status} appointments.`);
    }

    const settings = await getAppointmentSettings();
    const services = await getAllServices(true);
    const serviceName =
      services.find((s) => s.id === app.serviceId)?.name || app.serviceName || app.serviceId;
    const now = new Date().toISOString();
    const results: {
      email?: { sent: boolean; skipped?: boolean; error?: string };
      sms?: { sent: boolean; skipped?: boolean; configured?: boolean; error?: string };
    } = {};

    if (options.channel === 'email' || options.channel === 'both') {
      if (!isDeliverableEmail(app.client.email)) {
        results.email = {
          sent: false,
          skipped: true,
          error: 'No deliverable client email address on file.',
        };
      } else {
        const content =
          options.kind === 'confirmation'
            ? renderClientBookingEmail(app, serviceName, settings)
            : renderClientReminderEmail(app, serviceName, settings);
        const typeKey =
          options.kind === 'confirmation'
            ? `MANUAL_CONFIRMATION_${Date.now()}`
            : `MANUAL_REMINDER_${Date.now()}`;
        const emailRes = await deliverAndLogEmail({
          appointmentId: app.id,
          notificationType: typeKey,
          to: app.client.email,
          subject: content.subject,
          html: content.html,
        });
        results.email = { sent: emailRes.sent, error: emailRes.error };
        if (options.kind === 'confirmation') {
          app.clientConfirmationEmailStatus = emailRes.sent ? 'sent' : 'failed';
          app.clientConfirmationEmailError = emailRes.sent ? undefined : emailRes.error;
        } else {
          app.clientReminderStatus = emailRes.sent ? 'sent' : 'failed';
          app.clientReminderError = emailRes.sent ? undefined : emailRes.error;
          if (emailRes.sent) app.clientReminderSentAt = now;
        }
      }
    }

    if (options.channel === 'sms' || options.channel === 'both') {
      if (!app.smsConsent) {
        results.sms = {
          sent: false,
          skipped: true,
          error: 'Client has not granted SMS notification consent. Enable SMS consent in Edit first.',
        };
      } else if (!app.client.phone?.trim()) {
        results.sms = {
          sent: false,
          skipped: true,
          error: 'No client phone number on file.',
        };
      } else {
        const smsRes = await deliverAndLogSms({
          appointmentId: app.id,
          notificationType:
            options.kind === 'confirmation'
              ? `MANUAL_SMS_CONFIRMATION_${Date.now()}`
              : `MANUAL_SMS_REMINDER_${Date.now()}`,
          toPhone: app.client.phone,
          message: buildAppointmentSmsBody(app, serviceName, options.kind),
        });
        results.sms = {
          sent: smsRes.sent,
          configured: smsRes.configured,
          error: smsRes.error,
        };
        if (options.kind === 'confirmation') {
          app.smsConfirmationStatus = smsRes.sent ? 'sent' : 'failed';
          app.smsConfirmationError = smsRes.sent ? undefined : smsRes.error;
        } else {
          app.smsReminderStatus = smsRes.sent ? 'sent' : 'failed';
          app.smsReminderError = smsRes.sent ? undefined : smsRes.error;
        }
      }
    }

    app.updatedByAdminId = adminId;
    app.updatedAt = now;
    app.appointmentUpdatedAt = now;
    await persistSingleAppointmentUpdate(app);

    await logAdminActivity(
      adminId,
      options.kind === 'confirmation' ? 'MANUAL_CONFIRMATION_SENT' : 'MANUAL_REMINDER_SENT',
      `Triggered manual ${options.kind} (${options.channel}) for ${app.referenceNumber}.`
    );

    return { appointment: app, results };
  });
}

export async function updateAppointmentNotes(
  id: string,
  adminId: string,
  adminNotes: string
): Promise<AppointmentRecord> {
  const app = await getAppointmentById(id);
  if (!app) throw new Error('Appointment not found.');
  const now = new Date().toISOString();
  const updated: AppointmentRecord = {
    ...app,
    adminNotes,
    updatedAt: now,
    appointmentUpdatedAt: now,
  };
  await persistSingleAppointmentUpdate(updated);
  await logAdminActivity(adminId, 'APPOINTMENT_NOTES_SAVED', `Updated internal notes on ${updated.referenceNumber}.`);
  return updated;
}

/**
 * Admin-only idempotent retry to generate a missing/failed Google Meet link.
 * Never duplicates an existing Calendar event or overwrites an already-valid Meet link.
 */
export async function retryGoogleMeetGeneration(
  id: string,
  adminId: string,
  googleAccessToken?: string
): Promise<AppointmentRecord> {
  return withBookingLock(async () => {
    const app = await getAppointmentById(id);
    if (!app || !app.client) throw new Error('Appointment not found.');
    if (app.meetingType !== 'online') {
      throw new Error('Google Meet links are only generated for online appointments.');
    }

    const existingLink = normalizeMeetingLink(app.googleMeetLink || app.meetingLink);
    if (existingLink) {
      return app;
    }

    const services = await getAllServices(true);
    const serviceName =
      services.find((s) => s.id === app.serviceId)?.name || app.serviceName || app.serviceId;
    const existingEventId = app.googleCalendarEventId || app.googleEventId;
    const now = new Date().toISOString();

    let googleCalendarEventId = existingEventId;
    let googleMeetLink: string | undefined;
    let googleMeetConferenceId = app.googleMeetConferenceId;
    let errorMessage: string | undefined;

    if (existingEventId) {
      // PATCH existing Calendar event instead of creating a duplicate event
      const patchRes = await updateAppointmentCalendarEvent(
        {
          googleEventId: existingEventId,
          appointmentDate: app.appointmentDate,
          startTime: app.startTime,
          endTime: app.endTime,
          serviceName,
          clientName: app.client.fullName,
          clientEmail: app.client.email,
          referenceNumber: app.referenceNumber,
          meetingType: 'online',
          needsMeetLink: true,
        },
        googleAccessToken
      );
      if (patchRes.conferenceId) googleMeetConferenceId = patchRes.conferenceId;
      if (patchRes.meetLink && isRealGoogleMeetLink(patchRes.meetLink)) {
        googleMeetLink = patchRes.meetLink.trim();
      } else if (patchRes.statusCode === 404 || patchRes.statusCode === 410) {
        // Stale event ID was removed externally — create a replacement event with Meet conference
        const recreated = await createAppointmentCalendarEvent(
          {
            referenceNumber: app.referenceNumber,
            serviceName,
            clientName: app.client.fullName,
            clientEmail: app.client.email,
            clientPhone: app.client.phone,
            appointmentDate: app.appointmentDate,
            startTime: app.startTime,
            endTime: app.endTime,
            meetingType: 'online',
            projectDescription: app.projectDescription,
          },
          googleAccessToken
        );
        googleCalendarEventId = recreated.googleEventId;
        if (recreated.conferenceId) googleMeetConferenceId = recreated.conferenceId;
        if (recreated.meetLink && isRealGoogleMeetLink(recreated.meetLink)) {
          googleMeetLink = recreated.meetLink.trim();
        } else {
          errorMessage = recreated.error || 'Google Meet link generation failed.';
        }
      } else {
        errorMessage = patchRes.error || 'Google did not return a Meet link for the existing event.';
      }
    } else {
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
          meetingType: 'online',
          projectDescription: app.projectDescription,
        },
        googleAccessToken
      );
      if (calRes.googleEventId) googleCalendarEventId = calRes.googleEventId;
      if (calRes.conferenceId) googleMeetConferenceId = calRes.conferenceId;
      if (calRes.meetLink && isRealGoogleMeetLink(calRes.meetLink)) {
        googleMeetLink = calRes.meetLink.trim();
      } else {
        errorMessage = calRes.error || 'Google Meet link generation failed.';
      }
    }

    const updated: AppointmentRecord = {
      ...app,
      meetingLink: googleMeetLink,
      googleMeetLink,
      googleEventId: googleCalendarEventId,
      googleCalendarEventId,
      googleMeetConferenceId,
      googleMeetStatus: googleMeetLink ? 'generated' : 'failed',
      googleMeetError: googleMeetLink ? undefined : errorMessage,
      updatedAt: now,
      appointmentUpdatedAt: now,
    };

    await persistSingleAppointmentUpdate(updated);
    await logAdminActivity(
      adminId,
      googleMeetLink ? 'GOOGLE_MEET_GENERATED' : 'GOOGLE_MEET_RETRY_FAILED',
      googleMeetLink
        ? `Generated Google Meet link for ${updated.referenceNumber}.`
        : `Google Meet retry failed for ${updated.referenceNumber}: ${errorMessage || 'unknown error'}`
    );

    if (!googleMeetLink) {
      throw new Error(errorMessage || 'Could not generate Google Meet link.');
    }

    return updated;
  });
}

export type RetryNotificationType =
  | 'admin_confirmation'
  | 'client_confirmation'
  | 'admin_reminder'
  | 'client_reminder';

/**
 * Admin-only resend for a failed or skipped appointment email notification.
 * Strictly refuses to resend emails already marked as 'sent' to prevent duplicates.
 */
export async function retryAppointmentNotification(
  id: string,
  adminId: string,
  type: RetryNotificationType
): Promise<AppointmentRecord> {
  return withBookingLock(async () => {
    const app = await getAppointmentById(id);
    if (!app || !app.client) throw new Error('Appointment not found.');

    const settings = await getAppointmentSettings();
    const services = await getAllServices(true);
    const serviceName =
      services.find((s) => s.id === app.serviceId)?.name || app.serviceName || app.serviceId;
    const adminEmail = getAdminNotificationEmail();
    const now = new Date().toISOString();

    if (type === 'admin_confirmation') {
      if (app.adminConfirmationEmailStatus === 'sent') {
        throw new Error('Admin confirmation email was already sent.');
      }
      const content = renderAdminBookingEmail(app, serviceName, settings);
      const res = await deliverAndLogEmail({
        appointmentId: app.id,
        notificationType: 'BOOKING_ADMIN_ALERT',
        to: adminEmail,
        replyTo: app.client.email,
        subject: content.subject,
        html: content.html,
      });
      app.adminConfirmationEmailStatus = res.sent ? 'sent' : 'failed';
      app.adminConfirmationEmailError = res.sent ? undefined : res.error;
      app.updatedAt = now;
      app.appointmentUpdatedAt = now;
      await persistSingleAppointmentUpdate(app);
      await logAdminActivity(
        adminId,
        res.sent ? 'EMAIL_RETRY_SENT' : 'EMAIL_RETRY_FAILED',
        `Admin confirmation email retry for ${app.referenceNumber}: ${res.sent ? 'sent' : res.error || 'failed'}.`
      );
      if (!res.sent) throw new Error(res.error || 'Admin confirmation email delivery failed.');
      return app;
    }

    if (type === 'client_confirmation') {
      if (app.clientConfirmationEmailStatus === 'sent') {
        throw new Error('Client confirmation email was already sent.');
      }
      const content = renderClientBookingEmail(app, serviceName, settings);
      const res = await deliverAndLogEmail({
        appointmentId: app.id,
        notificationType: 'BOOKING_CONFIRMED_CLIENT',
        to: app.client.email,
        subject: content.subject,
        html: content.html,
      });
      app.clientConfirmationEmailStatus = res.sent ? 'sent' : 'failed';
      app.clientConfirmationEmailError = res.sent ? undefined : res.error;
      app.updatedAt = now;
      app.appointmentUpdatedAt = now;
      await persistSingleAppointmentUpdate(app);
      await logAdminActivity(
        adminId,
        res.sent ? 'EMAIL_RETRY_SENT' : 'EMAIL_RETRY_FAILED',
        `Client confirmation email retry for ${app.referenceNumber}: ${res.sent ? 'sent' : res.error || 'failed'}.`
      );
      if (!res.sent) throw new Error(res.error || 'Client confirmation email delivery failed.');
      return app;
    }

    if (app.status === 'CANCELLED' || app.status === 'REJECTED' || app.status === 'COMPLETED') {
      throw new Error(`Cannot send reminders for ${app.status} appointments.`);
    }

    if (type === 'admin_reminder') {
      if (app.adminReminderStatus === 'sent') {
        throw new Error('Admin 24-hour reminder was already sent.');
      }
      const content = renderAdminReminderEmail(app, serviceName, settings);
      const res = await deliverAndLogEmail({
        appointmentId: app.id,
        notificationType: 'REMINDER_24H_ADMIN',
        to: adminEmail,
        replyTo: app.client.email,
        subject: content.subject,
        html: content.html,
      });
      app.adminReminderStatus = res.sent ? 'sent' : 'failed';
      app.adminReminderError = res.sent ? undefined : res.error;
      app.adminReminderSentAt = res.sent ? now : app.adminReminderSentAt;
      app.updatedAt = now;
      app.appointmentUpdatedAt = now;
      await persistSingleAppointmentUpdate(app);
      await logAdminActivity(
        adminId,
        res.sent ? 'REMINDER_RETRY_SENT' : 'REMINDER_RETRY_FAILED',
        `Admin 24h reminder retry for ${app.referenceNumber}: ${res.sent ? 'sent' : res.error || 'failed'}.`
      );
      if (!res.sent) throw new Error(res.error || 'Admin reminder email delivery failed.');
      return app;
    }

    if (app.clientReminderStatus === 'sent') {
      throw new Error('Client 24-hour reminder was already sent.');
    }
    const content = renderClientReminderEmail(app, serviceName, settings);
    const res = await deliverAndLogEmail({
      appointmentId: app.id,
      notificationType: 'REMINDER_24H_CLIENT',
      to: app.client.email,
      subject: content.subject,
      html: content.html,
    });
    app.clientReminderStatus = res.sent ? 'sent' : 'failed';
    app.clientReminderError = res.sent ? undefined : res.error;
    app.clientReminderSentAt = res.sent ? now : app.clientReminderSentAt;
    app.updatedAt = now;
    app.appointmentUpdatedAt = now;
    await persistSingleAppointmentUpdate(app);
    await logAdminActivity(
      adminId,
      res.sent ? 'REMINDER_RETRY_SENT' : 'REMINDER_RETRY_FAILED',
      `Client 24h reminder retry for ${app.referenceNumber}: ${res.sent ? 'sent' : res.error || 'failed'}.`
    );
    if (!res.sent) throw new Error(res.error || 'Client reminder email delivery failed.');
    return app;
  });
}

export async function syncAppointmentToGoogleCalendar(
  id: string,
  adminId: string,
  googleAccessToken?: string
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

  const existingMeetLink = normalizeMeetingLink(app.googleMeetLink || app.meetingLink);
  const existingEventId = app.googleCalendarEventId || app.googleEventId;

  const notifyMeetReady = async (updated: AppointmentRecord, newMeetLink?: string) => {
    if (!newMeetLink || newMeetLink === existingMeetLink || !updated.client?.email) return;
    const statusUrl = getStatusCheckLink(updated.referenceNumber);
    const adminEmail = getAdminNotificationEmail();
    await deliverAndLogEmail({
      appointmentId: updated.id,
      notificationType: 'APPOINTMENT_MEET_LINK_SENT',
      to: updated.client.email,
      subject: `Google Meet Link Ready – Charles Websites (${updated.referenceNumber})`,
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
          ${renderMeetButtonHtml(newMeetLink, 'JOIN GOOGLE MEET')}
          <p style="margin:12px 0 0 0;font-size:12px;color:#686868;">Check appointment status anytime: <a href="${escapeEmailHtml(statusUrl)}" style="color:#7137D8;">${escapeEmailHtml(statusUrl)}</a></p>
        `,
      }),
    }).catch(() => {});

    await sendEmail({
      to: adminEmail,
      replyTo: updated.client.email,
      subject: `[Google Meet Created] ${updated.referenceNumber} – ${updated.client.fullName}`,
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
          ${renderMeetButtonHtml(newMeetLink, 'JOIN GOOGLE MEET')}
        `,
      }),
    }).catch(() => {});
  };

  if (existingEventId) {
    const patchRes = await updateAppointmentCalendarEvent(
      {
        googleEventId: existingEventId,
        appointmentDate: app.appointmentDate,
        startTime: app.startTime,
        endTime: app.endTime,
        serviceName,
        clientName: app.client.fullName,
        clientEmail: app.client.email,
        referenceNumber: app.referenceNumber,
        meetingType: app.meetingType,
        needsMeetLink: app.meetingType === 'online' && !existingMeetLink,
      },
      googleAccessToken
    );

    const safeNewLink = normalizeMeetingLink(patchRes.meetLink) || existingMeetLink;
    const now = new Date().toISOString();
    const updatedApp: AppointmentRecord =
      safeNewLink && safeNewLink !== existingMeetLink
        ? {
            ...app,
            meetingLink: safeNewLink,
            googleMeetLink: safeNewLink,
            googleMeetConferenceId: patchRes.conferenceId || app.googleMeetConferenceId,
            googleMeetStatus: 'generated',
            googleMeetError: undefined,
            updatedAt: now,
            appointmentUpdatedAt: now,
          }
        : app;

    if (updatedApp !== app) {
      await persistSingleAppointmentUpdate(updatedApp);
      await notifyMeetReady(updatedApp, safeNewLink);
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

  const newMeetLink = normalizeMeetingLink(calRes.meetLink) || existingMeetLink;
  const now = new Date().toISOString();
  const updated: AppointmentRecord = {
    ...app,
    googleEventId: calRes.googleEventId,
    googleCalendarEventId: calRes.googleEventId,
    googleMeetConferenceId: calRes.conferenceId || app.googleMeetConferenceId,
    meetingLink: newMeetLink,
    googleMeetLink: newMeetLink,
    googleMeetStatus: app.meetingType === 'physical' ? 'not_applicable' : newMeetLink ? 'generated' : 'failed',
    googleMeetError: newMeetLink ? undefined : calRes.error,
    updatedAt: now,
    appointmentUpdatedAt: now,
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
  googleAccessToken?: string
): Promise<AppointmentRecord> {
  const app = await getAppointmentById(id);
  if (!app) throw new Error('Appointment not found.');

  const eventId = app.googleCalendarEventId || app.googleEventId;
  if (eventId) {
    const ok = await deleteAppointmentCalendarEvent(eventId, googleAccessToken);
    if (!ok) {
      throw new Error('Could not remove the event from Google Calendar.');
    }
  }

  const now = new Date().toISOString();
  const updated: AppointmentRecord = {
    ...app,
    googleEventId: undefined,
    googleCalendarEventId: undefined,
    updatedAt: now,
    appointmentUpdatedAt: now,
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

  const eventId = app.googleCalendarEventId || app.googleEventId;
  if (eventId) {
    await deleteAppointmentCalendarEvent(eventId, googleAccessToken).catch(() => {});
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
  await deleteAllNotificationLogsForAppointment(id);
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

const MAX_REMINDER_ATTEMPTS = 5;

/**
 * Persistent, cron-safe, idempotent 24-hour reminder job (Africa/Nairobi timezone).
 * Designed to run every 5–15 minutes via Hostinger Cron Job hitting /api/cron/reminders.
 * - Never sends reminders for CANCELLED, REJECTED, or COMPLETED appointments.
 * - Never sends duplicate reminders already marked 'sent'.
 * - Never sends expired reminders after the meeting has started.
 * - Retries temporary delivery failures up to MAX_REMINDER_ATTEMPTS.
 */
const SCHEDULER_STATE_FILE = path.join(DATA_DIR, 'scheduler_state.json');

export interface ReminderRunSummary {
  checked: number;
  sentAdmin24h: number;
  sentClient24h: number;
  sent24h: number;
  sent1h: number;
  failed: number;
  skipped: number;
  errors: Array<{ appointmentId: string; referenceNumber: string; type: string; error: string }>;
}

export interface SchedulerState {
  lastRunAt: string | null;
  lastRunSource: 'cron' | 'manual' | 'diagnostics' | null;
  lastRunError: string | null;
  lastRunSummary: ReminderRunSummary | null;
}

export async function getSchedulerState(): Promise<SchedulerState> {
  const empty: SchedulerState = {
    lastRunAt: null,
    lastRunSource: null,
    lastRunError: null,
    lastRunSummary: null,
  };
  try {
    const pool = getMysqlPool();
    if (pool) {
      await ensureMysqlSchema();
      const [rows] = await pool.execute(
        'SELECT setting_value FROM appointment_settings WHERE setting_key = ? LIMIT 1',
        ['scheduler_last_run']
      );
      const row = Array.isArray(rows) ? (rows[0] as { setting_value?: string } | undefined) : undefined;
      if (!row?.setting_value) return empty;
      const parsed = JSON.parse(row.setting_value) as Partial<SchedulerState>;
      return {
        lastRunAt: parsed.lastRunAt || null,
        lastRunSource: parsed.lastRunSource || null,
        lastRunError: parsed.lastRunError || null,
        lastRunSummary: parsed.lastRunSummary || null,
      };
    }
    return await readJson<SchedulerState>(SCHEDULER_STATE_FILE, empty);
  } catch {
    return empty;
  }
}

export async function recordSchedulerRun(state: SchedulerState): Promise<void> {
  try {
    const serialized = JSON.stringify(state);
    const pool = getMysqlPool();
    if (pool) {
      await ensureMysqlSchema();
      await pool.execute(
        `INSERT INTO appointment_settings (setting_key, setting_value)
         VALUES (?, ?)
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
        ['scheduler_last_run', serialized]
      );
      return;
    }
    await writeJson(SCHEDULER_STATE_FILE, state);
  } catch (err) {
    console.error('Failed to persist scheduler run state:', err);
  }
}

async function getReminderNotificationLogs(): Promise<NotificationLogRecord[]> {
  try {
    const pool = getMysqlPool();
    if (pool) {
      await ensureMysqlSchema();
      const [rows] = await pool.execute(
        `SELECT id, appointment_id, recipient_email, notification_type, status, error_message, attempts, last_attempt_at, sent_at
         FROM appointment_notifications
         WHERE notification_type IN ('REMINDER_24H_ADMIN', 'REMINDER_24H_CLIENT', 'REMINDER_24H', 'REMINDER_1H')`
      );
      return Array.isArray(rows)
        ? rows.map((r) => {
            const row = r as Record<string, unknown>;
            return {
              id: String(row.id),
              appointmentId: String(row.appointment_id),
              recipientEmail: String(row.recipient_email),
              notificationType: String(row.notification_type),
              status: (row.status === 'failed' || row.status === 'skipped'
                ? row.status
                : 'sent') as 'sent' | 'failed' | 'skipped',
              errorMessage: row.error_message ? String(row.error_message) : undefined,
              attempts: row.attempts !== undefined ? Number(row.attempts) : 1,
              lastAttemptAt: toIsoOrNull(row.last_attempt_at) || undefined,
              sentAt: toIsoOrNull(row.sent_at) || new Date().toISOString(),
            };
          })
        : [];
    }
    const all = await readJson<NotificationLogRecord[]>(NOTIFICATIONS_FILE, []);
    const types = new Set([
      'REMINDER_24H_ADMIN',
      'REMINDER_24H_CLIENT',
      'REMINDER_24H',
      'REMINDER_1H',
    ]);
    return all.filter((n) => types.has(n.notificationType));
  } catch {
    return [];
  }
}

/**
 * Persistent, cron-safe, idempotent 24-hour reminder job (Africa/Nairobi timezone).
 * Designed to run every 5–15 minutes via Hostinger Cron Job hitting /api/cron/reminders.
 * - Never sends reminders for CANCELLED, REJECTED, or COMPLETED appointments.
 * - Never sends duplicate reminders already marked 'sent'.
 * - Never sends expired reminders after the meeting has started.
 * - Retries temporary delivery failures up to MAX_REMINDER_ATTEMPTS.
 */
export async function runReminderJob(
  source: 'cron' | 'manual' | 'diagnostics' = 'manual'
): Promise<ReminderRunSummary> {
  return withBookingLock(async () => {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const errors: ReminderRunSummary['errors'] = [];

    try {
      const [allApps, services, logs, settings] = await Promise.all([
        getAllAppointments(),
        getAllServices(true),
        getReminderNotificationLogs(),
        getAppointmentSettings(),
      ]);
      const serviceMap = new Map(services.map((s) => [s.id, s.name]));
      const logByKey = new Map<string, NotificationLogRecord>();
      for (const l of logs) {
        logByKey.set(`${l.appointmentId}:${l.notificationType}`, l);
      }

      const adminEmail = getAdminNotificationEmail();
      let sentAdmin24h = 0;
      let sentClient24h = 0;
      let sent1h = 0;
      let failed = 0;
      let skipped = 0;

      // Include PENDING, APPROVED, and RESCHEDULED since bookings receive immediate confirmation & Meet link;
      // strictly exclude CANCELLED, REJECTED, and COMPLETED.
      const active = allApps.filter(
        (a) => a.status === 'PENDING' || a.status === 'APPROVED' || a.status === 'RESCHEDULED'
      );

      for (const app of active) {
        if (!app.client?.email) continue;
        const normalizedStart = normalizeTimeHHMM(app.startTime);
        const startMs = new Date(`${app.appointmentDate}T${normalizedStart}:00+03:00`).getTime();
        if (!Number.isFinite(startMs)) continue;

        let dirty = false;

        // If appointment time already passed without reminders firing, mark pending reminders skipped
        if (startMs <= nowMs) {
          if (app.adminReminderStatus === 'scheduled' || app.adminReminderStatus === 'pending') {
            app.adminReminderStatus = 'skipped';
            dirty = true;
            skipped += 1;
          }
          if (app.clientReminderStatus === 'scheduled' || app.clientReminderStatus === 'pending') {
            app.clientReminderStatus = 'skipped';
            dirty = true;
            skipped += 1;
          }
          if (dirty) {
            app.updatedAt = nowIso;
            app.appointmentUpdatedAt = nowIso;
            await persistSingleAppointmentUpdate(app);
          }
          continue;
        }

        const reminderMs = app.reminderScheduledAt
          ? new Date(app.reminderScheduledAt).getTime()
          : startMs - 24 * 60 * 60 * 1000;

        // Only trigger 24-hour reminders when reminder_scheduled_at is reached (and not skipped/cancelled/sent)
        const isDue24h = Number.isFinite(reminderMs) && nowMs >= reminderMs;
        const serviceName = serviceMap.get(app.serviceId) || app.serviceName || app.serviceId;

        // Ensure legacy appointments with status 'pending' get an explicit EAT schedule
        if (
          !app.reminderScheduledAt &&
          (app.adminReminderStatus === 'pending' || app.clientReminderStatus === 'pending')
        ) {
          const plan = computeReminderSchedule(app.appointmentDate, normalizedStart, nowMs);
          app.reminderScheduledAt = plan.scheduledAt;
          if (app.adminReminderStatus === 'pending') app.adminReminderStatus = plan.status;
          if (app.clientReminderStatus === 'pending') app.clientReminderStatus = plan.status;
          dirty = true;
        }

        if (isDue24h && app.reminderScheduledAt) {
          // Admin 24-hour reminder
          const adminLog = logByKey.get(`${app.id}:REMINDER_24H_ADMIN`);
          const adminAttempts = adminLog?.attempts || 0;
          const canSendAdmin =
            (app.adminReminderStatus === 'scheduled' || app.adminReminderStatus === 'failed') &&
            adminLog?.status !== 'sent' &&
            adminAttempts < MAX_REMINDER_ATTEMPTS;

          if (canSendAdmin) {
            const content = renderAdminReminderEmail(app, serviceName, settings);
            const res = await deliverAndLogEmail({
              appointmentId: app.id,
              notificationType: 'REMINDER_24H_ADMIN',
              to: adminEmail,
              replyTo: app.client.email,
              subject: content.subject,
              html: content.html,
            });
            if (res.sent) {
              app.adminReminderStatus = 'sent';
              app.adminReminderSentAt = nowIso;
              app.adminReminderError = undefined;
              sentAdmin24h += 1;
            } else {
              app.adminReminderStatus = 'failed';
              app.adminReminderError = res.error;
              failed += 1;
              errors.push({
                appointmentId: app.id,
                referenceNumber: app.referenceNumber,
                type: 'REMINDER_24H_ADMIN',
                error: res.error || 'Admin 24h reminder delivery failed.',
              });
            }
            dirty = true;
          }

          // Client 24-hour reminder
          const clientLog = logByKey.get(`${app.id}:REMINDER_24H_CLIENT`);
          const clientLegacyLog = logByKey.get(`${app.id}:REMINDER_24H`);
          const clientAttempts = clientLog?.attempts || 0;
          const canSendClient =
            (app.clientReminderStatus === 'scheduled' || app.clientReminderStatus === 'failed') &&
            clientLog?.status !== 'sent' &&
            clientLegacyLog?.status !== 'sent' &&
            clientAttempts < MAX_REMINDER_ATTEMPTS;

          if (canSendClient) {
            const content = renderClientReminderEmail(app, serviceName, settings);
            const res = await deliverAndLogEmail({
              appointmentId: app.id,
              notificationType: 'REMINDER_24H_CLIENT',
              to: app.client.email,
              subject: content.subject,
              html: content.html,
            });
            if (res.sent) {
              app.clientReminderStatus = 'sent';
              app.clientReminderSentAt = nowIso;
              app.clientReminderError = undefined;
              sentClient24h += 1;
            } else {
              app.clientReminderStatus = 'failed';
              app.clientReminderError = res.error;
              failed += 1;
              errors.push({
                appointmentId: app.id,
                referenceNumber: app.referenceNumber,
                type: 'REMINDER_24H_CLIENT',
                error: res.error || 'Client 24h reminder delivery failed.',
              });
            }
            dirty = true;
          }
        }

        // Optional 1-hour client heads-up reminder
        const hoursUntil = (startMs - nowMs) / (1000 * 60 * 60);
        const log1h = logByKey.get(`${app.id}:REMINDER_1H`);
        if (
          hoursUntil <= 1.25 &&
          hoursUntil > 0 &&
          log1h?.status !== 'sent' &&
          (log1h?.attempts || 0) < MAX_REMINDER_ATTEMPTS
        ) {
          const realMeetLink = normalizeMeetingLink(app.googleMeetLink || app.meetingLink);
          const res = await deliverAndLogEmail({
            appointmentId: app.id,
            notificationType: 'REMINDER_1H',
            to: app.client.email,
            subject: `Starting Soon (1 Hour): Consultation ${app.referenceNumber} – Charles Websites`,
            html: renderEmailLayout({
              title: 'Your Consultation Starts in ~1 Hour',
              preheader: `Starting at ${normalizedStart} EAT`,
              badge: 'STARTING SOON',
              badgeColor: '#059669',
              bodyHtml: `
                <p style="margin:0 0 12px 0;font-size:14px;">Dear <strong>${escapeEmailHtml(app.client.fullName)}</strong>,</p>
                <p style="margin:0 0 14px 0;font-size:14px;">Your consultation with Charles Websites begins at <strong>${normalizedStart} EAT</strong> today.</p>
                ${renderDetailsTable([
                  ['Reference Number', app.referenceNumber],
                  ['Service', serviceName],
                  [
                    app.meetingType === 'online' ? 'Google Meet Link' : 'Location',
                    app.meetingType === 'online'
                      ? realMeetLink || 'Pending Meet Link'
                      : app.meetingLocation || settings.physicalLocation,
                  ],
                ])}
                ${app.meetingType === 'online' ? renderMeetButtonHtml(realMeetLink, 'JOIN GOOGLE MEET') : ''}
              `,
            }),
          });
          if (res.sent) sent1h += 1;
        }

        if (dirty) {
          app.updatedAt = nowIso;
          app.appointmentUpdatedAt = nowIso;
          await persistSingleAppointmentUpdate(app);
        }
      }

      const summary: ReminderRunSummary = {
        checked: active.length,
        sentAdmin24h,
        sentClient24h,
        sent24h: sentAdmin24h + sentClient24h,
        sent1h,
        failed,
        skipped,
        errors: errors.slice(0, 20),
      };

      await recordSchedulerRun({
        lastRunAt: nowIso,
        lastRunSource: source,
        lastRunError: errors.length > 0 ? `${errors.length} reminder delivery failure(s).` : null,
        lastRunSummary: summary,
      });

      return summary;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected reminder job error.';
      await recordSchedulerRun({
        lastRunAt: nowIso,
        lastRunSource: source,
        lastRunError: msg,
        lastRunSummary: null,
      });
      throw err;
    }
  });
}

export async function getReminderDiagnosticsSummary(): Promise<{
  cronSecretConfigured: boolean;
  cronEndpoint: string;
  timezone: string;
  lastRunAt: string | null;
  lastRunSource: 'cron' | 'manual' | 'diagnostics' | null;
  lastRunError: string | null;
  lastRunSummary: ReminderRunSummary | null;
  nextScheduledReminderAt: string | null;
  nextScheduledReference: string | null;
  pendingCount: number;
  scheduledCount: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
  cancelledCount: number;
  lastEmailSentAt: string | null;
  lastEmailError: { appointmentId: string; type: string; error: string; at: string } | null;
}> {
  const [appointments, notifications, scheduler] = await Promise.all([
    getAllAppointments(),
    getNotificationLogs(200),
    getSchedulerState(),
  ]);

  let pendingCount = 0;
  let scheduledCount = 0;
  let sentCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  let cancelledCount = 0;
  let nextScheduledMs = Infinity;
  let nextScheduledReminderAt: string | null = null;
  let nextScheduledReference: string | null = null;

  for (const app of appointments) {
    for (const status of [app.adminReminderStatus, app.clientReminderStatus]) {
      if (status === 'pending') pendingCount += 1;
      else if (status === 'scheduled') scheduledCount += 1;
      else if (status === 'sent') sentCount += 1;
      else if (status === 'failed') failedCount += 1;
      else if (status === 'skipped') skippedCount += 1;
      else if (status === 'cancelled') cancelledCount += 1;
    }

    if (
      (app.status === 'PENDING' || app.status === 'APPROVED' || app.status === 'RESCHEDULED') &&
      app.reminderScheduledAt &&
      (app.adminReminderStatus === 'scheduled' || app.clientReminderStatus === 'scheduled')
    ) {
      const ms = new Date(app.reminderScheduledAt).getTime();
      if (Number.isFinite(ms) && ms < nextScheduledMs) {
        nextScheduledMs = ms;
        nextScheduledReminderAt = app.reminderScheduledAt;
        nextScheduledReference = app.referenceNumber;
      }
    }
  }

  const lastSent = notifications.find((n) => n.status === 'sent');
  const lastFail = notifications.find((n) => n.status === 'failed');

  return {
    cronSecretConfigured: Boolean(process.env.CRON_SECRET?.trim()),
    cronEndpoint: `${getSiteUrl()}/api/cron/reminders`,
    timezone: getConfiguredTimezone(),
    lastRunAt: scheduler.lastRunAt,
    lastRunSource: scheduler.lastRunSource,
    lastRunError: scheduler.lastRunError,
    lastRunSummary: scheduler.lastRunSummary,
    nextScheduledReminderAt,
    nextScheduledReference,
    pendingCount,
    scheduledCount,
    sentCount,
    failedCount,
    skippedCount,
    cancelledCount,
    lastEmailSentAt: lastSent?.sentAt || null,
    lastEmailError: lastFail
      ? {
          appointmentId: lastFail.appointmentId,
          type: lastFail.notificationType,
          error: lastFail.errorMessage || 'Email delivery failed.',
          at: lastFail.lastAttemptAt || lastFail.sentAt,
        }
      : null,
  };
}
