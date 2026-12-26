import { redirect } from 'next/navigation';
import {
  getAdminActivityLogs,
  getAdminSessionFromRequest,
  listAdmins,
  listAdminSessions,
} from '@/lib/server/adminAuth';
import {
  getAllAppointments,
  getAllClients,
  getAllServices,
  getAppointmentSettings,
  getBlockedDateRecords,
  getBlockedTimeSlots,
  getDashboardAnalytics,
  getNairobiDateTimeParts,
  getNotificationLogs,
} from '@/lib/server/appointmentStore';
import { getEmailTransportStatus } from '@/lib/server/emailService';
import { getGoogleCalendarStatus } from '@/lib/server/googleCalendar';
import { listChatLeads } from '@/lib/server/chatLeadsStore';
import { getSmsGatewayStatus } from '@/lib/server/smsService';
import AdminDashboardClient from './AdminDashboardClient';
import type { DashboardTab } from './types';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Admin Dashboard',
  description: 'Private administrator portal for Charles Websites appointment and schedule management.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

const VALID_TABS: DashboardTab[] = [
  'overview',
  'all',
  'pending',
  'approved',
  'rejected',
  'completed',
  'calendar',
  'chatbot-leads',
  'client-portal',
  'clients',
  'services',
  'availability',
  'diagnostics',
  'profile',
  'security',
];

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; appointment?: string }>;
}) {
  const auth = await getAdminSessionFromRequest();
  if (!auth) {
    redirect('/admin/login');
  }

  const sp = await searchParams;
  const initialTab: DashboardTab =
    sp.tab && VALID_TABS.includes(sp.tab as DashboardTab)
      ? (sp.tab as DashboardTab)
      : 'overview';
  const initialAppointmentId =
    typeof sp.appointment === 'string' && sp.appointment.trim()
      ? sp.appointment.trim()
      : undefined;

  const [
    admins,
    appointments,
    analytics,
    clients,
    services,
    settings,
    blockedDates,
    blockedSlots,
    notifications,
    sessions,
    activityLogs,
    calendarStatus,
    chatLeads,
  ] = await Promise.all([
    listAdmins(),
    getAllAppointments(),
    getDashboardAnalytics(),
    getAllClients(),
    getAllServices(true),
    getAppointmentSettings(),
    getBlockedDateRecords(),
    getBlockedTimeSlots(),
    getNotificationLogs(120),
    listAdminSessions(auth.admin.id),
    getAdminActivityLogs(60),
    getGoogleCalendarStatus(),
    listChatLeads(250),
  ]);

  const todayNairobi = getNairobiDateTimeParts().dateStr;
  const emailStatus = getEmailTransportStatus();
  const smsStatus = getSmsGatewayStatus();

  return (
    <AdminDashboardClient
      initialTab={initialTab}
      initialAppointmentId={initialAppointmentId}
      initialAdmin={auth.admin}
      initialAdmins={admins}
      initialAppointments={appointments}
      initialAnalytics={analytics}
      initialClients={clients}
      initialServices={services}
      initialSettings={settings}
      initialBlockedDates={blockedDates}
      initialBlockedSlots={blockedSlots}
      initialNotifications={notifications}
      initialSessions={sessions}
      currentSessionId={auth.session.id}
      initialActivityLogs={activityLogs}
      initialCalendarStatus={calendarStatus}
      initialEmailStatus={emailStatus}
      initialSmsStatus={smsStatus}
      initialChatLeads={chatLeads}
      todayNairobi={todayNairobi}
    />
  );
}
