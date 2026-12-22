import Link from 'next/link';
import { WifiOff } from 'lucide-react';

export const metadata = { title: 'You are offline' };

export default function OfflinePage() {
  return (
    <main className="grid min-h-screen place-items-center bg-ink-50 px-6">
      <div className="w-full max-w-sm text-center">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-white text-ink-400 shadow-card">
          <WifiOff className="h-7 w-7" />
        </span>
        <h1 className="mt-4 font-display text-[22px] font-extrabold text-ink-950">You are offline</h1>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-500">
          Check your connection and try again. Your wallet balance and transactions are safe — nothing was lost.
        </p>
        <Link href="/dashboard" className="btn-primary mt-5 w-full">Try again</Link>
      </div>
    </main>
  );
}
