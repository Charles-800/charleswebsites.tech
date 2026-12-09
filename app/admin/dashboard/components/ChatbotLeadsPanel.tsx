'use client';

import React, { useMemo, useState } from 'react';
import {
  Bot,
  Briefcase,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  Save,
  Search,
} from 'lucide-react';
import type { ChatLeadStatus } from '@/lib/server/chatLeadsStore';
import type { DashboardChatLead } from '../types';

interface ChatbotLeadsPanelProps {
  leads: DashboardChatLead[];
  onRefreshData: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
}

const LEAD_STATUS_BADGE: Record<ChatLeadStatus, string> = {
  NEW: 'bg-[#E5092F]/20 text-[#FF7A91] border-[#E5092F]/40',
  CONTACTED: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  QUALIFIED: 'bg-[#7137D8]/25 text-[#C4A5FF] border-[#7137D8]/45',
  CONVERTED: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  ARCHIVED: 'bg-zinc-500/20 text-zinc-400 border-zinc-500/40',
};

const ALL_STATUSES: ChatLeadStatus[] = [
  'NEW',
  'CONTACTED',
  'QUALIFIED',
  'CONVERTED',
  'ARCHIVED',
];

export default function ChatbotLeadsPanel({
  leads,
  onRefreshData,
  onToast,
}: ChatbotLeadsPanelProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ChatLeadStatus>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((lead) => {
      if (statusFilter !== 'ALL' && lead.status !== statusFilter) return false;
      if (!q) return true;
      return (
        lead.referenceNumber.toLowerCase().includes(q) ||
        lead.customerName.toLowerCase().includes(q) ||
        (lead.businessName || '').toLowerCase().includes(q) ||
        lead.phone.toLowerCase().includes(q) ||
        (lead.email || '').toLowerCase().includes(q) ||
        lead.serviceRequired.toLowerCase().includes(q)
      );
    });
  }, [leads, search, statusFilter]);

  const handleUpdateLead = async (
    id: string,
    payload: { status?: ChatLeadStatus; adminNotes?: string },
    successMsg: string
  ) => {
    setBusyId(id);
    try {
      const res = await fetch('/api/chat/leads', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...payload }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Could not update chatbot lead.');
        return;
      }
      onToast('success', successMsg);
      await onRefreshData();
    } catch {
      onToast('error', 'Network error while updating chatbot lead.');
    } finally {
      setBusyId(null);
    }
  };

  const toWhatsAppHref = (phone: string, customerName: string, service: string) => {
    const digits = phone.replace(/\D/g, '');
    const normalized = digits.startsWith('0') ? `254${digits.slice(1)}` : digits;
    const text = `Hello ${customerName}, thank you for contacting Charles Websites regarding ${service}.`;
    return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="space-y-5">
      {/* Header & Search Controls */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#E5092F] to-[#7137D8] text-white">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-white">
              AI Chatbot Leads &amp; Quotation Requests
            </h2>
            <p className="text-xs text-zinc-400">
              Submitted directly by visitors from the homepage AI Sales Assistant.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[210px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, service..."
              className="w-full rounded-xl border border-white/15 bg-black/60 pl-9 pr-3 py-2 text-xs text-white focus:border-[#7137D8] focus:outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ChatLeadStatus)}
            className="rounded-xl border border-white/15 bg-black px-3 py-2 text-xs text-white"
          >
            <option value="ALL">All Lead Statuses</option>
            {ALL_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void onRefreshData()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 hover:bg-white/10 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Leads List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-14 text-center text-xs text-zinc-400">
          No chatbot quotation leads match your current filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((lead) => {
            const noteVal =
              notesDraft[lead.id] !== undefined ? notesDraft[lead.id] : lead.adminNotes || '';
            const isExpanded = expandedId === lead.id;

            return (
              <div
                key={lead.id}
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#C4A5FF]">
                        {lead.referenceNumber}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${
                          LEAD_STATUS_BADGE[lead.status]
                        }`}
                      >
                        {lead.status}
                      </span>
                      <span className="rounded-md border border-white/10 bg-black/40 px-2 py-0.5 text-[10px] font-bold uppercase text-zinc-300">
                        {lead.sourceLocale}
                      </span>
                      <span className="text-[11px] font-mono text-zinc-500">
                        {new Date(lead.createdAt).toLocaleString()}
                      </span>
                    </div>

                    <h3 className="text-base font-extrabold text-white">
                      {lead.customerName}
                      {lead.businessName ? (
                        <span className="ml-2 text-xs font-semibold text-zinc-400">
                          — {lead.businessName}
                        </span>
                      ) : null}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-300">
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Phone className="h-3.5 w-3.5 text-zinc-400" />
                        {lead.phone}
                      </span>
                      {lead.email && (
                        <a
                          href={`mailto:${lead.email}`}
                          className="inline-flex items-center gap-1 text-[#C4A5FF] hover:underline"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          {lead.email}
                        </a>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Briefcase className="h-3.5 w-3.5 text-zinc-400" />
                        <strong className="text-white">{lead.serviceRequired}</strong>
                      </span>
                      {lead.estimatedBudget && (
                        <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                          Budget: {lead.estimatedBudget}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <a
                      href={toWhatsAppHref(lead.phone, lead.customerName, lead.serviceRequired)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600/90 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>WhatsApp</span>
                    </a>
                    <select
                      aria-label={`Update status for ${lead.customerName}`}
                      disabled={busyId === lead.id}
                      value={lead.status}
                      onChange={(e) =>
                        void handleUpdateLead(
                          lead.id,
                          { status: e.target.value as ChatLeadStatus },
                          `Updated ${lead.referenceNumber} status.`
                        )
                      }
                      className="rounded-xl border border-white/15 bg-black px-3 py-1.5 text-xs font-bold text-white"
                    >
                      {ALL_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">
                  {lead.projectDescription}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    value={noteVal}
                    onChange={(e) =>
                      setNotesDraft((prev) => ({ ...prev, [lead.id]: e.target.value }))
                    }
                    placeholder="Add internal follow-up note..."
                    className="flex-1 rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white focus:border-[#7137D8] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busyId === lead.id}
                    onClick={() =>
                      void handleUpdateLead(
                        lead.id,
                        { adminNotes: noteVal },
                        `Saved notes for ${lead.referenceNumber}.`
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#7137D8] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#5E28C2] disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>Save Note</span>
                  </button>
                  {lead.conversationSummary && (
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : lead.id)}
                      className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-300 hover:bg-white/10 cursor-pointer"
                    >
                      {isExpanded ? 'Hide Chat Log' : 'View Chat Context'}
                    </button>
                  )}
                </div>

                {isExpanded && lead.conversationSummary && (
                  <pre className="rounded-xl border border-white/10 bg-[#07070A] p-3 text-[11px] text-zinc-400 whitespace-pre-wrap font-mono overflow-x-auto">
                    {lead.conversationSummary}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
