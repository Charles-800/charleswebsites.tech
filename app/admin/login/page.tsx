import { redirect } from 'next/navigation';
import { countAdmins, getAdminSessionFromRequest } from '@/lib/server/adminAuth';
import AdminLoginClient from './AdminLoginClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Administrator Login',
  description: 'Sign in to the private Charles Websites appointment and consultation management dashboard.',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ registered?: string; reset?: string }>;
}) {
  const session = await getAdminSessionFromRequest();
  if (session) {
    redirect('/admin/dashboard');
  }

  const [totalAdmins, sp] = await Promise.all([countAdmins(), searchParams]);
  return (
    <AdminLoginClient
      hasAdmin={totalAdmins > 0}
      justRegistered={sp.registered === '1'}
      justReset={sp.reset === '1'}
    />
  );
}
