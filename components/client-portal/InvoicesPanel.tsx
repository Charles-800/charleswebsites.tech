'use client';

import React, { useState } from 'react';
import {
  Download,
  Eye,
  X,
  CreditCard,
  Loader2,
} from 'lucide-react';
import type { ClientInvoice, ClientProject, InvoiceStatus } from './types';

interface InvoicesPanelProps {
  invoices: ClientInvoice[];
  projects: ClientProject[];
  accessToken: string | null;
  onToast: (type: 'success' | 'error', msg: string) => void;
}

const STATUS_STYLE: Record<InvoiceStatus, string> = {
  Paid: 'text-[#15803D]',
  Due: 'text-[#B45309]',
  Overdue: 'text-[#B91C1C]',
};

function formatCurrency(amount: number, currency: string): string {
  return `${currency} ${Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function InvoicesPanel({
  invoices,
  projects,
  accessToken,
  onToast,
}: InvoicesPanelProps) {
  const [inspecting, setInspecting] = useState<ClientInvoice | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const projectMap = new Map(projects.map((p) => [p.id, p]));

  const totalPaid = invoices
    .filter((i) => i.status === 'Paid')
    .reduce((sum, i) => sum + i.totalAmount, 0);
  const totalBalance = invoices
    .filter((i) => i.status !== 'Paid')
    .reduce((sum, i) => sum + i.totalAmount, 0);

  const handleDownloadPdf = async (invoice: ClientInvoice) => {
    setDownloadingId(invoice.id);
    try {
      const headers: Record<string, string> = {};
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }

      const res = await fetch(
        `/api/client-portal/invoices/${encodeURIComponent(invoice.id)}/download`,
        { method: 'GET', headers }
      );
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        onToast('error', errBody?.error || 'Could not download invoice PDF.');
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${invoice.invoiceNumber}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      onToast('success', `Downloaded ${invoice.invoiceNumber}.pdf`);
    } catch {
      onToast('error', 'Failed to download PDF invoice.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Ledger Totals */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[#E8E8EC] bg-white p-5 space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-[#686868]">
            Total Invoices
          </p>
          <p className="font-mono text-2xl font-extrabold tabular-nums text-[#151515]">
            {invoices.length}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E8E8EC] bg-white p-5 space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-[#686868]">
            Total Paid
          </p>
          <p className="font-mono text-2xl font-extrabold tabular-nums text-[#15803D]">
            {formatCurrency(totalPaid, invoices[0]?.currency || 'KES')}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E8E8EC] bg-white p-5 space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-[#686868]">
            Balance Due
          </p>
          <p className="font-mono text-2xl font-extrabold tabular-nums text-[#7137D8]">
            {formatCurrency(totalBalance, invoices[0]?.currency || 'KES')}
          </p>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="rounded-2xl border border-[#E8E8EC] bg-white overflow-hidden">
        <div className="border-b border-[#E8E8EC] px-5 py-4 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-[family-name:var(--font-jakarta)] text-base font-extrabold text-[#151515]">
              Invoices &amp; Statements
            </h2>
            <p className="text-xs text-[#686868]">
              Inspect itemized charges and download official Charles Websites PDF invoices.
            </p>
          </div>
          <CreditCard className="h-5 w-5 text-[#7137D8] shrink-0" />
        </div>

        {invoices.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <p className="text-sm font-bold text-[#151515]">No invoices issued yet</p>
            <p className="text-xs text-[#686868]">
              Milestone invoices and official payment receipts will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#E8E8EC] bg-[#F7F7F9] text-[11px] font-bold uppercase tracking-wider text-[#686868]">
                  <th className="px-5 py-3.5">Invoice</th>
                  <th className="px-5 py-3.5">Project</th>
                  <th className="px-5 py-3.5">Issue · Due</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Amount</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E8EC]">
                {invoices.map((inv) => {
                  const proj = projectMap.get(inv.projectId);
                  const isDownloading = downloadingId === inv.id;

                  return (
                    <tr key={inv.id} className="hover:bg-[#F7F7F9]/60 transition-colors">
                      <td className="px-5 py-4 font-mono font-bold text-[#151515] whitespace-nowrap">
                        {inv.invoiceNumber}
                      </td>
                      <td className="px-5 py-4 text-xs text-[#686868]">
                        {proj ? `${proj.title}` : 'Client Project'}
                      </td>
                      <td className="px-5 py-4 font-mono text-xs tabular-nums text-[#686868] whitespace-nowrap">
                        {inv.issueDate} · Due {inv.dueDate}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        <span className={`text-xs font-extrabold ${STATUS_STYLE[inv.status]}`}>
                          {inv.status}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-right font-mono font-extrabold tabular-nums text-[#151515] whitespace-nowrap">
                        {formatCurrency(inv.totalAmount, inv.currency)}
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setInspecting(inv)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E8E8EC] bg-white px-3 py-1.5 text-xs font-bold text-[#151515] hover:border-[#7137D8] hover:text-[#7137D8] cursor-pointer whitespace-nowrap"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Inspect</span>
                          </button>
                          <button
                            type="button"
                            disabled={isDownloading}
                            onClick={() => void handleDownloadPdf(inv)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#7137D8] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#5E28C2] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                          >
                            {isDownloading ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )}
                            <span>{isDownloading ? 'Preparing...' : 'PDF'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Invoice Itemized Inspection Modal */}
      {inspecting && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl border border-[#E8E8EC] bg-white p-6 sm:p-7 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-[#E8E8EC] pb-4">
              <div>
                <p className="font-mono text-xs font-bold text-[#7137D8]">
                  {inspecting.invoiceNumber}
                </p>
                <h3 className="font-[family-name:var(--font-jakarta)] text-xl font-extrabold text-[#151515]">
                  Itemized Invoice Summary
                </h3>
                <p className="text-xs text-[#686868] tabular-nums">
                  Issued {inspecting.issueDate} · Due {inspecting.dueDate} ·{' '}
                  <span className={`font-bold ${STATUS_STYLE[inspecting.status]}`}>
                    {inspecting.status}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="rounded-lg border border-[#E8E8EC] p-2 text-[#686868] hover:text-[#151515] cursor-pointer"
                aria-label="Close invoice breakdown"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-[#E8E8EC] overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E8E8EC] bg-[#F7F7F9] text-[11px] font-bold uppercase text-[#686868]">
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3 text-right">Qty</th>
                    <th className="px-4 py-3 text-right">Unit Price</th>
                    <th className="px-4 py-3 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E8EC]">
                  {inspecting.lineItems.map((item, idx) => (
                    <tr key={`${item.description}-${idx}`}>
                      <td className="px-4 py-3 font-medium text-[#151515]">{item.description}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#686868]">
                        {item.quantity}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#686868]">
                        {formatCurrency(item.unitPrice, inspecting.currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-[#151515]">
                        {formatCurrency(item.amount, inspecting.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 bg-[#F7F7F9] rounded-xl p-4">
              <div className="space-y-1 text-xs text-[#686868] max-w-sm">
                <p className="font-bold text-[#151515]">
                  Payment Method: {inspecting.paymentMethod || 'M-Pesa / Bank Transfer'}
                </p>
                {inspecting.notes && <p className="leading-relaxed">{inspecting.notes}</p>}
              </div>
              <div className="space-y-1 text-right font-mono text-xs tabular-nums">
                <p className="text-[#686868]">
                  Subtotal: {formatCurrency(inspecting.subtotalAmount, inspecting.currency)}
                </p>
                <p className="text-[#686868]">
                  Tax: {formatCurrency(inspecting.taxAmount, inspecting.currency)}
                </p>
                <p className="text-base font-extrabold text-[#7137D8]">
                  Total: {formatCurrency(inspecting.totalAmount, inspecting.currency)}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="rounded-xl border border-[#E8E8EC] bg-white px-4 py-2 text-xs font-bold text-[#151515] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={downloadingId === inspecting.id}
                onClick={() => void handleDownloadPdf(inspecting)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#7137D8] px-4 py-2 text-xs font-bold text-white hover:bg-[#5E28C2] disabled:opacity-60 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>
                  {downloadingId === inspecting.id ? 'Generating PDF...' : 'Download Official PDF'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
