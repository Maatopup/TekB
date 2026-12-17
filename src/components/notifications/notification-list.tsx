'use client';

import { useMemo, useState } from 'react';
import { BellOff, CheckCheck } from 'lucide-react';
import { api, relativeTime } from '@/lib/client';
import { cn } from '@/lib/cn';
import { EmptyState } from '@/components/ui';
import { useToast } from '@/components/toast';

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  event: string;
  readAt: string | null;
  createdAt: string;
}

const TONE: Record<string, string> = {
  TRANSACTION_SUCCESS: 'bg-emerald-500',
  TRANSACTION_FAILED: 'bg-rose-500',
  WALLET_FUNDED: 'bg-emerald-500',
  KYC_APPROVED: 'bg-emerald-500',
  KYC_REJECTED: 'bg-rose-500',
  REFERRAL_SIGNUP: 'bg-violet-500',
  COMMISSION_EARNED: 'bg-amber-500',
};

export function NotificationList({ initial }: { initial: NotificationItem[] }) {
  const { toast } = useToast();
  const [items, setItems] = useState(initial);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [busy, setBusy] = useState(false);

  const unread = items.filter((item) => !item.readAt).length;
  const visible = useMemo(() => (filter === 'unread' ? items.filter((item) => !item.readAt) : items), [items, filter]);

  async function markAll() {
    setBusy(true);
    try {
      await api('/api/notifications/read', { method: 'POST', json: {} });
      setItems((current) => current.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })));
      toast({ title: 'All notifications marked read', tone: 'success' });
    } finally {
      setBusy(false);
    }
  }

  async function markOne(id: string) {
    if (items.find((item) => item.id === id)?.readAt) return;
    setItems((current) => current.map((item) => (item.id === id ? { ...item, readAt: new Date().toISOString() } : item)));
    await api('/api/notifications/read', { method: 'POST', json: { ids: [id] } }).catch(() => undefined);
  }

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 p-3 sm:p-4">
        <div className="flex gap-1.5">
          {(['all', 'unread'] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={cn(
                'rounded-full px-3 py-1.5 text-[11.5px] font-semibold transition',
                filter === value ? 'bg-ink-900 text-white' : 'bg-ink-100 text-ink-600',
              )}
            >
              {value === 'all' ? 'All' : `Unread${unread ? ` (${unread})` : ''}`}
            </button>
          ))}
        </div>
        <button type="button" onClick={markAll} disabled={busy || unread === 0} className="btn-outline btn-sm disabled:opacity-40">
          <CheckCheck className="h-3.5 w-3.5" /> Mark all read
        </button>
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={<BellOff className="h-5 w-5" />} title={filter === 'unread' ? 'Nothing unread' : 'No notifications yet'} description="Wallet, transaction and account updates will appear here." />
      ) : (
        <div className="divide-y divide-ink-100">
          {visible.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => markOne(item.id)}
              className={cn('flex w-full items-start gap-3 px-4 py-3.5 text-left transition hover:bg-ink-50/70', !item.readAt && 'bg-brand-50')}
            >
              <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', item.readAt ? 'bg-ink-200' : TONE[item.event] ?? 'bg-brand')} />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className={cn('text-[12.5px]', item.readAt ? 'font-medium text-ink-700' : 'font-bold text-ink-950')}>{item.title}</p>
                  <span className="shrink-0 text-[10px] text-ink-400">{relativeTime(item.createdAt)}</span>
                </div>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-500">{item.body}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
