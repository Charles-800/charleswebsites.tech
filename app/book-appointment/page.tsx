import {
  getAllServices,
  getAppointmentSettings,
  getMonthAvailability,
  getNairobiDateTimeParts,
} from '@/lib/server/appointmentStore';
import BookAppointmentClient from './BookAppointmentClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Book a Free Consultation — Charles Websites',
  description:
    'Schedule a free consultation with Charles Websites for web development, AI automation, graphic design, mobile apps, and custom software in Kenya.',
};

export default async function BookAppointmentPage() {
  const [initialServices, settings] = await Promise.all([
    getAllServices(false),
    getAppointmentSettings(),
  ]);

  const nairobiNow = getNairobiDateTimeParts();
  const currentMonth = nairobiNow.dateStr.slice(0, 7);
  const initialMonthAvailability = await getMonthAvailability(
    currentMonth,
    initialServices[0]?.id
  );

  return (
    <BookAppointmentClient
      initialServices={initialServices}
      physicalLocation={settings.physicalLocation || 'Charles Websites Studio, Nairobi, Kenya'}
      whatsappNumber={settings.whatsappNumber || '254184648538'}
      initialMonthAvailability={initialMonthAvailability}
      todayNairobi={nairobiNow.dateStr}
    />
  );
}
