'use client';

import React, { useState } from 'react';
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
  Plus,
} from 'lucide-react';
import type { DashboardAppointment, DashboardService } from '../types';

export function AppointmentDetailModal({
  appointment,
  googleAccessToken,
  onClose,
  onAction,
  onOpenRejectDialog,
  onOpenRescheduleDialog,
}: {
  appointment: DashboardAppointment;
  googleAccessToken?: string | null;
  onClose: () => void;
  onAction: (
    id: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => Promise<void>;
  onOpenRejectDialog: (app: DashboardAppointment) => void;
  onOpenRescheduleDialog: (app: DashboardAppointment) => void;
}) {
  const [notes, setNotes] = useState(appointment.adminNotes || '');
  const [meetingLinkInput, setMeetingLinkInput] = useState(
    appointment.meetingLink && appointment.meetingLink !== 'https://meet.google.com/new'
      ? appointment.meetingLink
      : ''
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmCancelCalendar, setConfirmCancelCalendar] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (payload: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      await onAction(appointment.id, payload, msg);
    } finally {
      setBusy(false);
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
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-white/15 bg-[#121218] p-6 sm:p-8 text-white shadow-2xl space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <span className="font-mono text-xs font-bold text-[#C4A5FF]">
              {appointment.referenceNumber}
            </span>
            <h3 className="text-xl font-extrabold mt-0.5">
              {appointment.client?.fullName || 'Client Consultation'}
            </h3>
            <p className="text-xs text-zinc-400">
              {appointment.serviceName || appointment.serviceId} ·{' '}
              <span className="font-mono">
                {appointment.appointmentDate} {appointment.startTime}–{appointment.endTime} EAT
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 bg-white/5 p-2 text-zinc-400 hover:text-white cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
            <p className="text-zinc-400">Email</p>
            <p className="font-semibold text-white mt-0.5">{appointment.client?.email}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
            <p className="text-zinc-400">Phone</p>
            <p className="font-mono font-semibold text-white mt-0.5">{appointment.client?.phone}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
            <p className="text-zinc-400">Company</p>
            <p className="font-semibold text-white mt-0.5">
              {appointment.client?.company || 'Not specified'}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
            <p className="text-zinc-400">Budget Range</p>
            <p className="font-semibold text-white mt-0.5">
              {appointment.budgetRange || 'Not specified'}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/40 p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-zinc-300 flex items-center gap-1.5">
              {appointment.meetingType === 'online' ? (
                <Video className="h-4 w-4 text-[#C4A5FF]" />
              ) : (
                <MapPin className="h-4 w-4 text-[#E5092F]" />
              )}
              {appointment.meetingType === 'online' ? 'Online Consultation' : 'Physical Meeting'}
            </span>
            <span className="rounded-md border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-bold">
              {appointment.status}
            </span>
          </div>
          {appointment.meetingType === 'online' ? (
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Google Meet Link (optional override)
              </label>
              <input
                type="url"
                value={meetingLinkInput}
                onChange={(e) => setMeetingLinkInput(e.target.value)}
                placeholder="https://meet.google.com/..."
                className="w-full rounded-lg border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
              />
            </div>
          ) : (
            <p className="text-zinc-300">{appointment.meetingLocation}</p>
          )}
        </div>

        {appointment.projectDescription && (
          <div className="rounded-xl border border-white/10 bg-black/40 p-4 text-xs space-y-1">
            <p className="font-bold uppercase text-[11px] text-zinc-400">Project Description</p>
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
              <span>Approve</span>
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
              onClick={() => {
                if (appointment.googleEventId && googleAccessToken) {
                  setConfirmCancelCalendar(true);
                } else {
                  void run(
                    { action: 'cancel', reason: 'Cancelled by administrator' },
                    `Cancelled ${appointment.referenceNumber}.`
                  );
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-zinc-300 hover:bg-white/15 cursor-pointer"
            >
              <Ban className="h-4 w-4" />
              <span>Cancel</span>
            </button>
          )}
        </div>

        {confirmCancelCalendar && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs space-y-3">
            <p className="font-bold text-amber-200">
              Confirm Cancellation &amp; Google Calendar Event Removal
            </p>
            <p className="text-zinc-300">
              Cancelling <span className="font-mono">{appointment.referenceNumber}</span> will also
              delete the linked event from your connected Google Calendar and notify the attendee.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setConfirmCancelCalendar(false);
                  await run(
                    { action: 'cancel', reason: 'Cancelled by administrator' },
                    `Cancelled ${appointment.referenceNumber} and removed Google Calendar event.`
                  );
                }}
                className="rounded-lg bg-rose-600 px-3.5 py-1.5 font-bold text-white hover:bg-rose-500 cursor-pointer"
              >
                Confirm Cancel &amp; Remove Event
              </button>
              <button
                type="button"
                onClick={() => setConfirmCancelCalendar(false)}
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
                {appointment.googleEventId && googleAccessToken
                  ? ' (also removes the linked Google Calendar event)'
                  : ''}
                ?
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
          {appointment.referenceNumber} · {appointment.client?.fullName}
          {appointment.googleEventId && googleAccessToken
            ? ' — Confirming will update the linked Google Calendar event.'
            : ''}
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
  onClose,
  onCreated,
  onToast,
}: {
  services: DashboardService[];
  todayNairobi: string;
  googleAccessToken?: string | null;
  onClose: () => void;
  onCreated: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
}) {
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    company: '',
    serviceId: services[0]?.id || '',
    appointmentDate: todayNairobi,
    startTime: '10:00',
    meetingType: 'online' as 'online' | 'physical',
    status: 'APPROVED' as 'APPROVED' | 'PENDING',
    projectDescription: '',
    syncToGoogleCalendar: Boolean(googleAccessToken),
  });
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (googleAccessToken && form.syncToGoogleCalendar && form.status === 'APPROVED') {
        headers.Authorization = `Bearer ${googleAccessToken}`;
      }
      const res = await fetch('/api/admin/appointments', {
        method: 'POST',
        headers,
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Could not create appointment.');
      } else {
        onToast('success', `Created appointment ${data.appointment.referenceNumber}.`);
        await onCreated();
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#121218] p-6 text-white space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold flex items-center gap-2">
            <Plus className="h-4 w-4 text-[#C4A5FF]" />
            <span>Add Manual Appointment</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <input
            type="text"
            required
            placeholder="Client Full Name *"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            className="rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-white"
          />
          <input
            type="email"
            required
            placeholder="Client Email *"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-white"
          />
          <input
            type="tel"
            required
            placeholder="Phone Number *"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-white"
          />
          <input
            type="text"
            placeholder="Company (Optional)"
            value={form.company}
            onChange={(e) => setForm({ ...form, company: e.target.value })}
            className="rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-white"
          />
          <select
            value={form.serviceId}
            onChange={(e) => setForm({ ...form, serviceId: e.target.value })}
            className="sm:col-span-2 rounded-xl border border-white/15 bg-black px-3 py-2.5 text-white"
          >
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.durationMinutes} min)
              </option>
            ))}
          </select>
          <input
            type="date"
            required
            value={form.appointmentDate}
            onChange={(e) => setForm({ ...form, appointmentDate: e.target.value })}
            className="rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-white"
          />
          <input
            type="time"
            required
            value={form.startTime}
            onChange={(e) => setForm({ ...form, startTime: e.target.value })}
            className="rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-white"
          />
          <select
            value={form.meetingType}
            onChange={(e) =>
              setForm({ ...form, meetingType: e.target.value as 'online' | 'physical' })
            }
            className="rounded-xl border border-white/15 bg-black px-3 py-2.5 text-white"
          >
            <option value="online">Online (Google Meet)</option>
            <option value="physical">Physical Meeting</option>
          </select>
          <select
            value={form.status}
            onChange={(e) =>
              setForm({ ...form, status: e.target.value as 'APPROVED' | 'PENDING' })
            }
            className="rounded-xl border border-white/15 bg-black px-3 py-2.5 text-white"
          >
            <option value="APPROVED">Approved Immediately</option>
            <option value="PENDING">Pending Review</option>
          </select>
        </div>
        <textarea
          rows={2}
          placeholder="Notes or consultation agenda..."
          value={form.projectDescription}
          onChange={(e) => setForm({ ...form, projectDescription: e.target.value })}
          className="w-full rounded-xl border border-white/15 bg-black/60 p-3 text-xs text-white"
        />
        {googleAccessToken && form.status === 'APPROVED' && (
          <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={form.syncToGoogleCalendar}
              onChange={(e) => setForm({ ...form, syncToGoogleCalendar: e.target.checked })}
              className="h-4 w-4 rounded border-white/20 text-[#7137D8]"
            />
            <span>Also create Google Calendar event &amp; Google Meet invite on submit</span>
          </label>
        )}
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
            className="rounded-xl bg-[#7137D8] px-5 py-2 text-xs font-extrabold text-white hover:bg-[#5E28C2] cursor-pointer"
          >
            {submitting ? 'Creating...' : 'Create Appointment'}
          </button>
        </div>
      </form>
    </div>
  );
}
