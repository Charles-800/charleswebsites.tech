'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Send, ShieldCheck, MessageSquare } from 'lucide-react';
import type { ClientMessage, ClientProject } from './types';

interface TeamMessagesPanelProps {
  project: ClientProject;
  messages: ClientMessage[];
  accessToken: string | null;
  onUpdated: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
}

export default function TeamMessagesPanel({
  project,
  messages,
  accessToken,
  onUpdated,
  onToast,
}: TeamMessagesPanelProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const hasUnreadTeam = messages.some((m) => m.senderType === 'team' && !m.readByClient);

  useEffect(() => {
    if (!hasUnreadTeam) return;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

    fetch('/api/client-portal/messages', {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ projectId: project.id }),
    })
      .then(() => onUpdated())
      .catch(() => {});
  }, [hasUnreadTeam, project.id, accessToken, onUpdated]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;

    setSending(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

      const res = await fetch('/api/client-portal/messages', {
        method: 'POST',
        headers,
        body: JSON.stringify({ projectId: project.id, body: clean }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Failed to send message.');
        return;
      }

      setDraft('');
      onToast('success', 'Message delivered to the Charles Websites engineering team.');
      await onUpdated();
    } catch {
      onToast('error', 'Network error while sending message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[#E8E8EC] bg-white overflow-hidden flex flex-col min-h-[540px]">
      <div className="border-b border-[#E8E8EC] px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-[family-name:var(--font-jakarta)] text-base font-extrabold text-[#151515] flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[#7137D8]" />
            <span>Direct Development Team Channel</span>
          </h2>
          <p className="text-xs text-[#686868]">
            {project.title} · Lead: {project.leadEngineer}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D]">
          <ShieldCheck className="h-4 w-4" />
          Private Client Thread
        </span>
      </div>

      {/* Message Feed */}
      <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4 bg-[#F7F7F9]/50 max-h-[460px]">
        {messages.length === 0 ? (
          <div className="py-12 text-center space-y-1.5">
            <p className="text-sm font-bold text-[#151515]">Start a conversation</p>
            <p className="text-xs text-[#686868]">
              Share content updates, brand assets, or technical questions with your assigned team.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isClient = msg.senderType === 'client';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isClient ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-1 flex items-center gap-2 text-[11px] text-[#686868]">
                  <span className="font-bold text-[#151515]">{msg.senderName}</span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">
                    {msg.createdAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
                <div
                  className={`max-w-xl rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                    isClient
                      ? 'bg-[#7137D8] text-white'
                      : 'border border-[#E8E8EC] bg-white text-[#151515]'
                  }`}
                >
                  {msg.body}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSend}
        className="border-t border-[#E8E8EC] bg-white p-4 sm:p-5 space-y-3"
      >
        <label htmlFor="team-msg-input" className="sr-only">
          Message to development team
        </label>
        <textarea
          id="team-msg-input"
          rows={3}
          required
          maxLength={3000}
          placeholder="Write a message, share domain details, or request a sprint update..."
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="w-full rounded-xl border border-[#E8E8EC] bg-[#F7F7F9] p-3 text-xs sm:text-sm text-[#151515] focus:border-[#7137D8] focus:bg-white focus:outline-none"
        />
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-[11px] tabular-nums text-[#686868]">
            {draft.length} / 3000 chars
          </span>
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="btn-primary-cta inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold text-white disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{sending ? 'Sending...' : 'Send to Team'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
