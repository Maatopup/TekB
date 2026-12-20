'use client';

import Link from 'next/link';
import { CheckCircle2, Clock, Copy, XCircle } from 'lucide-react';
import { Modal, Button, CopyButton } from '@/components/ui';
import { formatNairaClient } from '@/lib/client';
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
}

export function PurchaseResultModal({
  result,
  onClose,
}: {
  result: PurchaseResultData | null;
  onClose: () => void;
}) {
  if (!result) return null;
  const success = result.status === 'SUCCESS';
  const processing = result.status === 'PROCESSING' || result.status === 'PENDING';

  return (
    <Modal open={Boolean(result)} onClose={onClose} size="md">
      <div className="text-center">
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
              : result.message}
        </p>
        <p className="mt-3 font-display text-[28px] font-extrabold tracking-tight text-ink-900">
          {formatNairaClient(result.amountKobo)}
        </p>
        <p className="text-[11.5px] text-ink-400">{result.service.replace('_', ' ')} · Ref {result.reference}</p>
      </div>

      {result.token ? (
        <div className="mt-5 rounded-xl border border-ink-200 bg-ink-50 p-4 text-center">
          <p className="text-[10px] font-bold uppercase tracking-widest text-ink-500">Prepaid token</p>
          <p className="mt-1 break-all font-mono text-[15px] font-bold tracking-wider text-ink-900">{result.token}</p>
          <CopyButton value={result.token} label="Copy token" className="mt-2" />
        </div>
      ) : null}

      {result.pin ? (
        <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
          <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">Your PIN — save it now</p>
          <p className="mt-1.5 break-all font-mono text-[18px] font-bold tracking-wider text-ink-950">{result.pin.pin}</p>
          <p className="mt-1 text-[10.5px] text-emerald-800">Serial: {result.pin.serial}</p>
          <CopyButton value={result.pin.pin} label="Copy PIN" className="mt-2" />
          <p className="mt-1 text-[10px] text-emerald-700/80">PINs cannot be re-issued once revealed.</p>
        </div>
      ) : null}

      {result.units ? (
        <p className="mt-3 text-center text-[12px] text-ink-600">Units: <span className="font-semibold">{result.units}</span></p>
      ) : null}

      {!success && !processing ? (
        <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-center text-[11.5px] font-medium text-emerald-800">
          Your wallet has been refunded automatically.
        </p>
      ) : null}

      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <Link href={`/dashboard/transactions/${encodeURIComponent(result.reference)}`} className="btn-outline flex-1">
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
