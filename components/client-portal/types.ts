export type ClientPortalTab = 'overview' | 'milestones' | 'deliverables' | 'invoices' | 'messages';

export type ProjectStatus = 'Discovery' | 'In Progress' | 'Review' | 'Completed' | 'On Hold';
export type MilestoneStatus = 'Completed' | 'In Progress' | 'Upcoming' | 'Blocked';
export type DeliverableStatus = 'Pending Review' | 'Approved' | 'Changes Requested';
export type InvoiceStatus = 'Paid' | 'Due' | 'Overdue';

export interface PublicClientPortalAccount {
  id: string;
  clientId?: string | null;
  fullName: string;
  email: string;
  phone: string;
  company?: string | null;
  isActive: boolean;
  lastLogin: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientProject {
  id: string;
  accountId: string;
  code: string;
  title: string;
  serviceType: string;
  status: ProjectStatus;
  progressPercent: number;
  leadEngineer: string;
  targetLaunchDate?: string | null;
  summary?: string | null;
  stagingUrl?: string | null;
  liveUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientMilestone {
  id: string;
  projectId: string;
  accountId: string;
  sequenceOrder: number;
  title: string;
  description?: string | null;
  dueDate: string;
  status: MilestoneStatus;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientDeliverable {
  id: string;
  projectId: string;
  accountId: string;
  title: string;
  category: string;
  description?: string | null;
  previewUrl?: string | null;
  version: string;
  status: DeliverableStatus;
  clientFeedback?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientInvoiceLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface ClientInvoice {
  id: string;
  projectId: string;
  accountId: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  currency: string;
  subtotalAmount: number;
  taxAmount: number;
  totalAmount: number;
  status: InvoiceStatus;
  paidAt?: string | null;
  paymentMethod?: string | null;
  lineItems: ClientInvoiceLineItem[];
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientMessage {
  id: string;
  projectId: string;
  accountId: string;
  senderType: 'client' | 'team';
  senderName: string;
  body: string;
  readByClient: boolean;
  readByTeam: boolean;
  createdAt: string;
}

export interface ClientPortalWorkspaceData {
  account: PublicClientPortalAccount;
  projects: ClientProject[];
  milestones: ClientMilestone[];
  deliverables: ClientDeliverable[];
  invoices: ClientInvoice[];
  messages: ClientMessage[];
}

export function getSafeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
