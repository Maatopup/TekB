import Link from 'next/link';
import { Compass, Home, LifeBuoy } from 'lucide-react';
import { Logo } from '@/components/logo';
import { resolveTenant } from '@/lib/tenant';

export default async function NotFound() {
  const tenant = await resolveTenant();

  return (
    <main className="grid min-h-screen place-items-center bg-ink-50 px-4 py-16">
      <div className="card w-full max-w-lg p-8 text-center sm:p-10">
        <div className="mb-6 flex justify-center">
          <Logo name={tenant?.name ?? 'TekB'} logoUrl={tenant?.logoUrl} />
        </div>
        <span className="badge-info mx-auto">404 — page not found</span>
        <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-ink-900">
          This page took a wrong turn
        </h1>
        <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-ink-500">
          The link may be broken or the page may have moved. Your wallet and transactions are safe —
          head back to your dashboard to continue.
        </p>
        <div className="mt-7 flex flex-col justify-center gap-2 sm:flex-row">
          <Link href="/dashboard" className="btn-primary">
            <Compass className="h-4 w-4" /> Go to dashboard
          </Link>
          <Link href="/" className="btn-secondary">
            <Home className="h-4 w-4" /> Back home
          </Link>
          <Link href="/dashboard/support" className="btn-ghost">
            <LifeBuoy className="h-4 w-4" /> Get help
          </Link>
        </div>
      </div>
    </main>
  );
}
