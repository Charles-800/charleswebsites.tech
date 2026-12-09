'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  RotateCcw,
  Check,
  Clock,
  Send,
} from 'lucide-react';
import {
  getSafeExternalUrl,
  type ClientDeliverable,
  type DeliverableStatus,
} from './types';

interface DeliverablesPanelProps {
  deliverables: ClientDeliverable[];
  accessToken: string | null;
  onReviewed: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
}

const STATUS_TEXT: Record<DeliverableStatus, string> = {
  Approved: 'text-[#15803D]',
  'Pending Review': 'text-[#B45309]',
  'Changes Requested': 'text-[#B91C1C]',
};

export default function DeliverablesPanel({
  deliverables,
  accessToken,
  onReviewed,
  onToast,
}: DeliverablesPanelProps) {
  const [revisingId, setRevisingId] = useState<string | null>(null);
  const [feedbackDraft, setFeedbackDraft] = useState('');
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const submitReview = async (
    deliverableId: string,
    decision: 'Approved' | 'Changes Requested',
    feedback?: string
  ) => {
    setSubmittingId(deliverableId);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }

      const res = await fetch(
        `/api/client-portal/deliverables/${encodeURIComponent(deliverableId)}/review`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ decision, feedback }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast('error', data.error || 'Could not update deliverable review.');
        return;
      }

      setRevisingId(null);
      setFeedbackDraft('');
      onToast(
        'success',
        decision === 'Approved'
          ? 'Deliverable approved and logged to your project timeline.'
          : 'Revision feedback submitted directly to the engineering team.'
      );
      await onReviewed();
    } catch {
      onToast('error', 'Network error while submitting deliverable review.');
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#E8E8EC] bg-white p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-[family-name:var(--font-jakarta)] text-base sm:text-lg font-extrabold text-[#151515]">
            Deliverables &amp; Sign-Off
          </h2>
          <p className="text-xs text-[#686868]">
            Inspect staging previews, approve completed releases, or request targeted changes.
          </p>
        </div>
        <div className="font-mono text-xs font-bold tabular-nums text-[#686868]">
          {deliverables.filter((d) => d.status === 'Approved').length} / {deliverables.length}{' '}
          approved
        </div>
      </div>

      {deliverables.length === 0 ? (
        <div className="rounded-2xl border border-[#E8E8EC] bg-white p-10 text-center space-y-1.5">
          <p className="text-sm font-bold text-[#151515]">No deliverables published yet</p>
          <p className="text-xs text-[#686868]">
            Once engineering submits wireframes, staging previews, or launch packages, they appear
            here for your review.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {deliverables.map((item) => {
            const safeUrl = getSafeExternalUrl(item.previewUrl);
            const isRevising = revisingId === item.id;
            const busy = submittingId === item.id;

            return (
              <div
                key={item.id}
                className="rounded-2xl border border-[#E8E8EC] bg-white p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#686868]">
                      <span className="font-bold text-[#151515]">{item.category}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{item.version}</span>
                      <span>·</span>
                      <span className={`font-extrabold ${STATUS_TEXT[item.status]}`}>
                        {item.status}
                      </span>
                    </div>
                    <h3 className="font-[family-name:var(--font-jakarta)] text-base font-extrabold text-[#151515]">
                      {item.title}
                    </h3>
                    {item.description && (
                      <p className="text-xs sm:text-sm leading-relaxed text-[#686868]">
                        {item.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8E8EC] bg-[#F7F7F9] px-3.5 py-2 text-xs font-bold text-[#151515] hover:border-[#7137D8] hover:text-[#7137D8] transition-colors whitespace-nowrap shrink-0"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Inspect Preview</span>
                      </a>
                    )}

                    {item.status !== 'Approved' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void submitReview(item.id, 'Approved')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#15803D] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{busy ? 'Saving...' : 'Approve Deliverable'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setRevisingId(isRevising ? null : item.id);
                        setFeedbackDraft(item.clientFeedback || '');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8E8EC] bg-white px-3.5 py-2 text-xs font-bold text-[#151515] hover:border-[#E5092F] hover:text-[#E5092F] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{isRevising ? 'Cancel' : 'Request Revisions'}</span>
                    </button>
                  </div>
                </div>

                {item.clientFeedback && !isRevising && (
                  <div className="rounded-xl bg-[#F7F7F9] px-4 py-3 text-xs text-[#151515] space-y-1">
                    <p className="font-bold text-[#686868] flex items-center gap-1.5">
                      {item.status === 'Approved' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A]" />
                      ) : (
                        <Clock className="h-3.5 w-3.5 text-[#B91C1C]" />
                      )}
                      <span>
                        Client Feedback
                        {item.reviewedAt ? ` · ${item.reviewedAt.slice(0, 10)}` : ''}
                      </span>
                    </p>
                    <p className="leading-relaxed">{item.clientFeedback}</p>
                  </div>
                )}

                {isRevising && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void submitReview(item.id, 'Changes Requested', feedbackDraft);
                    }}
                    className="rounded-xl bg-[#F7F7F9] p-4 space-y-3"
                  >
                    <label
                      htmlFor={`feedback-${item.id}`}
                      className="block text-xs font-bold text-[#151515]"
                    >
                      Describe the adjustments or refinements you need *
                    </label>
                    <textarea
                      id={`feedback-${item.id}`}
                      rows={3}
                      required
                      minLength={3}
                      placeholder="Specify sections, copy edits, layout tweaks, or asset swaps..."
                      value={feedbackDraft}
                      onChange={(e) => setFeedbackDraft(e.target.value)}
                      className="w-full rounded-xl border border-[#E8E8EC] bg-white p-3 text-xs sm:text-sm text-[#151515] focus:border-[#7137D8] focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5092F] px-4 py-2 text-xs font-bold text-white hover:bg-[#C80828] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>{busy ? 'Submitting...' : 'Submit Revision Notes'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
