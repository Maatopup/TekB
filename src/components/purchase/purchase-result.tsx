'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Copy, RefreshCw, XCircle } from 'lucide-react';
import { Modal, Button, CopyButton } from '@/components/ui';
import { api, formatNairaClient } from '@/lib/client';
import { cn } from '@/lib/cn';

export interface PurchaseResultData {
  transactionId: string;
  reference: string;
  status: string;
  amountKobo: number;
  service: string;
  message: string;
  pin?: { serial: string; pin: string };
  pins?: Array<{ serial: string; pin: string }>;
  token?: string;
  units?: string;
  attempts?: Array<{
    providerName?: string | null;
    status: string;
    message?: string | null;
    latencyMs?: number;
  }>;
}

interface LiveTransaction {
  status: string;
  failureReason?: string | null;
  metaJson?: { token?: string; units?: string } | null;
  pin?: { serial: string; pin: string } | null;
  attempts?: Array<{
    providerName?: string | null;
    status: string;
    latencyMs?: number;
    createdAt?: string;
  }>;
}

export function PurchaseResultModal({
  result,
  onClose,
}: {
  result: PurchaseResultData | null;
  onClose: () => void;
}) {
  const [live, setLive] = useState<PurchaseResultData | null>(result);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    setLive(result);
  }, [result]);

  useEffect(() => {
    if (!live || !['PENDING', 'PROCESSING'].includes(live.status)) return;
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const check = async () => {
      if (cancelled) return;
      setChecking(true);
      try {
        const data = await api<{ transaction: LiveTransaction }>(
          `/api/transactions/${encodeURIComponent(live.reference)}`,
        );
        if (cancelled) return;
        const tx = data.transaction;
        setLive((current) =>
          current
            ? {
                ...current,
                status: tx.status,
                message:
                  tx.status === 'FAILED'
                    ? tx.failureReason ?? current.message
                    : tx.status === 'SUCCESS'
                      ? 'Your order was completed successfully.'
                      : current.message,
                token: tx.metaJson?.token ?? current.token,
                units: tx.metaJson?.units ?? current.units,
                pin: tx.pin ?? current.pin,
                attempts: tx.attempts?.length
                  ? tx.attempts.map((attempt) => ({
                      providerName: attempt.providerName,
                      status: attempt.status,
                      latencyMs: attempt.latencyMs,
                    }))
                  : current.attempts,
              }
            : current,
        );
        if (['SUCCESS', 'FAILED', 'REVERSED'].includes(tx.status) && timer) {
          clearInterval(timer);
          timer = null;
        }
      } catch {
        /* keep the last known status and retry */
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
  }, [live?.reference, live?.status]);

  if (!live) return null;
  const success = live.status === 'SUCCESS';
  const processing = live.status === 'PROCESSING' || live.status === 'PENDING';
  const attempts = live.attempts ?? [];
  const showAttempts = attempts.length > 1 || attempts.some((attempt) => attempt.status !== 'SUCCESS');

  return (
    <Modal open={Boolean(live)} onClose={onClose} size="md">
      <div className="text-center" role="status" aria-live="polite">
        <span
          className={cn(
            'mx-auto grid h-14 w-14 place-items-center rounded-2xl',
            success ? 'bg-emerald-50 text-emerald-600' : processing ? 'bg-sky-50 text-sky-600' : 'bg-rose-50 text-rose-600',
          )}
        >
          {success ? <CheckCircle2 className="h-7 w-7" /> : processing ? <Clock className="h-7 w-7" /> : <XCircle className="h-7 w-7" />}
        </span>
        <h2 className="mt-4 font-display text-[19px] font-extrabold text-ink-950">
          {success ? 'Delivered successfully' : processing ? 'Processing your order' : 'Transaction failed'}
        </h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-ink-500">
          {success
            ? 'Your order was completed successfully.'
            : processing
              ? 'Your order has been accepted and will be confirmed shortly. We will notify you.'
              : live.message}
        </p>
        <p className="mt-3 font-display text-[28px] font-extrabold tracking-tight text-ink-900">
          {formatNairaClient(live.amountKobo)}
        </p>
        <p className="text-[11.5px] text-ink-400">{live.service.replace('_', ' ')} · Ref {live.reference}</p>
      </div>

      {processing ? (
        <p className="mt-4 flex items-center justify-center gap-1.5 text-[10.5px] font-medium text-sky-700">
          <span className={cn('relative flex h-1.5 w-1.5', checking && 'animate-pulse')}>
            <span className="absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-70" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-sky-500" />
          </span>
          Live status — checking the provider every 2 seconds
        </p>
      ) : null}

      {showAttempts ? (
        <div className="mt-4 rounded-xl border border-ink-200 bg-ink-50/70 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-ink-500">Provider attempts</p>
            {attempts.length > 1 ? (
              <span className="badge badge-info !text-[8.5px]">auto-switched</span>
            ) : null}
          </div>
          <div className="mt-2 space-y-1.5">
            {attempts.map((attempt, index) => (
              <div key={`${attempt.providerName ?? 'provider'}-${index}`} className="flex items-center gap-2 text-[10.5px]">
                <span
                  className={cn(
                    'h-1.5 w-1.5 shrink-0 rounded-full',
                    attempt.status === 'SUCCESS'
                      ? 'bg-emerald-500'
                      : attempt.status === 'PENDING'
                        ? 'bg-sky-500'
                        : 'bg-rose-500',
                  )}
                />
                <span className="min-w-0 flex-1 truncate font-semibold text-ink-800">
                  {attempt.providerName ?? 'Provider'}
                </span>
                {attempt.latencyMs ? <span className="text-ink-400">{attempt.latencyMs}ms</span> : null}
                <span
                  className={cn(
                    'font-bold uppercase tracking-wide',
                    attempt.status === 'SUCCESS'
                      ? 'text-emerald-700'
                      : attempt.status === 'PENDING'
                        ? 'text-sky-700'
                        : 'text-rose-600',
                  )}
                >
                  {attempt.status.toLowerCase()}
                </span>
              </div>
            ))}
          </div>
          {attempts.some((attempt) => attempt.status !== 'SUCCESS' && attempt.status !== 'PENDING') ? (
            <p className="mt-2 flex items-center gap-1 text-[9.5px] leading-relaxed text-ink-500">
              <RefreshCw className="h-2.5 w-2.5" /> A failed provider is retried automatically on the next route.
            </p>
          ) : null}
        </div>
      ) : null}

      {live.token ? (
        <div className="mt-5 rounded-xl border border-ink-200 bg-ink-50 p-4 text-center">
          <p className="text-[10px] font-bold uppercase tracking-widest text-ink-500">Prepaid token</p>
          <p className="mt-1 break-all font-mono text-[15px] font-bold tracking-wider text-ink-900">{live.token}</p>
          <CopyButton value={live.token} label="Copy token" className="mt-2" />
        </div>
      ) : null}

      {live.pin ? (
        <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
          <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">Your PIN — save it now</p>
          <p className="mt-1.5 break-all font-mono text-[18px] font-bold tracking-wider text-ink-950">{live.pin.pin}</p>
          <p className="mt-1 text-[10.5px] text-emerald-800">Serial: {live.pin.serial}</p>
          <CopyButton value={live.pin.pin} label="Copy PIN" className="mt-2" />
          <p className="mt-1 text-[10px] text-emerald-700/80">PINs cannot be re-issued once revealed.</p>
        </div>
      ) : null}

      {live.units ? (
        <p className="mt-3 text-center text-[12px] text-ink-600">Units: <span className="font-semibold">{live.units}</span></p>
      ) : null}

      {!success && !processing ? (
        <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-center text-[11.5px] font-medium text-emerald-800">
          Your wallet has been refunded automatically.
        </p>
      ) : null}

      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <Link href={`/dashboard/transactions/${encodeURIComponent(live.reference)}`} className="btn-outline flex-1">
          View receipt
        </Link>
        <Button onClick={onClose} className="flex-1">
          Done
        </Button>
      </div>
    </Modal>
  );
}

export function ConfirmLine({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-ink-100 py-2 text-[12.5px] last:border-0">
      <span className="text-ink-500">{label}</span>
      <span className="text-right font-semibold text-ink-900">{value}</span>
    </div>
  );
}

export function BalanceAfter({ balance, amount }: { balance: number; amount: number }) {
  const remaining = balance - amount;
  return (
    <div className="mt-3 flex items-center justify-between rounded-xl bg-ink-50 px-3 py-2.5 text-[12px]">
      <span className="text-ink-500">Wallet after payment</span>
      <span className={cn('font-bold', remaining < 0 ? 'text-rose-600' : 'text-ink-900')}>{formatNairaClient(remaining)}</span>
    </div>
  );
}

export function PinSecretField({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-ink-100 px-2 py-1 font-mono text-[11px] text-ink-800">
      {value}
      <Copy className="h-3 w-3" />
    </span>
  );
}
