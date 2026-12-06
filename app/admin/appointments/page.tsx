import { redirect } from 'next/navigation';
import { getAdminSessionFromRequest } from '@/lib/server/adminAuth';

export const dynamic = 'force-dynamic';

export default async function AdminAppointmentsPage() {
  const session = await getAdminSessionFromRequest();
  if (!session) {
    redirect('/admin/login');
  }
  redirect('/admin/dashboard');
}
