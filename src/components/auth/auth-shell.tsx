import Link from 'next/link';
import { CheckCircle2, ShieldCheck, Zap } from 'lucide-react';
import { Logo } from '@/components/logo';
import type { Tenant } from '@/lib/types';

export function AuthShell({
  tenant,
  title,
  subtitle,
  children,
  footer,
}: {
  tenant: Tenant;
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-ink-950 p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          className="pointer-events-none absolute inset-0 opacity-50"
          style={{
            background: `radial-gradient(700px circle at 10% 0%, ${tenant.primaryColor}, transparent 55%), radial-gradient(500px circle at 90% 90%, ${tenant.accentColor}44, transparent 60%)`,
          }}
        />
        <div className="relative">
          <Logo name={tenant.name} logoUrl={tenant.logoUrl} className="[&_span]:text-white" />
        </div>

        <div className="relative max-w-md">
          <h2 className="text-balance font-display text-[34px] font-extrabold leading-tight tracking-tight">
            {tenant.tagline ?? 'One secure wallet for data, airtime, bills and PINs.'}
          </h2>
          <ul className="mt-8 space-y-4">
            {[
              { icon: <Zap className="h-4 w-4" />, text: 'Instant delivery across all four Nigerian networks' },
              { icon: <ShieldCheck className="h-4 w-4" />, text: 'KYC-verified reserved account for automatic funding' },
              { icon: <CheckCircle2 className="h-4 w-4" />, text: 'Automatic refunds and provider failover on every purchase' },
            ].map((item) => (
              <li key={item.text} className="flex items-start gap-3 text-[13px] text-white/70">
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-white/10 text-brand-300">
                  {item.icon}
                </span>
                {item.text}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex items-center justify-between text-[11px] text-white/40">
          <span>© {new Date().getFullYear()} {tenant.legalName ?? tenant.name}</span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" /> Multi-tenant SaaS
          </span>
        </div>
      </aside>

      <main className="flex min-h-screen flex-col bg-white">
        <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4 lg:hidden">
          <Logo name={tenant.name} logoUrl={tenant.logoUrl} />
          <Link href="/" className="text-[12px] font-semibold text-ink-500 hover:text-ink-800">
            Back home
          </Link>
        </div>

        <div className="flex flex-1 items-center justify-center px-5 py-10 sm:px-10">
          <div className="w-full max-w-[400px] animate-fade-up">
            <div className="hidden lg:block">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-brand-700">{tenant.name}</p>
            </div>
            <h1 className="mt-2 font-display text-[26px] font-extrabold tracking-tight text-ink-950">{title}</h1>
            <p className="mt-1.5 text-[13.5px] text-ink-500">{subtitle}</p>
            <div className="mt-7">{children}</div>
            {footer ? <div className="mt-6 text-center text-[12.5px] text-ink-500">{footer}</div> : null}
          </div>
        </div>

        <div className="border-t border-ink-100 px-5 py-4 text-center text-[11px] text-ink-400 lg:hidden">
          <Link href="/legal/terms" className="hover:text-ink-700">Terms</Link>
          <span className="mx-2">·</span>
          <Link href="/legal/privacy" className="hover:text-ink-700">Privacy</Link>
        </div>
      </main>
    </div>
  );
}
