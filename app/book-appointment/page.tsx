import type { Metadata } from 'next';
import { getCanonicalSiteUrl } from '@/lib/config/site';
import { buildBreadcrumbSchema, buildWebPageSchema } from '@/lib/seo/schema';
import {
  getAllServices,
  getAppointmentSettings,
  getMonthAvailability,
  getNairobiDateTimeParts,
} from '@/lib/server/appointmentStore';
import BookAppointmentClient from './BookAppointmentClient';

export const dynamic = 'force-dynamic';

const PAGE_DESCRIPTION =
  'Schedule a free consultation with Charles Websites for website design, e-commerce, AI chatbots, graphic design, mobile apps, and custom software in Kenya.';

export const metadata: Metadata = {
  title: 'Book a Free Consultation',
  description: PAGE_DESCRIPTION,
  alternates: {
    canonical: '/book-appointment',
  },
  openGraph: {
    title: 'Book a Free Consultation | Charles Websites',
    description: PAGE_DESCRIPTION,
    url: `${getCanonicalSiteUrl()}/book-appointment`,
    siteName: 'Charles Websites',
    type: 'website',
    locale: 'en_KE',
    images: [
      {
        url: '/assets/aistudio/CHARLES_WEBSITES_91d4851c.png',
        width: 2000,
        height: 2000,
        alt: 'Book a Free Consultation — Charles Websites',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Book a Free Consultation | Charles Websites',
    description: PAGE_DESCRIPTION,
    images: ['/assets/aistudio/CHARLES_WEBSITES_91d4851c.png'],
  },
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
    initialServices[0]?.id,
    { publicView: true }
  );

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'Book a Consultation', path: '/book-appointment' },
  ]);

  const webPageSchema = buildWebPageSchema({
    name: 'Book a Free Consultation | Charles Websites',
    description: PAGE_DESCRIPTION,
    path: '/book-appointment',
  });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(webPageSchema) }}
      />
      <BookAppointmentClient
        initialServices={initialServices}
        physicalLocation={settings.physicalLocation || 'Charles Websites Studio, Nairobi, Kenya'}
        whatsappNumber={settings.whatsappNumber || '254184648538'}
        initialMonthAvailability={initialMonthAvailability}
        todayNairobi={nairobiNow.dateStr}
      />
    </>
  );
}
