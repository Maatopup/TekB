import type { MetadataRoute } from 'next';
import { resolveTenant } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  let name = 'TekB';
  let description = 'Buy data, airtime, pay bills and get PINs instantly.';
  let theme = '#0F766E';

  try {
    const tenant = await resolveTenant();
    if (tenant) {
      name = tenant.name;
      description = tenant.tagline ?? tenant.description ?? description;
      theme = tenant.primaryColor;
    }
  } catch {
    /* fall back to platform defaults */
  }

  return {
    name: `${name} — VTU & bills`,
    short_name: name.length > 12 ? name.slice(0, 12) : name,
    description,
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f7f8fa',
    theme_color: theme,
    categories: ['finance', 'shopping', 'utilities'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Buy data', url: '/dashboard/data', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
      { name: 'Fund wallet', url: '/dashboard/wallet', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
      { name: 'Transactions', url: '/dashboard/transactions', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
