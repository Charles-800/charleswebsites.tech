import AppointmentStatusClient from './AppointmentStatusClient';

export const metadata = {
  title: 'Check Appointment Status',
  description:
    'Look up your Charles Websites consultation appointment status using your reference number and registered email or phone.',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AppointmentStatusPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string }>;
}) {
  const sp = await searchParams;
  return <AppointmentStatusClient initialRef={sp.ref || ''} />;
}
