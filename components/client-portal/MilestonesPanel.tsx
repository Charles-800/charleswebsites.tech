'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, CircleDashed, AlertTriangle } from 'lucide-react';
import type { ClientMilestone, ClientProject, MilestoneStatus } from './types';

interface MilestonesPanelProps {
  project: ClientProject;
  milestones: ClientMilestone[];
}

const STATUS_STYLE: Record<MilestoneStatus, string> = {
  Completed: 'text-[#15803D]',
  'In Progress': 'text-[#7137D8]',
  Upcoming: 'text-[#686868]',
  Blocked: 'text-[#B91C1C]',
};

function renderStatusIcon(status: MilestoneStatus) {
  switch (status) {
    case 'Completed':
      return <CheckCircle2 className="h-4 w-4 text-[#16A34A] shrink-0" />;
    case 'In Progress':
      return <Clock className="h-4 w-4 text-[#7137D8] shrink-0" />;
    case 'Blocked':
      return <AlertTriangle className="h-4 w-4 text-[#E5092F] shrink-0" />;
    default:
      return <CircleDashed className="h-4 w-4 text-[#9CA3AF] shrink-0" />;
  }
}

export default function MilestonesPanel({ project, milestones }: MilestonesPanelProps) {
  const [filter, setFilter] = useState<'ALL' | MilestoneStatus>('ALL');

  const sorted = useMemo(
    () =>
      [...milestones]
        .filter((m) => filter === 'ALL' || m.status === filter)
        .sort((a, b) => a.sequenceOrder - b.sequenceOrder),
    [milestones, filter]
  );

  const completedCount = milestones.filter((m) => m.status === 'Completed').length;
  const completionPct =
    milestones.length > 0
      ? Math.round((completedCount / milestones.length) * 100)
      : project.progressPercent;

  return (
    <div className="space-y-5">
      {/* Progress Summary Card */}
      <div className="rounded-2xl border border-[#E8E8EC] bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-[family-name:var(--font-jakarta)] text-base sm:text-lg font-extrabold text-[#151515]">
              Project Milestones
            </h2>
            <p className="text-xs text-[#686868]">
              {project.title} · <span className="font-mono tabular-nums">{project.code}</span>
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-2xl font-extrabold tabular-nums text-[#7137D8]">
              {completionPct}%
            </p>
            <p className="text-[11px] font-semibold text-[#686868] tabular-nums">
              {completedCount} of {milestones.length} phases completed
            </p>
          </div>
        </div>

        <div className="h-2.5 w-full rounded-full bg-[#F1F1F5] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#7137D8] transition-all duration-300"
            style={{ width: `${Math.min(100, Math.max(4, completionPct))}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {(['ALL', 'Completed', 'In Progress', 'Upcoming', 'Blocked'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === status
                  ? 'border-[#7137D8] bg-[#7137D8] text-white'
                  : 'border-[#E8E8EC] bg-[#F7F7F9] text-[#686868] hover:text-[#151515]'
              }`}
            >
              {status === 'ALL' ? 'All Phases' : status}
            </button>
          ))}
        </div>
      </div>

      {/* Schedule Table / List */}
      <div className="rounded-2xl border border-[#E8E8EC] bg-white overflow-hidden">
        {sorted.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <p className="text-sm font-bold text-[#151515]">No milestones match this filter</p>
            <p className="text-xs text-[#686868]">
              Select All Phases to inspect the full engineering timeline.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E8E8EC]">
            {sorted.map((milestone) => (
              <div
                key={milestone.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#F7F7F9]/60 transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="mt-0.5 flex h-7 w-7 items-center justify-center rounded-lg border border-[#E8E8EC] bg-[#F7F7F9] font-mono text-xs font-bold tabular-nums text-[#151515] shrink-0">
                    {String(milestone.sequenceOrder).padStart(2, '0')}
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {renderStatusIcon(milestone.status)}
                      <h3 className="font-[family-name:var(--font-jakarta)] text-sm font-bold text-[#151515]">
                        {milestone.title}
                      </h3>
                    </div>
                    {milestone.description && (
                      <p className="text-xs leading-relaxed text-[#686868]">
                        {milestone.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 pl-10 sm:pl-0">
                  <span className={`text-xs font-extrabold ${STATUS_STYLE[milestone.status]}`}>
                    {milestone.status}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-[#686868]">
                    {milestone.completedAt
                      ? `Done ${milestone.completedAt}`
                      : `Target ${milestone.dueDate}`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
