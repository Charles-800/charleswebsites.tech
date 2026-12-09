'use client';

import React, { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
  LayoutDashboard,
  Flag,
  PackageCheck,
  FileText,
  MessageSquare,
  RefreshCw,
  LogOut,
  ExternalLink,
  Calendar,
  Menu,
  X,
  CheckCircle2,
  AlertCircle,
  ChevronRight,
} from 'lucide-react';
import ClientAuthCard from './ClientAuthCard';
import MilestonesPanel from './MilestonesPanel';
import DeliverablesPanel from './DeliverablesPanel';
import InvoicesPanel from './InvoicesPanel';
import TeamMessagesPanel from './TeamMessagesPanel';
import {
  getSafeExternalUrl,
  type ClientPortalTab,
  type ClientPortalWorkspaceData,
} from './types';

interface ClientPortalWorkspaceProps {
  initialWorkspace: ClientPortalWorkspaceData | null;
}

export default function ClientPortalWorkspace({
  initialWorkspace,
}: ClientPortalWorkspaceProps) {
  const [workspace, setWorkspace] = useState<ClientPortalWorkspaceData | null>(initialWorkspace);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ClientPortalTab>('overview');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    initialWorkspace?.projects[0]?.id || null
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const showToast = useCallback((type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
  }, []);

  const refreshWorkspace = useCallback(async () => {
    setRefreshing(true);
    try {
      const headers: Record<string, string> = {};
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      const res = await fetch('/api/client-portal/workspace', { headers });
      if (res.status === 401) {
        setWorkspace(null);
        setAccessToken(null);
        return;
      }
      const data = await res.json();
      if (res.ok && data.ok && data.workspace) {
        setWorkspace(data.workspace as ClientPortalWorkspaceData);
      }
    } catch {
      showToast('error', 'Unable to refresh workspace right now.');
    } finally {
      setRefreshing(false);
    }
  }, [accessToken, showToast]);

  const handleAuthenticated = (nextWorkspace: ClientPortalWorkspaceData, token: string) => {
    setAccessToken(token);
    setWorkspace(nextWorkspace);
    setSelectedProjectId(nextWorkspace.projects[0]?.id || null);
    setActiveTab('overview');
  };

  const handleLogout = async () => {
    const headers: Record<string, string> = {};
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    await fetch('/api/client-portal/auth/logout', { method: 'POST', headers }).catch(() => {});
    setAccessToken(null);
    setWorkspace(null);
    setToast(null);
  };

  const activeProject = useMemo(() => {
    if (!workspace || workspace.projects.length === 0) return null;
    return (
      workspace.projects.find((p) => p.id === selectedProjectId) || workspace.projects[0]
    );
  }, [workspace, selectedProjectId]);

  const projectMilestones = useMemo(() => {
    if (!workspace || !activeProject) return [];
    return workspace.milestones.filter((m) => m.projectId === activeProject.id);
  }, [workspace, activeProject]);

  const projectDeliverables = useMemo(() => {
    if (!workspace || !activeProject) return [];
    return workspace.deliverables.filter((d) => d.projectId === activeProject.id);
  }, [workspace, activeProject]);

  const projectMessages = useMemo(() => {
    if (!workspace || !activeProject) return [];
    return workspace.messages.filter((m) => m.projectId === activeProject.id);
  }, [workspace, activeProject]);

  if (!workspace) {
    return <ClientAuthCard onAuthenticated={handleAuthenticated} />;
  }

  const pendingDeliverables = workspace.deliverables.filter(
    (d) => d.status === 'Pending Review'
  ).length;
  const openInvoices = workspace.invoices.filter((i) => i.status !== 'Paid');
  const openBalance = openInvoices.reduce((s, i) => s + i.totalAmount, 0);
  const unreadMessages = workspace.messages.filter(
    (m) => m.senderType === 'team' && !m.readByClient
  ).length;

  const navItems: Array<{
    id: ClientPortalTab;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
    {
      id: 'milestones',
      label: 'Milestones',
      icon: <Flag className="h-4 w-4" />,
      count: projectMilestones.length,
    },
    {
      id: 'deliverables',
      label: 'Deliverables',
      icon: <PackageCheck className="h-4 w-4" />,
      count: pendingDeliverables > 0 ? pendingDeliverables : undefined,
    },
    {
      id: 'invoices',
      label: 'Invoices',
      icon: <FileText className="h-4 w-4" />,
      count: openInvoices.length > 0 ? openInvoices.length : undefined,
    },
    {
      id: 'messages',
      label: 'Team Chat',
      icon: <MessageSquare className="h-4 w-4" />,
      count: unreadMessages > 0 ? unreadMessages : undefined,
    },
  ];

  const stagingUrl = getSafeExternalUrl(activeProject?.stagingUrl);
  const liveUrl = getSafeExternalUrl(activeProject?.liveUrl);

  return (
    <div className="min-h-[calc(100vh-88px)] bg-[#F7F7F9] text-[#151515] flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 border-r border-[#E8E8EC] bg-white flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 border-b border-[#E8E8EC] flex items-center justify-between">
          <div>
            <p className="font-[family-name:var(--font-jakarta)] text-sm font-extrabold text-[#151515]">
              CLIENT <span className="text-[#7137D8]">PORTAL</span>
            </p>
            <p className="text-[11px] text-[#686868] truncate max-w-[170px]">
              {workspace.account.company || workspace.account.fullName}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden rounded-lg p-1.5 text-[#686868] hover:text-[#151515] cursor-pointer"
            aria-label="Close portal navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Client Portal Sections">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#7137D8] text-white'
                    : 'text-[#686868] hover:bg-[#F7F7F9] hover:text-[#151515]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? 'text-white/90' : 'text-[#7137D8]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}

          <div className="pt-3 mt-3 border-t border-[#E8E8EC] space-y-1">
            <Link
              href="/book-appointment"
              className="w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-bold text-[#151515] hover:bg-[#F7F7F9] hover:text-[#7137D8] whitespace-nowrap"
            >
              <Calendar className="h-4 w-4 text-[#7137D8]" />
              <span>Book Strategy Call</span>
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-bold text-[#E5092F] hover:bg-[#E5092F]/5 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </nav>

        <div className="p-4 border-t border-[#E8E8EC] text-xs space-y-0.5">
          <p className="font-bold text-[#151515] truncate">{workspace.account.fullName}</p>
          <p className="text-[11px] text-[#686868] truncate">{workspace.account.email}</p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-[#E8E8EC] bg-white px-4 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-xl border border-[#E8E8EC] bg-[#F7F7F9] p-2 text-[#151515] cursor-pointer"
              aria-label="Open portal navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#686868]">
                <span>Client Workspace</span>
                <ChevronRight className="h-3 w-3" />
                <span className="text-[#7137D8]">
                  {navItems.find((n) => n.id === activeTab)?.label}
                </span>
              </div>
              <h1 className="font-[family-name:var(--font-jakarta)] text-base sm:text-lg font-extrabold text-[#151515] truncate">
                {activeProject ? activeProject.title : 'Your Project Workspace'}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {workspace.projects.length > 1 && (
              <select
                aria-label="Select active project"
                value={activeProject?.id || ''}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="rounded-xl border border-[#E8E8EC] bg-[#F7F7F9] px-3 py-2 text-xs font-bold text-[#151515]"
              >
                {workspace.projects.map((proj) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.code} — {proj.title}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              disabled={refreshing}
              onClick={() => void refreshWorkspace()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8E8EC] bg-white px-3 py-2 text-xs font-bold text-[#151515] hover:border-[#7137D8] cursor-pointer whitespace-nowrap shrink-0"
              aria-label="Refresh workspace"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1200px] w-full space-y-6">
          {toast && (
            <div
              className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-semibold ${
                toast.type === 'success'
                  ? 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#15803D]'
                  : 'border-[#E5092F]/30 bg-[#E5092F]/5 text-[#B91C1C]'
              }`}
            >
              <span className="flex items-center gap-2">
                {toast.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                )}
                {toast.msg}
              </span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
            >
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* 4 KPI Strip */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="rounded-2xl border border-[#E8E8EC] bg-white p-5 space-y-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#686868]">
                        Project Progress
                      </p>
                      <p className="font-mono text-2xl font-extrabold tabular-nums text-[#7137D8]">
                        {activeProject?.progressPercent ?? 0}%
                      </p>
                      <p className="text-xs text-[#686868]">
                        {activeProject?.status || 'Active'}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-[#E8E8EC] bg-white p-5 space-y-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#686868]">
                        Milestones Complete
                      </p>
                      <p className="font-mono text-2xl font-extrabold tabular-nums text-[#151515]">
                        {projectMilestones.filter((m) => m.status === 'Completed').length} /{' '}
                        {projectMilestones.length}
                      </p>
                      <p className="text-xs text-[#686868]">Target {activeProject?.targetLaunchDate || 'TBD'}</p>
                    </div>
                    <div className="rounded-2xl border border-[#E8E8EC] bg-white p-5 space-y-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#686868]">
                        Pending Sign-Off
                      </p>
                      <p className="font-mono text-2xl font-extrabold tabular-nums text-[#B45309]">
                        {pendingDeliverables}
                      </p>
                      <p className="text-xs text-[#686868]">Deliverables awaiting review</p>
                    </div>
                    <div className="rounded-2xl border border-[#E8E8EC] bg-white p-5 space-y-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#686868]">
                        Open Balance
                      </p>
                      <p className="font-mono text-2xl font-extrabold tabular-nums text-[#151515]">
                        KES {openBalance.toLocaleString('en-US')}
                      </p>
                      <p className="text-xs text-[#686868]">
                        {openInvoices.length} unpaid invoice{openInvoices.length === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>

                  {/* Active Project Overview Card */}
                  {activeProject && (
                    <div className="rounded-2xl border border-[#E8E8EC] bg-white p-6 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1 max-w-2xl">
                          <p className="font-mono text-xs font-bold text-[#7137D8]">
                            {activeProject.code} · {activeProject.serviceType}
                          </p>
                          <h2 className="font-[family-name:var(--font-jakarta)] text-xl font-extrabold text-[#151515]">
                            {activeProject.title}
                          </h2>
                          {activeProject.summary && (
                            <p className="text-xs sm:text-sm leading-relaxed text-[#686868]">
                              {activeProject.summary}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {stagingUrl && (
                            <a
                              href={stagingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8E8EC] bg-[#F7F7F9] px-3.5 py-2 text-xs font-bold text-[#151515] hover:border-[#7137D8] hover:text-[#7137D8] whitespace-nowrap"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>Staging Build</span>
                            </a>
                          )}
                          {liveUrl && (
                            <a
                              href={liveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#151515] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#7137D8] whitespace-nowrap"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>Live Site</span>
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-[#E8E8EC] flex flex-wrap items-center justify-between gap-4 text-xs text-[#686868]">
                        <span>
                          Assigned Lead: <strong className="text-[#151515]">{activeProject.leadEngineer}</strong>
                        </span>
                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setActiveTab('deliverables')}
                            className="font-bold text-[#7137D8] hover:underline cursor-pointer"
                          >
                            Review Deliverables →
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('invoices')}
                            className="font-bold text-[#151515] hover:text-[#7137D8] cursor-pointer"
                          >
                            View Invoices →
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('messages')}
                            className="font-bold text-[#E5092F] hover:underline cursor-pointer"
                          >
                            Message Team →
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Quick Snapshots */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="rounded-2xl border border-[#E8E8EC] bg-white p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="font-[family-name:var(--font-jakarta)] text-sm font-extrabold text-[#151515]">
                          Upcoming Milestones
                        </h3>
                        <button
                          type="button"
                          onClick={() => setActiveTab('milestones')}
                          className="text-xs font-bold text-[#7137D8] hover:underline cursor-pointer"
                        >
                          Full timeline
                        </button>
                      </div>
                      <div className="divide-y divide-[#E8E8EC]">
                        {projectMilestones.slice(0, 4).map((m) => (
                          <div key={m.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                            <span className="font-semibold text-[#151515] truncate">{m.title}</span>
                            <span className="font-mono tabular-nums text-[#686868] shrink-0">
                              {m.status} · {m.dueDate}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-[#E8E8EC] bg-white p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="font-[family-name:var(--font-jakarta)] text-sm font-extrabold text-[#151515]">
                          Recent Team Activity
                        </h3>
                        <button
                          type="button"
                          onClick={() => setActiveTab('messages')}
                          className="text-xs font-bold text-[#7137D8] hover:underline cursor-pointer"
                        >
                          Open chat
                        </button>
                      </div>
                      <div className="space-y-3">
                        {projectMessages.slice(-3).map((msg) => (
                          <div key={msg.id} className="rounded-xl bg-[#F7F7F9] p-3 text-xs space-y-1">
                            <div className="flex items-center justify-between text-[11px] text-[#686868]">
                              <span className="font-bold text-[#151515]">{msg.senderName}</span>
                              <span className="font-mono tabular-nums">{msg.createdAt.slice(0, 10)}</span>
                            </div>
                            <p className="text-[#151515] line-clamp-2">{msg.body}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'milestones' && activeProject && (
                <MilestonesPanel project={activeProject} milestones={projectMilestones} />
              )}

              {activeTab === 'deliverables' && (
                <DeliverablesPanel
                  deliverables={projectDeliverables}
                  accessToken={accessToken}
                  onReviewed={refreshWorkspace}
                  onToast={showToast}
                />
              )}

              {activeTab === 'invoices' && (
                <InvoicesPanel
                  invoices={workspace.invoices}
                  projects={workspace.projects}
                  accessToken={accessToken}
                  onToast={showToast}
                />
              )}

              {activeTab === 'messages' && activeProject && (
                <TeamMessagesPanel
                  project={activeProject}
                  messages={projectMessages}
                  accessToken={accessToken}
                  onUpdated={refreshWorkspace}
                  onToast={showToast}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
