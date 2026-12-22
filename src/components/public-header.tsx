'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Menu, MessageCircle, X } from 'lucide-react';
import { Logo } from './logo';
import { Button } from './ui';

const NAV = [
  { href: '/#services', label: 'Services' },
  { href: '/#prices', label: 'Data prices' },
  { href: '/#store', label: 'Store' },
  { href: '/#how', label: 'How it works' },
  { href: '/#support', label: 'Support' },
];

export function PublicHeader({
  tenantName,
  tenantLogoUrl,
  signedIn,
  whatsappNumber,
}: {
  tenantName: string;
  tenantLogoUrl?: string | null;
  signedIn: boolean;
  whatsappNumber?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const waLink = whatsappNumber
    ? `https://wa.me/${whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent('Hi, I need help with my account')}`
    : null;

  return (
    <header className="sticky top-0 z-50 border-b border-ink-200/70 glass">
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <Logo name={tenantName} logoUrl={tenantLogoUrl} />

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-lg px-3 py-2 text-[13.5px] font-medium text-ink-600 transition hover:bg-ink-100/70 hover:text-ink-900"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          {waLink ? (
            <a
              href={waLink}
              target="_blank"
              rel="noreferrer"
              className="btn-ghost btn-sm text-emerald-700 hover:bg-emerald-50"
            >
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </a>
          ) : null}
          {signedIn ? (
            <Link href="/dashboard" className="btn-primary btn-sm">
              Open dashboard
            </Link>
          ) : (
            <>
              <Link href="/login" className="btn-ghost btn-sm">
                Sign in
              </Link>
              <Link href="/register" className="btn-primary btn-sm">
                Create free account
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="grid h-10 w-10 place-items-center rounded-xl border border-ink-200 bg-white text-ink-700 md:hidden"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open ? (
        <div className="border-t border-ink-200 bg-white px-4 pb-5 pt-3 md:hidden">
          <nav className="flex flex-col" aria-label="Mobile navigation">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-3 text-[14px] font-medium text-ink-700 hover:bg-ink-50"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="mt-3 grid gap-2">
            {signedIn ? (
              <Link href="/dashboard" className="btn-primary w-full">
                Open dashboard
              </Link>
            ) : (
              <>
                <Link href="/login" className="btn-outline w-full" onClick={() => setOpen(false)}>
                  Sign in
                </Link>
                <Link href="/register" className="btn-primary w-full" onClick={() => setOpen(false)}>
                  Create free account
                </Link>
              </>
            )}
            {waLink ? (
              <a href={waLink} target="_blank" rel="noreferrer" className="btn-ghost w-full text-emerald-700">
                <MessageCircle className="h-4 w-4" /> Chat on WhatsApp
              </a>
            ) : null}
          </div>
        </div>
      ) : null}
    </header>
  );
}
