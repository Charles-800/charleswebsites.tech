import AdminForgotPasswordClient from './AdminForgotPasswordClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Recover Password — Charles Websites Admin',
  description: 'Reset your administrator password using single-use email verification.',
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
