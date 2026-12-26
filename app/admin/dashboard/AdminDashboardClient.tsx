'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  CalendarDays,
  Clock,
  CheckCircle2,
  XCircle,
  CheckCheck,
  Calendar,
  Users,
  Briefcase,
  Sliders,
  UserCog,
  ShieldCheck,
  LogOut,
  Search,
  Download,
  Plus,
  Check,
  X,
  Eye,
  Menu,
  AlertCircle,
  RefreshCw,
  FolderKanban,
  Bot,
  Video,
  Copy,
  ExternalLink,
  Mail,
  Bell,
  Activity,
} from 'lucide-react';
import {
  clearGoogleCalendarToken,
  googleCalendarSignIn,
  googleCalendarSignOut,
  initGoogleCalendarAuth,
  normalizeGoogleAuthError,
} from '@/lib/client/googleWorkspaceAuth';
import type {
  ActivityLogItem,
  AdminSessionItem,
  AnalyticsData,
  AppointmentStatus,
  BlockedDateItem,
  BlockedSlotItem,
  CalendarStatusInfo,
  DashboardAdmin,
  DashboardAppointment,
  DashboardChatLead,
  DashboardClient,
  DashboardService,
  DashboardSettings,
  DashboardTab,
  EmailStatusInfo,
  GoogleCalendarEventItem,
  NotificationLogItem,
  SmsStatusInfo,
} from './types';
import CalendarSchedulePanel from './components/CalendarSchedulePanel';
import {
  ClientsDirectoryPanel,
  ServicesManagerPanel,
} from './components/ClientsAndServicesPanel';
import {
  AdminProfilePanel,
  SecuritySettingsPanel,
} from './components/SettingsAndSecurityPanel';
import { AvailabilitySettingsPanel } from './components/AvailabilitySettingsPanel';
import {
  AppointmentDetailModal,
  ManualAddAppointmentModal,
  RejectAppointmentDialog,
  RescheduleDialog,
} from './components/AppointmentModals';
import ClientPortalManagerPanel from './components/ClientPortalManagerPanel';
import ChatbotLeadsPanel from './components/ChatbotLeadsPanel';
import DiagnosticsPanel from './components/DiagnosticsPanel';

interface AdminDashboardClientProps {
  initialTab?: DashboardTab;
  initialAppointmentId?: string;
  initialAdmin: DashboardAdmin;
  initialAdmins: DashboardAdmin[];
  initialAppointments: DashboardAppointment[];
  initialAnalytics: AnalyticsData;
  initialClients: DashboardClient[];
  initialServices: DashboardService[];
  initialSettings: DashboardSettings;
  initialBlockedDates: BlockedDateItem[];
  initialBlockedSlots: BlockedSlotItem[];
  initialNotifications: NotificationLogItem[];
  initialSessions: AdminSessionItem[];
  currentSessionId: string;
  initialActivityLogs: ActivityLogItem[];
  initialCalendarStatus: CalendarStatusInfo;
  initialEmailStatus: EmailStatusInfo;
  initialSmsStatus?: SmsStatusInfo;
  initialChatLeads: DashboardChatLead[];
  todayNairobi: string;
}

const STATUS_BADGE: Record<AppointmentStatus, string> = {
  PENDING: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  APPROVED: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  REJECTED: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  RESCHEDULED: 'bg-violet-500/20 text-violet-300 border-violet-500/40',
  COMPLETED: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  CANCELLED: 'bg-zinc-500/20 text-zinc-400 border-zinc-500/40',
};

function isRealMeetUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower === 'https://meet.google.com' ||
    lower === 'https://meet.google.com/' ||
    lower === 'https://meet.google.com/new' ||
    lower.startsWith('https://meet.google.com/new?') ||
    lower.includes('placeholder') ||
    lower.includes('example.com')
  ) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.hostname.toLowerCase() === 'meet.google.com') {
      return /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}(\/)?$/i.test(parsed.pathname);
    }
    return true;
  } catch {
    return false;
  }
}

function getMeetStatusLabel(app: DashboardAppointment): { text: string; tone: string } {
  if (app.meetingType === 'physical') {
    return { text: 'Physical Meeting', tone: 'text-zinc-400 border-zinc-600/40 bg-zinc-500/10' };
  }
  const url = app.googleMeetLink || app.meetingLink;
  if (isRealMeetUrl(url)) {
    return {
      text: 'Successfully generated',
      tone: 'text-emerald-300 border-emerald-500/35 bg-emerald-500/15',
    };
  }
  if (app.googleMeetStatus === 'failed') {
    return {
      text: 'Failed – Retry available',
      tone: 'text-rose-300 border-rose-500/35 bg-rose-500/15',
    };
  }
  return { text: 'Pending generation', tone: 'text-amber-300 border-amber-500/35 bg-amber-500/15' };
}

