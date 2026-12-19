import AdminForgotPasswordClient from './AdminForgotPasswordClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Recover Password',
  description: 'Reset your administrator password using single-use email verification.',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; token?: string }>;
}) {
  const sp = await searchParams;
  return (
    <AdminForgotPasswordClient
      initialEmail={sp.email || ''}
      initialToken={sp.token || ''}
    />
  );
}
