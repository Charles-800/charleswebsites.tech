'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  FolderKanban,
  Plus,
  RefreshCw,
  Send,
  UserPlus,
  CheckCircle2,
  FileText,
  Flag,
  PackageCheck,
} from 'lucide-react';
import type {
  ClientDeliverable,
  ClientInvoice,
  ClientMessage,
  ClientMilestone,
  ClientProject,
  InvoiceStatus,
  MilestoneStatus,
  PublicClientPortalAccount,
} from '@/components/client-portal/types';

interface ClientPortalManagerPanelProps {
  onToast: (type: 'success' | 'error', msg: string) => void;
}

export default function ClientPortalManagerPanel({ onToast }: ClientPortalManagerPanelProps) {
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<PublicClientPortalAccount[]>([]);
  const [projects, setProjects] = useState<ClientProject[]>([]);
  const [milestones, setMilestones] = useState<ClientMilestone[]>([]);
  const [deliverables, setDeliverables] = useState<ClientDeliverable[]>([]);
  const [invoices, setInvoices] = useState<ClientInvoice[]>([]);
  const [messages, setMessages] = useState<ClientMessage[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');

  // Account provisioning form
  const [newAccName, setNewAccName] = useState('');
  const [newAccEmail, setNewAccEmail] = useState('');
  const [newAccPhone, setNewAccPhone] = useState('');
  const [newAccCompany, setNewAccCompany] = useState('');
  const [newAccPassword, setNewAccPassword] = useState('');

  // Add Milestone form
  const [msTitle, setMsTitle] = useState('');
  const [msDueDate, setMsDueDate] = useState('');

  // Add Deliverable form
  const [dlTitle, setDlTitle] = useState('');
  const [dlCategory, setDlCategory] = useState('UI / UX Prototype');
  const [dlUrl, setDlUrl] = useState('https://charleswebsites.tech');
  const [dlVersion, setDlVersion] = useState('v1.0');

  // Create Invoice form
  const [invDesc, setInvDesc] = useState('');
  const [invAmount, setInvAmount] = useState('15000');
  const [invDueDate, setInvDueDate] = useState('');

  // Team Reply form
  const [replyText, setReplyText] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/client-portal');
      const data = await res.json();
      if (res.ok && data.ok) {
        setAccounts(data.accounts || []);
        setProjects(data.projects || []);
        setMilestones(data.milestones || []);
        setDeliverables(data.deliverables || []);
        setInvoices(data.invoices || []);
        setMessages(data.messages || []);
        setSelectedProjectId((prev) => prev || data.projects?.[0]?.id || '');
      }
    } catch {
      onToast('error', 'Failed to load client portal workspaces.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const postAction = async (
    payload: Record<string, unknown>,
    successMsg: string,
    method: 'POST' | 'PATCH' = 'POST'
  ) => {
    setBusyAction(true);
    try {
      const res = await fetch('/api/admin/client-portal', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Action failed.');
        return false;
      }
      onToast('success', successMsg);
      await loadData();
      return true;
    } catch {
      onToast('error', 'Network error while updating client portal.');
      return false;
    } finally {
      setBusyAction(false);
    }
  };

  const activeProject = projects.find((p) => p.id === selectedProjectId) || projects[0] || null;
  const projMilestones = milestones.filter((m) => m.projectId === activeProject?.id);
  const projDeliverables = deliverables.filter((d) => d.projectId === activeProject?.id);
  const projInvoices = invoices.filter((i) => i.projectId === activeProject?.id);
  const projMessages = messages.filter((m) => m.projectId === activeProject?.id);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-extrabold text-white flex items-center gap-2">
            <FolderKanban className="h-5 w-5 text-[#C4A5FF]" />
            <span>Client Portal Workspaces</span>
          </h2>
          <p className="text-xs text-zinc-400">
            Provision customer portal accounts, publish milestones &amp; deliverables, issue KES
            invoices, and respond to client messages.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/15 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Sync Workspaces</span>
        </button>
      </div>

      {/* Provision New Client Account */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await postAction(
            {
              action: 'provision_account',
              fullName: newAccName,
              email: newAccEmail,
              phone: newAccPhone,
              company: newAccCompany,
              password: newAccPassword,
            },
            'Client portal account provisioned with starter workspace.'
          );
          if (ok) {
            setNewAccName('');
            setNewAccEmail('');
            setNewAccPhone('');
            setNewAccCompany('');
            setNewAccPassword('');
          }
        }}
        className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4"
      >
        <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-[#C4A5FF]" />
          <span>Provision Client Portal Account</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="text"
            required
            placeholder="Full Name *"
            value={newAccName}
            onChange={(e) => setNewAccName(e.target.value)}
            className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
          />
          <input
            type="email"
            required
            placeholder="Email Address *"
            value={newAccEmail}
            onChange={(e) => setNewAccEmail(e.target.value)}
            className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
          />
          <input
            type="tel"
            required
            placeholder="Phone (+254...) *"
            value={newAccPhone}
            onChange={(e) => setNewAccPhone(e.target.value)}
            className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
          />
          <input
            type="text"
            placeholder="Company (Optional)"
            value={newAccCompany}
            onChange={(e) => setNewAccCompany(e.target.value)}
            className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="Initial Password *"
            value={newAccPassword}
            onChange={(e) => setNewAccPassword(e.target.value)}
            className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] text-zinc-400">
            Active client accounts: <strong className="text-white">{accounts.length}</strong> ·
            Projects: <strong className="text-white">{projects.length}</strong>
          </span>
          <button
            type="submit"
            disabled={busyAction}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#7137D8] px-4 py-2 text-xs font-bold text-white hover:bg-[#5E28C2] disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Create Account</span>
          </button>
        </div>
      </form>

      {/* Active Project Workspace Inspector */}
      {projects.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-10 text-center text-xs text-zinc-400">
          No client portal projects yet. Provision a client account above or invite customers to
          activate at <span className="font-mono text-white">/client-portal</span>.
        </div>
      ) : (
        <div className="space-y-6">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Inspect Client Project
              </p>
              <p className="text-sm font-extrabold text-white">
                {activeProject?.title} ({activeProject?.code})
              </p>
            </div>
            <select
              value={activeProject?.id || ''}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="rounded-xl border border-white/15 bg-black px-3.5 py-2 text-xs font-bold text-white"
            >
              {projects.map((p) => {
                const owner = accounts.find((a) => a.id === p.accountId);
                return (
                  <option key={p.id} value={p.id}>
                    {p.code} — {owner?.fullName || 'Client'} ({p.title})
                  </option>
                );
              })}
            </select>
          </div>

          {activeProject && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Milestones Control */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <Flag className="h-4 w-4 text-[#C4A5FF]" />
                  <span>Milestones ({projMilestones.length})</span>
                </h3>
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {projMilestones.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-white truncate">{m.title}</p>
                        <p className="font-mono text-[11px] text-zinc-400">{m.dueDate}</p>
                      </div>
                      <select
                        value={m.status}
                        onChange={(e) =>
                          void postAction(
                            {
                              action: 'update_milestone_status',
                              milestoneId: m.id,
                              status: e.target.value as MilestoneStatus,
                            },
                            'Milestone status updated.',
                            'PATCH'
                          )
                        }
                        className="rounded-lg border border-white/15 bg-black px-2 py-1 text-[11px] text-white"
                      >
                        <option value="Completed">Completed</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Upcoming">Upcoming</option>
                        <option value="Blocked">Blocked</option>
                      </select>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const ok = await postAction(
                      {
                        action: 'add_milestone',
                        projectId: activeProject.id,
                        title: msTitle,
                        dueDate: msDueDate,
                        sequenceOrder: projMilestones.length + 1,
                      },
                      'Milestone added.'
                    );
                    if (ok) {
                      setMsTitle('');
                      setMsDueDate('');
                    }
                  }}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-white/10"
                >
                  <input
                    type="text"
                    required
                    placeholder="Milestone title"
                    value={msTitle}
                    onChange={(e) => setMsTitle(e.target.value)}
                    className="sm:col-span-2 rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="date"
                    required
                    value={msDueDate}
                    onChange={(e) => setMsDueDate(e.target.value)}
                    className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="sm:col-span-3 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-[#7137D8] cursor-pointer"
                  >
                    + Add Milestone
                  </button>
                </form>
              </div>

              {/* Deliverables Control */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <PackageCheck className="h-4 w-4 text-emerald-400" />
                  <span>Deliverables ({projDeliverables.length})</span>
                </h3>
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {projDeliverables.map((d) => (
                    <div
                      key={d.id}
                      className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white truncate">{d.title}</span>
                        <span className="font-mono text-[11px] text-[#C4A5FF] shrink-0">
                          {d.status}
                        </span>
                      </div>
                      {d.clientFeedback && (
                        <p className="text-[11px] text-zinc-400">
                          Client note: {d.clientFeedback}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const ok = await postAction(
                      {
                        action: 'add_deliverable',
                        projectId: activeProject.id,
                        title: dlTitle,
                        category: dlCategory,
                        previewUrl: dlUrl,
                        version: dlVersion,
                      },
                      'Deliverable published for client review.'
                    );
                    if (ok) setDlTitle('');
                  }}
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-white/10"
                >
                  <input
                    type="text"
                    required
                    placeholder="Deliverable title"
                    value={dlTitle}
                    onChange={(e) => setDlTitle(e.target.value)}
                    className="sm:col-span-2 rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Category"
                    value={dlCategory}
                    onChange={(e) => setDlCategory(e.target.value)}
                    className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Version (e.g. v1.3)"
                    value={dlVersion}
                    onChange={(e) => setDlVersion(e.target.value)}
                    className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="url"
                    placeholder="https:// preview URL"
                    value={dlUrl}
                    onChange={(e) => setDlUrl(e.target.value)}
                    className="sm:col-span-2 rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="sm:col-span-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-[#7137D8] cursor-pointer"
                  >
                    + Publish Deliverable
                  </button>
                </form>
              </div>

              {/* Invoices Control */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <FileText className="h-4 w-4 text-amber-300" />
                  <span>Invoices ({projInvoices.length})</span>
                </h3>
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {projInvoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-mono font-bold text-white">{inv.invoiceNumber}</p>
                        <p className="font-mono text-[11px] text-zinc-400">
                          {inv.currency} {inv.totalAmount.toLocaleString('en-US')} · Due{' '}
                          {inv.dueDate}
                        </p>
                      </div>
                      <select
                        value={inv.status}
                        onChange={(e) =>
                          void postAction(
                            {
                              action: 'update_invoice_status',
                              invoiceId: inv.id,
                              status: e.target.value as InvoiceStatus,
                            },
                            `Marked ${inv.invoiceNumber} as ${e.target.value}.`,
                            'PATCH'
                          )
                        }
                        className="rounded-lg border border-white/15 bg-black px-2 py-1 text-[11px] text-white"
                      >
                        <option value="Due">Due</option>
                        <option value="Paid">Paid</option>
                        <option value="Overdue">Overdue</option>
                      </select>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const ok = await postAction(
                      {
                        action: 'create_invoice',
                        projectId: activeProject.id,
                        dueDate: invDueDate,
                        currency: 'KES',
                        lineItems: [
                          {
                            description: invDesc,
                            quantity: 1,
                            unitPrice: Number(invAmount),
                          },
                        ],
                      },
                      'Invoice issued to client portal.'
                    );
                    if (ok) {
                      setInvDesc('');
                      setInvDueDate('');
                    }
                  }}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-white/10"
                >
                  <input
                    type="text"
                    required
                    placeholder="Line item description"
                    value={invDesc}
                    onChange={(e) => setInvDesc(e.target.value)}
                    className="sm:col-span-3 rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="number"
                    required
                    min={100}
                    placeholder="Amount (KES)"
                    value={invAmount}
                    onChange={(e) => setInvAmount(e.target.value)}
                    className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="date"
                    required
                    value={invDueDate}
                    onChange={(e) => setInvDueDate(e.target.value)}
                    className="sm:col-span-2 rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="sm:col-span-3 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-[#7137D8] cursor-pointer"
                  >
                    + Issue KES Invoice
                  </button>
                </form>
              </div>

              {/* Team Messages Control */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#C4A5FF]" />
                  <span>Direct Client Thread ({projMessages.length})</span>
                </h3>
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {projMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px] text-zinc-400">
                        <span className="font-bold text-white">
                          {msg.senderName} ({msg.senderType})
                        </span>
                        <span className="font-mono">{msg.createdAt.slice(0, 10)}</span>
                      </div>
                      <p className="text-zinc-200">{msg.body}</p>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const ok = await postAction(
                      {
                        action: 'send_message',
                        projectId: activeProject.id,
                        body: replyText,
                      },
                      'Team message posted to client thread.'
                    );
                    if (ok) setReplyText('');
                  }}
                  className="space-y-2 pt-2 border-t border-white/10"
                >
                  <textarea
                    rows={2}
                    required
                    placeholder="Reply to client in portal..."
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-black/60 p-3 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#7137D8] px-4 py-2 text-xs font-bold text-white hover:bg-[#5E28C2] cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Send Team Reply</span>
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
