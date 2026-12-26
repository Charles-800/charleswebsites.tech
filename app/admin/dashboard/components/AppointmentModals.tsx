'use client';

import React, { useMemo, useState } from 'react';
import {
  X,
  Check,
  XCircle,
  CalendarClock,
  CheckCircle2,
  Ban,
  Trash2,
  Save,
  Video,
  MapPin,
  Phone,
  Plus,
  Copy,
  ExternalLink,
  RefreshCw,
  Mail,
  Bell,
  Pencil,
  Send,
  MessageSquare,
  UserCheck,
  Globe,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import type {
  AppointmentStatus,
  DashboardAdmin,
  DashboardAppointment,
  DashboardService,
  MeetingMethod,
  NotificationPreference,
  SmsStatusInfo,
} from '../types';

function isValidMeetUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  const lower = trimmed.toLowerCase();
  if (
    !trimmed ||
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
    if (parsed.hostname === 'meet.google.com') {
      return /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}(\/)?$/i.test(parsed.pathname);
    }
    return true;
  } catch {
    return false;
  }
}

function getEffectiveMethod(app: DashboardAppointment): MeetingMethod {
  if (
    app.meetingMethod === 'google_meet' ||
    app.meetingMethod === 'phone_call' ||
    app.meetingMethod === 'physical'
  ) {
    return app.meetingMethod;
  }
  return app.meetingType === 'physical' ? 'physical' : 'google_meet';
}

function isDisplayableEmail(email?: string | null): boolean {
  if (!email) return false;
  return !email.toLowerCase().endsWith('.invalid');
}

function formatMethodLabel(method: MeetingMethod): string {
  switch (method) {
    case 'phone_call':
      return 'Phone Call';
    case 'physical':
      return 'Physical Meeting';
    default:
      return 'Google Meet';
  }
}

function formatStatusLabel(status?: string, isReminder = false): { text: string; tone: string } {
  switch (status) {
    case 'generated':
      return { text: 'Successfully generated', tone: 'text-emerald-300 border-emerald-500/35 bg-emerald-500/15' };
    case 'sent':
      return {
        text: isReminder ? 'Reminder sent' : 'Sent',
        tone: 'text-emerald-300 border-emerald-500/35 bg-emerald-500/15',
      };
    case 'scheduled':
      return {
        text: 'Reminder scheduled',
        tone: 'text-[#C4A5FF] border-[#7137D8]/40 bg-[#7137D8]/15',
      };
    case 'failed':
      return {
        text: 'Failed – Retry available',
        tone: 'text-rose-300 border-rose-500/35 bg-rose-500/15',
      };
    case 'cancelled':
      return { text: 'Cancelled', tone: 'text-zinc-400 border-zinc-600/40 bg-zinc-500/10' };
    case 'skipped':
      return {
        text: isReminder ? 'Skipped' : 'Skipped',
        tone: 'text-zinc-400 border-zinc-600/40 bg-zinc-500/10',
      };
    case 'not_applicable':
      return { text: 'Not applicable', tone: 'text-zinc-400 border-zinc-600/40 bg-zinc-500/10' };
    default:
      return { text: 'Pending', tone: 'text-amber-300 border-amber-500/35 bg-amber-500/15' };
  }
}

function formatNairobiDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '—';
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

function addMinutesToTime(startTime: string, minutes: number): string {
  const [h, m] = startTime.split(':').map(Number);
  const total = Math.max(0, Math.min(23 * 60 + 59, (h || 0) * 60 + (m || 0) + minutes));
  const eh = Math.floor(total / 60);
  const em = total % 60;
  return `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`;
}

function calcDurationMinutes(startTime: string, endTime: string): number {
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  const diff = (eh || 0) * 60 + (em || 0) - ((sh || 0) * 60 + (sm || 0));
  return diff > 0 ? diff : 30;
}

