import Link from 'next/link';
import { Search } from 'lucide-react';
import { getAuth } from '@/lib/auth';
import { listTransactions, getTransactionDetail } from '@/lib/services/purchase';
import { formatNaira } from '@/lib/money';
import { formatDateTime } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { EmptyState } from '@/components/ui';
import { cn } from '@/lib/cn';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Transactions' };

const STATUSES = ['', 'SUCCESS', 'PROCESSING', 'PENDING', 'FAILED'] as const;

export default async function AdminTransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; service?: string; page?: string }>;
}) {
  const auth = await getAuth();
  if (!auth) return null;
  const params = await searchParams;
  const page = Math.max(1, Number(params.page ?? 1) || 1);
  const limit = 25;
  const result = await listTransactions({
    tenantId: auth.tenant.id,
    status: params.status || undefined,
    service: params.service || undefined,
    search: params.q?.trim() || undefined,
    limit,
    offset: (page - 1) * limit,
  });

  const success = result.rows.filter((row) => row.status === 'SUCCESS');
  const volume = success.reduce((acc, row) => acc + row.amount, 0);
  const profit = success.reduce((acc, row) => acc + (row.profit ?? 0), 0);
  const pages = Math.max(1, Math.ceil(result.total / limit));

  function qs(overrides: Record<string, string | number | undefined>) {
    const next = new URLSearchParams();
    Object.entries({ status: params.status, service: params.service, q: params.q, ...overrides }).forEach(([key, value]) => {
      if (value) next.set(key, String(value));
    });
    const q = next.toString();
    return `/admin/transactions${q ? `?${q}` : ''}`;
  }

  return (
    <div>
      <PageHeader
        title="Transactions"
        description="Every order, provider attempt and refund across your brand."
        actions={<Link href="/admin/transactions?status=PROCESSING" className="btn-outline btn-sm">Processing queue</Link>}
      />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Records', value: result.total },
          { label: 'Volume (page)', value: formatNaira(volume, { compact: true }) },
          { label: 'Profit (page)', value: formatNaira(profit, { compact: true }) },
          { label: 'Success (page)', value: `${result.rows.length ? Math.round((success.length / result.rows.length) * 100) : 0}%` },
        ].map((item) => (
          <div key={item.label} className="card p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-ink-400">{item.label}</p>
            <p className="mt-1 font-display text-[18px] font-extrabold text-ink-900">{item.value}</p>
          </div>
        ))}
      </div>

      <div className="card overflow-hidden">
        <div className="border-b border-ink-100 p-3 sm:p-4">
          <form action="/admin/transactions" method="get" className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <input name="q" defaultValue={params.q ?? ''} placeholder="Reference, recipient or plan…" className="input pl-9" />
            </div>
            <select name="service" defaultValue={params.service ?? ''} className="input sm:w-[150px]">
              <option value="">All services</option>
              {['DATA', 'AIRTIME', 'ELECTRICITY', 'CABLE', 'RECHARGE_PIN', 'EXAM_PIN'].map((service) => (
                <option key={service} value={service}>{service.replace('_', ' ')}</option>
              ))}
            </select>
            <select name="status" defaultValue={params.status ?? ''} className="input sm:w-[140px]">
              {STATUSES.map((status) => <option key={status} value={status}>{status || 'All statuses'}</option>)}
            </select>
            <button type="submit" className="btn-dark btn-sm">Apply</button>
          </form>
        </div>

        {result.rows.length === 0 ? (
          <EmptyState icon={<Search className="h-5 w-5" />} title="No transactions found" description="Try adjusting the filters." />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr><th>Reference</th><th>Service</th><th>Recipient</th><th>Amount</th><th>Status</th><th>Channel</th><th>Date</th></tr>
              </thead>
              <tbody>
                {result.rows.map((tx) => (
                  <tr key={tx.id} className="cursor-pointer">
                    <td>
                      <Link href={`/admin/transactions/${encodeURIComponent(tx.reference)}`} className="font-mono text-[11px] font-semibold text-brand-700 hover:underline">
                        {tx.reference}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap text-[11.5px]">{tx.service.replace('_', ' ')}<p className="text-[10px] text-ink-400">{tx.planName ?? '—'}</p></td>
                    <td className="text-[11.5px]">{tx.recipientName ?? tx.recipient}<p className="text-[10px] text-ink-400">{tx.recipient}</p></td>
                    <td className="whitespace-nowrap">
                      <p className="font-semibold">{formatNaira(tx.amount)}</p>
                      <p className="text-[10px] text-emerald-600">+{formatNaira(tx.profit ?? 0)}</p>
                    </td>
                    <td>
                      <span className={cn('badge !text-[9px]', tx.status === 'SUCCESS' ? 'badge-success' : tx.status === 'FAILED' ? 'badge-danger' : 'badge-warning')}>
                        {tx.status.toLowerCase()}
                      </span>
                    </td>
                    <td className="text-[10.5px] uppercase text-ink-500">{tx.channel}</td>
                    <td className="whitespace-nowrap text-[10.5px] text-ink-500">{formatDateTime(tx.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pages > 1 ? (
          <div className="flex items-center justify-between border-t border-ink-100 px-4 py-3">
            <p className="text-[11px] text-ink-500">Page {page} of {pages}</p>
            <div className="flex gap-2">
              <Link href={qs({ page: Math.max(1, page - 1) })} className={cn('btn-outline btn-sm', page <= 1 && 'pointer-events-none opacity-40')}>Previous</Link>
              <Link href={qs({ page: Math.min(pages, page + 1) })} className={cn('btn-outline btn-sm', page >= pages && 'pointer-events-none opacity-40')}>Next</Link>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
