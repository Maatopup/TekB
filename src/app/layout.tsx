import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/inter';
import '@fontsource-variable/manrope';
import './globals.css';
import { ToastProvider } from '@/components/toast';
import { PwaRegister } from '@/components/pwa-register';
import { PREVIEW_FETCH_PATCH } from '@/lib/preview-script';
import { resolveTenant } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const tenant = await resolveTenant();
  const name = tenant?.name ?? 'TekB';
  const brandIcon = tenant?.faviconUrl ?? tenant?.logoUrl ?? null;
  const seo = (tenant?.settingsJson?.seo ?? {}) as { title?: string; description?: string };
  return {
    title: {
      default: seo.title ?? `${name} — Buy Data, Airtime, Pay Bills & Get PINs`,
      template: `%s · ${name}`,
    },
    description:
      seo.description ??
      tenant?.description ??
      'Buy affordable data, airtime, electricity tokens, cable TV and exam PINs instantly from one secure wallet.',
    applicationName: name,
    keywords: ['VTU', 'data', 'airtime', 'electricity', 'cable TV', 'WAEC PIN', 'NECO PIN', 'Nigeria', name],
    manifest: '/manifest.webmanifest',
    icons: brandIcon
      ? { icon: brandIcon, apple: brandIcon }
      : {
          icon: [
            { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
            { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
            { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          ],
          apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
        },
    appleWebApp: { capable: true, statusBarStyle: 'default', title: name },
    openGraph: {
      title: seo.title ?? `${name} — Instant VTU services`,
      description: tenant?.tagline ?? 'Data, airtime, bills and PINs delivered in seconds.',
      siteName: name,
      type: 'website',
    },
    robots: { index: true, follow: true },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const tenant = await resolveTenant();
  return {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 5,
    themeColor: tenant?.primaryColor ?? '#0f766e',
  };
}

function rgbTriplet(hex: string, fallback: string): string {
  const value = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : fallback;
  const int = Number.parseInt(value.slice(1), 16);
  return `${(int >> 16) & 255} ${(int >> 8) & 255} ${int & 255}`;
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const tenant = await resolveTenant();
  const brand = tenant?.primaryColor ?? '#0F766E';
  const accent = tenant?.accentColor ?? '#F59E0B';
  const style = {
    '--brand': brand,
    '--accent': accent,
    '--brand-rgb': rgbTriplet(brand, '#0F766E'),
    '--accent-rgb': rgbTriplet(accent, '#F59E0B'),
  } as React.CSSProperties;

  return (
    <html lang="en-NG" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREVIEW_FETCH_PATCH }} />
      </head>
      <body style={style}>
        <ToastProvider>
          <PwaRegister />
          {children}
        </ToastProvider>
      </body>
    </html>
  );
}
