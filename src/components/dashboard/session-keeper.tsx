'use client';

import { useEffect } from 'react';
import { api } from '@/lib/client';

/**
 * Quietly extends a live session so active users are never interrupted.
 * Runs at most once every 12 hours, and again after a long sleep/tab restore.
 */
export function SessionKeeper() {
  useEffect(() => {
    let last = 0;
    try {
      last = Number(localStorage.getItem('tekb:session-refreshed') ?? 0);
    } catch {
      last = 0;
    }

    const refresh = async (force = false) => {
      if (!force && Date.now() - last < 12 * 3600_000) return;
      try {
        await api('/api/auth/refresh', { method: 'POST' });
        last = Date.now();
        localStorage.setItem('tekb:session-refreshed', String(last));
      } catch {
        /* keep the existing session; never force a logout */
      }
    };

    void refresh();

    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - last > 6 * 3600_000) void refresh(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  return null;
}
