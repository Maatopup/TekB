'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Home } from 'lucide-react';

/**
 * Compact service header used across purchase screens: circular back control,
 * centred title and a circular home shortcut.
 */
export function ServiceTopBar({ title }: { title: string }) {
  const router = useRouter();

  return (
    <header className="relative mb-6 flex items-center justify-between">
      <button
        type="button"
        onClick={() => router.back()}
        aria-label="Go back"
        className="grid h-10 w-10 place-items-center rounded-full border border-ink-200 bg-white text-ink-700 shadow-sm transition hover:border-ink-300 hover:text-ink-950 active:scale-95"
      >
        <ArrowLeft className="h-[18px] w-[18px]" />
      </button>
      <h1 className="pointer-events-none absolute left-1/2 -translate-x-1/2 font-display text-[19px] font-extrabold tracking-tight text-ink-950">
        {title}
      </h1>
      <Link
        href="/dashboard"
        aria-label="Dashboard home"
        className="grid h-10 w-10 place-items-center rounded-full border border-ink-200 bg-white text-ink-700 shadow-sm transition hover:border-ink-300 hover:text-ink-950 active:scale-95"
      >
        <Home className="h-[18px] w-[18px]" />
      </Link>
    </header>
  );
}