export function AppointmentDetailModal({
  appointment,
  services,
  admins,
  smsStatus,
  googleAccessToken,
  onClose,
  onAction,
  onOpenRejectDialog,
  onOpenRescheduleDialog,
  onToast,
}: {
  appointment: DashboardAppointment;
  services?: DashboardService[];
  admins?: DashboardAdmin[];
  smsStatus?: SmsStatusInfo;
  googleAccessToken?: string | null;
  onClose: () => void;
  onAction: (
    id: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => Promise<void>;
  onOpenRejectDialog: (app: DashboardAppointment) => void;
  onOpenRescheduleDialog: (app: DashboardAppointment) => void;
  onToast?: (type: 'success' | 'error', msg: string) => void;
}) {
  const method = getEffectiveMethod(appointment);
  const isManual = appointment.appointmentSource === 'admin_manual';
  const activeMeetUrl = appointment.googleMeetLink || appointment.meetingLink;
  const hasRealMeet = method === 'google_meet' && isValidMeetUrl(activeMeetUrl);

  const [notes, setNotes] = useState(appointment.adminNotes || '');
  const [meetingLinkInput, setMeetingLinkInput] = useState(hasRealMeet ? activeMeetUrl || '' : '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [manualChannel, setManualChannel] = useState<'email' | 'sms' | 'both'>('email');
  const [manualNotifyBusy, setManualNotifyBusy] = useState<'confirmation' | 'reminder' | null>(null);

  const [editForm, setEditForm] = useState({
    fullName: appointment.client?.fullName || '',
    email: isDisplayableEmail(appointment.client?.email) ? appointment.client?.email || '' : '',
    phone: appointment.client?.phone || '',
    company: appointment.client?.company || '',
    appointmentTitle: appointment.appointmentTitle || appointment.serviceName || '',
    serviceId: appointment.serviceId,
    appointmentDate: appointment.appointmentDate,
    startTime: appointment.startTime,
    endTime: appointment.endTime,
    meetingMethod: method,
    meetingLocation: appointment.meetingLocation || '',
    projectDescription: appointment.projectDescription || '',
    adminNotes: appointment.adminNotes || '',
    status: appointment.status,
    notificationPreference: (appointment.notificationPreference || 'both') as NotificationPreference,
    smsConsent: Boolean(appointment.smsConsent),
  });

  const adminLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of admins || []) {
      map.set(a.id, a.fullName || a.username || a.email);
    }
    return map;
  }, [admins]);

  const creatorLabel = appointment.createdByAdminId
    ? adminLookup.get(appointment.createdByAdminId) || appointment.createdByAdminId
    : isManual
    ? 'Administrator'
    : 'Client Self-Service';
  const updaterLabel = appointment.updatedByAdminId
    ? adminLookup.get(appointment.updatedByAdminId) || appointment.updatedByAdminId
    : null;

  const handleCopy = async () => {
    if (!hasRealMeet || !activeMeetUrl) return;
    try {
      await navigator.clipboard.writeText(activeMeetUrl);
      setCopiedLink(true);
      onToast?.('success', 'Google Meet link copied to clipboard.');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {}
  };

  const run = async (payload: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      await onAction(appointment.id, payload, msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editForm.fullName.trim() || !editForm.appointmentTitle.trim()) {
      onToast?.('error', 'Client name and appointment title are required.');
      return;
    }
    setBusy(true);
    try {
      await onAction(
        appointment.id,
        {
          action: 'edit',
          ...editForm,
        },
        `Updated ${appointment.referenceNumber} (synced with Google Calendar if linked).`
      );
      setEditing(false);
    } finally {
      setBusy(false);
    }
  };

  const handleManualNotify = async (kind: 'confirmation' | 'reminder') => {
    setManualNotifyBusy(kind);
    try {
      const res = await fetch(`/api/admin/appointments/${encodeURIComponent(appointment.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: kind === 'confirmation' ? 'send_confirmation' : 'send_reminder',
          channel: manualChannel,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast?.('error', data.error || 'Could not send notification.');
      } else {
        const parts: string[] = [];
        const r = data.notificationResults || {};
        if (r.email) {
          parts.push(
            r.email.sent
              ? 'Email sent'
              : `Email ${r.email.skipped ? 'skipped' : 'failed'}: ${r.email.error || ''}`
          );
        }
        if (r.sms) {
          parts.push(
            r.sms.sent
              ? 'SMS sent'
              : `SMS ${r.sms.skipped ? 'skipped' : 'failed'}: ${r.sms.error || ''}`
          );
        }
        const allOk =
          (!r.email || r.email.sent) && (!r.sms || r.sms.sent);
        onToast?.(allOk ? 'success' : 'error', parts.join(' · ') || 'Notification processed.');
        await onAction(appointment.id, { _refreshOnly: true }, '');
      }
    } finally {
      setManualNotifyBusy(null);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      const headers: Record<string, string> = {};
      if (googleAccessToken) {
        headers.Authorization = `Bearer ${googleAccessToken}`;
      }
      const res = await fetch(
        `/api/admin/appointments/${encodeURIComponent(appointment.id)}?confirm=true`,
        {
          method: 'DELETE',
          headers,
        }
      );
      if (res.ok) {
        onClose();
        await onAction(appointment.id, { _refreshOnly: true }, 'Appointment deleted permanently.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-white/15 bg-[#121218] p-6 sm:p-8 text-white shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="font-mono text-xs font-bold text-[#C4A5FF]">
                {appointment.referenceNumber}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                  isManual
                    ? 'border-[#7137D8]/50 bg-[#7137D8]/20 text-[#D7C2FF]'
                    : 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                }`}
              >
                {isManual ? <UserCheck className="h-3 w-3" /> : <Globe className="h-3 w-3" />}
                <span>{isManual ? 'Admin Manual Booking' : 'Client Online Booking'}</span>
              </span>
            </div>
            <h3 className="text-xl font-extrabold mt-0.5 truncate">
              {appointment.appointmentTitle || appointment.client?.fullName || 'Client Consultation'}
            </h3>
            <p className="text-xs text-zinc-400">
              {appointment.client?.fullName} · {appointment.serviceName || appointment.serviceId} ·{' '}
              <span className="font-mono">
                {appointment.appointmentDate} {appointment.startTime}–{appointment.endTime} EAT
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer ${
                editing
                  ? 'border-[#7137D8] bg-[#7137D8] text-white'
                  : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/15'
              }`}
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>{editing ? 'Close Edit' : 'Edit'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/15 bg-white/5 p-2 text-zinc-400 hover:text-white cursor-pointer"
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {editing ? (
          <form onSubmit={handleSaveEdit} className="space-y-4 rounded-2xl border border-[#7137D8]/40 bg-black/50 p-4 text-xs">
            <p className="font-extrabold text-sm text-[#C4A5FF] flex items-center gap-1.5">
              <Pencil className="h-4 w-4" />
              <span>Edit Appointment Details (Updates Existing Google Calendar Event)</span>
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Client Full Name *</label>
                <input
                  type="text"
                  required
                  value={editForm.fullName}
                  onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Appointment Title *</label>
                <input
                  type="text"
                  required
                  value={editForm.appointmentTitle}
                  onChange={(e) => setEditForm({ ...editForm, appointmentTitle: e.target.value })}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Phone Number</label>
                <input
                  type="tel"
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Email Address</label>
                <input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Appointment Date *</label>
                <input
                  type="date"
                  required
                  value={editForm.appointmentDate}
                  onChange={(e) => setEditForm({ ...editForm, appointmentDate: e.target.value })}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Start (EAT) *</label>
                  <input
                    type="time"
                    required
                    value={editForm.startTime}
                    onChange={(e) => setEditForm({ ...editForm, startTime: e.target.value })}
                    className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">End (EAT) *</label>
                  <input
                    type="time"
                    required
                    value={editForm.endTime}
                    onChange={(e) => setEditForm({ ...editForm, endTime: e.target.value })}
                    className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-white"
                  />
                </div>
              </div>
              {services && services.length > 0 && (
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Appointment Type</label>
                  <select
                    value={editForm.serviceId}
                    onChange={(e) => setEditForm({ ...editForm, serviceId: e.target.value })}
                    className="w-full rounded-xl border border-white/15 bg-black px-3 py-2 text-white"
                  >
                    {services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Meeting Method</label>
                <select
                  value={editForm.meetingMethod}
                  onChange={(e) =>
                    setEditForm({ ...editForm, meetingMethod: e.target.value as MeetingMethod })
                  }
                  className="w-full rounded-xl border border-white/15 bg-black px-3 py-2 text-white"
                >
                  <option value="google_meet">Google Meet</option>
                  <option value="phone_call">Phone Call</option>
                  <option value="physical">Physical Meeting</option>
                </select>
              </div>
              {editForm.meetingMethod === 'physical' && (
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-zinc-400 mb-1">Meeting Location</label>
                  <input
                    type="text"
                    value={editForm.meetingLocation}
                    onChange={(e) => setEditForm({ ...editForm, meetingLocation: e.target.value })}
                    placeholder="e.g., Westlands Office, Nairobi"
                    className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-white"
                  />
                </div>
              )}
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Status</label>
                <select
                  value={editForm.status}
                  onChange={(e) =>
                    setEditForm({ ...editForm, status: e.target.value as AppointmentStatus })
                  }
                  className="w-full rounded-xl border border-white/15 bg-black px-3 py-2 text-white"
                >
                  <option value="APPROVED">Confirmed (Approved)</option>
                  <option value="PENDING">Pending</option>
                  <option value="RESCHEDULED">Rescheduled</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Notification Preference</label>
                <select
                  value={editForm.notificationPreference}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      notificationPreference: e.target.value as NotificationPreference,
                    })
                  }
                  className="w-full rounded-xl border border-white/15 bg-black px-3 py-2 text-white"
                >
                  <option value="both">Email &amp; SMS</option>
                  <option value="email">Email Only</option>
                  <option value="sms">SMS Only</option>
                  <option value="none">Do Not Notify</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.smsConsent}
                onChange={(e) => setEditForm({ ...editForm, smsConsent: e.target.checked })}
                className="h-4 w-4 rounded border-white/20 text-[#7137D8]"
              />
              <span>Client has consented to receive SMS notifications</span>
            </label>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Description / Purpose</label>
              <textarea
                rows={2}
                value={editForm.projectDescription}
                onChange={(e) => setEditForm({ ...editForm, projectDescription: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-black/60 p-2.5 text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Internal Admin Notes</label>
              <textarea
                rows={2}
                value={editForm.adminNotes}
                onChange={(e) => setEditForm({ ...editForm, adminNotes: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-black/60 p-2.5 text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#7137D8] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#5E28C2] disabled:opacity-60 cursor-pointer"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                <span>{busy ? 'Saving & Syncing...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* Source & Audit Metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
              <div>
                <span className="text-zinc-500">Created By:</span>{' '}
                <strong className="text-zinc-200">{creatorLabel}</strong>
                <p className="font-mono text-zinc-400 mt-0.5">{formatNairobiDateTime(appointment.createdAt)}</p>
              </div>
              <div>
                <span className="text-zinc-500">Last Modified:</span>{' '}
                <strong className="text-zinc-200">{updaterLabel || '—'}</strong>
                <p className="font-mono text-zinc-400 mt-0.5">{formatNairobiDateTime(appointment.updatedAt)}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
                <p className="text-zinc-400">Email</p>
                <p className="font-semibold text-white mt-0.5 break-all">
                  {isDisplayableEmail(appointment.client?.email)
                    ? appointment.client?.email
                    : 'Not provided'}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
                <p className="text-zinc-400">Phone</p>
                <p className="font-mono font-semibold text-white mt-0.5">
                  {appointment.client?.phone || 'Not provided'}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
                <p className="text-zinc-400">Company</p>
                <p className="font-semibold text-white mt-0.5">
                  {appointment.client?.company || 'Not specified'}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
                <p className="text-zinc-400">SMS Consent / Notification Pref</p>
                <p className="font-semibold text-white mt-0.5 capitalize">
                  {appointment.notificationPreference || 'both'} · SMS Consent:{' '}
                  <span className={appointment.smsConsent ? 'text-emerald-300' : 'text-zinc-400'}>
                    {appointment.smsConsent ? 'Yes' : 'No'}
                  </span>
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/40 p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-zinc-200 flex items-center gap-1.5">
                  {method === 'google_meet' ? (
                    <Video className="h-4 w-4 text-[#C4A5FF]" />
                  ) : method === 'phone_call' ? (
                    <Phone className="h-4 w-4 text-sky-400" />
                  ) : (
                    <MapPin className="h-4 w-4 text-[#E5092F]" />
                  )}
                  {formatMethodLabel(method)}
                </span>
                <span className="rounded-md border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-bold">
                  {appointment.status}
                </span>
              </div>

              {method === 'google_meet' ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-zinc-400">Google Meet Link Status</span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                        formatStatusLabel(
                          hasRealMeet ? 'generated' : appointment.googleMeetStatus || 'pending'
                        ).tone
                      }`}
                    >
                      {
                        formatStatusLabel(
                          hasRealMeet ? 'generated' : appointment.googleMeetStatus || 'pending'
                        ).text
                      }
                    </span>
                  </div>

                  {hasRealMeet && activeMeetUrl ? (
                    <div className="space-y-2 rounded-xl border border-[#7137D8]/35 bg-[#7137D8]/10 p-3">
                      <p className="font-mono text-[11px] text-[#C4A5FF] break-all">{activeMeetUrl}</p>
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={activeMeetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#7137D8] px-3 py-2 text-[11px] font-extrabold text-white hover:bg-[#5E28C2]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>JOIN GOOGLE MEET</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleCopy()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-[11px] font-bold text-white hover:bg-white/15 cursor-pointer"
                        >
                          {copiedLink ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedLink ? 'COPIED' : 'COPY MEETING LINK'}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3">
                      <p className="text-[11px] text-amber-200 leading-relaxed">
                        {appointment.googleMeetError ||
                          'No unique Google Meet link has been generated yet for this appointment.'}
                      </p>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            { action: 'retry_meet' },
                            `Generated Google Meet link for ${appointment.referenceNumber}.`
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#7137D8] px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#5E28C2] disabled:opacity-60 cursor-pointer"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                        <span>Retry Google Meet Generation</span>
                      </button>
                    </div>
                  )}

                  {(appointment.googleCalendarEventId || appointment.googleMeetConferenceId) && (
                    <p className="text-[10px] font-mono text-zinc-500 break-all">
                      {appointment.googleCalendarEventId
                        ? `Calendar Event: ${appointment.googleCalendarEventId}`
                        : ''}
                      {appointment.googleMeetConferenceId
                        ? ` · Conference ID: ${appointment.googleMeetConferenceId}`
                        : ''}
                    </p>
                  )}

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Manual Meet Link Override (optional)
                    </label>
                    <input
                      type="url"
                      value={meetingLinkInput}
                      onChange={(e) => setMeetingLinkInput(e.target.value)}
                      placeholder="https://meet.google.com/abc-defg-hij"
                      className="w-full rounded-lg border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>
              ) : method === 'phone_call' ? (
                <p className="text-zinc-300">
                  Phone consultation on <span className="font-mono text-white">{appointment.client?.phone || 'client phone'}</span> (no Google Meet link generated).
                  {appointment.googleCalendarEventId && (
                    <span className="block text-[10px] font-mono text-zinc-500 mt-1">
                      Calendar Event: {appointment.googleCalendarEventId}
                    </span>
                  )}
                </p>
              ) : (
                <p className="text-zinc-300">
                  {appointment.meetingLocation || 'Office location'} (no Google Meet link generated).
                  {appointment.googleCalendarEventId && (
                    <span className="block text-[10px] font-mono text-zinc-500 mt-1">
                      Calendar Event: {appointment.googleCalendarEventId}
                    </span>
                  )}
                </p>
              )}
            </div>

            {/* Notification & Manual Send Panel */}
            <div className="rounded-xl border border-white/10 bg-black/40 p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-zinc-200 flex items-center gap-1.5">
                  <Bell className="h-4 w-4 text-[#C4A5FF]" />
                  <span>Notifications, SMS &amp; 24-Hour Reminders</span>
                </p>
                <span className="text-[10px] font-mono text-zinc-400">
                  Reminder Due: {formatNairobiDateTime(appointment.reminderScheduledAt)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(
                  [
                    {
                      key: 'admin_confirmation',
                      label: 'Admin Confirmation Email',
                      status: appointment.adminConfirmationEmailStatus,
                      error: appointment.adminConfirmationEmailError,
                      isReminder: false,
                      isSms: false,
                    },
                    {
                      key: 'client_confirmation',
                      label: 'Client Confirmation Email',
                      status: appointment.clientConfirmationEmailStatus,
                      error: appointment.clientConfirmationEmailError,
                      isReminder: false,
                      isSms: false,
                    },
                    {
                      key: 'admin_reminder',
                      label: 'Admin 24h Reminder Email',
                      status: appointment.adminReminderStatus,
                      error: appointment.adminReminderError,
                      sentAt: appointment.adminReminderSentAt,
                      isReminder: true,
                      isSms: false,
                    },
                    {
                      key: 'client_reminder',
                      label: 'Client 24h Reminder Email',
                      status: appointment.clientReminderStatus,
                      error: appointment.clientReminderError,
                      sentAt: appointment.clientReminderSentAt,
                      isReminder: true,
                      isSms: false,
                    },
                    {
                      key: 'sms_confirmation',
                      label: 'Client SMS Confirmation',
                      status: appointment.smsConfirmationStatus,
                      error: appointment.smsConfirmationError,
                      isReminder: false,
                      isSms: true,
                    },
                    {
                      key: 'sms_reminder',
                      label: 'Client SMS Reminder',
                      status: appointment.smsReminderStatus,
                      error: appointment.smsReminderError,
                      isReminder: true,
                      isSms: true,
                    },
                  ] as Array<{
                    key: string;
                    label: string;
                    status?: string;
                    error?: string;
                    sentAt?: string | null;
                    isReminder: boolean;
                    isSms: boolean;
                  }>
                ).map((item) => {
                  const badge = formatStatusLabel(item.status, item.isReminder);
                  const canRetry =
                    !item.isSms &&
                    item.status !== 'sent' &&
                    item.status !== 'cancelled' &&
                    (!item.isReminder ||
                      (appointment.status !== 'CANCELLED' &&
                        appointment.status !== 'REJECTED' &&
                        appointment.status !== 'COMPLETED'));
                  return (
                    <div
                      key={item.key}
                      className="rounded-lg border border-white/10 bg-white/[0.02] p-3 space-y-1.5"
                    >
                      <span className="font-semibold text-zinc-200 flex items-center gap-1 text-[11px]">
                        {item.isSms ? (
                          <MessageSquare className="h-3 w-3 text-zinc-400 shrink-0" />
                        ) : (
                          <Mail className="h-3 w-3 text-zinc-400 shrink-0" />
                        )}
                        {item.label}
                      </span>
                      <span
                        className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${badge.tone}`}
                      >
                        {badge.text}
                      </span>
                      {item.sentAt && (
                        <p className="text-[10px] font-mono text-zinc-400">
                          Sent: {formatNairobiDateTime(item.sentAt)}
                        </p>
                      )}
                      {item.error && (item.status === 'failed' || item.status === 'skipped') && (
                        <p className="text-[10px] text-rose-300/90 break-words">{item.error}</p>
                      )}
                      {canRetry && (item.status === 'failed' || item.status === 'pending') && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void run(
                              { action: 'retry_email', notificationType: item.key },
                              `Sent ${item.label.toLowerCase()} for ${appointment.referenceNumber}.`
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-white/15 disabled:opacity-60 cursor-pointer"
                        >
                          <RefreshCw className="h-2.5 w-2.5" />
                          <span>{item.status === 'failed' ? 'Retry Send' : 'Send Now'}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Manual Send Confirmation / Reminder Bar */}
              <div className="border-t border-white/10 pt-3 flex flex-wrap items-center gap-2">
                <select
                  value={manualChannel}
                  onChange={(e) => setManualChannel(e.target.value as 'email' | 'sms' | 'both')}
                  className="rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-[11px] font-semibold text-white"
                  aria-label="Manual notification channel"
                >
                  <option value="email">Via Email</option>
                  <option value="sms">Via SMS</option>
                  <option value="both">Via Email + SMS</option>
                </select>
                <button
                  type="button"
                  disabled={manualNotifyBusy !== null || busy}
                  onClick={() => void handleManualNotify('confirmation')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#7137D8]/85 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#7137D8] disabled:opacity-60 cursor-pointer"
                >
                  {manualNotifyBusy === 'confirmation' ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Send className="h-3 w-3" />
                  )}
                  <span>Send Confirmation</span>
                </button>
                <button
                  type="button"
                  disabled={
                    manualNotifyBusy !== null ||
                    busy ||
                    appointment.status === 'CANCELLED' ||
                    appointment.status === 'REJECTED'
                  }
                  onClick={() => void handleManualNotify('reminder')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-white/15 disabled:opacity-50 cursor-pointer"
                >
                  {manualNotifyBusy === 'reminder' ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Bell className="h-3 w-3" />
                  )}
                  <span>Send Reminder</span>
                </button>
                {smsStatus && !smsStatus.configured && manualChannel !== 'email' && (
                  <span className="text-[10px] text-amber-300 flex items-center gap-1">
                    <AlertTriangle className="h-3 w-3" />
                    SMS gateway not configured on server.
                  </span>
                )}
              </div>
            </div>

            {appointment.projectDescription && (
              <div className="rounded-xl border border-white/10 bg-black/40 p-4 text-xs space-y-1">
                <p className="font-bold uppercase text-[11px] text-zinc-400">Description / Purpose</p>
                <p className="text-zinc-200 leading-relaxed">{appointment.projectDescription}</p>
              </div>
            )}

            {appointment.additionalNotes && (
              <div className="rounded-xl border border-white/10 bg-black/40 p-4 text-xs space-y-1">
                <p className="font-bold uppercase text-[11px] text-zinc-400">Client Additional Notes</p>
                <p className="text-zinc-200 leading-relaxed">{appointment.additionalNotes}</p>
              </div>
            )}

            {appointment.rejectionReason && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200">
                <strong>Rejection / Cancellation Note:</strong> {appointment.rejectionReason}
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase text-zinc-400">
                Internal Administrator Notes (Private)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Private preparation notes (never shown to clients)..."
                className="w-full rounded-xl border border-white/15 bg-black/60 p-3 text-xs text-white focus:border-[#7137D8] focus:outline-none"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => run({ action: 'notes', adminNotes: notes }, 'Internal notes saved.')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/15 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save Notes</span>
              </button>
            </div>
          </>
        )}

        <div className="flex flex-wrap items-center gap-2.5 border-t border-white/10 pt-4">
          {appointment.status !== 'APPROVED' && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(
                  { action: 'approve', adminNotes: notes, meetingLink: meetingLinkInput },
                  `Approved ${appointment.referenceNumber}.`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-emerald-500 cursor-pointer"
            >
              <Check className="h-4 w-4" />
              <span>Confirm / Approve</span>
            </button>
          )}

          {appointment.status !== 'REJECTED' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onOpenRejectDialog(appointment)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5092F] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#c80728] cursor-pointer"
            >
              <XCircle className="h-4 w-4" />
              <span>Reject</span>
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => onOpenRescheduleDialog(appointment)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#7137D8] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#5E28C2] cursor-pointer"
          >
            <CalendarClock className="h-4 w-4" />
            <span>Reschedule</span>
          </button>

          {appointment.status !== 'COMPLETED' && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(
                  { action: 'complete', adminNotes: notes },
                  `Marked ${appointment.referenceNumber} as COMPLETED.`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3.5 py-2.5 text-xs font-bold text-sky-300 hover:bg-sky-500/25 cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Complete</span>
            </button>
          )}

          {appointment.status !== 'CANCELLED' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmCancel(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-zinc-300 hover:bg-white/15 cursor-pointer"
            >
              <Ban className="h-4 w-4" />
              <span>Cancel</span>
            </button>
          )}
        </div>

        {confirmCancel && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs space-y-3">
            <p className="font-bold text-amber-200">Confirm Appointment Cancellation</p>
            <p className="text-zinc-300">
              Cancelling <span className="font-mono">{appointment.referenceNumber}</span> will mark
              it as cancelled, update the linked Google Calendar event (if connected), and cancel
              all pending automated reminders.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setConfirmCancel(false);
                  await run(
                    { action: 'cancel', reason: 'Cancelled by administrator' },
                    `Cancelled ${appointment.referenceNumber} and stopped pending reminders.`
                  );
                }}
                className="rounded-lg bg-rose-600 px-3.5 py-1.5 font-bold text-white hover:bg-rose-500 cursor-pointer"
              >
                Confirm Cancel
              </button>
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                className="rounded-lg border border-white/15 px-3 py-1.5 text-zinc-300 hover:text-white cursor-pointer"
              >
                Keep Appointment
              </button>
            </div>
          </div>
        )}

        <div className="border-t border-white/10 pt-4 flex items-center justify-between">
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-400 hover:text-rose-300 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete Appointment Record</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="text-rose-300 font-semibold">
                Confirm permanent deletion
                {appointment.googleEventId ? ' (also removes the linked Google Calendar event)' : ''}?
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={handleDelete}
                className="rounded-lg bg-rose-600 px-3 py-1.5 font-bold text-white hover:bg-rose-500 cursor-pointer"
              >
                Yes, Delete Permanently
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function RejectAppointmentDialog({
  appointment,
  googleAccessToken,
  onClose,
  onConfirmReject,
}: {
  appointment: DashboardAppointment;
  googleAccessToken?: string | null;
  onClose: () => void;
  onConfirmReject: (id: string, reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onConfirmReject(appointment.id, reason);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121218] p-6 text-white space-y-4 shadow-2xl"
      >
        <h3 className="text-lg font-extrabold">Reject Appointment Request</h3>
        <p className="text-xs text-zinc-400">
          Confirm rejection for <strong className="text-white">{appointment.client?.fullName}</strong> (
          <span className="font-mono text-[#C4A5FF]">{appointment.referenceNumber}</span>). Works immediately from dashboard without email.
          {appointment.googleEventId && googleAccessToken
            ? ' This will also remove the linked Google Calendar event.'
            : ''}
        </p>
        <div>
          <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
            Rejection Reason (Optional)
          </label>
          <textarea
            rows={3}
            placeholder="e.g., Requested slot conflicts with scheduled client deployment. Please pick another time."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-black/60 p-3 text-xs text-white focus:border-[#E5092F] focus:outline-none"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-zinc-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-[#E5092F] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#c80728] cursor-pointer"
          >
            {submitting ? 'Rejecting...' : 'Confirm Rejection'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function RescheduleDialog({
  appointment,
  googleAccessToken,
  onClose,
  onConfirmReschedule,
}: {
  appointment: DashboardAppointment;
  googleAccessToken?: string | null;
  onClose: () => void;
  onConfirmReschedule: (id: string, date: string, startTime: string) => Promise<void>;
}) {
  const [date, setDate] = useState(appointment.appointmentDate);
  const [startTime, setStartTime] = useState(appointment.startTime);
  const [slots, setSlots] = useState<Array<{ startTime: string; endTime: string; available: boolean }>>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const checkDateSlots = async (targetDate: string) => {
    setDate(targetDate);
    setLoadingSlots(true);
    try {
      const res = await fetch(
        `/api/appointments/availability?date=${encodeURIComponent(targetDate)}&serviceId=${encodeURIComponent(
          appointment.serviceId
        )}`
      );
      const data = await res.json();
      setSlots(data.slots || []);
      const firstOpen = (data.slots || []).find((s: { available: boolean }) => s.available);
      if (firstOpen) setStartTime(firstOpen.startTime);
    } finally {
      setLoadingSlots(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onConfirmReschedule(appointment.id, date, startTime);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121218] p-6 text-white space-y-4 shadow-2xl"
      >
        <h3 className="text-lg font-extrabold">Reschedule Appointment</h3>
        <p className="text-xs text-zinc-400">
          {appointment.referenceNumber} · {appointment.client?.fullName} — Confirming updates the
          existing Google Calendar event{googleAccessToken ? ' immediately' : ' (when connected)'}{' '}
          and recalculates 24-hour reminders.
        </p>
        <div>
          <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
            New Date
          </label>
          <input
            type="date"
            required
            value={date}
            onChange={(e) => void checkDateSlots(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
            New Start Time (EAT)
          </label>
          {loadingSlots ? (
            <p className="text-xs text-zinc-400">Loading available slots...</p>
          ) : slots.length > 0 ? (
            <select
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-black px-3 py-2.5 text-sm text-white"
            >
              {slots
                .filter((s) => s.available)
                .map((s) => (
                  <option key={s.startTime} value={s.startTime}>
                    {s.startTime} – {s.endTime} EAT
                  </option>
                ))}
            </select>
          ) : (
            <input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm text-white"
            />
          )}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-zinc-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-[#7137D8] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#5E28C2] cursor-pointer"
          >
            {submitting ? 'Rescheduling...' : 'Confirm Reschedule'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function ManualAddAppointmentModal({
  services,
  todayNairobi,
  googleAccessToken,
  googleConnected,
  smsStatus,
  defaultLocation,
  onClose,
  onCreated,
  onToast,
}: {
  services: DashboardService[];
  todayNairobi: string;
  googleAccessToken?: string | null;
  googleConnected?: boolean;
  smsStatus?: SmsStatusInfo;
  defaultLocation?: string;
  onClose: () => void;
  onCreated: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
}) {
  const initialDuration = services[0]?.durationMinutes || 30;
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    company: '',
    appointmentTitle: '',
    projectDescription: '',
    appointmentDate: todayNairobi,
    startTime: '10:00',
    endTime: addMinutesToTime('10:00', initialDuration),
    durationMinutes: initialDuration,
    serviceId: services[0]?.id || '',
    meetingMethod: 'google_meet' as MeetingMethod,
    meetingLocation: defaultLocation || '',
    adminNotes: '',
    status: 'APPROVED' as 'APPROVED' | 'PENDING' | 'CANCELLED',
    notificationPreference: 'email' as NotificationPreference,
    smsConsent: false,
    syncToGoogleCalendar: true,
  });
  const [submitting, setSubmitting] = useState(false);

  const handleStartTimeChange = (newStart: string) => {
    setForm((prev) => ({
      ...prev,
      startTime: newStart,
      endTime: addMinutesToTime(newStart, prev.durationMinutes),
    }));
  };

  const handleDurationChange = (minutes: number) => {
    setForm((prev) => ({
      ...prev,
      durationMinutes: minutes,
      endTime: addMinutesToTime(prev.startTime, minutes),
    }));
  };

  const handleEndTimeChange = (newEnd: string) => {
    setForm((prev) => ({
      ...prev,
      endTime: newEnd,
      durationMinutes: calcDurationMinutes(prev.startTime, newEnd),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !form.fullName.trim() ||
      !form.appointmentTitle.trim() ||
      !form.appointmentDate ||
      !form.startTime
    ) {
      onToast(
        'error',
        'Please fill in Client Name, Appointment Title, Date, and Start Time.'
      );
      return;
    }
    setSubmitting(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (googleAccessToken && form.syncToGoogleCalendar && form.status !== 'CANCELLED') {
        headers.Authorization = `Bearer ${googleAccessToken}`;
      }
      const res = await fetch('/api/admin/appointments', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ...form,
          meetingType: form.meetingMethod === 'google_meet' ? 'online' : 'physical',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Could not create appointment.');
      } else {
        const app = data.appointment as DashboardAppointment;
        const extras: string[] = [];
        if (app.googleCalendarEventId) extras.push('synced to Google Calendar');
        if (app.googleMeetLink) extras.push('Google Meet link ready');
        else if (form.meetingMethod === 'google_meet' && app.googleMeetStatus === 'failed') {
          extras.push('Meet link pending (connect Google Calendar to retry)');
        }
        onToast(
          'success',
          `Created ${app.referenceNumber}${extras.length ? ` (${extras.join(', ')})` : ''}.`
        );
        await onCreated();
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const wantsSms =
    form.notificationPreference === 'sms' || form.notificationPreference === 'both';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#121218] p-6 text-white space-y-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-3">
          <div>
            <h3 className="text-lg font-extrabold flex items-center gap-2">
              <Plus className="h-4 w-4 text-[#C4A5FF]" />
              <span>Add Appointment</span>
            </h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Manually schedule a client appointment (Africa/Nairobi timezone) and sync with Google Calendar.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Client Details */}
        <div className="space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#C4A5FF]">
            Client Information
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Client Full Name *</label>
              <input
                type="text"
                required
                placeholder="e.g., Jane Mwangi"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Phone Number</label>
              <input
                type="tel"
                placeholder="+254 7XX XXX XXX"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Email Address</label>
              <input
                type="email"
                placeholder="client@example.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Company (Optional)</label>
              <input
                type="text"
                placeholder="Company or Organization"
                value={form.company}
                onChange={(e) => setForm({ ...form, company: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-white"
              />
            </div>
          </div>
        </div>

        {/* Appointment Details */}
        <div className="space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#C4A5FF]">
            Appointment Details &amp; Schedule (EAT)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-zinc-400 mb-1">Appointment Title *</label>
              <input
                type="text"
                required
                placeholder="e.g., E-Commerce Website Strategy Call"
                value={form.appointmentTitle}
                onChange={(e) => setForm({ ...form, appointmentTitle: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Appointment Type</label>
              <select
                value={form.serviceId}
                onChange={(e) => setForm({ ...form, serviceId: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-black px-3 py-2.5 text-white"
              >
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.durationMinutes} min)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({
                    ...form,
                    status: e.target.value as 'APPROVED' | 'PENDING' | 'CANCELLED',
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-black px-3 py-2.5 text-white"
              >
                <option value="APPROVED">Confirmed</option>
                <option value="PENDING">Pending</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Appointment Date *</label>
              <input
                type="date"
                required
                value={form.appointmentDate}
                onChange={(e) => setForm({ ...form, appointmentDate: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-white"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Start *</label>
                <input
                  type="time"
                  required
                  value={form.startTime}
                  onChange={(e) => handleStartTimeChange(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-2.5 py-2.5 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Duration</label>
                <select
                  value={form.durationMinutes}
                  onChange={(e) => handleDurationChange(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/15 bg-black px-2 py-2.5 text-white"
                >
                  {[15, 30, 45, 60, 90, 120].map((m) => (
                    <option key={m} value={m}>
                      {m}m
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">End</label>
                <input
                  type="time"
                  value={form.endTime}
                  onChange={(e) => handleEndTimeChange(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-2.5 py-2.5 text-white"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Meeting Method */}
        <div className="space-y-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#C4A5FF]">
            Meeting Method
          </p>
          <div className="grid grid-cols-3 gap-2 text-xs">
            {(
              [
                { value: 'google_meet', label: 'Google Meet', icon: Video },
                { value: 'phone_call', label: 'Phone Call', icon: Phone },
                { value: 'physical', label: 'Physical Meeting', icon: MapPin },
              ] as const
            ).map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => setForm({ ...form, meetingMethod: value })}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 font-bold cursor-pointer transition-colors ${
                  form.meetingMethod === value
                    ? 'border-[#7137D8] bg-[#7137D8]/25 text-white'
                    : 'border-white/15 bg-black/40 text-zinc-400 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {form.meetingMethod === 'physical' && (
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Appointment Location</label>
              <input
                type="text"
                placeholder="Office address or meeting venue"
                value={form.meetingLocation}
                onChange={(e) => setForm({ ...form, meetingLocation: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-xs text-white"
              />
            </div>
          )}

          {form.meetingMethod === 'google_meet' && (
            <p className="text-[11px] text-zinc-400">
              {googleConnected
                ? 'A unique Google Meet link will be automatically generated and attached to the Google Calendar event.'
                : 'Connect Google Calendar first to auto-generate unique Google Meet links (you can also retry Meet generation later).'}
            </p>
          )}
        </div>

        {/* Description & Internal Notes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">
              Description / Purpose
            </label>
            <textarea
              rows={2}
              placeholder="Meeting agenda or project overview..."
              value={form.projectDescription}
              onChange={(e) => setForm({ ...form, projectDescription: e.target.value })}
              className="w-full rounded-xl border border-white/15 bg-black/60 p-3 text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">
              Internal Admin Notes (Private)
            </label>
            <textarea
              rows={2}
              placeholder="Internal notes (never sent to client)..."
              value={form.adminNotes}
              onChange={(e) => setForm({ ...form, adminNotes: e.target.value })}
              className="w-full rounded-xl border border-white/15 bg-black/60 p-3 text-white"
            />
          </div>
        </div>

        {/* Notification Options */}
        <div className="space-y-2.5 rounded-xl border border-white/10 bg-black/40 p-4 text-xs">
          <p className="font-bold text-zinc-200">Client Notification Options</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                { value: 'email', label: 'Send Email' },
                { value: 'sms', label: 'Send SMS' },
                { value: 'both', label: 'Send Both' },
                { value: 'none', label: 'Do Not Notify' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setForm({ ...form, notificationPreference: opt.value })}
                className={`rounded-lg border px-2.5 py-2 font-bold cursor-pointer ${
                  form.notificationPreference === opt.value
                    ? 'border-[#7137D8] bg-[#7137D8]/25 text-white'
                    : 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {wantsSms && (
            <div className="space-y-1.5 pt-1">
              <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.smsConsent}
                  onChange={(e) => setForm({ ...form, smsConsent: e.target.checked })}
                  className="h-4 w-4 rounded border-white/20 text-[#7137D8]"
                />
                <span>Client has consented to receive SMS confirmation &amp; reminders</span>
              </label>
              {smsStatus && !smsStatus.configured && (
                <p className="text-[11px] text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    SMS gateway is not configured on the server yet. SMS attempts will be logged as
                    failed until Africa&apos;s Talking or Twilio credentials are added.
                  </span>
                </p>
              )}
            </div>
          )}

          {form.status !== 'CANCELLED' && (
            <label className="flex items-center gap-2 pt-1 text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.syncToGoogleCalendar}
                onChange={(e) => setForm({ ...form, syncToGoogleCalendar: e.target.checked })}
                className="h-4 w-4 rounded border-white/20 text-[#7137D8]"
              />
              <span>
                Synchronize event with connected Google Calendar
                {form.meetingMethod === 'google_meet' ? ' & generate Google Meet link' : ''}
              </span>
            </label>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-zinc-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#7137D8] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#5E28C2] disabled:opacity-60 cursor-pointer"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>
              {submitting
                ? form.syncToGoogleCalendar
                  ? 'Creating & Syncing Calendar...'
                  : 'Creating...'
                : 'Create Appointment'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
