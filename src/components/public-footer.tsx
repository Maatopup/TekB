import Link from 'next/link';
import { MessageCircle, ShieldCheck } from 'lucide-react';
import { Logo } from './logo';
import type { Tenant } from '@/lib/types';

export function PublicFooter({ tenant, signedIn }: { tenant: Tenant; signedIn: boolean }) {
  const wa = tenant.whatsappNumber?.replace(/\D/g, '');
  return (
    <footer className="border-t border-ink-200 bg-white">
      <div className="container-page py-12">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <Logo name={tenant.name} logoUrl={tenant.logoUrl} />
            <p className="mt-4 max-w-sm text-[13px] leading-relaxed text-ink-500">
              {tenant.tagline ?? 'Instant data, airtime, bills and PINs — one wallet, every network.'}
            </p>
            <div className="mt-5 flex flex-wrap gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" /> Wallet protection
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ink-100 px-2.5 py-1 font-semibold text-ink-600">
                Secure PayVessel funding
              </span>
            </div>
          </div>

          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-ink-400">Services</p>
            <ul className="mt-3 space-y-2 text-[13px] text-ink-600">
              <li><Link href="/dashboard/data" className="hover:text-brand-700">Buy data</Link></li>
              <li><Link href="/dashboard/airtime" className="hover:text-brand-700">Airtime top-up</Link></li>
              <li><Link href="/dashboard/electricity" className="hover:text-brand-700">Electricity</Link></li>
              <li><Link href="/dashboard/cable" className="hover:text-brand-700">Cable TV</Link></li>
              <li><Link href="/dashboard/pins/exam" className="hover:text-brand-700">Exam PINs</Link></li>
            </ul>
          </div>

          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-ink-400">Company</p>
            <ul className="mt-3 space-y-2 text-[13px] text-ink-600">
              <li><Link href="/#support" className="hover:text-brand-700">Customer support</Link></li>
              <li><Link href="/legal/terms" className="hover:text-brand-700">Terms of service</Link></li>
              <li><Link href="/legal/privacy" className="hover:text-brand-700">Privacy policy</Link></li>
              <li><Link href="/docs" className="hover:text-brand-700">Developer &amp; API docs</Link></li>
              <li>
                <Link href={signedIn ? '/dashboard/referrals' : '/register'} className="hover:text-brand-700">
                  Refer &amp; earn
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-4 border-t border-ink-100 pt-6 text-[12px] text-ink-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} {tenant.legalName ?? tenant.name}. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-4">
            {tenant.supportEmail ? <a href={`mailto:${tenant.supportEmail}`} className="hover:text-ink-800">{tenant.supportEmail}</a> : null}
            {tenant.supportPhone ? <a href={`tel:${tenant.supportPhone}`} className="hover:text-ink-800">{tenant.supportPhone}</a> : null}
            {wa ? (
              <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-emerald-700">
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </footer>
  );
}
