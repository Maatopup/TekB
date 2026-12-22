import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Clock, RotateCcw, XCircle } from 'lucide-react';
import { getAuth } from '@/lib/auth';
import { getTransactionDetail } from '@/lib/services/purchase';
import { ApiError } from '@/lib/api';
import { formatNaira } from '@/lib/money';
import { formatDateTime } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { Card, CopyButton } from '@/components/ui';
import { LiveTransactionRefresh } from '@/components/dashboard/live-transaction-refresh';
import { cn } from '@/lib/cn';

export const dynamic = 'force-dynamic';

export default async function AdminTransactionDetail({ params }: { params: Promise<{ reference: string }> }) {
  const auth = await getAuth();
  if (!auth) return null;
  const { reference } = await params;
  let tx;
  try {
    tx = await getTransactionDetail(auth.tenant.id, auth.user.id, decodeURIComponent(reference), true);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  const success = tx.status === 'SUCCESS';
  const failed = tx.status === 'FAILED';

  return (
    <div>
      <PageHeader
        title={`Order ${tx.reference}`}
        description={`${tx.service.replace('_', ' ')} · ${formatDateTime(tx.createdAt)}`}
        breadcrumbs={[{ label: 'Admin', href: '/admin' }, { label: 'Transactions', href: '/admin/transactions' }, { label: 'Detail' }]}
        actions={
          <div className="flex items-center gap-2">
            <LiveTransactionRefresh reference={tx.reference} active={!success && !failed} initialStatus={tx.status} />
            <Link href="/admin/transactions" className="btn-outline btn-sm"><ArrowLeft className="h-3.5 w-3.5" /> Back</Link>
          </div>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[1.4fr_0.6fr]">
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                {success ? <CheckCircle2 className="h-5 w-5 text-emerald-500" /> : failed ? <XCircle className="h-5 w-5 text-rose-500" /> : <Clock className="h-5 w-5 text-sky-500" />}
                <p className="font-display text-[18px] font-extrabold text-ink-950">{tx.status}</p>
              </div>
              <p className="mt-1 font-display text-[26px] font-extrabold text-ink-900">{formatNaira(tx.amount)}</p>
              <p className="text-[11px] text-ink-400">Cost {formatNaira(tx.costPrice ?? 0)} · Profit {formatNaira(tx.profit ?? 0)}</p>
            </div>
            <div className="text-right">
              <CopyButton value={tx.reference} label="Copy reference" />
              <p className="mt-1 text-[10.5px] text-ink-400">{tx.channel} · {tx.attemptsCount} attempt(s)</p>
            </div>
          </div>

          <dl className="mt-5 grid gap-x-6 gap-y-3 text-[12px] sm:grid-cols-2">
            {[
              ['Customer', `${tx.buyer?.firstName ?? ''} ${tx.buyer?.lastName ?? ''}`],
              ['Email', tx.buyer?.email ?? '—'],
              ['Recipient', tx.recipient],
              ['Recipient name', tx.recipientName ?? '—'],
              ['Plan', tx.planName ?? '—'],
              ['Network', tx.network ?? '—'],
              ['Biller', tx.billerCode ?? '—'],
              ['Meter type', tx.meterType ?? '—'],
              ['Provider ref', tx.providerRef ?? '—'],
              ['Idempotency key', tx.idempotencyKey ?? '—'],
              ['Created', formatDateTime(tx.createdAt)],
              ['Completed', formatDateTime(tx.completedAt)],
              ['Refunded', formatDateTime(tx.refundedAt)],
              ['Failure', tx.failureReason ?? '—'],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3 border-b border-ink-100 pb-2">
                <dt className="text-ink-500">{label}</dt>
                <dd className="max-w-[60%] truncate text-right font-semibold text-ink-900" title={String(value)}>{value}</dd>
              </div>
            ))}
          </dl>

          {failed && tx.refundedAt ? (
            <p className="mt-4 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-[11.5px] text-emerald-800">
              <RotateCcw className="h-3.5 w-3.5" /> Wallet automatically refunded on {formatDateTime(tx.refundedAt)}.
            </p>
          ) : null}
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-ink-100 px-4 py-3">
            <p className="text-[12.5px] font-bold text-ink-900">Provider attempts</p>
            <p className="text-[10.5px] text-ink-500">Failover trace for this order</p>
          </div>
          {tx.attempts.length === 0 ? (
            <p className="p-4 text-[11.5px] text-ink-500">No provider attempts recorded.</p>
          ) : (
            <div className="divide-y divide-ink-100">
              {tx.attempts.map((attempt, index) => (
                <div key={attempt.id} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11.5px] font-semibold text-ink-900">
                      Attempt {tx.attempts.length - index} · {attempt.providerName ?? 'Unknown provider'}
                    </p>
                    <span className={cn('badge !text-[9px]', attempt.status === 'SUCCESS' ? 'badge-success' : attempt.status === 'FAILED' ? 'badge-danger' : 'badge-warning')}>{attempt.status.toLowerCase()}</span>
                  </div>
                  <p className="mt-1 text-[10.5px] text-ink-500">{attempt.providerRef ?? 'No provider reference'}</p>
                  <p className="text-[10px] text-ink-400">{attempt.latencyMs}ms · HTTP {attempt.httpStatus ?? '—'} · {formatDateTime(attempt.createdAt)}</p>
                  {attempt.errorMessage ? <p className="mt-1 rounded bg-rose-50 px-2 py-1 text-[10px] text-rose-700">{attempt.errorCode}: {attempt.errorMessage}</p> : null}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
