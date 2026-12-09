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

export interface DashboardAppointment {
  id: string;
  referenceNumber: string;
  clientId: string;
  client?: DashboardClient;
  serviceId: string;
  serviceName?: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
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

export interface DashboardSettings {
  workingDays: number[];
  startHour: string;
  endHour: string;
  slotDuration: number;
  bufferMinutes: number;
  minAdvanceHours: number;
  maxBookingDays: number;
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
  connected: boolean;
  calendarEmail?: string;
  updatedAt?: string;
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
