import type { Metadata } from 'next';
import ClientPortalWorkspace from '@/components/client-portal/ClientPortalWorkspace';
import {
  getClientPortalWorkspace,
  getClientSessionFromRequest,
} from '@/lib/server/clientPortalStore';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Client Portal',
  description:
    'Secure customer workspace to track project milestones, review and approve deliverables, download official PDF invoices, and message the Charles Websites engineering team.',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ClientPortalPage() {
  const auth = await getClientSessionFromRequest();
  const initialWorkspace = auth ? await getClientPortalWorkspace(auth.account.id) : null;

  return <ClientPortalWorkspace initialWorkspace={initialWorkspace} />;
}