function getShortDeliveryBadge(status?: string): { label: string; cls: string } {
  switch (status) {
    case 'sent':
      return { label: 'Sent', cls: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10' };
    case 'scheduled':
      return { label: 'Scheduled', cls: 'text-[#C4A5FF] border-[#7137D8]/40 bg-[#7137D8]/15' };
    case 'failed':
      return { label: 'Failed', cls: 'text-rose-300 border-rose-500/30 bg-rose-500/10' };
    case 'cancelled':
      return { label: 'Cancelled', cls: 'text-zinc-400 border-zinc-600/40 bg-zinc-500/10' };
    case 'skipped':
      return { label: 'Skipped', cls: 'text-zinc-400 border-zinc-600/40 bg-zinc-500/10' };
    default:
      return { label: 'Pending', cls: 'text-amber-300 border-amber-500/30 bg-amber-500/10' };
  }
}

export default function AdminDashboardClient({
  initialTab = 'overview',
  initialAppointmentId,
  initialAdmin,
  initialAdmins,
  initialAppointments,
  initialAnalytics,
  initialClients,
  initialServices,
  initialSettings,
  initialBlockedDates,
  initialBlockedSlots,
  initialNotifications,
  initialSessions,
  currentSessionId,
  initialActivityLogs,
  initialCalendarStatus,
  initialEmailStatus,
  initialSmsStatus,
  initialChatLeads,
  todayNairobi,
}: AdminDashboardClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<DashboardTab>(initialTab);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [admin, setAdmin] = useState<DashboardAdmin>(initialAdmin);
  const [admins, setAdmins] = useState<DashboardAdmin[]>(initialAdmins);
  const [appointments, setAppointments] =
    useState<DashboardAppointment[]>(initialAppointments);
  const [analytics, setAnalytics] = useState<AnalyticsData>(initialAnalytics);
  const [clients, setClients] = useState<DashboardClient[]>(initialClients);
  const [services, setServices] = useState<DashboardService[]>(initialServices);
  const [settings, setSettings] = useState<DashboardSettings>(initialSettings);
  const [blockedDates, setBlockedDates] = useState<BlockedDateItem[]>(initialBlockedDates);
  const [blockedSlots, setBlockedSlots] = useState<BlockedSlotItem[]>(initialBlockedSlots);
  const [notifications, setNotifications] =
    useState<NotificationLogItem[]>(initialNotifications);
  const [sessions, setSessions] = useState<AdminSessionItem[]>(initialSessions);
  const [activityLogs, setActivityLogs] = useState<ActivityLogItem[]>(initialActivityLogs);
  const [calendarStatus, setCalendarStatus] =
    useState<CalendarStatusInfo>(initialCalendarStatus);
  const [emailStatus, setEmailStatus] = useState<EmailStatusInfo>(initialEmailStatus);
  const [chatLeads, setChatLeads] = useState<DashboardChatLead[]>(initialChatLeads);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [runningReminders, setRunningReminders] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const [detailApp, setDetailApp] = useState<DashboardAppointment | null>(() =>
    initialAppointmentId
      ? initialAppointments.find((a) => a.id === initialAppointmentId) || null
      : null
  );
  const [rejectTarget, setRejectTarget] = useState<DashboardAppointment | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<DashboardAppointment | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  // Google Calendar in-memory OAuth state (never persisted in localStorage/sessionStorage)
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(null);
  const [googleEmail, setGoogleEmail] = useState<string | null>(null);
  const [googleEvents, setGoogleEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [googleAuthBusy, setGoogleAuthBusy] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState<{
    message: string;
    canTryRedirect: boolean;
  } | null>(null);
  const [approveSyncPrompt, setApproveSyncPrompt] = useState<{
    appointment: DashboardAppointment;
    payload: Record<string, unknown>;
  } | null>(null);

  const showToast = (type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
  };

  const handleCopyMeetLink = async (appId: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(appId);
      showToast('success', 'Google Meet link copied to clipboard.');
      setTimeout(() => setCopiedId((prev) => (prev === appId ? null : prev)), 2000);
    } catch {
      showToast('error', 'Could not copy meeting link. Please copy it from Meeting Details.');
    }
  };

  const handleRunReminderCheck = async () => {
    setRunningReminders(true);
    try {
      const res = await fetch('/api/admin/notifications', { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast('error', data.error || 'Reminder check failed.');
        return;
      }
      if (data.notifications) setNotifications(data.notifications);
      if (data.emailStatus) setEmailStatus(data.emailStatus);
      if (data.calendarStatus) setCalendarStatus(data.calendarStatus);
      const s = data.summary || {};
      showToast(
        'success',
        `Reminder check complete: ${s.checked ?? 0} checked, ${s.sentAdmin24h ?? 0} admin sent, ${s.sentClient24h ?? 0} client sent, ${s.failed ?? 0} failed.`
      );
      await refreshAllData();
    } catch {
      showToast('error', 'Failed to trigger reminder check.');
    } finally {
      setRunningReminders(false);
    }
  };

  const fetchGoogleEventsWithToken = useCallback(
    async (token?: string | null) => {
      setGoogleAuthBusy(true);
      try {
        const headers: Record<string, string> = {};
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch('/api/admin/calendar', { headers });
        const data = await res.json();
        if (res.status === 401 || data.needsGoogleAuth) {
          clearGoogleCalendarToken();
          setGoogleAccessToken(null);
          setGoogleEvents([]);
          setCalendarStatus((prev) => ({
            ...prev,
            connected: false,
            serverConfigured: Boolean(data.serverConfigured),
            oauthConfigured: Boolean(data.oauthConfigured ?? prev.oauthConfigured),
            calendarId: data.calendarId ?? prev.calendarId,
            redirectUri: data.redirectUri ?? prev.redirectUri,
            missingEnvVars: data.missingEnvVars ?? prev.missingEnvVars,
            error: data.error || undefined,
          }));
          if (data.error) {
            setGoogleAuthError({ message: data.error, canTryRedirect: false });
          }
          return;
        }
        if (res.ok && data.ok) {
          setGoogleEvents(data.events || []);
          setGoogleAuthError(null);
          if (data.calendarEmail) {
            setGoogleEmail(data.calendarEmail);
          }
          setCalendarStatus({
            oauthConfigured: Boolean(data.oauthConfigured),
            serverConfigured: Boolean(data.serverConfigured),
            connected: Boolean(data.connected),
            calendarId: data.calendarId,
            calendarEmail: data.calendarEmail || undefined,
            redirectUri: data.redirectUri,
            missingEnvVars: data.missingEnvVars,
            error: data.error || undefined,
            updatedAt: data.updatedAt,
          });
        } else if (data.error) {
          setGoogleAuthError({ message: data.error, canTryRedirect: false });
          setCalendarStatus((prev) => ({ ...prev, error: data.error }));
        }
      } catch {
        // Non-fatal UI sync failure
      } finally {
        setGoogleAuthBusy(false);
      }
    },
    []
  );

  useEffect(() => {
    const unsubscribe = initGoogleCalendarAuth();
    let cancelled = false;
    if (calendarStatus.serverConfigured) {
      fetch('/api/admin/calendar')
        .then((res) => res.json().then((data) => ({ ok: res.ok, status: res.status, data })))
        .then(({ ok, status, data }) => {
          if (cancelled) return;
          if (status === 401 || data?.needsGoogleAuth) {
            setGoogleEvents([]);
            setCalendarStatus((prev) => ({
              ...prev,
              connected: false,
              error: data?.error || undefined,
            }));
            if (data?.error) {
              setGoogleAuthError({ message: data.error, canTryRedirect: false });
            }
            return;
          }
          if (ok && data?.ok) {
            setGoogleEvents(data.events || []);
            setGoogleAuthError(null);
            if (data.calendarEmail) setGoogleEmail(data.calendarEmail);
            setCalendarStatus({
              oauthConfigured: Boolean(data.oauthConfigured),
              serverConfigured: Boolean(data.serverConfigured),
              connected: Boolean(data.connected),
              calendarId: data.calendarId,
              calendarEmail: data.calendarEmail || undefined,
              redirectUri: data.redirectUri,
              missingEnvVars: data.missingEnvVars,
              error: data.error || undefined,
              updatedAt: data.updatedAt,
            });
          } else if (data?.error) {
            setGoogleAuthError({ message: data.error, canTryRedirect: false });
            setCalendarStatus((prev) => ({ ...prev, error: data.error }));
          }
        })
        .catch(() => {
          // Non-fatal UI sync failure on initial load
        });
    }
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [calendarStatus.serverConfigured]);

  const handleGoogleSignIn = async () => {
    setGoogleAuthBusy(true);
    setGoogleAuthError(null);
    try {
      await googleCalendarSignIn();
      // Browser redirects to Google OAuth consent screen via server-side flow.
    } catch (err) {
      const normalized = normalizeGoogleAuthError(err);
      setGoogleAuthError({
        message: normalized.message,
        canTryRedirect: false,
      });
      showToast('error', normalized.message);
      setGoogleAuthBusy(false);
    }
  };

  const handleGoogleRedirectSignIn = async () => {
    await handleGoogleSignIn();
  };

  const handleGoogleSignOut = async () => {
    setGoogleAuthBusy(true);
    try {
      const result = await googleCalendarSignOut();
      if (!result.ok) {
        showToast('error', result.error || 'Failed to disconnect Google Calendar.');
        return;
      }
      setGoogleAccessToken(null);
      setGoogleEmail(null);
      setGoogleEvents([]);
      setGoogleAuthError(null);
      await fetchGoogleEventsWithToken(null);
      showToast('success', result.message || 'Disconnected Google Calendar.');
    } finally {
      setGoogleAuthBusy(false);
    }
  };

  const refreshAllData = async () => {
    setRefreshing(true);
    try {
      const calendarHeaders: Record<string, string> = {};
      if (googleAccessToken) {
        calendarHeaders.Authorization = `Bearer ${googleAccessToken}`;
      }
      const [appRes, srvRes, availRes, blkRes, cliRes, ntfRes, profRes, calRes, leadsRes] =
        await Promise.all([
          fetch('/api/admin/appointments'),
          fetch('/api/admin/services'),
          fetch('/api/admin/availability'),
          fetch('/api/admin/blocked-dates'),
          fetch('/api/admin/clients'),
          fetch('/api/admin/notifications'),
          fetch('/api/admin/profile'),
          fetch('/api/admin/calendar', { headers: calendarHeaders }),
          fetch('/api/chat/leads'),
        ]);

      if (appRes.status === 401) {
        router.push('/admin/login');
        return;
      }

      const [appData, srvData, availData, blkData, cliData, ntfData, profData, calData, leadsData] =
        await Promise.all([
          appRes.json(),
          srvRes.json(),
          availRes.json(),
          blkRes.json(),
          cliRes.json(),
          ntfRes.json(),
          profRes.json(),
          calRes.json(),
          leadsRes.json(),
        ]);

      if (appData.ok) {
        setAppointments(appData.appointments || []);
        if (appData.analytics) setAnalytics(appData.analytics);
      }
      if (srvData.ok) setServices(srvData.services || []);
      if (availData.ok && availData.settings) setSettings(availData.settings);
      if (blkData.ok) {
        setBlockedDates(blkData.blockedDates || []);
        setBlockedSlots(blkData.blockedSlots || []);
      }
      if (cliData.ok) setClients(cliData.clients || []);
      if (ntfData.ok) {
        setNotifications(ntfData.notifications || []);
        if (ntfData.emailStatus) setEmailStatus(ntfData.emailStatus);
        if (ntfData.calendarStatus && !googleAccessToken) {
          setCalendarStatus(ntfData.calendarStatus);
        }
      }
      if (profData.ok) {
        setAdmin(profData.admin);
        setAdmins(profData.admins || []);
        setSessions(profData.sessions || []);
        setActivityLogs(profData.activityLogs || []);
      }
      if (calData.ok) {
        setCalendarStatus((prev) => ({ ...prev, ...calData }));
        if (Array.isArray(calData.events)) {
          setGoogleEvents(calData.events);
        }
      }
      if (leadsData.ok && Array.isArray(leadsData.leads)) {
        setChatLeads(leadsData.leads);
      }
    } catch {
      showToast('error', 'Failed to refresh dashboard data.');
    } finally {
      setRefreshing(false);
    }
  };

  const executeAppointmentAction = async (
    id: string,
    payload: Record<string, unknown>,
    successMsg: string,
    includeGoogleBearer = true
  ) => {
    if (payload._refreshOnly) {
      if (successMsg) showToast('success', successMsg);
      await refreshAllData();
      return;
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (includeGoogleBearer && googleAccessToken) {
      headers.Authorization = `Bearer ${googleAccessToken}`;
    }

    const res = await fetch(`/api/admin/appointments/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      showToast('error', data.error || 'Could not update appointment.');
      return;
    }
    showToast('success', successMsg);
    if (detailApp && detailApp.id === id) {
      setDetailApp(data.appointment);
    }
    await refreshAllData();
    return data.appointment as DashboardAppointment;
  };

  const handleAppointmentAction = async (
    id: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    if (payload.action === 'approve' && googleAccessToken) {
      const target = appointments.find((a) => a.id === id);
      if (target && !target.googleEventId) {
        setApproveSyncPrompt({ appointment: target, payload });
        return;
      }
    }
    await executeAppointmentAction(id, payload, successMsg, true);
  };

  const handleConfirmReject = async (id: string, reason: string) => {
    await executeAppointmentAction(
      id,
      { action: 'reject', rejectionReason: reason },
      'Appointment rejected directly from dashboard.',
      true
    );
  };

  const handleConfirmReschedule = async (id: string, date: string, startTime: string) => {
    await executeAppointmentAction(
      id,
      { action: 'reschedule', appointmentDate: date, startTime },
      `Appointment rescheduled to ${date} ${startTime} EAT.`,
      true
    );
  };

  const handleLogout = async () => {
    await fetch('/api/admin/auth/logout', { method: 'POST' });
    router.push('/admin/login');
    router.refresh();
  };

  const filteredAppointments = useMemo(() => {
    let list = appointments;
    if (activeTab === 'pending') list = list.filter((a) => a.status === 'PENDING');
    else if (activeTab === 'approved') list = list.filter((a) => a.status === 'APPROVED');
    else if (activeTab === 'rejected') list = list.filter((a) => a.status === 'REJECTED');
    else if (activeTab === 'completed') list = list.filter((a) => a.status === 'COMPLETED');
    else if (activeTab === 'all' && statusFilter !== 'ALL') {
      list = list.filter((a) => a.status === statusFilter);
    }

    if (sourceFilter !== 'ALL') {
      list = list.filter((a) => (a.appointmentSource || 'client_online') === sourceFilter);
    }
    if (dateFrom) list = list.filter((a) => a.appointmentDate >= dateFrom);
    if (dateTo) list = list.filter((a) => a.appointmentDate <= dateTo);

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (a) =>
          a.referenceNumber.toLowerCase().includes(q) ||
          (a.appointmentTitle || '').toLowerCase().includes(q) ||
          (a.client?.fullName || '').toLowerCase().includes(q) ||
          (a.client?.email || '').toLowerCase().includes(q) ||
          (a.client?.phone || '').toLowerCase().includes(q) ||
          (a.serviceName || a.serviceId).toLowerCase().includes(q)
      );
    }
    return list;
  }, [appointments, activeTab, statusFilter, sourceFilter, dateFrom, dateTo, searchQuery]);

  const exportCsv = () => {
    const headers = [
      'Reference',
      'Source',
      'Title',
      'Status',
      'Client Name',
      'Email',
      'Phone',
      'Company',
      'Service',
      'Date',
      'Start Time',
      'End Time',
      'Meeting Method',
      'Created By Admin ID',
      'Budget',
    ];
    const rows = filteredAppointments.map((a) => [
      a.referenceNumber,
      a.appointmentSource === 'admin_manual' ? 'Admin Manual Booking' : 'Client Online Booking',
      a.appointmentTitle || a.serviceName || a.serviceId,
      a.status,
      a.client?.fullName || '',
      a.client?.email && !a.client.email.endsWith('.invalid') ? a.client.email : '',
      a.client?.phone || '',
      a.client?.company || '',
      a.serviceName || a.serviceId,
      a.appointmentDate,
      a.startTime,
      a.endTime,
      (a.meetingMethod || a.meetingType).replace('_', ' '),
      a.createdByAdminId || '',
      a.budgetRange || '',
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `charles-websites-appointments-${todayNairobi}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const navItems: Array<{
    id: DashboardTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
    {
      id: 'all',
      label: 'All Appointments',
      icon: <CalendarDays className="h-4 w-4" />,
      badge: analytics.stats.total,
    },
    {
      id: 'pending',
      label: 'Pending Appointments',
      icon: <Clock className="h-4 w-4 text-amber-400" />,
      badge: analytics.stats.pending,
    },
    {
      id: 'approved',
      label: 'Approved Appointments',
      icon: <CheckCircle2 className="h-4 w-4 text-emerald-400" />,
      badge: analytics.stats.approved,
    },
    {
      id: 'rejected',
      label: 'Rejected Appointments',
      icon: <XCircle className="h-4 w-4 text-rose-400" />,
      badge: analytics.stats.rejected,
    },
    {
      id: 'completed',
      label: 'Completed Appointments',
      icon: <CheckCheck className="h-4 w-4 text-sky-400" />,
      badge: analytics.stats.completed,
    },
    { id: 'calendar', label: 'Calendar', icon: <Calendar className="h-4 w-4" /> },
    {
      id: 'chatbot-leads',
      label: 'Chatbot Leads',
      icon: <Bot className="h-4 w-4 text-[#FF7A91]" />,
      badge: chatLeads.filter((l) => l.status === 'NEW').length,
    },
    { id: 'client-portal', label: 'Client Portal', icon: <FolderKanban className="h-4 w-4 text-[#C4A5FF]" /> },
    { id: 'clients', label: 'Clients', icon: <Users className="h-4 w-4" /> },
    { id: 'services', label: 'Services', icon: <Briefcase className="h-4 w-4" /> },
    { id: 'availability', label: 'Availability Settings', icon: <Sliders className="h-4 w-4" /> },
    { id: 'diagnostics', label: 'System Diagnostics', icon: <Activity className="h-4 w-4 text-[#C4A5FF]" /> },
    { id: 'profile', label: 'Administrator Profile', icon: <UserCog className="h-4 w-4" /> },
    { id: 'security', label: 'Security Settings', icon: <ShieldCheck className="h-4 w-4" /> },
  ];

  const isAppointmentListTab =
    activeTab === 'all' ||
    activeTab === 'pending' ||
    activeTab === 'approved' ||
    activeTab === 'rejected' ||
    activeTab === 'completed';

  const monitoringSummary = useMemo(() => {
    const online = appointments.filter((a) => a.meetingType === 'online');
    const meetGenerated = online.filter((a) =>
      isRealMeetUrl(a.googleMeetLink || a.meetingLink)
    ).length;
    const meetFailed = online.filter(
      (a) => !isRealMeetUrl(a.googleMeetLink || a.meetingLink) && a.googleMeetStatus === 'failed'
    ).length;
    const confirmationsSent = appointments.filter(
      (a) =>
        a.adminConfirmationEmailStatus === 'sent' && a.clientConfirmationEmailStatus === 'sent'
    ).length;
    const confirmationsFailed = appointments.filter(
      (a) =>
        a.adminConfirmationEmailStatus === 'failed' ||
        a.clientConfirmationEmailStatus === 'failed'
    ).length;
    const remindersScheduled = appointments.filter(
      (a) => a.adminReminderStatus === 'scheduled' || a.clientReminderStatus === 'scheduled'
    ).length;
    const remindersSent = appointments.filter(
      (a) => a.adminReminderStatus === 'sent' || a.clientReminderStatus === 'sent'
    ).length;
    const remindersFailed = appointments.filter(
      (a) => a.adminReminderStatus === 'failed' || a.clientReminderStatus === 'failed'
    ).length;
    return {
      meetGenerated,
      meetFailed,
      confirmationsSent,
      confirmationsFailed,
      remindersScheduled,
      remindersSent,
      remindersFailed,
    };
  }, [appointments]);

  const renderAppointmentsTable = (rows: DashboardAppointment[]) => (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden">
      {/* Mobile / Small Tablet Card Layout */}
      <div className="divide-y divide-white/10 lg:hidden">
        {rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-xs text-zinc-500">
            No appointments match your current filter.
          </p>
        ) : (
          rows.map((app) => {
            const meetUrl = app.googleMeetLink || app.meetingLink;
            const hasRealMeet = app.meetingType === 'online' && isRealMeetUrl(meetUrl);
            const meetBadge = getMeetStatusLabel(app);
            const emailOk =
              app.clientConfirmationEmailStatus === 'sent' &&
              app.adminConfirmationEmailStatus === 'sent';
            const reminderBadge = getShortDeliveryBadge(app.clientReminderStatus);

            return (
              <div key={app.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-[#C4A5FF]">
                        {app.referenceNumber}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                          app.appointmentSource === 'admin_manual'
                            ? 'border-[#7137D8]/50 bg-[#7137D8]/20 text-[#D7C2FF]'
                            : 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                        }`}
                      >
                        {app.appointmentSource === 'admin_manual' ? 'Admin Manual' : 'Client Online'}
                      </span>
                    </div>
                    <p className="text-sm font-extrabold text-white truncate">
                      {app.client?.fullName || 'Client'}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {app.client?.email && !app.client.email.endsWith('.invalid')
                        ? app.client.email
                        : 'No email'}
                    </p>
                    <p className="text-[11px] font-mono text-zinc-500">{app.client?.phone}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${
                      STATUS_BADGE[app.status]
                    }`}
                  >
                    {app.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-black/40 p-3 text-[11px]">
                  <div>
                    <p className="text-zinc-500">Title / Service</p>
                    <p className="font-semibold text-zinc-200 truncate">
                      {app.appointmentTitle || app.serviceName || app.serviceId}
                    </p>
                  </div>
                  <div>
                    <p className="text-zinc-500">Date &amp; Time</p>
                    <p className="font-mono font-bold text-white">
                      {app.appointmentDate}
                    </p>
                    <p className="font-mono text-zinc-400">
                      {app.startTime}–{app.endTime} EAT
                    </p>
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-white/10 bg-black/30 p-3 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-bold text-zinc-300">
                      <Video className="h-3.5 w-3.5 text-[#C4A5FF]" />
                      Google Meet
                    </span>
                    <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${meetBadge.tone}`}>
                      {meetBadge.text}
                    </span>
                  </div>
                  {hasRealMeet && (
                    <p className="font-mono text-[11px] text-[#C4A5FF] break-all">{meetUrl}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10px]">
                    <span
                      className={`rounded-md border px-2 py-0.5 font-bold ${
                        emailOk
                          ? 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10'
                          : 'text-amber-300 border-amber-500/30 bg-amber-500/10'
                      }`}
                    >
                      Emails: {emailOk ? 'Sent' : app.clientConfirmationEmailStatus === 'failed' || app.adminConfirmationEmailStatus === 'failed' ? 'Failed' : 'Pending'}
                    </span>
                    <span className={`rounded-md border px-2 py-0.5 font-bold ${reminderBadge.cls}`}>
                      24h Reminder: {reminderBadge.label}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {hasRealMeet && (
                    <>
                      <a
                        href={meetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#7137D8] px-3 py-2.5 text-[11px] font-extrabold text-white hover:bg-[#5E28C2]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>JOIN GOOGLE MEET</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleCopyMeetLink(app.id, meetUrl!)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-[11px] font-bold text-zinc-200 hover:bg-white/15 cursor-pointer"
                      >
                        {copiedId === app.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedId === app.id ? 'Copied' : 'Copy Link'}</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetailApp(app)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-[11px] font-bold text-zinc-200 hover:bg-white/15 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Meeting Details</span>
                  </button>
                  {app.status !== 'APPROVED' && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleAppointmentAction(
                          app.id,
                          { action: 'approve' },
                          `Approved ${app.referenceNumber}.`
                        )
                      }
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-600/90 px-3 py-2.5 text-[11px] font-bold text-white hover:bg-emerald-500 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Approve</span>
                    </button>
                  )}
                  {app.status !== 'REJECTED' && (
                    <button
                      type="button"
                      onClick={() => setRejectTarget(app)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#E5092F]/90 px-3 py-2.5 text-[11px] font-bold text-white hover:bg-[#E5092F] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop / Laptop Table Layout */}
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-white/10 bg-black/50 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              <th className="px-4 py-3.5">Client &amp; Contact</th>
              <th className="px-4 py-3.5">Purpose</th>
              <th className="px-4 py-3.5">Date &amp; Time</th>
              <th className="px-4 py-3.5">Status</th>
              <th className="px-4 py-3.5">Google Meet &amp; Alerts</th>
              <th className="px-4 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-zinc-500">
                  No appointments match your current filter.
                </td>
              </tr>
            ) : (
              rows.map((app) => {
                const meetUrl = app.googleMeetLink || app.meetingLink;
                const hasRealMeet = app.meetingType === 'online' && isRealMeetUrl(meetUrl);
                const meetBadge = getMeetStatusLabel(app);
                const adminEmailBadge = getShortDeliveryBadge(app.adminConfirmationEmailStatus);
                const clientEmailBadge = getShortDeliveryBadge(app.clientConfirmationEmailStatus);
                const reminderBadge = getShortDeliveryBadge(app.clientReminderStatus);

                return (
                  <tr key={app.id} className="hover:bg-white/[0.03] transition-colors align-top">
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-[#C4A5FF]">
                          {app.referenceNumber}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                            app.appointmentSource === 'admin_manual'
                              ? 'border-[#7137D8]/50 bg-[#7137D8]/20 text-[#D7C2FF]'
                              : 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                          }`}
                        >
                          {app.appointmentSource === 'admin_manual' ? 'Admin Manual' : 'Client Online'}
                        </span>
                      </div>
                      <p className="font-bold text-white mt-0.5">{app.client?.fullName || 'Client'}</p>
                      <p className="text-[11px] text-zinc-400">
                        {app.client?.email && !app.client.email.endsWith('.invalid')
                          ? app.client.email
                          : 'No email'}
                      </p>
                      <p className="text-[11px] font-mono text-zinc-500">{app.client?.phone}</p>
                    </td>
                    <td className="px-4 py-3.5 text-zinc-200 max-w-[210px]">
                      <p className="font-semibold truncate">
                        {app.appointmentTitle || app.serviceName || app.serviceId}
                      </p>
                      {app.appointmentTitle && (
                        <p className="text-[10px] text-zinc-400 truncate">
                          {app.serviceName || app.serviceId}
                        </p>
                      )}
                      <p className="text-[10px] uppercase text-zinc-500 mt-0.5">
                        {(app.meetingMethod || app.meetingType).replace('_', ' ')}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 font-mono whitespace-nowrap">
                      <p className="font-bold text-white">{app.appointmentDate}</p>
                      <p className="text-[11px] text-zinc-400">
                        {app.startTime}–{app.endTime} EAT
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-block rounded-md border px-2.5 py-1 text-[10px] font-extrabold ${
                          STATUS_BADGE[app.status]
                        }`}
                      >
                        {app.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 space-y-1.5 min-w-[230px]">
                      <span
                        className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${meetBadge.tone}`}
                      >
                        {meetBadge.text}
                      </span>
                      {hasRealMeet && (
                        <p className="font-mono text-[11px] text-[#C4A5FF] truncate max-w-[230px]" title={meetUrl}>
                          {meetUrl}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-1 text-[10px]">
                        <span className={`rounded border px-1.5 py-0.5 font-semibold ${adminEmailBadge.cls}`}>
                          Admin Email: {adminEmailBadge.label}
                        </span>
                        <span className={`rounded border px-1.5 py-0.5 font-semibold ${clientEmailBadge.cls}`}>
                          Client Email: {clientEmailBadge.label}
                        </span>
                        <span className={`rounded border px-1.5 py-0.5 font-semibold ${reminderBadge.cls}`}>
                          24h Reminder: {reminderBadge.label}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5 max-w-[270px]">
                        {hasRealMeet && (
                          <>
                            <a
                              href={meetUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-[#7137D8] px-2.5 py-1.5 text-[10px] font-extrabold text-white hover:bg-[#5E28C2] whitespace-nowrap"
                            >
                              <ExternalLink className="h-3 w-3" />
                              <span>JOIN GOOGLE MEET</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => void handleCopyMeetLink(app.id, meetUrl!)}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[10px] font-bold text-zinc-200 hover:bg-white/15 cursor-pointer whitespace-nowrap"
                            >
                              {copiedId === app.id ? (
                                <Check className="h-3 w-3 text-emerald-400" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>{copiedId === app.id ? 'COPIED' : 'COPY LINK'}</span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setDetailApp(app)}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[10px] font-bold text-zinc-200 hover:bg-white/15 cursor-pointer whitespace-nowrap"
                        >
                          <Eye className="h-3 w-3" />
                          <span>MEETING DETAILS</span>
                        </button>
                        {app.status !== 'APPROVED' && (
                          <button
                            type="button"
                            title="Approve directly"
                            onClick={() =>
                              void handleAppointmentAction(
                                app.id,
                                { action: 'approve' },
                                `Approved ${app.referenceNumber}.`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/90 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-emerald-500 cursor-pointer"
                          >
                            <Check className="h-3 w-3" />
                            <span>Approve</span>
                          </button>
                        )}
                        {app.status !== 'REJECTED' && (
                          <button
                            type="button"
                            title="Reject directly"
                            onClick={() => setRejectTarget(app)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#E5092F]/90 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-[#E5092F] cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                            <span>Reject</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0A0A0E] text-white flex">
      {/* Sidebar Desktop + Mobile Drawer */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-68 border-r border-white/10 bg-[#111116] flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 border-b border-white/10 flex items-center justify-between">
          <Link href="/" className="font-[family-name:var(--font-jakarta)] text-base font-extrabold">
            CHARLES <span className="text-[#E5092F]">WEBSITES</span>
            <span className="block text-[10px] font-semibold tracking-widest text-[#C4A5FF] uppercase mt-0.5">
              Admin Portal
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-zinc-400 hover:text-white cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#7137D8] text-white shadow-md'
                    : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span className="font-mono tabular-nums rounded-md bg-black/40 px-2 py-0.5 text-[10px]">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          <div className="pt-2 mt-2 border-t border-white/10">
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-bold text-[#FF6B81] hover:bg-[#E5092F]/15 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>Logout</span>
            </button>
          </div>
        </nav>

        <div className="p-4 border-t border-white/10 text-xs">
          <p className="font-bold text-white truncate">{admin.fullName}</p>
          <p className="text-[11px] text-zinc-400 truncate">{admin.email}</p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0A0A0E]/90 backdrop-blur-md px-4 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-xl border border-white/15 bg-white/5 p-2 text-white cursor-pointer"
              aria-label="Open sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="font-[family-name:var(--font-jakarta)] text-lg sm:text-xl font-extrabold capitalize">
                {navItems.find((n) => n.id === activeTab)?.label || 'Dashboard'}
              </h1>
              <p className="text-[11px] text-zinc-400">
                Today (Africa/Nairobi): <span className="font-mono text-white">{todayNairobi}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#7137D8] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#5E28C2] shadow-lg shadow-[#7137D8]/20 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Appointment</span>
            </button>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/15 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void refreshAllData()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-white hover:bg-white/15 cursor-pointer"
              aria-label="Refresh dashboard"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 space-y-6">
          {toast && (
            <div
              className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-semibold ${
                toast.type === 'success'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-[#E5092F]/40 bg-[#E5092F]/15 text-[#FF6B81]'
              }`}
            >
              <span className="flex items-center gap-2">
                {toast.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                )}
                {toast.msg}
              </span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-current opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* 6 Required KPI Cards */}
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
                {[
                  {
                    label: 'Total Appointments',
                    value: analytics.stats.total,
                    accent: 'text-white',
                  },
                  {
                    label: 'Pending Requests',
                    value: analytics.stats.pending,
                    accent: 'text-amber-300',
                  },
                  {
                    label: 'Approved Appointments',
                    value: analytics.stats.approved,
                    accent: 'text-emerald-300',
                  },
                  {
                    label: 'Rejected Appointments',
                    value: analytics.stats.rejected,
                    accent: 'text-rose-300',
                  },
                  {
                    label: 'Completed Appointments',
                    value: analytics.stats.completed,
                    accent: 'text-sky-300',
                  },
                  {
                    label: "Today's Appointments",
                    value: analytics.stats.todayCount,
                    accent: 'text-[#C4A5FF]',
                  },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-1"
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      {stat.label}
                    </p>
                    <p className={`text-2xl font-extrabold font-mono tabular-nums ${stat.accent}`}>
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Google Meet & Automated Notification Monitoring */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                      <Bell className="h-4 w-4 text-[#C4A5FF]" />
                      <span>Meeting &amp; Notification Monitoring</span>
                    </h2>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Timezone: <span className="font-mono text-zinc-200">{emailStatus.timezone}</span> · Admin Alerts:{' '}
                      <span className="font-mono text-zinc-200">{emailStatus.adminEmail}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('diagnostics')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-zinc-200 hover:bg-white/10 cursor-pointer"
                    >
                      <Activity className="h-3.5 w-3.5 text-[#C4A5FF]" />
                      <span>Open Diagnostics</span>
                    </button>
                    <button
                      type="button"
                      disabled={runningReminders}
                      onClick={() => void handleRunReminderCheck()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#7137D8] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#5E28C2] disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${runningReminders ? 'animate-spin' : ''}`} />
                      <span>{runningReminders ? 'Checking...' : 'Run 24h Reminder Check'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 space-y-1">
                    <p className="flex items-center gap-1.5 font-bold text-zinc-200">
                      <Video className="h-3.5 w-3.5 text-[#C4A5FF]" />
                      Google Meet Automation
                    </p>
                    <p
                      className={`text-[11px] font-bold ${
                        calendarStatus.serverConfigured ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {calendarStatus.serverConfigured
                        ? 'Server OAuth Configured (Auto-Meet Ready)'
                        : calendarStatus.oauthConfigured
                        ? 'OAuth Ready — Click Connect Google in Calendar'
                        : 'Missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET'}
                    </p>
                    <p className="text-[11px] text-zinc-400 font-mono">
                      Generated: {monitoringSummary.meetGenerated} · Failed: {monitoringSummary.meetFailed}
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 space-y-1">
                    <p className="flex items-center gap-1.5 font-bold text-zinc-200">
                      <Mail className="h-3.5 w-3.5 text-emerald-400" />
                      Confirmation Emails
                    </p>
                    <p
                      className={`text-[11px] font-bold ${
                        emailStatus.configured ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {emailStatus.configured
                        ? `Active (${emailStatus.provider.toUpperCase()}${emailStatus.host ? ` · ${emailStatus.host}` : ''})`
                        : 'Pending SMTP / EMAIL_* Credentials'}
                    </p>
                    <p className="text-[11px] text-zinc-400 font-mono">
                      Both Sent: {monitoringSummary.confirmationsSent} · Failed: {monitoringSummary.confirmationsFailed}
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 space-y-1">
                    <p className="flex items-center gap-1.5 font-bold text-zinc-200">
                      <Clock className="h-3.5 w-3.5 text-sky-400" />
                      24-Hour Reminders
                    </p>
                    <p className="text-[11px] font-bold text-[#C4A5FF]">
                      Scheduled via Hostinger Cron (/api/cron/reminders)
                    </p>
                    <p className="text-[11px] text-zinc-400 font-mono">
                      Scheduled: {monitoringSummary.remindersScheduled} · Sent: {monitoringSummary.remindersSent} · Failed: {monitoringSummary.remindersFailed}
                    </p>
                  </div>
                </div>
              </div>

              {/* Recent Appointment Requests */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-extrabold text-white">
                    Recent Appointment Requests
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('all')}
                    className="text-xs font-bold text-[#C4A5FF] hover:underline cursor-pointer"
                  >
                    View all appointments →
                  </button>
                </div>
                {renderAppointmentsTable(appointments.slice(0, 8))}
              </div>

              {/* Service Demand & Monthly Trend Analytics */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-3">
                  <h3 className="text-sm font-extrabold text-white">Most Requested Services</h3>
                  {analytics.byService.length === 0 ? (
                    <p className="text-xs text-zinc-500">No consultation data yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {analytics.byService.map((item) => (
                        <div key={item.serviceId} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-zinc-200 font-semibold">{item.serviceName}</span>
                            <span className="font-mono font-bold text-[#C4A5FF]">{item.count}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-[#E5092F] to-[#7137D8]"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.round((item.count / Math.max(1, analytics.stats.total)) * 100)
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-3">
                  <h3 className="text-sm font-extrabold text-white">Monthly Booking Volume</h3>
                  {analytics.monthlyTrend.length === 0 ? (
                    <p className="text-xs text-zinc-500">No monthly bookings recorded yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {analytics.monthlyTrend.map((m) => (
                        <div
                          key={m.month}
                          className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs"
                        >
                          <span className="font-mono text-zinc-200">{m.month}</span>
                          <span className="font-mono font-bold text-white">{m.count} bookings</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {isAppointmentListTab && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <div className="relative lg:col-span-2">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                  <input
                    type="text"
                    placeholder="Search title, ref, client, email, phone..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-black/60 pl-9 pr-3 py-2 text-xs text-white focus:border-[#7137D8] focus:outline-none"
                  />
                </div>

                {activeTab === 'all' && (
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="rounded-xl border border-white/15 bg-black px-3 py-2 text-xs text-white"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="PENDING">PENDING</option>
                    <option value="APPROVED">APPROVED</option>
                    <option value="REJECTED">REJECTED</option>
                    <option value="RESCHEDULED">RESCHEDULED</option>
                    <option value="COMPLETED">COMPLETED</option>
                    <option value="CANCELLED">CANCELLED</option>
                  </select>
                )}

                <select
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                  className="rounded-xl border border-white/15 bg-black px-3 py-2 text-xs text-white"
                  aria-label="Filter by source"
                >
                  <option value="ALL">All Sources</option>
                  <option value="client_online">Client Online Booking</option>
                  <option value="admin_manual">Admin Manual Booking</option>
                </select>

                <input
                  type="date"
                  aria-label="From date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
                />
                <input
                  type="date"
                  aria-label="To date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
                />
              </div>

              {renderAppointmentsTable(filteredAppointments)}
            </div>
          )}

          {activeTab === 'calendar' && (
            <CalendarSchedulePanel
              appointments={appointments}
              blockedDates={blockedDates}
              blockedSlots={blockedSlots}
              calendarStatus={calendarStatus}
              googleAccessToken={googleAccessToken}
              googleEmail={googleEmail}
              googleEvents={googleEvents}
              googleAuthBusy={googleAuthBusy}
              googleAuthError={googleAuthError}
              onGoogleSignIn={handleGoogleSignIn}
              onGoogleRedirectSignIn={handleGoogleRedirectSignIn}
              onGoogleSignOut={handleGoogleSignOut}
              onRefreshGoogleEvents={() => fetchGoogleEventsWithToken(googleAccessToken)}
              todayNairobi={todayNairobi}
              onSelectAppointment={(app) => setDetailApp(app)}
              onAddAppointment={() => setShowAddModal(true)}
              onRefreshData={refreshAllData}
              onToast={showToast}
            />
          )}

          {activeTab === 'chatbot-leads' && (
            <ChatbotLeadsPanel
              leads={chatLeads}
              onRefreshData={refreshAllData}
              onToast={showToast}
            />
          )}

          {activeTab === 'client-portal' && (
            <ClientPortalManagerPanel onToast={showToast} />
          )}

          {activeTab === 'clients' && (
            <ClientsDirectoryPanel
              clients={clients}
              appointments={appointments}
              onRefreshData={refreshAllData}
              onToast={showToast}
            />
          )}

          {activeTab === 'services' && (
            <ServicesManagerPanel
              services={services}
              onRefreshData={refreshAllData}
              onToast={showToast}
            />
          )}

          {activeTab === 'availability' && (
            <AvailabilitySettingsPanel
              settings={settings}
              todayNairobi={todayNairobi}
              onRefreshData={refreshAllData}
              onOpenAppointmentById={(appointmentId) => {
                const found = appointments.find((a) => a.id === appointmentId);
                if (found) setDetailApp(found);
              }}
              onToast={showToast}
            />
          )}

          {activeTab === 'diagnostics' && (
            <DiagnosticsPanel
              appointments={appointments}
              calendarStatus={calendarStatus}
              emailStatus={emailStatus}
              onOpenAppointment={(app) => setDetailApp(app)}
              onRefreshDashboard={refreshAllData}
              onToast={showToast}
            />
          )}

          {activeTab === 'profile' && (
            <AdminProfilePanel
              admin={admin}
              admins={admins}
              activityLogs={activityLogs}
              onRefreshData={refreshAllData}
              onToast={showToast}
            />
          )}

          {activeTab === 'security' && (
            <SecuritySettingsPanel
              sessions={sessions}
              currentSessionId={currentSessionId}
              notifications={notifications}
              onRefreshData={refreshAllData}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      {detailApp && (
        <AppointmentDetailModal
          appointment={detailApp}
          services={services}
          admins={admins}
          smsStatus={initialSmsStatus}
          googleAccessToken={googleAccessToken}
          onClose={() => setDetailApp(null)}
          onAction={handleAppointmentAction}
          onOpenRejectDialog={(app) => setRejectTarget(app)}
          onOpenRescheduleDialog={(app) => setRescheduleTarget(app)}
          onToast={showToast}
        />
      )}

      {rejectTarget && (
        <RejectAppointmentDialog
          appointment={rejectTarget}
          googleAccessToken={googleAccessToken}
          onClose={() => setRejectTarget(null)}
          onConfirmReject={handleConfirmReject}
        />
      )}

      {rescheduleTarget && (
        <RescheduleDialog
          appointment={rescheduleTarget}
          googleAccessToken={googleAccessToken}
          onClose={() => setRescheduleTarget(null)}
          onConfirmReschedule={handleConfirmReschedule}
        />
      )}

      {showAddModal && (
        <ManualAddAppointmentModal
          services={services}
          todayNairobi={todayNairobi}
          googleAccessToken={googleAccessToken}
          googleConnected={Boolean(
            googleAccessToken || calendarStatus.serverConfigured || calendarStatus.connected
          )}
          smsStatus={initialSmsStatus}
          defaultLocation={settings.physicalLocation}
          onClose={() => setShowAddModal(false)}
          onCreated={refreshAllData}
          onToast={showToast}
        />
      )}

      {approveSyncPrompt && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121218] p-6 text-white space-y-4 shadow-2xl">
            <h3 className="text-lg font-extrabold">Approve &amp; Sync to Google Calendar?</h3>
            <p className="text-xs text-zinc-300 leading-relaxed">
              You are signed in to Google Calendar (
              <strong className="text-white">{googleEmail}</strong>). Would you like to create a
              Google Calendar event (with Google Meet link if online) for{' '}
              <span className="font-mono text-[#C4A5FF]">
                {approveSyncPrompt.appointment.referenceNumber}
              </span>{' '}
              on{' '}
              <span className="font-mono">
                {approveSyncPrompt.appointment.appointmentDate}{' '}
                {approveSyncPrompt.appointment.startTime} EAT
              </span>
              ?
            </p>
            <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setApproveSyncPrompt(null)}
                className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = approveSyncPrompt;
                  setApproveSyncPrompt(null);
                  await executeAppointmentAction(
                    target.appointment.id,
                    target.payload,
                    `Approved ${target.appointment.referenceNumber} locally.`,
                    false
                  );
                }}
                className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
              >
                Approve Locally Only
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = approveSyncPrompt;
                  setApproveSyncPrompt(null);
                  await executeAppointmentAction(
                    target.appointment.id,
                    target.payload,
                    `Approved ${target.appointment.referenceNumber} & synced to Google Calendar.`,
                    true
                  );
                }}
                className="rounded-xl bg-[#7137D8] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#5E28C2] cursor-pointer"
              >
                Approve &amp; Add Event
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
