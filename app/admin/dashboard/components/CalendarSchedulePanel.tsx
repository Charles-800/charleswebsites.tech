'use client';

import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Lock,
  Unlock,
  Plus,
  Clock,
  Unlink,
  RefreshCw,
  Video,
  ExternalLink,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import type {
  BlockedDateItem,
  BlockedSlotItem,
  CalendarStatusInfo,
  DashboardAppointment,
  GoogleCalendarEventItem,
} from '../types';

interface CalendarSchedulePanelProps {
  appointments: DashboardAppointment[];
  blockedDates: BlockedDateItem[];
  blockedSlots: BlockedSlotItem[];
  calendarStatus: CalendarStatusInfo;
  googleAccessToken: string | null;
  googleEmail: string | null;
  googleEvents: GoogleCalendarEventItem[];
  googleAuthBusy: boolean;
  googleAuthError?: { message: string; canTryRedirect: boolean } | null;
  onGoogleSignIn: () => Promise<void>;
  onGoogleRedirectSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onRefreshGoogleEvents: () => Promise<void>;
  todayNairobi: string;
  onSelectAppointment: (app: DashboardAppointment) => void;
  onAddAppointment?: () => void;
  onRefreshData: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
}

function getCalItemStyle(app: DashboardAppointment): string {
  if (app.status === 'CANCELLED' || app.status === 'REJECTED') {
    return 'border-l-2 border-l-rose-500/70 bg-rose-500/10 text-zinc-400 line-through';
  }
  if (app.status === 'PENDING') {
    return 'border-l-2 border-l-amber-400 bg-amber-500/10 text-amber-100';
  }
  if (app.appointmentSource === 'admin_manual') {
    return 'border-l-2 border-l-[#A77CFF] bg-[#7137D8]/20 text-white';
  }
  return 'border-l-2 border-l-emerald-400 bg-emerald-500/15 text-emerald-100';
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function shiftMonth(yearMonth: string, delta: number): string {
  const [y, m] = yearMonth.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export default function CalendarSchedulePanel({
  appointments,
  blockedDates,
  blockedSlots,
  calendarStatus,
  googleAccessToken,
  googleEmail,
  googleEvents,
  googleAuthBusy,
  googleAuthError,
  onGoogleSignIn,
  onGoogleRedirectSignIn,
  onGoogleSignOut,
  onRefreshGoogleEvents,
  todayNairobi,
  onSelectAppointment,
  onAddAppointment,
  onRefreshData,
  onToast,
}: CalendarSchedulePanelProps) {
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'day' | 'agenda'>('month');
  const [focusDate, setFocusDate] = useState<string>(todayNairobi);
  const [blockDateInput, setBlockDateInput] = useState<string>(todayNairobi);
  const [blockDateReason, setBlockDateReason] = useState<string>('');
  const [slotDateInput, setSlotDateInput] = useState<string>(todayNairobi);
  const [slotStartInput, setSlotStartInput] = useState<string>('12:00');
  const [slotEndInput, setSlotEndInput] = useState<string>('13:00');
  const [slotReasonInput, setSlotReasonInput] = useState<string>('');
  const [busy, setBusy] = useState(false);

  // Explicit user confirmation dialog state before any Google Calendar write/delete
  const [calendarConfirm, setCalendarConfirm] = useState<{
    mode: 'sync' | 'unsync';
    appointment: DashboardAppointment;
  } | null>(null);

  const focusMonth = focusDate.slice(0, 7);
  const blockedDateSet = useMemo(
    () => new Set(blockedDates.map((b) => b.blockedDate)),
    [blockedDates]
  );

  const monthCells = useMemo(() => {
    const [y, m] = focusMonth.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const cells: Array<{ key: string; date: string | null }> = [];
    for (let i = 0; i < firstDow; i++) cells.push({ key: `pad-${i}`, date: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const ds = `${focusMonth}-${String(d).padStart(2, '0')}`;
      cells.push({ key: ds, date: ds });
    }
    return cells;
  }, [focusMonth]);

  const weekDates = useMemo(() => {
    const d = new Date(`${focusDate}T12:00:00Z`);
    const dow = d.getUTCDay();
    const sunday = addDays(focusDate, -dow);
    return Array.from({ length: 7 }, (_, i) => addDays(sunday, i));
  }, [focusDate]);

  const dayAppointments = useMemo(
    () =>
      appointments
        .filter((a) => a.appointmentDate === focusDate)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [appointments, focusDate]
  );

  const syncEligibleAppointments = useMemo(
    () =>
      appointments.filter(
        (a) => a.status === 'APPROVED' || a.status === 'RESCHEDULED'
      ),
    [appointments]
  );

  const handleBlockDate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/admin/blocked-dates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'date',
          blockedDate: blockDateInput,
          reason: blockDateReason,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Could not block date.');
      } else {
        onToast('success', `Blocked ${blockDateInput}.`);
        setBlockDateReason('');
        await onRefreshData();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleBlockSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/admin/blocked-dates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'slot',
          slotDate: slotDateInput,
          startTime: slotStartInput,
          endTime: slotEndInput,
          reason: slotReasonInput,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Could not block time slot.');
      } else {
        onToast('success', `Blocked slot ${slotStartInput}-${slotEndInput} on ${slotDateInput}.`);
        setSlotReasonInput('');
        await onRefreshData();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUnblock = async (type: 'date' | 'slot', id: string) => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/admin/blocked-dates?type=${type}&id=${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        onToast('success', type === 'date' ? 'Date unblocked.' : 'Time slot unblocked.');
        await onRefreshData();
      }
    } finally {
      setBusy(false);
    }
  };

  const isGoogleConnected = Boolean(
    googleAccessToken || calendarStatus.serverConfigured || calendarStatus.connected
  );

  const handleConfirmedGoogleCalendarSync = async () => {
    if (!calendarConfirm || !isGoogleConnected) return;
    setBusy(true);
    try {
      const action =
        calendarConfirm.mode === 'sync' ? 'sync_appointment' : 'unsync_appointment';
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (googleAccessToken) {
        headers.Authorization = `Bearer ${googleAccessToken}`;
      }
      const res = await fetch('/api/admin/calendar', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action,
          appointmentId: calendarConfirm.appointment.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Google Calendar sync failed.');
      } else {
        onToast(
          'success',
          calendarConfirm.mode === 'sync'
            ? `Synced ${calendarConfirm.appointment.referenceNumber} to Google Calendar.`
            : `Removed ${calendarConfirm.appointment.referenceNumber} from Google Calendar.`
        );
        setCalendarConfirm(null);
        await Promise.all([onRefreshData(), onRefreshGoogleEvents()]);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + View Switcher + Google Sign-In Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 rounded-2xl border border-white/10 bg-white/[0.03] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setFocusDate(
                  viewMode === 'month'
                    ? `${shiftMonth(focusMonth, -1)}-01`
                    : addDays(focusDate, viewMode === 'week' ? -7 : -1)
                )
              }
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 hover:bg-white/15 cursor-pointer"
              aria-label="Previous period"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="px-2">
              <p className="text-sm font-extrabold text-white">
                {viewMode === 'month'
                  ? new Date(`${focusMonth}-15T12:00:00Z`).toLocaleDateString('en-US', {
                      month: 'long',
                      year: 'numeric',
                      timeZone: 'UTC',
                    })
                  : viewMode === 'week'
                  ? `Week of ${weekDates[0]} → ${weekDates[6]}`
                  : focusDate}
              </p>
              <p className="text-[11px] text-zinc-400">Africa/Nairobi (EAT)</p>
            </div>
            <button
              type="button"
              onClick={() =>
                setFocusDate(
                  viewMode === 'month'
                    ? `${shiftMonth(focusMonth, 1)}-01`
                    : addDays(focusDate, viewMode === 'week' ? 7 : 1)
                )
              }
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 hover:bg-white/15 cursor-pointer"
              aria-label="Next period"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onAddAppointment && (
              <button
                type="button"
                onClick={onAddAppointment}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#7137D8] px-3 py-2 text-xs font-extrabold text-white hover:bg-[#5E28C2] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Appointment</span>
              </button>
            )}
            <div className="flex items-center rounded-xl border border-white/15 bg-black/50 p-1 text-xs font-bold">
              {(['month', 'week', 'day', 'agenda'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className={`rounded-lg px-3 py-1.5 capitalize cursor-pointer ${
                    viewMode === m ? 'bg-[#7137D8] text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-white/10 bg-white/[0.03] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Google Calendar &amp; Meet
              </p>
              <span
                className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                  isGoogleConnected
                    ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                    : 'border-amber-500/35 bg-amber-500/15 text-amber-300'
                }`}
              >
                {isGoogleConnected ? 'Connected' : 'Not Connected'}
              </span>
            </div>
            <p className="text-sm font-bold text-white truncate">
              {isGoogleConnected
                ? googleEmail ||
                  calendarStatus.calendarEmail ||
                  calendarStatus.calendarId ||
                  'Google Account'
                : 'Connect your Google account via secure server OAuth'}
            </p>
            {isGoogleConnected && calendarStatus.updatedAt && (
              <p className="text-[11px] font-mono text-zinc-400">
                Last sync:{' '}
                {new Date(calendarStatus.updatedAt).toLocaleString('en-KE', {
                  timeZone: 'Africa/Nairobi',
                  hour12: false,
                })}{' '}
                EAT
              </p>
            )}
            {!isGoogleConnected &&
              calendarStatus.missingEnvVars &&
              calendarStatus.missingEnvVars.length > 0 && (
                <p className="text-[11px] font-mono text-amber-300/90">
                  {calendarStatus.oauthConfigured &&
                  calendarStatus.missingEnvVars.length === 1 &&
                  calendarStatus.missingEnvVars[0] === 'GOOGLE_REFRESH_TOKEN'
                    ? 'OAuth credentials ready — click Connect Google to authorize and store token automatically.'
                    : `Missing: ${calendarStatus.missingEnvVars.join(', ')}`}
                </p>
              )}
          </div>

          {isGoogleConnected ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy || googleAuthBusy}
                onClick={() => void onRefreshGoogleEvents()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-white hover:bg-white/15 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${googleAuthBusy ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                disabled={busy || googleAuthBusy}
                onClick={() => void onGoogleSignIn()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#7137D8]/45 bg-[#7137D8]/20 px-3 py-2 text-xs font-bold text-[#C4A5FF] hover:bg-[#7137D8]/35 cursor-pointer"
              >
                <span>Reconnect Google</span>
              </button>
              <button
                type="button"
                disabled={busy || googleAuthBusy}
                onClick={() => void onGoogleSignOut()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/25 cursor-pointer"
              >
                <Unlink className="h-3.5 w-3.5" />
                <span>Disconnect Google</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy || googleAuthBusy}
              onClick={() => void onGoogleSignIn()}
              className="inline-flex items-center gap-2.5 rounded-full border border-[#747775] bg-white px-4 py-2 text-xs font-semibold text-[#1f1f1f] shadow-sm transition-all hover:bg-[#f8f9fa] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
            >
              <span className="h-4 w-4 shrink-0" aria-hidden="true">
                <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
              </span>
              <span>{googleAuthBusy ? 'Redirecting...' : 'Connect Google'}</span>
            </button>
          )}
          {(googleAuthError || calendarStatus.error) && (
            <div className="w-full rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-3">
              <p className="leading-relaxed flex-1 min-w-[200px]">
                {googleAuthError?.message || calendarStatus.error}
              </p>
              {googleAuthError?.canTryRedirect && (
                <button
                  type="button"
                  disabled={busy || googleAuthBusy}
                  onClick={() => void onGoogleRedirectSignIn()}
                  className="shrink-0 rounded-lg bg-amber-500/20 border border-amber-400/40 px-3 py-1.5 text-[11px] font-bold text-amber-100 hover:bg-amber-500/30 cursor-pointer"
                >
                  Use Redirect Sign-In
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Calendar Grid */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        {viewMode === 'month' && (
          <div>
            <div className="grid grid-cols-7 gap-2 mb-2 text-center text-[11px] font-bold uppercase text-zinc-400">
              {WEEKDAYS.map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-2">
              {monthCells.map((cell) => {
                if (!cell.date) return <div key={cell.key} className="min-h-[86px]" />;
                const ds = cell.date;
                const dayApps = appointments.filter((a) => a.appointmentDate === ds);
                const isBlocked = blockedDateSet.has(ds);
                const isFocused = ds === focusDate;

                return (
                  <div
                    key={cell.key}
                    onClick={() => setFocusDate(ds)}
                    className={`min-h-[88px] rounded-xl border p-2 cursor-pointer transition-colors ${
                      isFocused
                        ? 'border-[#7137D8] bg-[#7137D8]/15'
                        : isBlocked
                        ? 'border-rose-500/30 bg-rose-500/10'
                        : 'border-white/10 bg-black/40 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-mono font-bold mb-1">
                      <span>{Number(ds.slice(8, 10))}</span>
                      {isBlocked && <Lock className="h-3 w-3 text-rose-400" />}
                    </div>
                    <div className="space-y-1">
                      {dayApps.slice(0, 2).map((app) => (
                        <button
                          key={app.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectAppointment(app);
                          }}
                          className={`w-full truncate rounded-md px-1.5 py-0.5 text-left text-[10px] font-semibold hover:brightness-125 cursor-pointer ${getCalItemStyle(app)}`}
                          title={`${app.appointmentSource === 'admin_manual' ? '[Admin] ' : '[Client] '}${app.appointmentTitle || app.client?.fullName || ''} (${app.status})`}
                        >
                          {app.startTime} {app.appointmentTitle || app.client?.fullName}
                        </button>
                      ))}
                      {dayApps.length > 2 && (
                        <p className="text-[10px] font-bold text-[#C4A5FF]">
                          +{dayApps.length - 2} more
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {viewMode === 'week' && (
          <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
            {weekDates.map((ds) => {
              const dayApps = appointments
                .filter((a) => a.appointmentDate === ds)
                .sort((a, b) => a.startTime.localeCompare(b.startTime));
              const isBlocked = blockedDateSet.has(ds);
              return (
                <div
                  key={ds}
                  className={`rounded-xl border p-3 min-h-[180px] ${
                    isBlocked
                      ? 'border-rose-500/30 bg-rose-500/10'
                      : 'border-white/10 bg-black/40'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-2 mb-2">
                    <span className="font-mono text-xs font-bold text-white">{ds}</span>
                    {isBlocked && <Lock className="h-3.5 w-3.5 text-rose-400" />}
                  </div>
                  {dayApps.length === 0 ? (
                    <p className="text-[11px] text-zinc-500">No appointments</p>
                  ) : (
                    <div className="space-y-1.5">
                      {dayApps.map((app) => (
                        <button
                          key={app.id}
                          type="button"
                          onClick={() => onSelectAppointment(app)}
                          className={`w-full rounded-lg border border-white/10 p-2 text-left text-[11px] hover:border-[#7137D8] cursor-pointer ${getCalItemStyle(app)}`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <p className="font-mono font-bold text-[#C4A5FF]">{app.startTime}</p>
                            <span className="text-[9px] font-bold uppercase opacity-80">
                              {app.appointmentSource === 'admin_manual' ? 'Admin' : 'Client'}
                            </span>
                          </div>
                          <p className="font-semibold text-white truncate">
                            {app.appointmentTitle || app.client?.fullName}
                          </p>
                          <p className="text-[10px] text-zinc-400">{app.status}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {viewMode === 'day' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <CalendarIcon className="h-4 w-4 text-[#C4A5FF]" />
                Schedule for {focusDate}
              </h3>
              {blockedDateSet.has(focusDate) && (
                <span className="rounded-md bg-rose-500/20 px-2.5 py-1 text-xs font-bold text-rose-300">
                  Date Blocked
                </span>
              )}
            </div>
            {dayAppointments.length === 0 ? (
              <p className="py-8 text-center text-xs text-zinc-400">
                No appointments scheduled for {focusDate}.
              </p>
            ) : (
              <div className="divide-y divide-white/10">
                {dayAppointments.map((app) => (
                  <div
                    key={app.id}
                    onClick={() => onSelectAppointment(app)}
                    className={`flex flex-wrap items-center justify-between gap-4 py-3 cursor-pointer hover:brightness-110 px-3 rounded-lg mb-1.5 ${getCalItemStyle(app)}`}
                  >
                    <div className="flex items-center gap-4">
                      <span className="font-mono text-sm font-bold text-[#C4A5FF]">
                        {app.startTime} – {app.endTime}
                      </span>
                      <div>
                        <p className="text-sm font-bold text-white">
                          {app.appointmentTitle || app.client?.fullName}
                        </p>
                        <p className="text-xs text-zinc-300">
                          {app.client?.fullName} · {app.serviceName || app.serviceId} ·{' '}
                          {(app.meetingMethod || app.meetingType).replace('_', ' ').toUpperCase()}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md border border-white/15 bg-black/40 px-2 py-0.5 text-[10px] font-bold">
                        {app.appointmentSource === 'admin_manual' ? 'Admin Manual' : 'Client Online'}
                      </span>
                      <span className="rounded-md border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-bold">
                        {app.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {viewMode === 'agenda' && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <CalendarIcon className="h-4 w-4 text-[#C4A5FF]" />
              <span>Agenda / Full Appointment List</span>
            </h3>
            {appointments.length === 0 ? (
              <p className="py-8 text-center text-xs text-zinc-400">
                No appointments found.
              </p>
            ) : (
              <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
                {[...appointments]
                  .sort((a, b) =>
                    `${a.appointmentDate} ${a.startTime}`.localeCompare(
                      `${b.appointmentDate} ${b.startTime}`
                    )
                  )
                  .map((app) => (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => onSelectAppointment(app)}
                      className={`w-full text-left rounded-xl border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:border-[#7137D8] cursor-pointer ${getCalItemStyle(app)}`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                          <span className="font-bold text-white">
                            {app.appointmentDate} · {app.startTime}–{app.endTime} EAT
                          </span>
                          <span className="text-[#C4A5FF]">{app.referenceNumber}</span>
                        </div>
                        <p className="text-sm font-extrabold text-white mt-0.5 truncate">
                          {app.appointmentTitle || app.serviceName || app.serviceId}
                        </p>
                        <p className="text-xs text-zinc-300 truncate">
                          {app.client?.fullName}
                          {app.client?.phone ? ` · ${app.client.phone}` : ''} ·{' '}
                          {(app.meetingMethod || app.meetingType).replace('_', ' ').toUpperCase()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                            app.appointmentSource === 'admin_manual'
                              ? 'border-[#7137D8]/50 bg-[#7137D8]/25 text-[#D7C2FF]'
                              : 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                          }`}
                        >
                          {app.appointmentSource === 'admin_manual' ? 'Admin Manual' : 'Client Online'}
                        </span>
                        <span className="rounded-md border border-white/15 bg-black/40 px-2.5 py-0.5 text-[10px] font-extrabold">
                          {app.status}
                        </span>
                      </div>
                    </button>
                  ))}
              </div>
            )}
          </div>
        )}

        {/* Color Legend */}
        <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center gap-4 text-[10px] text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#A77CFF]" /> Admin Manual Booking
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" /> Client Confirmed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> Pending Review
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-500/80" /> Cancelled / Rejected
          </span>
        </div>
      </div>

      {/* Google Calendar Live Schedule & Appointment Sync */}
      {isGoogleConnected && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <CalendarIcon className="h-4 w-4 text-emerald-400" />
              <span>Upcoming Events in Your Google Calendar</span>
            </h3>
            {googleEvents.length === 0 ? (
              <p className="text-xs text-zinc-400 py-4">
                No upcoming events returned from your primary Google Calendar.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {googleEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-white/10 bg-black/40 p-3 text-xs flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">{ev.summary}</p>
                      <p className="font-mono text-[11px] text-zinc-400 mt-0.5 truncate">
                        {ev.start.replace('T', ' ').slice(0, 16)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {ev.hangoutLink && (
                        <a
                          href={ev.hangoutLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-[#7137D8]/20 px-2.5 py-1 text-[11px] font-bold text-[#C4A5FF] hover:bg-[#7137D8]/35"
                        >
                          <Video className="h-3 w-3" />
                          <span>Meet</span>
                        </a>
                      )}
                      {ev.htmlLink && (
                        <a
                          href={ev.htmlLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-zinc-300 hover:text-white"
                          aria-label="Open in Google Calendar"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#C4A5FF]" />
              <span>Sync Approved Consultations to Google Calendar</span>
            </h3>
            {syncEligibleAppointments.length === 0 ? (
              <p className="text-xs text-zinc-400 py-4">
                Approve a consultation request first to push it to your Google Calendar.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {syncEligibleAppointments.map((app) => (
                  <div
                    key={app.id}
                    className="rounded-xl border border-white/10 bg-black/40 p-3 text-xs flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">
                        <span className="font-mono text-[#C4A5FF] mr-1.5">
                          {app.referenceNumber}
                        </span>
                        {app.client?.fullName}
                      </p>
                      <p className="font-mono text-[11px] text-zinc-400">
                        {app.appointmentDate} · {app.startTime}–{app.endTime} EAT
                      </p>
                    </div>
                    {app.googleEventId ? (
                      <button
                        type="button"
                        onClick={() =>
                          setCalendarConfirm({ mode: 'unsync', appointment: app })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-[11px] font-bold text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Remove Event</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setCalendarConfirm({ mode: 'sync', appointment: app })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#7137D8] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#5E28C2] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Add to Google Calendar</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Block Dates & Block Specific Time Slots Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#E5092F]" />
            <span>Block Full Date</span>
          </h3>
          <form onSubmit={handleBlockDate} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="date"
              required
              value={blockDateInput}
              onChange={(e) => setBlockDateInput(e.target.value)}
              className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              placeholder="Reason (e.g., Public Holiday)"
              value={blockDateReason}
              onChange={(e) => setBlockDateReason(e.target.value)}
              className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E5092F] px-4 py-2 text-xs font-bold text-white hover:bg-[#c80728] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Block Date</span>
            </button>
          </form>

          <div className="space-y-2 max-h-48 overflow-y-auto">
            {blockedDates.length === 0 ? (
              <p className="text-xs text-zinc-500">No blocked full dates.</p>
            ) : (
              blockedDates.map((bd) => (
                <div
                  key={bd.id}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-white">{bd.blockedDate}</span>
                    {bd.reason && <span className="ml-2 text-zinc-400">— {bd.reason}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUnblock('date', bd.id)}
                    className="inline-flex items-center gap-1 text-emerald-400 hover:underline cursor-pointer"
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    <span>Unblock</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#C4A5FF]" />
            <span>Block Specific Time Slot</span>
          </h3>
          <form onSubmit={handleBlockSlot} className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <input
              type="date"
              required
              value={slotDateInput}
              onChange={(e) => setSlotDateInput(e.target.value)}
              className="col-span-2 sm:col-span-2 rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
            />
            <input
              type="time"
              required
              value={slotStartInput}
              onChange={(e) => setSlotStartInput(e.target.value)}
              className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
            />
            <input
              type="time"
              required
              value={slotEndInput}
              onChange={(e) => setSlotEndInput(e.target.value)}
              className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              placeholder="Reason (optional)"
              value={slotReasonInput}
              onChange={(e) => setSlotReasonInput(e.target.value)}
              className="col-span-2 sm:col-span-3 rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              disabled={busy}
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[#7137D8] px-3 py-2 text-xs font-bold text-white hover:bg-[#5E28C2] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Block Slot</span>
            </button>
          </form>

          <div className="space-y-2 max-h-48 overflow-y-auto">
            {blockedSlots.length === 0 ? (
              <p className="text-xs text-zinc-500">No blocked time slots.</p>
            ) : (
              blockedSlots.map((bs) => (
                <div
                  key={bs.id}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-white">
                      {bs.slotDate} ({bs.startTime}–{bs.endTime})
                    </span>
                    {bs.reason && <span className="ml-2 text-zinc-400">— {bs.reason}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUnblock('slot', bs.id)}
                    className="inline-flex items-center gap-1 text-emerald-400 hover:underline cursor-pointer"
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    <span>Unblock</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Mandatory Explicit Confirmation Dialog for Google Calendar Write / Delete */}
      {calendarConfirm && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121218] p-6 text-white space-y-4 shadow-2xl">
            <h3 className="text-lg font-extrabold">
              {calendarConfirm.mode === 'sync'
                ? 'Confirm Google Calendar Event Creation'
                : 'Confirm Google Calendar Event Removal'}
            </h3>
            <p className="text-xs text-zinc-300 leading-relaxed">
              {calendarConfirm.mode === 'sync' ? (
                <>
                  Add{' '}
                  <strong className="text-white">
                    {calendarConfirm.appointment.serviceName ||
                      calendarConfirm.appointment.serviceId}
                  </strong>{' '}
                  with{' '}
                  <strong className="text-white">
                    {calendarConfirm.appointment.client?.fullName}
                  </strong>{' '}
                  on{' '}
                  <span className="font-mono text-[#C4A5FF]">
                    {calendarConfirm.appointment.appointmentDate}{' '}
                    {calendarConfirm.appointment.startTime}–{calendarConfirm.appointment.endTime}{' '}
                    EAT
                  </span>{' '}
                  to your connected Google Calendar (and generate a Google Meet link for online
                  meetings)?
                </>
              ) : (
                <>
                  Permanently remove the Google Calendar event for{' '}
                  <span className="font-mono text-[#C4A5FF]">
                    {calendarConfirm.appointment.referenceNumber}
                  </span>{' '}
                  ({calendarConfirm.appointment.client?.fullName}) from your primary Google
                  Calendar?
                </>
              )}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setCalendarConfirm(null)}
                className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmedGoogleCalendarSync()}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold text-white cursor-pointer ${
                  calendarConfirm.mode === 'sync'
                    ? 'bg-[#7137D8] hover:bg-[#5E28C2]'
                    : 'bg-[#E5092F] hover:bg-[#c80728]'
                }`}
              >
                {busy
                  ? 'Processing...'
                  : calendarConfirm.mode === 'sync'
                  ? 'Confirm & Create Event'
                  : 'Confirm & Delete Event'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
