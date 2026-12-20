import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  HelpCircle,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { getAuth } from '@/lib/auth';
import { getTransactionDetail } from '@/lib/services/purchase';
import { ApiError } from '@/lib/api';
import { formatNaira } from '@/lib/money';
import { formatDateTime } from '@/lib/format';
import { TRANSACTION_STATUS_META, type TransactionStatus } from '@/lib/constants';
import { PageHeader } from '@/components/page-header';
import { Card, CopyButton } from '@/components/ui';
import { PrintButton } from '@/components/print-button';
import { LiveTransactionRefresh } from '@/components/dashboard/live-transaction-refresh';
import { cn } from '@/lib/cn';

export const dynamic = 'force-dynamic';

export default async function TransactionDetailPage({ params }: { params: Promise<{ reference: string }> }) {
  const auth = await getAuth();
  if (!auth) return null;
  const { reference } = await params;

  let tx;
  try {
    tx = await getTransactionDetail(auth.tenant.id, auth.user.id, decodeURIComponent(reference));
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  const meta = TRANSACTION_STATUS_META[tx.status as TransactionStatus] ?? TRANSACTION_STATUS_META.PENDING;
  const success = tx.status === 'SUCCESS';
  const failed = tx.status === 'FAILED';
  const pending = !success && !failed;
  const token = (tx.metaJson as { token?: string } | null)?.token;
  const units = (tx.metaJson as { units?: string } | null)?.units;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Transaction receipt"
        description={`Reference ${tx.reference}`}
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Transactions', href: '/dashboard/transactions' }, { label: 'Receipt' }]}
        actions={<PrintButton />}
      />

      <Card className="overflow-hidden">
        <div className={cn('px-5 py-6 text-center sm:px-8', success ? 'bg-emerald-50/60' : failed ? 'bg-rose-50/60' : 'bg-sky-50/60')}>
          <span className={cn('mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-white shadow-sm', success ? 'text-emerald-600' : failed ? 'text-rose-600' : 'text-sky-600')}>
            {success ? <CheckCircle2 className="h-7 w-7" /> : failed ? <XCircle className="h-7 w-7" /> : <Clock className="h-7 w-7" />}
          </span>
          <h2 className="mt-3 font-display text-[19px] font-extrabold text-ink-950">{meta.label}</h2>
          <p className="mt-1 text-[12px] text-ink-500">
            {success ? 'Your order was delivered successfully.' : failed ? tx.failureReason ?? 'We could not complete this order.' : 'Waiting for confirmation on this order.'}
          </p>
          <p className="mt-3 font-display text-[32px] font-extrabold tracking-tight text-ink-950">{formatNaira(tx.amount)}</p>
          <p className="text-[11px] text-ink-400">{tx.service.replace('_', ' ')} · {formatDateTime(tx.createdAt)}</p>
        </div>

        <div className="border-t border-ink-100 px-5 py-5 sm:px-8">
          <dl className="divide-y divide-ink-100 text-[12.5px]">
            <Row label="Reference" value={<span className="inline-flex items-center gap-1 font-mono text-[11.5px]">{tx.reference}<CopyButton value={tx.reference} label="" /></span>} />
            <Row label="Service" value={tx.service.replace('_', ' ')} />
            {tx.planName ? <Row label="Plan / package" value={tx.planName} /> : null}
            <Row label="Recipient" value={tx.recipientName ? `${tx.recipientName} · ${tx.recipient}` : tx.recipient} />
            {tx.meterType ? <Row label="Meter type" value={tx.meterType} /> : null}
            <Row label="Amount charged" value={formatNaira(tx.amount)} />
            <Row label="Payment channel" value={tx.channel === 'WHATSAPP' ? 'WhatsApp bot' : tx.channel === 'API' ? 'API' : 'Website'} />
            <Row label="Status" value={<span className={meta.className}>{meta.label}</span>} />
            <Row label="Date" value={formatDateTime(tx.createdAt)} />
            {tx.completedAt ? <Row label="Completed" value={formatDateTime(tx.completedAt)} /> : null}
            {tx.refundedAt ? <Row label="Refunded" value={<span className="font-semibold text-emerald-600">{formatDateTime(tx.refundedAt)}</span>} /> : null}
          </dl>

          {token ? (
            <div className="mt-4 rounded-xl border border-brand-200 bg-brand-50 p-4 text-center">
              <p className="text-[10px] font-bold uppercase tracking-widest text-brand-700">Prepaid token</p>
              <p className="mt-1 break-all font-mono text-[16px] font-bold tracking-wider text-ink-950">{token}</p>
              {units ? <p className="mt-1 text-[11px] text-ink-500">{units} units</p> : null}
              <CopyButton value={token} label="Copy token" className="mt-2" />
            </div>
          ) : null}

          {tx.pin ? (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
              <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">Your PIN</p>
              <p className="mt-1 break-all font-mono text-[19px] font-bold tracking-wider text-ink-950">{tx.pin.pin}</p>
              <p className="mt-1 text-[11px] text-ink-500">Serial: {tx.pin.serial}</p>
              <CopyButton value={tx.pin.pin} label="Copy PIN" className="mt-2" />
            </div>
          ) : null}

          {tx.attempts.length > 1 || tx.attempts.some((attempt) => attempt.status !== 'SUCCESS') ? (
            <div className="mt-4 rounded-xl border border-ink-200 bg-ink-50/70 p-3">
              <p className="text-[10px] font-bold uppercase tracking-widest text-ink-500">Provider routing</p>
              <p className="mt-0.5 text-[10.5px] text-ink-500">
                Failed API responses are retried automatically on the next provider.
              </p>
              <div className="mt-2 space-y-1.5">
                {[...tx.attempts].reverse().map((attempt, index) => (
                  <div key={attempt.id} className="flex items-center gap-2 text-[10.5px]">
                    <span className="w-4 shrink-0 text-ink-400">{index + 1}.</span>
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
            </div>
          ) : null}

          {failed ? (
            <div className="mt-4 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-[11.5px] text-emerald-800">
              <RotateCcw className="mt-0.5 h-4 w-4 shrink-0" />
              {tx.refundedAt
                ? `Your wallet was refunded automatically on ${formatDateTime(tx.refundedAt)}. No action is needed.`
                : 'A refund is being processed and will reflect in your wallet shortly.'}
            </div>
          ) : null}

          {pending ? (
            <div className="mt-4 flex items-start gap-2 rounded-xl bg-sky-50 p-3 text-[11.5px] text-sky-800">
              <Clock className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                We are still confirming this order. If it fails, your wallet is refunded automatically — no need to contact support.
                <div className="mt-1.5">
                  <LiveTransactionRefresh reference={tx.reference} active={pending} initialStatus={tx.status} />
                </div>
              </div>
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap gap-2 print:hidden">
            <Link href="/dashboard/transactions" className="btn-outline btn-sm"><ArrowLeft className="h-3.5 w-3.5" /> All transactions</Link>
            <Link href={`/dashboard/support?ref=${encodeURIComponent(tx.reference)}`} className="btn-primary btn-sm"><HelpCircle className="h-3.5 w-3.5" /> Get help with this order</Link>
          </div>
        </div>
      </Card>

      <div className="mt-4 flex items-center justify-center gap-1.5 text-[10.5px] text-ink-400">
        <ShieldCheck className="h-3.5 w-3.5" /> Receipt generated by {auth.tenant.name} · {tx.id}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <dt className="text-ink-500">{label}</dt>
      <dd className="text-right font-semibold text-ink-900">{value}</dd>
    </div>
  );
}
