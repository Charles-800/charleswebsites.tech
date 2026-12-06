'use client';

import React, { useState } from 'react';
import {
  Save,
  UserPlus,
  KeyRound,
  ShieldAlert,
  BellRing,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import type {
  ActivityLogItem,
  AdminSessionItem,
  DashboardAdmin,
  DashboardSettings,
  NotificationLogItem,
} from '../types';

const DAYS = [
  { id: 0, label: 'Sun' },
  { id: 1, label: 'Mon' },
  { id: 2, label: 'Tue' },
  { id: 3, label: 'Wed' },
  { id: 4, label: 'Thu' },
  { id: 5, label: 'Fri' },
  { id: 6, label: 'Sat' },
];

export function AvailabilitySettingsPanel({
  settings,
  onRefreshData,
  onToast,
}: {
  settings: DashboardSettings;
  onRefreshData: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
}) {
  const [form, setForm] = useState<DashboardSettings>(settings);
  const [saving, setSaving] = useState(false);

  const toggleDay = (day: number) => {
    setForm((prev) => ({
      ...prev,
      workingDays: prev.workingDays.includes(day)
        ? prev.workingDays.filter((d) => d !== day)
        : [...prev.workingDays, day].sort((a, b) => a - b),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/admin/availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Failed to save availability settings.');
      } else {
        onToast('success', 'Availability and consultation settings saved.');
        await onRefreshData();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-6 max-w-4xl"
    >
      <div>
        <h3 className="text-base font-extrabold text-white">Working Hours & Consultation Rules</h3>
        <p className="text-xs text-zinc-400 mt-1">
          All times apply in the <strong className="text-white">Africa/Nairobi (EAT)</strong> timezone.
        </p>
      </div>

      <div>
        <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
          Working Days
        </label>
        <div className="flex flex-wrap gap-2">
          {DAYS.map((d) => {
            const active = form.workingDays.includes(d.id);
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => toggleDay(d.id)}
                className={`rounded-xl border px-4 py-2 text-xs font-bold cursor-pointer transition-colors ${
                  active
                    ? 'border-[#7137D8] bg-[#7137D8] text-white'
                    : 'border-white/15 bg-black/40 text-zinc-400 hover:text-white'
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
            Opening Hour
          </label>
          <input
            type="time"
            value={form.startHour}
            onChange={(e) => setForm({ ...form, startHour: e.target.value })}
            className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
            Closing Hour
          </label>
          <input
            type="time"
            value={form.endHour}
            onChange={(e) => setForm({ ...form, endHour: e.target.value })}
            className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
            Default Duration (mins)
          </label>
          <select
            value={form.slotDuration}
            onChange={(e) => setForm({ ...form, slotDuration: Number(e.target.value) })}
            className="w-full rounded-xl border border-white/15 bg-black px-3 py-2.5 text-sm text-white"
          >
            <option value={15}>15 minutes</option>
            <option value={30}>30 minutes</option>
            <option value={45}>45 minutes</option>
            <option value={60}>60 minutes</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
            Buffer Time (mins)
          </label>
          <input
            type="number"
            min={0}
            max={60}
            value={form.bufferMinutes}
            onChange={(e) => setForm({ ...form, bufferMinutes: Number(e.target.value) })}
            className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm text-white"
          />
        </div>

        <div>
          <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
            Min Advance Notice (hrs)
          </label>
          <input
            type="number"
            min={0}
            max={72}
            value={form.minAdvanceHours}
            onChange={(e) => setForm({ ...form, minAdvanceHours: Number(e.target.value) })}
            className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm text-white"
          />
        </div>

        <div>
          <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
            Max Booking Window (days)
          </label>
          <input
            type="number"
            min={1}
            max={365}
            value={form.maxBookingDays}
            onChange={(e) => setForm({ ...form, maxBookingDays: Number(e.target.value) })}
            className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm text-white"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

      <button
        type="submit"
        disabled={saving}
        className="inline-flex items-center gap-2 rounded-xl bg-[#7137D8] px-6 py-3 text-xs font-extrabold text-white hover:bg-[#5E28C2] cursor-pointer"
      >
        <Save className="h-4 w-4" />
        <span>{saving ? 'Saving Settings...' : 'Save Availability Settings'}</span>
      </button>
    </form>
  );
}

export function AdminProfilePanel({
  admin,
  admins,
  activityLogs,
  onRefreshData,
  onToast,
}: {
  admin: DashboardAdmin;
  admins: DashboardAdmin[];
  activityLogs: ActivityLogItem[];
  onRefreshData: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
}) {
  const [profileForm, setProfileForm] = useState({
    fullName: admin.fullName,
    username: admin.username,
    email: admin.email,
  });
  const [newAdmin, setNewAdmin] = useState({
    fullName: '',
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [creatingAdmin, setCreatingAdmin] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch('/api/admin/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_profile', ...profileForm }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Could not update profile.');
      } else {
        onToast('success', 'Administrator profile updated.');
        await onRefreshData();
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingAdmin(true);
    try {
      const res = await fetch('/api/admin/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newAdmin),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Failed to add administrator.');
      } else {
        onToast('success', `Created administrator account for ${data.admin.fullName}.`);
        setNewAdmin({ fullName: '', username: '', email: '', password: '', confirmPassword: '' });
        await onRefreshData();
      }
    } finally {
      setCreatingAdmin(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleSaveProfile}
          className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-extrabold text-white">Your Administrator Profile</h3>
            <span className="rounded-md bg-[#7137D8]/25 px-2.5 py-1 text-[11px] font-bold text-[#C4A5FF] uppercase">
              {admin.role}
            </span>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-400 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={profileForm.fullName}
              onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
              className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-400 mb-1">Username</label>
            <input
              type="text"
              required
              value={profileForm.username}
              onChange={(e) => setProfileForm({ ...profileForm, username: e.target.value })}
              className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-400 mb-1">Email</label>
            <input
              type="email"
              required
              value={profileForm.email}
              onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
              className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm text-white"
            />
          </div>
          <p className="text-[11px] text-zinc-400">
            Last Login: {admin.lastLogin ? new Date(admin.lastLogin).toLocaleString() : 'Active session'}
          </p>
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 rounded-xl bg-[#7137D8] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#5E28C2] cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{savingProfile ? 'Saving...' : 'Save Profile'}</span>
          </button>
        </form>

        <form
          onSubmit={handleCreateAdmin}
          className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-4"
        >
          <h3 className="text-base font-extrabold text-white flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-[#C4A5FF]" />
            <span>Add Additional Administrator</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Full Name"
              value={newAdmin.fullName}
              onChange={(e) => setNewAdmin({ ...newAdmin, fullName: e.target.value })}
              className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              required
              placeholder="Username"
              value={newAdmin.username}
              onChange={(e) => setNewAdmin({ ...newAdmin, username: e.target.value })}
              className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
            />
            <input
              type="email"
              required
              placeholder="Email Address"
              value={newAdmin.email}
              onChange={(e) => setNewAdmin({ ...newAdmin, email: e.target.value })}
              className="sm:col-span-2 rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
            />
            <input
              type="password"
              required
              placeholder="Strong Password (10+ chars)"
              value={newAdmin.password}
              onChange={(e) => setNewAdmin({ ...newAdmin, password: e.target.value })}
              className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
            />
            <input
              type="password"
              required
              placeholder="Confirm Password"
              value={newAdmin.confirmPassword}
              onChange={(e) => setNewAdmin({ ...newAdmin, confirmPassword: e.target.value })}
              className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
            />
          </div>
          <button
            type="submit"
            disabled={creatingAdmin}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>{creatingAdmin ? 'Creating...' : 'Create Administrator'}</span>
          </button>

          <div className="pt-2 border-t border-white/10 space-y-1.5">
            <p className="text-[11px] font-bold uppercase text-zinc-400">
              Registered Administrators ({admins.length})
            </p>
            {admins.map((a) => (
              <div key={a.id} className="flex items-center justify-between text-xs text-zinc-300">
                <span>
                  {a.fullName} (<span className="font-mono text-zinc-400">{a.username}</span>)
                </span>
                <span className="text-[10px] uppercase text-[#C4A5FF]">{a.role}</span>
              </div>
            ))}
          </div>
        </form>
      </div>

      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-3">
        <h3 className="text-sm font-extrabold text-white">Administrator Activity Audit Log</h3>
        <div className="space-y-2 max-h-72 overflow-y-auto">
          {activityLogs.length === 0 ? (
            <p className="text-xs text-zinc-500">No activity logs recorded yet.</p>
          ) : (
            activityLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <span className="font-mono text-[11px] font-bold text-[#C4A5FF] mr-2">
                    {log.action}
                  </span>
                  <span className="text-zinc-200">{log.description}</span>
                </div>
                <span className="text-[11px] text-zinc-500 font-mono">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function SecuritySettingsPanel({
  sessions,
  currentSessionId,
  notifications,
  onRefreshData,
  onToast,
}: {
  sessions: AdminSessionItem[];
  currentSessionId: string;
  notifications: NotificationLogItem[];
  onRefreshData: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
}) {
  const [pwForm, setPwForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [busy, setBusy] = useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/admin/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'change_password', ...pwForm }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Could not change password.');
      } else {
        onToast('success', data.message);
        setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
        await onRefreshData();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeOthers = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'revoke_other_sessions' }),
      });
      if (res.ok) {
        onToast('success', 'Other active sessions have been signed out.');
        await onRefreshData();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeOne = async (sessionId: string) => {
    const res = await fetch('/api/admin/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'revoke_session', sessionId }),
    });
    if (res.ok) {
      onToast('success', 'Session revoked.');
      await onRefreshData();
    }
  };

  const handleRunReminders = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/notifications', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.ok) {
        onToast(
          'success',
          `Reminder scan complete: checked ${data.summary.checked}, 24h sent=${data.summary.sent24h}, 1h sent=${data.summary.sent1h}.`
        );
        await onRefreshData();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleChangePassword}
          className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-4"
        >
          <h3 className="text-base font-extrabold text-white flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#C4A5FF]" />
            <span>Change Password</span>
          </h3>
          <input
            type="password"
            required
            placeholder="Current Password"
            value={pwForm.currentPassword}
            onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
            className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm text-white"
          />
          <input
            type="password"
            required
            placeholder="New Strong Password (10+ chars, upper/lower/number/symbol)"
            value={pwForm.newPassword}
            onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
            className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm text-white"
          />
          <input
            type="password"
            required
            placeholder="Confirm New Password"
            value={pwForm.confirmPassword}
            onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
            className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-sm text-white"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-xl bg-[#7137D8] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#5E28C2] cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>Update Password</span>
          </button>
        </form>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#E5092F]" />
              <span>Active Sessions ({sessions.length})</span>
            </h3>
            {sessions.length > 1 && (
              <button
                type="button"
                onClick={handleRevokeOthers}
                className="text-xs font-bold text-[#FF6B81] hover:underline cursor-pointer"
              >
                Sign out other devices
              </button>
            )}
          </div>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {sessions.map((s) => {
              const isCurrent = s.id === currentSessionId;
              return (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/40 p-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">
                      {isCurrent ? 'Current Session' : 'Admin Session'} · {s.ipAddress || 'IP unknown'}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {s.userAgent || 'Browser'}
                    </p>
                    <p className="text-[10px] font-mono text-zinc-500">
                      Expires {new Date(s.expiresAt).toLocaleString()}
                    </p>
                  </div>
                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() => handleRevokeOne(s.id)}
                      className="text-rose-400 hover:text-rose-300 cursor-pointer"
                      aria-label="Revoke session"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <BellRing className="h-4 w-4 text-[#C4A5FF]" />
              <span>Automated Reminders & Notification Delivery Log</span>
            </h3>
            <p className="text-xs text-zinc-400">
              Tracks email alerts, approvals, rejections, and 24h/1h reminder runs.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleRunReminders}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#7137D8] px-4 py-2 text-xs font-bold text-white hover:bg-[#5E28C2] cursor-pointer"
          >
            <BellRing className="h-3.5 w-3.5" />
            <span>Run Reminder Check Now</span>
          </button>
        </div>

        <div className="space-y-2 max-h-64 overflow-y-auto">
          {notifications.length === 0 ? (
            <p className="text-xs text-zinc-500">No notification events logged yet.</p>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <span className="font-mono font-bold text-[#C4A5FF] mr-2">
                    {n.notificationType}
                  </span>
                  <span className="text-zinc-200">{n.recipientEmail}</span>
                  {n.errorMessage && (
                    <p className="text-[11px] text-zinc-400 mt-0.5">{n.errorMessage}</p>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                      n.status === 'sent'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : n.status === 'skipped'
                        ? 'bg-zinc-500/20 text-zinc-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {n.status}
                  </span>
                  <span className="text-[11px] font-mono text-zinc-500">
                    {new Date(n.sentAt).toLocaleString()}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
