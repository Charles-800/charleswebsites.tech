export type AppointmentStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'RESCHEDULED'
  | 'COMPLETED'
  | 'CANCELLED';

export type DashboardTab =
  | 'overview'
  | 'all'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'completed'
  | 'calendar'
  | 'chatbot-leads'
  | 'client-portal'
  | 'clients'
  | 'services'
  | 'availability'
  | 'diagnostics'
  | 'profile'
  | 'security';

export interface DashboardAdmin {
  id: string;
  fullName: string;
  username: string;
  email: string;
  role: 'super_admin' | 'admin';
  isActive: boolean;
  lastLogin: string | null;
  createdAt: string;
}

export interface DashboardClient {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  company?: string;
  notes?: string;
  createdAt: string;
  totalAppointments?: number;
  lastAppointmentDate?: string | null;
}

export interface DashboardService {
  id: string;
  name: string;
  nameSw: string;
  description: string;
  descriptionSw: string;
  durationMinutes: number;
  defaultMeetingType: 'online' | 'physical' | 'both';
  isActive: boolean;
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

export interface SmsStatusInfo {
  configured: boolean;
  provider: 'africastalking' | 'twilio' | 'none';
  senderId?: string;
  missingEnvVars: string[];
}

export interface DashboardAppointment {
  id: string;
  referenceNumber: string;
  clientId: string;
  client?: DashboardClient;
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
  appointmentDate: string;
  startTime: string;
  endTime: string;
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
  start: string;
  end: string;
}

export interface BreakRange extends TimeRange {
  label?: string;
}

export interface DaySchedule {
  enabled: boolean;
  sessions: TimeRange[];
  breaks: BreakRange[];
}

export type WeeklySchedule = Record<string, DaySchedule>;

export interface SpecialDateOverrideItem {
  id: string;
  overrideDate: string;
  mode: 'blocked' | 'custom_hours';
  category: 'blocked' | 'holiday' | 'vacation' | 'custom';
  label: string;
  sessions: TimeRange[];
  breaks: BreakRange[];
  reason?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AnnualHolidayItem {
  id: string;
  month: number;
  day: number;
  name: string;
  reason?: string;
  isActive: boolean;
  createdAt: string;
}

export interface VacationPeriodItem {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  reason?: string;
  isActive: boolean;
  createdAt: string;
}

export interface AvailabilityConflictItem {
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
  category:
    | 'non_working_day'
    | 'outside_hours'
    | 'during_break'
    | 'blocked_date'
    | 'holiday'
    | 'vacation'
    | 'blocked_slot';
  reason: string;
}

export interface DashboardSettings {
  workingDays: number[];
  startHour: string;
  endHour: string;
  slotDuration: number;
  bookingIntervalMinutes?: number;
  bufferMinutes: number;
  minAdvanceHours: number;
  maxBookingDays: number;
  onlineBookingEnabled?: boolean;
  onlineBookingDisabledMessage?: string;
  weeklySchedule?: WeeklySchedule;
  hasPreviousSnapshot?: boolean;
  previousSnapshotSavedAt?: string | null;
  physicalLocation: string;
  whatsappNumber: string;
  adminNotificationEmail: string;
  businessEmail: string;
}

export interface BlockedDateItem {
  id: string;
  blockedDate: string;
  reason?: string;
  createdAt: string;
}

export interface BlockedSlotItem {
  id: string;
  slotDate: string;
  startTime: string;
  endTime: string;
  reason?: string;
  createdAt: string;
}

export interface NotificationLogItem {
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

export interface AdminSessionItem {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  rememberMe: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface ActivityLogItem {
  id: string;
  adminId: string;
  adminName?: string;
  action: string;
  description: string;
  ipAddress: string | null;
  createdAt: string;
}

export interface CalendarStatusInfo {
  oauthConfigured: boolean;
  serverConfigured?: boolean;
  connected: boolean;
  calendarId?: string;
  calendarEmail?: string;
  redirectUri?: string;
  error?: string;
  missingEnvVars?: string[];
  updatedAt?: string;
}

export interface EmailStatusInfo {
  configured: boolean;
  provider: 'resend' | 'smtp' | 'none';
  adminEmail: string;
  host?: string;
  port?: number;
  secure?: boolean;
  userConfigured?: boolean;
  passwordConfigured?: boolean;
  smtpUser?: string;
  resendIgnored?: boolean;
  timezone: string;
  missingEnvVars?: string[];
}

export interface GoogleCalendarEventItem {
  id: string;
  summary: string;
  start: string;
  end: string;
  htmlLink?: string;
  hangoutLink?: string;
  location?: string;
  status?: string;
}

export interface AnalyticsData {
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
}

export interface DashboardChatLead {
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
  status: 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'CONVERTED' | 'ARCHIVED';
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
}
