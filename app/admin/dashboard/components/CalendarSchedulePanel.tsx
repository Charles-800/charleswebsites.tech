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
  Link2,
  Unlink,
} from 'lucide-react';
import type {
  BlockedDateItem,
  BlockedSlotItem,
  CalendarStatusInfo,
  DashboardAppointment,
} from '../types';

interface CalendarSchedulePanelProps {
  appointments: DashboardAppointment[];
  blockedDates: BlockedDateItem[];
  blockedSlots: BlockedSlotItem[];
  calendarStatus: CalendarStatusInfo;
  todayNairobi: string;
  onSelectAppointment: (app: DashboardAppointment) => void;
  onRefreshData: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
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
  todayNairobi,
  onSelectAppointment,
  onRefreshData,
  onToast,
}: CalendarSchedulePanelProps) {
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'day'>('month');
  const [focusDate, setFocusDate] = useState<string>(todayNairobi);
  const [blockDateInput, setBlockDateInput] = useState<string>(todayNairobi);
  const [blockDateReason, setBlockDateReason] = useState<string>('');
  const [slotDateInput, setSlotDateInput] = useState<string>(todayNairobi);
  const [slotStartInput, setSlotStartInput] = useState<string>('12:00');
  const [slotEndInput, setSlotEndInput] = useState<string>('13:00');
  const [slotReasonInput, setSlotReasonInput] = useState<string>('');
  const [busy, setBusy] = useState(false);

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

  const handleConnectCalendar = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/calendar?connect=1');
      const data = await res.json();
      if (!res.ok || !data.authUrl) {
        onToast('error', data.error || 'Google Calendar OAuth is not configured.');
        return;
      }
      window.location.href = data.authUrl;
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnectCalendar = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/calendar', { method: 'DELETE' });
      if (res.ok) {
        onToast('success', 'Disconnected Google Calendar.');
        await onRefreshData();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + View Switcher + Google Calendar Sync Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-white/[0.03] p-5 flex flex-wrap items-center justify-between gap-4">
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

          <div className="flex items-center rounded-xl border border-white/15 bg-black/50 p-1 text-xs font-bold">
            {(['month', 'week', 'day'] as const).map((m) => (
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

        <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-white/[0.03] p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Google Calendar & Meet
            </p>
            <p className="text-sm font-bold text-white mt-0.5">
              {calendarStatus.connected
                ? `Connected (${calendarStatus.calendarEmail || 'Primary Calendar'})`
                : calendarStatus.oauthConfigured
                ? 'Ready to Connect'
                : 'OAuth Env Not Set (Optional)'}
            </p>
          </div>
          {calendarStatus.connected ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleDisconnectCalendar}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/25 cursor-pointer"
            >
              <Unlink className="h-3.5 w-3.5" />
              <span>Disconnect</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={handleConnectCalendar}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#7137D8] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#5E28C2] cursor-pointer"
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>Connect Google</span>
            </button>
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
                          className="w-full truncate rounded-md bg-white/10 px-1.5 py-0.5 text-left text-[10px] font-semibold text-zinc-200 hover:bg-[#7137D8]"
                        >
                          {app.startTime} {app.client?.fullName}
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
                          className="w-full rounded-lg border border-white/10 bg-white/5 p-2 text-left text-[11px] hover:border-[#7137D8]"
                        >
                          <p className="font-mono font-bold text-[#C4A5FF]">{app.startTime}</p>
                          <p className="font-semibold text-white truncate">{app.client?.fullName}</p>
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
                    className="flex flex-wrap items-center justify-between gap-4 py-3 cursor-pointer hover:bg-white/[0.02] px-2 rounded-lg"
                  >
                    <div className="flex items-center gap-4">
                      <span className="font-mono text-sm font-bold text-[#C4A5FF]">
                        {app.startTime} – {app.endTime}
                      </span>
                      <div>
                        <p className="text-sm font-bold text-white">{app.client?.fullName}</p>
                        <p className="text-xs text-zinc-400">
                          {app.serviceName || app.serviceId} · {app.meetingType.toUpperCase()}
                        </p>
                      </div>
                    </div>
                    <span className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-bold">
                      {app.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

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
    </div>
  );
}
