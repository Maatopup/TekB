'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, KeyRound, Loader2, LockKeyhole, ShieldAlert } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client';
import { IDLE_PIN_TIMEOUT_MS } from '@/lib/constants';

const LAST_ACTIVITY_KEY = 'tekb:last-activity';
const PIN_EXEMPT_PREFIX = '/dashboard/profile';

/**
 * Locks the dashboard after an hour without interaction and requires the
 * customer's/admin's 4-digit transaction PIN to continue. The clock is shared
 * across tabs through localStorage, and the unlock is verified server-side.
 */
export function IdleLock({ userName, hasPin = true }: { userName: string; hasPin?: boolean }) {
  const pathname = usePathname();
  const [locked, setLocked] = useState(false);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const lockedRef = useRef(false);
  const activityRef = useRef(Date.now());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lockNow = useCallback(() => {
    if (lockedRef.current) return;
    lockedRef.current = true;
    setLocked(true);
    setPin('');
    setError(null);
  }, []);

  const schedule = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (lockedRef.current) return;
    const remaining = IDLE_PIN_TIMEOUT_MS - (Date.now() - activityRef.current);
    if (remaining <= 0) {
      lockNow();
      return;
    }
    timerRef.current = setTimeout(lockNow, Math.min(remaining, 2_147_000_000));
  }, [lockNow]);

  useEffect(() => {
    // A user with no PIN cannot unlock. Let them reach the profile page to
    // create one instead of trapping them behind an impossible modal.
    const exempt = !hasPin && pathname.startsWith(PIN_EXEMPT_PREFIX);
    if (exempt) {
      if (timerRef.current) clearTimeout(timerRef.current);
      lockedRef.current = false;
      setLocked(false);
      return;
    }
    const now = Date.now();
    let stored = 0;
    try {
      stored = Number(window.localStorage.getItem(LAST_ACTIVITY_KEY) ?? 0);
      if (!stored) window.localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
    } catch {
      stored = 0;
    }
    activityRef.current = stored > 0 ? stored : now;

    if (now - activityRef.current >= IDLE_PIN_TIMEOUT_MS) lockNow();
    else schedule();

    const mark = () => {
      if (lockedRef.current) return;
      const at = Date.now();
      if (at - activityRef.current >= 2_000) {
        activityRef.current = at;
        try {
          window.localStorage.setItem(LAST_ACTIVITY_KEY, String(at));
        } catch {
          /* storage can be disabled; the in-memory clock still works */
        }
      }
      schedule();
    };

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - activityRef.current >= IDLE_PIN_TIMEOUT_MS) lockNow();
      else schedule();
    };

    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'wheel'];
    events.forEach((event) => window.addEventListener(event, mark, { passive: true }));
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      events.forEach((event) => window.removeEventListener(event, mark));
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [hasPin, lockNow, pathname, schedule]);

  async function unlock(event: React.FormEvent) {
    event.preventDefault();
    if (pin.length !== 4 || busy) return;
    setBusy(true);
    setError(null);
    setNeedsSetup(false);
    try {
      await api('/api/auth/unlock', { method: 'POST', json: { pin } });
      const now = Date.now();
      activityRef.current = now;
      try {
        window.localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
      } catch {
        /* ignore */
      }
      lockedRef.current = false;
      setLocked(false);
      setPin('');
      schedule();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'pin_not_set') {
        setNeedsSetup(true);
      }
      setError(err instanceof ApiClientError ? err.message : 'Could not unlock. Please try again.');
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  if (!locked) return null;

  return (
    <div className="fixed inset-0 z-[120] grid place-items-center bg-ink-950/70 px-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Session locked">
      <div className="w-full max-w-[400px] rounded-2xl bg-white p-6 shadow-lift">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-amber-50 text-amber-600">
          <LockKeyhole className="h-5 w-5" />
        </span>
        <h2 className="mt-4 font-display text-[19px] font-extrabold tracking-tight text-ink-900">Session locked</h2>
        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-500">
          {userName ? `${userName}, you` : 'You'} have been away for an hour. Enter your 4-digit transaction PIN to continue.
        </p>

        {needsSetup || !hasPin ? (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-800">
            <p className="flex items-center gap-1.5 font-bold"><ShieldAlert className="h-3.5 w-3.5" /> No transaction PIN yet</p>
            <p className="mt-1">Create one in Profile &amp; security, then come back and unlock with it.</p>
            <Link href="/dashboard/profile#transaction-pin" className="mt-2 inline-flex items-center gap-1 font-bold text-amber-900 underline">
              Set transaction PIN <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        ) : (
          <form onSubmit={unlock} className="mt-5">
            <label htmlFor="idle-pin" className="text-[10px] font-bold uppercase tracking-wider text-ink-400">Transaction PIN</label>
            <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-ink-200 bg-ink-50 px-3">
              <KeyRound className="h-4 w-4 text-ink-300" />
              <input
                id="idle-pin"
                autoFocus
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))}
                className="h-12 w-full bg-transparent font-mono text-[20px] font-bold tracking-[0.5em] text-ink-900 outline-none"
                placeholder="••••"
              />
            </div>
            {error ? <p className="mt-2 text-[11px] font-semibold text-rose-600">{error}</p> : null}
            <button
              type="submit"
              disabled={pin.length !== 4 || busy}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-ink-900 px-4 py-3 text-[12.5px] font-bold text-white transition disabled:opacity-40"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockKeyhole className="h-4 w-4" />}
              {busy ? 'Unlocking…' : 'Unlock dashboard'}
            </button>
          </form>
        )}

        {error && (needsSetup || !hasPin) ? <p className="mt-2 text-[11px] font-semibold text-rose-600">{error}</p> : null}
        <p className="mt-4 text-center text-[10px] text-ink-400">
          Not you? <Link href="/login" className="font-bold text-ink-600 underline">Sign in again</Link>
        </p>
      </div>
    </div>
  );
}
