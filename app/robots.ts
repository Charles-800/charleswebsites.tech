import type { MetadataRoute } from 'next';
import { getCanonicalSiteUrl } from '@/lib/config/site';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getCanonicalSiteUrl();
  return {
    rules: [
      {
        userAgent: [
          'Googlebot',
          'Bingbot',
          'Applebot',
          'OAI-SearchBot',
          'GPTBot',
          'ChatGPT-User',
          'PerplexityBot',
          'ClaudeBot',
          'Google-Extended',
          '*',
        ],
        allow: '/',
        disallow: ['/api/', '/admin/', '/admin', '/client-portal', '/appointment-status'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}

