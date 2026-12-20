'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client';
import { cn } from '@/lib/cn';

/**
 * Keeps a pending receipt in sync with the provider without a manual reload.
 * The page refreshes as soon as the transaction moves to a terminal state, so
 * the customer sees a refund or delivery as soon as the API answers.
 */
export function LiveTransactionRefresh({
  reference,
  active,
  initialStatus,
}: {
  reference: string;
  active: boolean;
  initialStatus: string;
}) {
  const router = useRouter();
  const [live, setLive] = useState(active);
  const [checking, setChecking] = useState(false);
  const lastStatus = useRef(initialStatus);

  useEffect(() => {
    setLive(active);
  }, [active]);

  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const check = async () => {
      if (cancelled) return;
      setChecking(true);
      try {
        const data = await api<{ transaction: { status: string } }>(
          `/api/transactions/${encodeURIComponent(reference)}`,
        );
        if (cancelled) return;
        if (data.transaction.status !== lastStatus.current) {
          lastStatus.current = data.transaction.status;
          router.refresh();
        }
        if (['SUCCESS', 'FAILED', 'REVERSED'].includes(data.transaction.status)) {
          setLive(false);
          if (timer) clearInterval(timer);
          timer = null;
        }
      } catch {
        /* retry on the next tick */
      } finally {
        if (!cancelled) setChecking(false);
      }
    };

    void check();
    timer = setInterval(check, 2000);
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [live, reference, router]);

  if (!live) return null;

  return (
    <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-sky-700">
      <span className={cn('relative flex h-1.5 w-1.5', checking && 'animate-pulse')}>
        <span className="absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-70" />
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-sky-500" />
      </span>
      Live status — checking the provider every 2 seconds
    </span>
  );
}
