import type { Metadata } from 'next';
import { LOCATION_LANDING_PAGES } from '@/lib/data/seo-pages';
import { buildLandingMetadata } from '@/lib/seo/metadata';
import SeoLandingPageRenderer from '@/components/seo/SeoLandingPageRenderer';

const pageData = LOCATION_LANDING_PAGES['web-design-nanyuki'];

export const metadata: Metadata = buildLandingMetadata(pageData);

export default function WebDesignNanyukiPage() {
  return <SeoLandingPageRenderer page={pageData} />;
}
