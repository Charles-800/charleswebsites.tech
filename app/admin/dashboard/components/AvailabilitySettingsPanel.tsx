'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Copy,
  Edit3,
  Eye,
  Palmtree,
  Plus,
  Power,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AnnualHolidayItem,
  AvailabilityConflictItem,
  BlockedDateItem,
  BlockedSlotItem,
  BreakRange,
  DashboardSettings,
  DaySchedule,
  SpecialDateOverrideItem,
  TimeRange,
  VacationPeriodItem,
  WeeklySchedule,
} from '../types';

const DAYS_MON_FIRST = [
  { id: 1, name: 'Monday', short: 'Mon' },
  { id: 2, name: 'Tuesday', short: 'Tue' },
  { id: 3, name: 'Wednesday', short: 'Wed' },
  { id: 4, name: 'Thursday', short: 'Thu' },
  { id: 5, name: 'Friday', short: 'Fri' },
  { id: 6, name: 'Saturday', short: 'Sat' },
  { id: 0, name: 'Sunday', short: 'Sun' },
];

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const DURATION_PRESETS = [15, 30, 45, 60, 90];

function buildInitialWeekly(settings: DashboardSettings): WeeklySchedule {
  if (settings.weeklySchedule) {
    const copy: WeeklySchedule = {};
    for (let d = 0; d <= 6; d++) {
      const src = settings.weeklySchedule[String(d)];
      copy[String(d)] = src
        ? {
            enabled: Boolean(src.enabled),
            sessions:
              src.sessions?.length > 0
                ? src.sessions.map((s) => ({ start: s.start, end: s.end }))
                : [{ start: settings.startHour || '09:00', end: settings.endHour || '17:00' }],
            breaks: (src.breaks || []).map((b) => ({
              start: b.start,
              end: b.end,
              label: b.label || '',
            })),
          }
        : {
            enabled: (settings.workingDays || []).includes(d),
            sessions: [{ start: settings.startHour || '09:00', end: settings.endHour || '17:00' }],
            breaks: [],
          };
    }
    return copy;
  }

  const out: WeeklySchedule = {};
  for (let d = 0; d <= 6; d++) {
    out[String(d)] = {
      enabled: (settings.workingDays || []).includes(d),
      sessions: [{ start: settings.startHour || '09:00', end: settings.endHour || '17:00' }],
      breaks: [],
    };
  }
  return out;
}

function shiftYearMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function AvailabilitySettingsPanel({
  settings,
  todayNairobi,
  onRefreshData,
  onOpenAppointmentById,
  onToast,
}: {
  settings: DashboardSettings;
  todayNairobi: string;
  onRefreshData: () => Promise<void>;
  onOpenAppointmentById?: (appointmentId: string) => void;
  onToast: (type: 'success' | 'error', msg: string) => void;
}) {
  const [form, setForm] = useState<DashboardSettings>(() => ({
    ...settings,
    bookingIntervalMinutes: settings.bookingIntervalMinutes || 30,
    onlineBookingEnabled: settings.onlineBookingEnabled !== false,
    onlineBookingDisabledMessage:
      settings.onlineBookingDisabledMessage ||
      'Online consultations are temporarily paused. Please contact us on WhatsApp or check back soon.',
    weeklySchedule: buildInitialWeekly(settings),
  }));
  const [customDurationMode, setCustomDurationMode] = useState<boolean>(
    !DURATION_PRESETS.includes(settings.slotDuration || 30)
  );
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [togglingOnline, setTogglingOnline] = useState(false);
  const [loadingExtra, setLoadingExtra] = useState(true);

  const [blockedDates, setBlockedDates] = useState<BlockedDateItem[]>([]);
  const [blockedSlots, setBlockedSlots] = useState<BlockedSlotItem[]>([]);
  const [specialOverrides, setSpecialOverrides] = useState<SpecialDateOverrideItem[]>([]);
  const [annualHolidays, setAnnualHolidays] = useState<AnnualHolidayItem[]>([]);
  const [vacationPeriods, setVacationPeriods] = useState<VacationPeriodItem[]>([]);
  const [conflicts, setConflicts] = useState<AvailabilityConflictItem[]>([]);

  // Copy schedule dialog state
  const [copySourceDay, setCopySourceDay] = useState<number | null>(null);
  const [copyTargets, setCopyTargets] = useState<number[]>([]);

  // Special date override form state
  const [overrideForm, setOverrideForm] = useState<{
    overrideDate: string;
    mode: 'blocked' | 'custom_hours';
    category: 'blocked' | 'holiday' | 'vacation' | 'custom';
    label: string;
    reason: string;
    sessions: TimeRange[];
    breaks: BreakRange[];
  }>({
    overrideDate: todayNairobi,
    mode: 'blocked',
    category: 'holiday',
    label: '',
    reason: '',
    sessions: [{ start: '10:00', end: '14:00' }],
    breaks: [],
  });
  const [savingOverride, setSavingOverride] = useState(false);

  // Specific blocked time slot state
  const [slotBlockForm, setSlotBlockForm] = useState({
    slotDate: todayNairobi,
    startTime: '12:00',
    endTime: '13:00',
    reason: '',
  });
  const [savingSlotBlock, setSavingSlotBlock] = useState(false);

  // Annual holiday form state
  const [holidayForm, setHolidayForm] = useState({
    month: 12,
    day: 25,
    name: '',
    reason: '',
  });
  const [savingHoliday, setSavingHoliday] = useState(false);

  // Vacation period form state
  const [vacationForm, setVacationForm] = useState({
    name: '',
    startDate: todayNairobi,
    endDate: todayNairobi,
    reason: '',
  });
  const [savingVacation, setSavingVacation] = useState(false);

  // Preview client booking calendar state
  const [showPreview, setShowPreview] = useState(false);
  const [previewMonth, setPreviewMonth] = useState(todayNairobi.slice(0, 7));
  const [previewDates, setPreviewDates] = useState<
    Array<{
      date: string;
      available: boolean;
      availableSlotCount: number;
      reason?: string;
      overrideLabel?: string;
    }>
  >([]);
  const [previewOnlineEnabled, setPreviewOnlineEnabled] = useState(true);
  const [previewDisabledMessage, setPreviewDisabledMessage] = useState<string | undefined>();
  const [previewSelectedDate, setPreviewSelectedDate] = useState('');
  const [previewSlots, setPreviewSlots] = useState<
    Array<{ startTime: string; endTime: string; available: boolean; reason?: string }>
  >([]);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [loadingPreviewSlots, setLoadingPreviewSlots] = useState(false);

  const weekly = form.weeklySchedule || buildInitialWeekly(settings);

  const applyServerPayload = useCallback(
    (data: {
      settings?: DashboardSettings;
      blockedDates?: BlockedDateItem[];
      blockedSlots?: BlockedSlotItem[];
      specialOverrides?: SpecialDateOverrideItem[];
      annualHolidays?: AnnualHolidayItem[];
      vacationPeriods?: VacationPeriodItem[];
      conflicts?: AvailabilityConflictItem[];
    }) => {
      if (data.settings) {
        setForm({
          ...data.settings,
          bookingIntervalMinutes: data.settings.bookingIntervalMinutes || 30,
          onlineBookingEnabled: data.settings.onlineBookingEnabled !== false,
          onlineBookingDisabledMessage:
            data.settings.onlineBookingDisabledMessage ||
            'Online consultations are temporarily paused. Please contact us on WhatsApp or check back soon.',
          weeklySchedule: buildInitialWeekly(data.settings),
        });
        setCustomDurationMode(!DURATION_PRESETS.includes(data.settings.slotDuration || 30));
      }
      if (data.blockedDates) setBlockedDates(data.blockedDates);
      if (data.blockedSlots) setBlockedSlots(data.blockedSlots);
      if (data.specialOverrides) setSpecialOverrides(data.specialOverrides);
      if (data.annualHolidays) setAnnualHolidays(data.annualHolidays);
      if (data.vacationPeriods) setVacationPeriods(data.vacationPeriods);
      if (data.conflicts) setConflicts(data.conflicts);
    },
    []
  );

  const loadAvailabilityData = useCallback(async () => {
    setLoadingExtra(true);
    try {
      const res = await fetch('/api/admin/availability', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        applyServerPayload(data);
      }
    } catch {
      onToast('error', 'Failed to load full availability rules.');
    } finally {
      setLoadingExtra(false);
    }
  }, [applyServerPayload, onToast]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/admin/availability', { cache: 'no-store' });
        const data = await res.json();
        if (active && res.ok && data.ok) {
          applyServerPayload(data);
        }
      } catch {
        if (active) {
          onToast('error', 'Failed to load full availability rules.');
        }
      } finally {
        if (active) {
          setLoadingExtra(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [applyServerPayload, onToast]);

  const updateDaySchedule = (dayId: number, updater: (prev: DaySchedule) => DaySchedule) => {
    setForm((prev) => {
      const currentWeekly = prev.weeklySchedule || buildInitialWeekly(prev);
      const key = String(dayId);
      const existing = currentWeekly[key] || {
        enabled: false,
        sessions: [{ start: '09:00', end: '17:00' }],
        breaks: [],
      };
      return {
        ...prev,
        weeklySchedule: {
          ...currentWeekly,
          [key]: updater(existing),
        },
      };
    });
  };

  const handleOpenCopy = (dayId: number) => {
    setCopySourceDay(dayId);
    setCopyTargets([]);
  };

  const handleConfirmCopy = () => {
    if (copySourceDay === null || copyTargets.length === 0) {
      setCopySourceDay(null);
      return;
    }
    const source = weekly[String(copySourceDay)];
    if (!source) return;
    setForm((prev) => {
      const nextWeekly: WeeklySchedule = { ...(prev.weeklySchedule || {}) };
      for (const targetId of copyTargets) {
        nextWeekly[String(targetId)] = {
          enabled: source.enabled,
          sessions: source.sessions.map((s) => ({ ...s })),
          breaks: source.breaks.map((b) => ({ ...b })),
        };
      }
      return { ...prev, weeklySchedule: nextWeekly };
    });
    const srcName = DAYS_MON_FIRST.find((d) => d.id === copySourceDay)?.name || 'Day';
    onToast('success', `Copied ${srcName}'s schedule to ${copyTargets.length} day(s). Click Save to apply.`);
    setCopySourceDay(null);
    setCopyTargets([]);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const workingDays = Object.entries(weekly)
        .filter(([, cfg]) => cfg.enabled)
        .map(([k]) => Number(k))
        .sort((a, b) => a - b);

      const res = await fetch('/api/admin/availability', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          workingDays,
          weeklySchedule: weekly,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Failed to save availability settings.');
      } else {
        applyServerPayload(data);
        const conflictCount = Array.isArray(data.conflicts) ? data.conflicts.length : 0;
        if (conflictCount > 0) {
          onToast(
            'success',
            `Saved! Warning: ${conflictCount} existing appointment(s) fall outside the new schedule.`
          );
        } else {
          onToast('success', 'Availability settings saved. Public booking calendar updated immediately.');
        }
        await onRefreshData();
      }
    } catch {
      onToast('error', 'Network error while saving availability settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPrevious = async () => {
    setResetting(true);
    try {
      const res = await fetch('/api/admin/availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_previous' }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Could not restore previous schedule.');
      } else {
        applyServerPayload(data);
        onToast('success', 'Previous availability schedule restored.');
        await onRefreshData();
      }
    } finally {
      setResetting(false);
    }
  };

  const handleToggleOnlineBooking = async (enabled: boolean) => {
    setTogglingOnline(true);
    try {
      const res = await fetch('/api/admin/availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle_online_booking',
          enabled,
          message: form.onlineBookingDisabledMessage,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Failed to update online booking status.');
      } else {
        applyServerPayload(data);
        onToast(
          'success',
          enabled
            ? 'Online client booking is now ENABLED.'
            : 'Online client booking is now PAUSED for visitors.'
        );
        await onRefreshData();
      }
    } finally {
      setTogglingOnline(false);
    }
  };

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOverride(true);
    try {
      const res = await fetch('/api/admin/availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upsert_override',
          ...overrideForm,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Could not save special date.');
      } else {
        applyServerPayload(data);
        onToast('success', `Saved special availability for ${overrideForm.overrideDate}.`);
        setOverrideForm((prev) => ({ ...prev, label: '', reason: '' }));
        await onRefreshData();
      }
    } finally {
      setSavingOverride(false);
    }
  };

  const handleDeleteOverride = async (id: string) => {
    const res = await fetch('/api/admin/availability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_override', id }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      applyServerPayload(data);
      onToast('success', 'Special date override removed.');
      await onRefreshData();
    } else {
      onToast('error', data.error || 'Failed to remove special date.');
    }
  };

  const handleEditOverride = (item: SpecialDateOverrideItem) => {
    setOverrideForm({
      overrideDate: item.overrideDate,
      mode: item.mode,
      category: item.category,
      label: item.label,
      reason: item.reason || '',
      sessions:
        item.sessions && item.sessions.length > 0
          ? item.sessions.map((s) => ({ ...s }))
          : [{ start: '10:00', end: '14:00' }],
      breaks: (item.breaks || []).map((b) => ({ ...b })),
    });
  };

  const handleAddSlotBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSlotBlock(true);
    try {
      const res = await fetch('/api/admin/blocked-dates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'slot', ...slotBlockForm }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Failed to block hours.');
      } else {
        onToast('success', `Blocked ${slotBlockForm.startTime}–${slotBlockForm.endTime} on ${slotBlockForm.slotDate}.`);
        setSlotBlockForm((prev) => ({ ...prev, reason: '' }));
        await loadAvailabilityData();
        await onRefreshData();
      }
    } finally {
      setSavingSlotBlock(false);
    }
  };

  const handleDeleteSlotBlock = async (id: string) => {
    const res = await fetch(`/api/admin/blocked-dates?type=slot&id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      onToast('success', 'Blocked time slot removed.');
      await loadAvailabilityData();
      await onRefreshData();
    } else {
      onToast('error', data.error || 'Could not remove blocked time slot.');
    }
  };

  const handleDeleteLegacyBlockedDate = async (id: string) => {
    const res = await fetch(`/api/admin/blocked-dates?type=date&id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      onToast('success', 'Blocked date removed.');
      await loadAvailabilityData();
      await onRefreshData();
    } else {
      onToast('error', data.error || 'Could not remove blocked date.');
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingHoliday(true);
    try {
      const res = await fetch('/api/admin/availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add_holiday', ...holidayForm }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Could not save annual holiday.');
      } else {
        applyServerPayload(data);
        onToast('success', `Added annual holiday: ${holidayForm.name}.`);
        setHolidayForm((prev) => ({ ...prev, name: '', reason: '' }));
        await onRefreshData();
      }
    } finally {
      setSavingHoliday(false);
    }
  };

  const handleDeleteHoliday = async (id: string) => {
    const res = await fetch('/api/admin/availability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_holiday', id }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      applyServerPayload(data);
      onToast('success', 'Annual holiday removed.');
      await onRefreshData();
    }
  };

  const handleAddVacation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingVacation(true);
    try {
      const res = await fetch('/api/admin/availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add_vacation', ...vacationForm }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Could not add vacation period.');
      } else {
        applyServerPayload(data);
        onToast('success', `Added vacation period: ${vacationForm.name}.`);
        setVacationForm({ name: '', startDate: todayNairobi, endDate: todayNairobi, reason: '' });
        await onRefreshData();
      }
    } finally {
      setSavingVacation(false);
    }
  };

  const handleDeleteVacation = async (id: string) => {
    const res = await fetch('/api/admin/availability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_vacation', id }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      applyServerPayload(data);
      onToast('success', 'Vacation period removed.');
      await onRefreshData();
    }
  };

  const loadPreviewMonth = useCallback(async (ym: string) => {
    setLoadingPreview(true);
    try {
      const res = await fetch(`/api/appointments/availability?month=${encodeURIComponent(ym)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.ok) {
        setPreviewDates(data.dates || []);
        setPreviewOnlineEnabled(data.onlineBookingEnabled !== false);
        setPreviewDisabledMessage(data.onlineBookingDisabledMessage);
      }
    } finally {
      setLoadingPreview(false);
    }
  }, []);

  const loadPreviewDateSlots = useCallback(async (date: string) => {
    setPreviewSelectedDate(date);
    setLoadingPreviewSlots(true);
    try {
      const res = await fetch(`/api/appointments/availability?date=${encodeURIComponent(date)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.ok) {
        setPreviewSlots(data.slots || []);
      }
    } finally {
      setLoadingPreviewSlots(false);
    }
  }, []);

  const openClientPreview = () => {
    setShowPreview(true);
    setPreviewSelectedDate('');
    setPreviewSlots([]);
    void loadPreviewMonth(previewMonth);
  };

  const previewCells = useMemo(() => {
    const [y, m] = previewMonth.split('-').map(Number);
    const firstWeekday = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    return [
      ...Array.from({ length: firstWeekday }, (_, i) => ({ key: `blank-${i}`, entry: null as (typeof previewDates)[number] | null })),
      ...previewDates.map((entry) => ({ key: entry.date, entry })),
    ];
  }, [previewMonth, previewDates]);

  const onlineEnabled = form.onlineBookingEnabled !== false;

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header & Global Online Booking Toggle */}
      <div
        className={`rounded-2xl border p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ${
          onlineEnabled
            ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
            : 'border-amber-500/40 bg-amber-500/[0.08]'
        }`}
      >
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-lg font-extrabold text-white">Appointment Availability Settings</h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wider ${
                onlineEnabled
                  ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                  : 'bg-amber-500/20 border border-amber-500/40 text-amber-200'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${onlineEnabled ? 'bg-emerald-400' : 'bg-amber-400'}`}
              />
              {onlineEnabled ? 'Online Booking Enabled' : 'Online Booking Disabled'}
            </span>
          </div>
          <p className="text-xs text-zinc-300">
            Configure working days, custom sessions, breaks, holidays, and booking intervals in{' '}
            <strong className="text-white">Africa/Nairobi (EAT)</strong>. Changes take effect immediately on the public booking page.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openClientPreview}
            className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-black/50 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/10 cursor-pointer"
          >
            <Eye className="h-4 w-4 text-[#C4A5FF]" />
            <span>Preview Client Booking Calendar</span>
          </button>
          <button
            type="button"
            disabled={togglingOnline}
            onClick={() => void handleToggleOnlineBooking(!onlineEnabled)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold cursor-pointer disabled:opacity-50 ${
              onlineEnabled
                ? 'border border-amber-500/40 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                : 'bg-emerald-600 text-white hover:bg-emerald-500'
            }`}
          >
            <Power className="h-4 w-4" />
            <span>
              {togglingOnline
                ? 'Updating...'
                : onlineEnabled
                ? 'Disable Online Booking'
                : 'Enable Online Booking'}
            </span>
          </button>
        </div>
      </div>

      {/* Paused message input when disabled */}
      {!onlineEnabled && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.04] p-4 space-y-2">
          <label className="block text-xs font-bold uppercase tracking-wider text-amber-200">
            Message Shown to Visitors While Online Booking Is Paused
          </label>
          <input
            type="text"
            value={form.onlineBookingDisabledMessage || ''}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, onlineBookingDisabledMessage: e.target.value }))
            }
            placeholder="Online consultations are temporarily paused..."
            className="w-full rounded-xl border border-amber-500/30 bg-black/60 px-3.5 py-2.5 text-xs text-white"
          />
          <p className="text-[11px] text-amber-200/70">
            Click &ldquo;Save Availability Settings&rdquo; below to update this notice. Existing confirmed appointments are NOT affected.
          </p>
        </div>
      )}

      {/* Existing Appointments Conflict Warning */}
      {conflicts.length > 0 && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/[0.08] p-5 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-rose-300 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-extrabold text-rose-200">
                {conflicts.length} Existing Appointment{conflicts.length === 1 ? '' : 's'} Outside Current Schedule
              </h3>
              <p className="text-xs text-rose-100/80 mt-0.5">
                These appointments were safely preserved (not deleted or cancelled). Please contact the clients or reschedule them if needed.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
            {conflicts.map((c) => (
              <div
                key={c.appointmentId}
                className="rounded-xl border border-rose-500/25 bg-black/50 p-3 flex items-start justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-[#C4A5FF]">
                      {c.referenceNumber}
                    </span>
                    <span className="text-xs font-bold text-white truncate">{c.clientName}</span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-zinc-200">
                      {c.status}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-zinc-300">
                    {c.appointmentDate} · {c.startTime}–{c.endTime} EAT
                  </p>
                  <p className="text-[11px] text-rose-300">{c.reason}</p>
                  {(c.clientPhone || c.clientEmail) && (
                    <p className="text-[10px] text-zinc-400 truncate">
                      {c.clientPhone} {c.clientEmail && !c.clientEmail.endsWith('.invalid') ? `· ${c.clientEmail}` : ''}
                    </p>
                  )}
                </div>
                {onOpenAppointmentById && (
                  <button
                    type="button"
                    onClick={() => onOpenAppointmentById(c.appointmentId)}
                    className="shrink-0 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-white/20 cursor-pointer"
                  >
                    Review
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Weekly Schedule & Consultation Rules Form */}
      <form onSubmit={handleSaveSettings} className="space-y-6">
        {/* Weekly Working Days */}
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#C4A5FF]" />
                <span>Weekly Working Days &amp; Custom Hours</span>
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                Enable or disable each day, add multiple sessions (e.g. morning + afternoon), configure lunch/short breaks, or copy one day to others.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {DAYS_MON_FIRST.map((day) => {
              const cfg = weekly[String(day.id)] || {
                enabled: false,
                sessions: [{ start: '09:00', end: '17:00' }],
                breaks: [],
              };
              return (
                <div
                  key={day.id}
                  className={`rounded-xl border p-4 transition-colors ${
                    cfg.enabled
                      ? 'border-white/15 bg-black/45'
                      : 'border-white/5 bg-black/20 opacity-80'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={cfg.enabled}
                        onClick={() =>
                          updateDaySchedule(day.id, (prev) => ({ ...prev, enabled: !prev.enabled }))
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                          cfg.enabled ? 'bg-[#7137D8]' : 'bg-zinc-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                            cfg.enabled ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                      <div>
                        <span className="text-sm font-extrabold text-white">{day.name}</span>
                        <span
                          className={`ml-2 text-[11px] font-bold ${
                            cfg.enabled ? 'text-emerald-400' : 'text-zinc-500'
                          }`}
                        >
                          {cfg.enabled ? 'Available' : 'Unavailable'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {cfg.enabled && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              updateDaySchedule(day.id, (prev) => ({
                                ...prev,
                                sessions: [...prev.sessions, { start: '13:00', end: '17:00' }],
                              }))
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 hover:bg-white/10 cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Add Working Period</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateDaySchedule(day.id, (prev) => ({
                                ...prev,
                                breaks: [
                                  ...prev.breaks,
                                  { start: '12:00', end: '13:00', label: 'Lunch break' },
                                ],
                              }))
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                          >
                            <Coffee className="h-3 w-3" />
                            <span>Add Break</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenCopy(day.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#7137D8]/40 bg-[#7137D8]/15 px-2.5 py-1.5 text-[11px] font-bold text-[#C4A5FF] hover:bg-[#7137D8]/25 cursor-pointer"
                      >
                        <Copy className="h-3 w-3" />
                        <span>Copy Schedule</span>
                      </button>
                    </div>
                  </div>

                  {cfg.enabled && (
                    <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-white/10">
                      {/* Working Sessions */}
                      <div className="space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                          Working Sessions
                        </p>
                        {cfg.sessions.map((session, sIdx) => (
                          <div key={sIdx} className="flex flex-wrap items-center gap-2">
                            <input
                              type="time"
                              value={session.start}
                              onChange={(e) =>
                                updateDaySchedule(day.id, (prev) => ({
                                  ...prev,
                                  sessions: prev.sessions.map((s, i) =>
                                    i === sIdx ? { ...s, start: e.target.value } : s
                                  ),
                                }))
                              }
                              className="rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-xs font-mono text-white"
                            />
                            <span className="text-xs text-zinc-500">to</span>
                            <input
                              type="time"
                              value={session.end}
                              onChange={(e) =>
                                updateDaySchedule(day.id, (prev) => ({
                                  ...prev,
                                  sessions: prev.sessions.map((s, i) =>
                                    i === sIdx ? { ...s, end: e.target.value } : s
                                  ),
                                }))
                              }
                              className="rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-xs font-mono text-white"
                            />
                            {cfg.sessions.length > 1 && (
                              <button
                                type="button"
                                aria-label="Remove working period"
                                onClick={() =>
                                  updateDaySchedule(day.id, (prev) => ({
                                    ...prev,
                                    sessions: prev.sessions.filter((_, i) => i !== sIdx),
                                  }))
                                }
                                className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {session.end <= session.start && (
                              <span className="text-[11px] font-bold text-rose-400">
                                End must be after start
                              </span>
                            )}
                          </div>
                        ))}
                      </div>

                      {/* Breaks */}
                      <div className="space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300/80">
                          Breaks &amp; Unavailable Periods
                        </p>
                        {cfg.breaks.length === 0 ? (
                          <p className="text-[11px] text-zinc-500 italic">No breaks configured.</p>
                        ) : (
                          cfg.breaks.map((brk, bIdx) => (
                            <div key={bIdx} className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                placeholder="e.g. Lunch"
                                value={brk.label || ''}
                                onChange={(e) =>
                                  updateDaySchedule(day.id, (prev) => ({
                                    ...prev,
                                    breaks: prev.breaks.map((b, i) =>
                                      i === bIdx ? { ...b, label: e.target.value } : b
                                    ),
                                  }))
                                }
                                className="w-28 rounded-lg border border-amber-500/25 bg-black px-2.5 py-1.5 text-xs text-white"
                              />
                              <input
                                type="time"
                                value={brk.start}
                                onChange={(e) =>
                                  updateDaySchedule(day.id, (prev) => ({
                                    ...prev,
                                    breaks: prev.breaks.map((b, i) =>
                                      i === bIdx ? { ...b, start: e.target.value } : b
                                    ),
                                  }))
                                }
                                className="rounded-lg border border-amber-500/25 bg-black px-2 py-1.5 text-xs font-mono text-white"
                              />
                              <span className="text-xs text-zinc-500">to</span>
                              <input
                                type="time"
                                value={brk.end}
                                onChange={(e) =>
                                  updateDaySchedule(day.id, (prev) => ({
                                    ...prev,
                                    breaks: prev.breaks.map((b, i) =>
                                      i === bIdx ? { ...b, end: e.target.value } : b
                                    ),
                                  }))
                                }
                                className="rounded-lg border border-amber-500/25 bg-black px-2 py-1.5 text-xs font-mono text-white"
                              />
                              <button
                                type="button"
                                aria-label="Remove break"
                                onClick={() =>
                                  updateDaySchedule(day.id, (prev) => ({
                                    ...prev,
                                    breaks: prev.breaks.filter((_, i) => i !== bIdx),
                                  }))
                                }
                                className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Duration, Intervals & Booking Window Rules */}
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-6 space-y-5">
          <div>
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#C4A5FF]" />
              <span>Duration, Intervals &amp; Booking Rules</span>
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Control slot lengths, start-time intervals (e.g., 8:00 AM, 8:30 AM, 9:00 AM), buffers, and advance booking windows.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
                Default Appointment Duration
              </label>
              <div className="flex gap-2">
                <select
                  value={customDurationMode ? 'custom' : String(form.slotDuration)}
                  onChange={(e) => {
                    if (e.target.value === 'custom') {
                      setCustomDurationMode(true);
                    } else {
                      setCustomDurationMode(false);
                      setForm({ ...form, slotDuration: Number(e.target.value) });
                    }
                  }}
                  className="flex-1 rounded-xl border border-white/15 bg-black px-3 py-2.5 text-sm text-white"
                >
                  <option value="15">15 minutes</option>
                  <option value="30">30 minutes</option>
                  <option value="45">45 minutes</option>
                  <option value="60">60 minutes</option>
                  <option value="90">90 minutes</option>
                  <option value="custom">Custom...</option>
                </select>
                {customDurationMode && (
                  <input
                    type="number"
                    min={10}
                    max={240}
                    value={form.slotDuration}
                    onChange={(e) => setForm({ ...form, slotDuration: Number(e.target.value) })}
                    className="w-24 rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm font-mono text-white"
                    aria-label="Custom duration minutes"
                  />
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
                Booking Intervals
              </label>
              <select
                value={form.bookingIntervalMinutes || 30}
                onChange={(e) =>
                  setForm({ ...form, bookingIntervalMinutes: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-white/15 bg-black px-3 py-2.5 text-sm text-white"
              >
                <option value={15}>Every 15 minutes</option>
                <option value={30}>Every 30 minutes</option>
                <option value={60}>Every 60 minutes</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
                Buffer Time Between Appointments (mins)
              </label>
              <input
                type="number"
                min={0}
                max={180}
                value={form.bufferMinutes}
                onChange={(e) => setForm({ ...form, bufferMinutes: Number(e.target.value) })}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm font-mono text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
                Minimum Advance Notice (hours)
              </label>
              <input
                type="number"
                min={0}
                max={720}
                value={form.minAdvanceHours}
                onChange={(e) => setForm({ ...form, minAdvanceHours: Number(e.target.value) })}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm font-mono text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
                Maximum Advance Booking Window (days)
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={form.maxBookingDays}
                onChange={(e) => setForm({ ...form, maxBookingDays: Number(e.target.value) })}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm font-mono text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
                Timezone
              </label>
              <input
                type="text"
                readOnly
                value="Africa/Nairobi (EAT, UTC+3)"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-zinc-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
            <div>
              <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
                Physical Meeting Location
              </label>
              <input
                type="text"
                value={form.physicalLocation}
                onChange={(e) => setForm({ ...form, physicalLocation: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
                WhatsApp Consultation Number
              </label>
              <input
                type="text"
                value={form.whatsappNumber}
                onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
                Admin Alert Email
              </label>
              <input
                type="email"
                value={form.adminNotificationEmail}
                onChange={(e) => setForm({ ...form, adminNotificationEmail: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
                Official Business Email
              </label>
              <input
                type="email"
                readOnly
                value={form.businessEmail}
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-zinc-400"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-[#7137D8] px-6 py-3 text-xs font-extrabold text-white hover:bg-[#5E28C2] cursor-pointer disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>{saving ? 'Saving Settings...' : 'Save Availability Settings'}</span>
              </button>

              <button
                type="button"
                disabled={resetting || !form.hasPreviousSnapshot}
                onClick={() => void handleResetPrevious()}
                title={
                  form.previousSnapshotSavedAt
                    ? `Restore snapshot saved ${new Date(form.previousSnapshotSavedAt).toLocaleString()}`
                    : 'No previous schedule saved yet'
                }
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-3 text-xs font-bold text-zinc-200 hover:bg-white/10 cursor-pointer disabled:opacity-40"
              >
                <RotateCcw className="h-4 w-4" />
                <span>{resetting ? 'Restoring...' : 'Reset to Previous Schedule'}</span>
              </button>
            </div>
            {form.previousSnapshotSavedAt && (
              <span className="text-[11px] text-zinc-500">
                Previous snapshot: {new Date(form.previousSnapshotSavedAt).toLocaleString()}
              </span>
            )}
          </div>
        </section>
      </form>

      {/* Special Availability & Blocked Dates */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-6 space-y-6">
        <div>
          <h3 className="text-base font-extrabold text-white flex items-center gap-2">
            <CalendarOff className="h-4 w-4 text-[#E5092F]" />
            <span>Special Availability &amp; Blocked Dates</span>
          </h3>
          <p className="text-xs text-zinc-400 mt-1">
            Special-date rules override normal weekly hours. Use them to block full days, set temporary custom hours for a specific date, add annual holidays, or schedule vacations.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Special Date Override / Block Date */}
          <form
            onSubmit={handleSaveOverride}
            className="rounded-xl border border-white/10 bg-black/40 p-4 space-y-3"
          >
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-white">
              Block Date or Set Custom Hours Override
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={overrideForm.overrideDate}
                  onChange={(e) => setOverrideForm({ ...overrideForm, overrideDate: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-black px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">Mode</label>
                <select
                  value={overrideForm.mode}
                  onChange={(e) =>
                    setOverrideForm({
                      ...overrideForm,
                      mode: e.target.value === 'custom_hours' ? 'custom_hours' : 'blocked',
                      category: e.target.value === 'custom_hours' ? 'custom' : 'blocked',
                    })
                  }
                  className="w-full rounded-lg border border-white/15 bg-black px-3 py-2 text-xs text-white"
                >
                  <option value="blocked">Block Entire Day</option>
                  <option value="custom_hours">Custom Working Hours</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">Label *</label>
                <input
                  type="text"
                  required
                  placeholder={overrideForm.mode === 'blocked' ? 'e.g. Jamhuri Day' : 'e.g. Special Half-Day'}
                  value={overrideForm.label}
                  onChange={(e) => setOverrideForm({ ...overrideForm, label: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-black px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">Category</label>
                <select
                  value={overrideForm.category}
                  onChange={(e) =>
                    setOverrideForm({
                      ...overrideForm,
                      category: e.target.value as 'blocked' | 'holiday' | 'vacation' | 'custom',
                    })
                  }
                  className="w-full rounded-lg border border-white/15 bg-black px-3 py-2 text-xs text-white"
                >
                  <option value="blocked">Blocked Date</option>
                  <option value="holiday">Public Holiday</option>
                  <option value="vacation">Vacation</option>
                  <option value="custom">Custom Override</option>
                </select>
              </div>
            </div>

            {overrideForm.mode === 'custom_hours' && (
              <div className="space-y-2 rounded-lg border border-[#7137D8]/30 bg-[#7137D8]/10 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[#C4A5FF]">Custom Sessions</span>
                  <button
                    type="button"
                    onClick={() =>
                      setOverrideForm((prev) => ({
                        ...prev,
                        sessions: [...prev.sessions, { start: '14:00', end: '17:00' }],
                      }))
                    }
                    className="text-[11px] font-bold text-[#C4A5FF] hover:underline cursor-pointer"
                  >
                    + Add Session
                  </button>
                </div>
                {overrideForm.sessions.map((s, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="time"
                      value={s.start}
                      onChange={(e) =>
                        setOverrideForm((prev) => ({
                          ...prev,
                          sessions: prev.sessions.map((row, i) =>
                            i === idx ? { ...row, start: e.target.value } : row
                          ),
                        }))
                      }
                      className="rounded-lg border border-white/15 bg-black px-2 py-1 text-xs font-mono text-white"
                    />
                    <span className="text-xs text-zinc-400">to</span>
                    <input
                      type="time"
                      value={s.end}
                      onChange={(e) =>
                        setOverrideForm((prev) => ({
                          ...prev,
                          sessions: prev.sessions.map((row, i) =>
                            i === idx ? { ...row, end: e.target.value } : row
                          ),
                        }))
                      }
                      className="rounded-lg border border-white/15 bg-black px-2 py-1 text-xs font-mono text-white"
                    />
                    {overrideForm.sessions.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setOverrideForm((prev) => ({
                            ...prev,
                            sessions: prev.sessions.filter((_, i) => i !== idx),
                          }))
                        }
                        className="text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <button
              type="submit"
              disabled={savingOverride}
              className="inline-flex items-center gap-2 rounded-lg bg-[#7137D8] px-4 py-2 text-xs font-bold text-white hover:bg-[#5E28C2] cursor-pointer disabled:opacity-50"
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              <span>
                {savingOverride
                  ? 'Saving...'
                  : overrideForm.mode === 'blocked'
                  ? 'Block Date'
                  : 'Save Special Date'}
              </span>
            </button>
          </form>

          {/* Block Specific Hours on a Date */}
          <form
            onSubmit={handleAddSlotBlock}
            className="rounded-xl border border-white/10 bg-black/40 p-4 space-y-3"
          >
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-white">
              Block Specific Hours on a Date
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={slotBlockForm.slotDate}
                  onChange={(e) => setSlotBlockForm({ ...slotBlockForm, slotDate: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-black px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">Start *</label>
                <input
                  type="time"
                  required
                  value={slotBlockForm.startTime}
                  onChange={(e) => setSlotBlockForm({ ...slotBlockForm, startTime: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-black px-3 py-2 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">End *</label>
                <input
                  type="time"
                  required
                  value={slotBlockForm.endTime}
                  onChange={(e) => setSlotBlockForm({ ...slotBlockForm, endTime: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-black px-3 py-2 text-xs font-mono text-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">Reason</label>
              <input
                type="text"
                placeholder="e.g. Client site visit / team meeting"
                value={slotBlockForm.reason}
                onChange={(e) => setSlotBlockForm({ ...slotBlockForm, reason: e.target.value })}
                className="w-full rounded-lg border border-white/15 bg-black px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              disabled={savingSlotBlock}
              className="inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25 cursor-pointer disabled:opacity-50"
            >
              <Clock className="h-3.5 w-3.5" />
              <span>{savingSlotBlock ? 'Blocking...' : 'Block Hours'}</span>
            </button>

            {blockedSlots.length > 0 && (
              <div className="pt-2 space-y-1.5 max-h-36 overflow-y-auto">
                {blockedSlots.map((bs) => (
                  <div
                    key={bs.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-1.5 text-[11px]"
                  >
                    <span className="font-mono text-zinc-200">
                      {bs.slotDate} · {bs.startTime}–{bs.endTime}{' '}
                      <span className="font-sans text-zinc-400">{bs.reason ? `(${bs.reason})` : ''}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSlotBlock(bs.id)}
                      className="text-rose-300 hover:text-rose-200 cursor-pointer"
                      aria-label="Remove blocked hours"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </form>
        </div>

        {/* Active Special Overrides & Legacy Blocked Dates List */}
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            Configured Special Dates &amp; Blocked Days
          </h4>
          {loadingExtra ? (
            <p className="text-xs text-zinc-500">Loading overrides...</p>
          ) : specialOverrides.length === 0 && blockedDates.length === 0 ? (
            <p className="text-xs text-zinc-500 italic">No special dates or blocked days configured yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {specialOverrides.map((ovr) => (
                <div
                  key={ovr.id}
                  className="rounded-xl border border-white/10 bg-black/40 p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-white">
                        {ovr.overrideDate}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                          ovr.mode === 'blocked'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-[#7137D8]/25 text-[#C4A5FF]'
                        }`}
                      >
                        {ovr.mode === 'blocked' ? 'Blocked' : 'Custom Hours'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-300 truncate">{ovr.label}</p>
                    {ovr.mode === 'custom_hours' && (
                      <p className="font-mono text-[11px] text-emerald-300">
                        {ovr.sessions.map((s) => `${s.start}–${s.end}`).join(', ')} EAT
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleEditOverride(ovr)}
                      className="rounded-lg p-1.5 text-zinc-300 hover:bg-white/10 cursor-pointer"
                      aria-label="Edit Special Date"
                      title="Edit Special Date"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteOverride(ovr.id)}
                      className="rounded-lg p-1.5 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                      aria-label="Delete Special Date"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}

              {blockedDates.map((bd) => (
                <div
                  key={bd.id}
                  className="rounded-xl border border-white/10 bg-black/40 p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-white">{bd.blockedDate}</span>
                      <span className="rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-300">
                        Blocked
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 truncate">{bd.reason || 'Unavailable'}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteLegacyBlockedDate(bd.id)}
                    className="rounded-lg p-1.5 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                    aria-label="Remove blocked date"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Annual Recurring Holidays & Vacation Periods */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2 border-t border-white/10">
          {/* Annual Holidays */}
          <div className="rounded-xl border border-white/10 bg-black/40 p-4 space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-white flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              <span>Annual Recurring Holidays</span>
            </h4>
            <form onSubmit={handleAddHoliday} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <select
                value={holidayForm.month}
                onChange={(e) => setHolidayForm({ ...holidayForm, month: Number(e.target.value) })}
                className="sm:col-span-4 rounded-lg border border-white/15 bg-black px-2 py-2 text-xs text-white"
              >
                {MONTHS.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                max={31}
                required
                value={holidayForm.day}
                onChange={(e) => setHolidayForm({ ...holidayForm, day: Number(e.target.value) })}
                className="sm:col-span-2 rounded-lg border border-white/15 bg-black px-2 py-2 text-xs font-mono text-white"
              />
              <input
                type="text"
                required
                placeholder="e.g. Christmas Day"
                value={holidayForm.name}
                onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })}
                className="sm:col-span-4 rounded-lg border border-white/15 bg-black px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                disabled={savingHoliday}
                className="sm:col-span-2 rounded-lg bg-[#7137D8] px-3 py-2 text-xs font-bold text-white hover:bg-[#5E28C2] cursor-pointer disabled:opacity-50"
              >
                Add
              </button>
            </form>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {annualHolidays.length === 0 ? (
                <p className="text-[11px] text-zinc-500 italic">No annual holidays configured (e.g. 25 Dec, 1 Jan).</p>
              ) : (
                annualHolidays.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-1.5 text-xs"
                  >
                    <span className="text-zinc-200">
                      <span className="font-mono font-bold text-amber-300">
                        {MONTHS[h.month - 1]?.slice(0, 3)} {String(h.day).padStart(2, '0')}
                      </span>{' '}
                      · {h.name}{' '}
                      <span className="text-[10px] text-zinc-500">(every year)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteHoliday(h.id)}
                      className="text-rose-300 hover:text-rose-200 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Vacation Periods */}
          <div className="rounded-xl border border-white/10 bg-black/40 p-4 space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-white flex items-center gap-2">
              <Palmtree className="h-3.5 w-3.5 text-emerald-300" />
              <span>Vacation Periods</span>
            </h4>
            <form onSubmit={handleAddVacation} className="space-y-2">
              <input
                type="text"
                required
                placeholder="e.g. Annual Year-End Break"
                value={vacationForm.name}
                onChange={(e) => setVacationForm({ ...vacationForm, name: e.target.value })}
                className="w-full rounded-lg border border-white/15 bg-black px-3 py-2 text-xs text-white"
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  required
                  value={vacationForm.startDate}
                  onChange={(e) => setVacationForm({ ...vacationForm, startDate: e.target.value })}
                  className="flex-1 rounded-lg border border-white/15 bg-black px-2.5 py-2 text-xs text-white"
                />
                <span className="text-xs text-zinc-500">to</span>
                <input
                  type="date"
                  required
                  value={vacationForm.endDate}
                  onChange={(e) => setVacationForm({ ...vacationForm, endDate: e.target.value })}
                  className="flex-1 rounded-lg border border-white/15 bg-black px-2.5 py-2 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={savingVacation}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer disabled:opacity-50"
                >
                  Add
                </button>
              </div>
            </form>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {vacationPeriods.length === 0 ? (
                <p className="text-[11px] text-zinc-500 italic">No vacation periods scheduled.</p>
              ) : (
                vacationPeriods.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-1.5 text-xs"
                  >
                    <span className="text-zinc-200 truncate">
                      <span className="font-bold text-emerald-300">{v.name}</span>{' '}
                      <span className="font-mono text-[11px] text-zinc-400">
                        ({v.startDate} → {v.endDate})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteVacation(v.id)}
                      className="text-rose-300 hover:text-rose-200 cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Copy Schedule Modal */}
      {copySourceDay !== null && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121218] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white">
                Copy {DAYS_MON_FIRST.find((d) => d.id === copySourceDay)?.name}&apos;s Schedule
              </h3>
              <button
                type="button"
                onClick={() => setCopySourceDay(null)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              Select the days you want to copy this day&apos;s toggle status, working sessions, and breaks to:
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {DAYS_MON_FIRST.filter((d) => d.id !== copySourceDay).map((d) => {
                const checked = copyTargets.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() =>
                      setCopyTargets((prev) =>
                        prev.includes(d.id) ? prev.filter((x) => x !== d.id) : [...prev, d.id]
                      )
                    }
                    className={`rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer ${
                      checked
                        ? 'border-[#7137D8] bg-[#7137D8] text-white'
                        : 'border-white/15 bg-white/5 text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    {d.name}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() =>
                  setCopyTargets(
                    DAYS_MON_FIRST.filter((d) => d.id !== copySourceDay && d.id >= 1 && d.id <= 5).map(
                      (d) => d.id
                    )
                  )
                }
                className="text-xs font-bold text-[#C4A5FF] hover:underline cursor-pointer"
              >
                Select Weekdays
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCopySourceDay(null)}
                  className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-zinc-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCopy}
                  disabled={copyTargets.length === 0}
                  className="rounded-xl bg-[#7137D8] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#5E28C2] disabled:opacity-40 cursor-pointer"
                >
                  Apply Copy
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Preview Client Booking Calendar Modal */}
      {showPreview && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#121218] p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-extrabold text-white">
                  Preview Client Booking Calendar
                </h3>
                <p className="text-xs text-zinc-400">
                  Live output from the public availability API (saved settings, Africa/Nairobi EAT).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPreview(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!previewOnlineEnabled && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/15 p-3 text-xs text-amber-200 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  Online bookings are currently paused: &ldquo;{previewDisabledMessage || 'Temporarily unavailable.'}&rdquo;
                </span>
              </div>
            )}

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  const next = shiftYearMonth(previewMonth, -1);
                  setPreviewMonth(next);
                  void loadPreviewMonth(next);
                }}
                className="rounded-lg border border-white/15 bg-white/5 p-2 text-white hover:bg-white/10 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-sm font-extrabold text-white">{previewMonth}</span>
              <button
                type="button"
                onClick={() => {
                  const next = shiftYearMonth(previewMonth, 1);
                  setPreviewMonth(next);
                  void loadPreviewMonth(next);
                }}
                className="rounded-lg border border-white/15 bg-white/5 p-2 text-white hover:bg-white/10 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-bold uppercase text-zinc-400">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            {loadingPreview ? (
              <p className="py-8 text-center text-xs text-zinc-400">Loading live schedule...</p>
            ) : (
              <div className="grid grid-cols-7 gap-1.5">
                {previewCells.map((cell) => {
                  if (!cell.entry) return <div key={cell.key} className="h-12" />;
                  const e = cell.entry;
                  const active = previewSelectedDate === e.date;
                  return (
                    <button
                      key={e.date}
                      type="button"
                      disabled={!e.available}
                      title={e.reason || e.overrideLabel || `${e.availableSlotCount} open`}
                      onClick={() => void loadPreviewDateSlots(e.date)}
                      className={`h-12 rounded-lg border flex flex-col items-center justify-center text-xs font-bold ${
                        !e.available
                          ? 'border-white/5 bg-white/[0.02] text-zinc-600 line-through cursor-not-allowed'
                          : active
                          ? 'border-[#7137D8] bg-[#7137D8] text-white cursor-pointer'
                          : 'border-white/15 bg-black/40 text-white hover:border-[#7137D8] cursor-pointer'
                      }`}
                    >
                      <span className="font-mono">{Number(e.date.split('-')[2])}</span>
                      {e.available && (
                        <span className={`text-[9px] ${active ? 'text-white' : 'text-emerald-400'}`}>
                          {e.availableSlotCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {previewSelectedDate && (
              <div className="rounded-xl border border-white/10 bg-black/40 p-4 space-y-2.5">
                <p className="text-xs font-bold text-white flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <span>Available Slots for {previewSelectedDate} (EAT)</span>
                </p>
                {loadingPreviewSlots ? (
                  <p className="text-xs text-zinc-400">Checking slots...</p>
                ) : previewSlots.filter((s) => s.available).length === 0 ? (
                  <p className="text-xs text-zinc-400">No open slots available.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {previewSlots
                      .filter((s) => s.available)
                      .map((s) => (
                        <span
                          key={s.startTime}
                          className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-mono font-bold text-emerald-200"
                        >
                          {s.startTime}–{s.endTime}
                        </span>
                      ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
