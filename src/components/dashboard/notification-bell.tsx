'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck } from 'lucide-react';
import { api, relativeTime } from '@/lib/client';
import { cn } from '@/lib/cn';

interface NotificationRow {
  id: string;
  title: string;
  body: string;
  event: string;
  readAt: string | null;
  createdAt: string;
}

export function NotificationBell({ initialUnread = 0 }: { initialUnread?: number }) {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(initialUnread);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  async function load() {
    setLoading(true);
    try {
      const data = await api<{ notifications: NotificationRow[]; unread: number }>('/api/notifications?limit=8');
      setItems(data.notifications);
      setUnread(data.unread);
    } catch {
      /* silent */
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const data = await api<{ unread: number }>('/api/notifications?limit=1');
        setUnread(data.unread);
      } catch {
        /* offline */
      }
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  async function markAllRead() {
    await api('/api/notifications/read', { method: 'POST', json: {} });
    setUnread(0);
    setItems((current) => current.map((item) => ({ ...item, readAt: new Date().toISOString() })));
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) load();
        }}
        className="relative grid h-9 w-9 place-items-center rounded-xl border border-ink-200 bg-white text-ink-600 transition hover:bg-ink-50"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
      >
        <Bell className="h-4 w-4" />
        {unread > 0 ? (
          <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 top-11 z-50 w-[340px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-lift animate-fade-up">
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
            <p className="text-[13px] font-semibold text-ink-900">Notifications</p>
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </button>
          </div>
          <div className="max-h-[360px] overflow-y-auto">
            {loading ? (
              <div className="space-y-3 p-4">
                {[0, 1, 2].map((i) => <div key={i} className="skeleton h-12 w-full" />)}
              </div>
            ) : items.length === 0 ? (
              <p className="p-6 text-center text-[12.5px] text-ink-500">You’re all caught up.</p>
            ) : (
              items.map((item) => (
                <div
                  key={item.id}
                  className={cn('border-b border-ink-50 px-4 py-3 last:border-0', !item.readAt && 'bg-brand-50')}
                >
                  <div className="flex items-start gap-2">
                    {!item.readAt ? <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" /> : null}
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-semibold text-ink-900">{item.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-ink-500">{item.body}</p>
                      <p className="mt-1 text-[10px] text-ink-400">{relativeTime(item.createdAt)}</p>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
          <Link
            href="/dashboard/notifications"
            onClick={() => setOpen(false)}
            className="block border-t border-ink-100 px-4 py-3 text-center text-[12px] font-semibold text-brand-700 hover:bg-brand-50"
          >
            View all notifications
          </Link>
        </div>
      ) : null}
    </div>
  );
}
