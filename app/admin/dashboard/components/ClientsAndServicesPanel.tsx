'use client';

import React, { useMemo, useState } from 'react';
import {
  Search,
  User,
  Mail,
  Phone,
  Building,
  Save,
  Plus,
  Edit3,
  Trash2,
} from 'lucide-react';
import type {
  DashboardAppointment,
  DashboardClient,
  DashboardService,
} from '../types';

export function ClientsDirectoryPanel({
  clients,
  appointments,
  onRefreshData,
  onToast,
}: {
  clients: DashboardClient[];
  appointments: DashboardAppointment[];
  onRefreshData: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(
    clients[0]?.id || null
  );
  const [notesDraft, setNotesDraft] = useState<string>(clients[0]?.notes || '');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.company || '').toLowerCase().includes(q)
    );
  }, [clients, search]);

  const activeClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) || filtered[0] || null,
    [clients, filtered, selectedClientId]
  );

  const clientHistory = useMemo(
    () =>
      activeClient
        ? appointments.filter((a) => a.clientId === activeClient.id)
        : [],
    [appointments, activeClient]
  );

  const handleSelectClient = (client: DashboardClient) => {
    setSelectedClientId(client.id);
    setNotesDraft(client.notes || '');
  };

  const handleSaveNotes = async () => {
    if (!activeClient) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: activeClient.id, notes: notesDraft }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Failed to save client notes.');
      } else {
        onToast('success', `Saved notes for ${activeClient.fullName}.`);
        await onRefreshData();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
          <input
            type="text"
            placeholder="Search clients by name, email, or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-black/60 pl-9 pr-4 py-2.5 text-xs text-white focus:border-[#7137D8] focus:outline-none"
          />
        </div>

        <div className="space-y-2 max-h-[520px] overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-500">No clients found.</p>
          ) : (
            filtered.map((client) => {
              const count = appointments.filter((a) => a.clientId === client.id).length;
              const isSelected = activeClient?.id === client.id;
              return (
                <button
                  key={client.id}
                  type="button"
                  onClick={() => handleSelectClient(client)}
                  className={`w-full text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#7137D8] bg-[#7137D8]/15'
                      : 'border-white/10 bg-black/40 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-white truncate">{client.fullName}</p>
                    <span className="font-mono text-[11px] font-bold text-[#C4A5FF]">
                      {count} {count === 1 ? 'booking' : 'bookings'}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 truncate">{client.email}</p>
                  <p className="text-[11px] font-mono text-zinc-500">{client.phone}</p>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
        {!activeClient ? (
          <div className="py-16 text-center text-xs text-zinc-500">
            Select a client from the directory to inspect details and consultation history.
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#7137D8]/20 text-[#C4A5FF]">
                  <User className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold text-white">{activeClient.fullName}</h3>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400 mt-1">
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-3.5 w-3.5" /> {activeClient.email}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Phone className="h-3.5 w-3.5" /> {activeClient.phone}
                    </span>
                    {activeClient.company && (
                      <span className="inline-flex items-center gap-1">
                        <Building className="h-3.5 w-3.5" /> {activeClient.company}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400">
                Internal Client Notes
              </label>
              <textarea
                rows={3}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="Private notes about this client, preferred budget, past deliverables..."
                className="w-full rounded-xl border border-white/15 bg-black/60 p-3 text-xs text-white focus:border-[#7137D8] focus:outline-none"
              />
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveNotes}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#7137D8] px-4 py-2 text-xs font-bold text-white hover:bg-[#5E28C2] cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'Saving...' : 'Save Client Notes'}</span>
              </button>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Consultation History ({clientHistory.length})
              </h4>
              {clientHistory.length === 0 ? (
                <p className="text-xs text-zinc-500">No appointments recorded.</p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {clientHistory.map((h) => (
                    <div
                      key={h.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/40 p-3 text-xs"
                    >
                      <div>
                        <p className="font-mono font-bold text-[#C4A5FF]">{h.referenceNumber}</p>
                        <p className="font-semibold text-white">{h.serviceName || h.serviceId}</p>
                        <p className="text-zinc-400 font-mono">
                          {h.appointmentDate} · {h.startTime}–{h.endTime} EAT
                        </p>
                      </div>
                      <span className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold">
                        {h.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function ServicesManagerPanel({
  services,
  onRefreshData,
  onToast,
}: {
  services: DashboardService[];
  onRefreshData: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
}) {
  const [editing, setEditing] = useState<DashboardService | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    id: '',
    name: '',
    nameSw: '',
    description: '',
    descriptionSw: '',
    durationMinutes: 30,
    defaultMeetingType: 'both' as 'online' | 'physical' | 'both',
    isActive: true,
  });
  const [saving, setSaving] = useState(false);

  const startEdit = (srv: DashboardService) => {
    setCreating(false);
    setEditing(srv);
    setForm({ ...srv });
  };

  const startCreate = () => {
    setEditing(null);
    setCreating(true);
    setForm({
      id: '',
      name: '',
      nameSw: '',
      description: '',
      descriptionSw: '',
      durationMinutes: 30,
      defaultMeetingType: 'both',
      isActive: true,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editing
        ? `/api/admin/services/${encodeURIComponent(editing.id)}`
        : '/api/admin/services';
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Failed to save service.');
      } else {
        onToast('success', `Saved "${data.service.name}".`);
        setEditing(null);
        setCreating(false);
        await onRefreshData();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (srv: DashboardService) => {
    const res = await fetch(`/api/admin/services/${encodeURIComponent(srv.id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      onToast('success', `Removed/archived "${srv.name}".`);
      await onRefreshData();
    } else {
      onToast('error', 'Failed to remove service.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-white">Consultation Services & Durations</h3>
          <p className="text-xs text-zinc-400">
            Configure service titles, descriptions, slot durations (15 / 30 / 45 / 60 mins), and meeting modes.
          </p>
        </div>
        <button
          type="button"
          onClick={startCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#7137D8] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#5E28C2] cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Add Service</span>
        </button>
      </div>

      {(editing || creating) && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-[#7137D8]/50 bg-[#7137D8]/10 p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-extrabold text-white">
              {editing ? `Editing: ${editing.name}` : 'Create Consultation Service'}
            </h4>
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setCreating(false);
              }}
              className="text-xs text-zinc-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase text-zinc-300 mb-1">
                Service Name (EN) *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-zinc-300 mb-1">
                Service Name (SW)
              </label>
              <input
                type="text"
                value={form.nameSw}
                onChange={(e) => setForm({ ...form, nameSw: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-zinc-300 mb-1">
                Duration
              </label>
              <select
                value={form.durationMinutes}
                onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })}
                className="w-full rounded-xl border border-white/15 bg-black px-3 py-2 text-xs text-white"
              >
                <option value={15}>15 minutes</option>
                <option value={30}>30 minutes</option>
                <option value={45}>45 minutes</option>
                <option value={60}>60 minutes</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-zinc-300 mb-1">
                Consultation Type
              </label>
              <select
                value={form.defaultMeetingType}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultMeetingType: e.target.value as 'online' | 'physical' | 'both',
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-black px-3 py-2 text-xs text-white"
              >
                <option value="both">Both Online & Physical</option>
                <option value="online">Online Consultation Only</option>
                <option value="physical">Physical Meeting Only</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-zinc-300 mb-1">
              Brief Description (EN)
            </label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="flex items-center justify-between pt-2">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="h-4 w-4 rounded border-white/20 bg-black text-[#7137D8]"
              />
              <span>Visible on Booking Wizard</span>
            </label>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving...' : 'Save Service'}</span>
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {services.map((srv) => (
          <div
            key={srv.id}
            className={`rounded-2xl border p-5 space-y-3 ${
              srv.isActive
                ? 'border-white/10 bg-white/[0.03]'
                : 'border-white/5 bg-white/[0.01] opacity-60'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-extrabold text-white">{srv.name}</h4>
                <p className="text-xs text-zinc-400 mt-1">{srv.description}</p>
              </div>
              <span className="shrink-0 rounded-md bg-white/10 px-2.5 py-1 font-mono text-xs font-bold text-[#C4A5FF]">
                {srv.durationMinutes} min
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-white/10 pt-3 text-xs">
              <span className="text-zinc-400">
                Mode: <strong className="text-white uppercase">{srv.defaultMeetingType}</strong> ·{' '}
                {srv.isActive ? 'Active' : 'Hidden'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => startEdit(srv)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 hover:bg-white/15 cursor-pointer"
                >
                  <Edit3 className="h-3 w-3" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(srv)}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" /> Delete
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
