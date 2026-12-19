import { countAdmins, getAdminSessionFromRequest } from '@/lib/server/adminAuth';
import AdminRegisterClient from './AdminRegisterClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Administrator Setup',
  description: 'One-time secure administrator account registration for Charles Websites.',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminRegisterPage() {
  const [totalAdmins, session] = await Promise.all([
    countAdmins(),
    getAdminSessionFromRequest(),
  ]);

  const registrationLocked = totalAdmins > 0 && !session;
  return (
    <AdminRegisterClient
      registrationLocked={registrationLocked}
      isAuthenticatedAdmin={Boolean(session)}
    />
  );
}
