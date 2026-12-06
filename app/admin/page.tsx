import { redirect } from 'next/navigation';
import { countAdmins, getAdminSessionFromRequest } from '@/lib/server/adminAuth';

export const dynamic = 'force-dynamic';

export default async function AdminPortalEntryPage() {
  const session = await getAdminSessionFromRequest();
  if (session) {
    redirect('/admin/dashboard');
  }

  const totalAdmins = await countAdmins();
  if (totalAdmins === 0) {
    redirect('/admin/register');
  }

  redirect('/admin/login');
}
