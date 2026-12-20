import Link from 'next/link';
import { Printer, Search } from 'lucide-react';
import { getAuth } from '@/lib/auth';
import { listTransactions } from '@/lib/services/purchase';
import { PageHeader } from '@/components/page-header';
import { EmptyState } from '@/components/ui';
import { TransactionRow } from '@/components/transaction-row';
import { cn } from '@/lib/cn';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Transactions' };

const STATUS_FILTERS = [
  { value: '', label: 'All' },
  { value: 'SUCCESS', label: 'Successful' },
  { value: 'PROCESSING', label: 'Processing' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'FAILED', label: 'Failed' },
];

const SERVICE_FILTERS = [
  { value: '', label: 'All services' },
  { value: 'DATA', label: 'Data' },
  { value: 'AIRTIME', label: 'Airtime' },
  { value: 'ELECTRICITY', label: 'Electricity' },
  { value: 'CABLE', label: 'Cable' },
  { value: 'RECHARGE_PIN', label: 'Recharge PIN' },
  { value: 'EXAM_PIN', label: 'Exam PIN' },
];

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; service?: string; q?: string; page?: string }>;
}) {
  const auth = await getAuth();
  if (!auth) return null;
  const params = await searchParams;
  const page = Math.max(1, Number(params.page ?? 1) || 1);
  const limit = 15;

  const result = await listTransactions({
    tenantId: auth.tenant.id,
    userId: auth.user.id,
    status: params.status || undefined,
    service: params.service || undefined,
    search: params.q?.trim() || undefined,
    limit,
    offset: (page - 1) * limit,
  });

  const pages = Math.max(1, Math.ceil(result.total / limit));

  function query(overrides: Record<string, string | number | undefined>) {
    const next = new URLSearchParams();
    const merged = { status: params.status, service: params.service, q: params.q, ...overrides };
    Object.entries(merged).forEach(([key, value]) => {
      if (value) next.set(key, String(value));
    });
    const qs = next.toString();
    return `/dashboard/transactions${qs ? `?${qs}` : ''}`;
  }

  return (
    <div>
      <PageHeader
        title="Transactions"
        description="Every purchase, its live status and your receipts in one place."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Transactions' }]}
        actions={<Link href="/dashboard/pins/cards" className="btn-outline btn-sm"><Printer className="h-3.5 w-3.5" /> Print PIN cards</Link>}
      />

      <div className="card overflow-hidden">
        <div className="border-b border-ink-100 p-3 sm:p-4">
          <form action="/dashboard/transactions" method="get" className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <input
                name="q"
                defaultValue={params.q ?? ''}
                placeholder="Search reference, phone or plan…"
                className="input pl-9"
              />
            </div>
            <div className="flex gap-2">
              <select name="status" defaultValue={params.status ?? ''} className="input flex-1 sm:w-[140px]">
                {STATUS_FILTERS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
              <select name="service" defaultValue={params.service ?? ''} className="input flex-1 sm:w-[150px]">
                {SERVICE_FILTERS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
              <button type="submit" className="btn-dark btn-sm shrink-0">Filter</button>
            </div>
          </form>

          <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto">
            {STATUS_FILTERS.map((item) => (
              <Link
                key={item.value}
                href={query({ status: item.value || undefined, page: undefined })}
                className={cn(
                  'whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-semibold transition',
                  (params.status ?? '') === item.value ? 'bg-ink-900 text-white' : 'bg-ink-100 text-ink-600 hover:bg-ink-200',
                )}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>

        {result.rows.length === 0 ? (
          <EmptyState
            icon={<Search className="h-5 w-5" />}
            title="No transactions found"
            description={params.q || params.status || params.service ? 'Try a different filter or search term.' : 'Once you buy a service, it will appear here.'}
            action={<Link href="/dashboard/data" className="btn-primary btn-sm">Buy data</Link>}
          />
        ) : (
          <>
            <div className="hidden grid-cols-[1.4fr_1fr_0.8fr_0.8fr_0.6fr] gap-3 border-b border-ink-100 bg-ink-50/60 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-ink-400 md:grid">
              <span>Service</span>
              <span>Recipient</span>
              <span>Amount</span>
              <span>Status</span>
              <span className="text-right">Date</span>
            </div>
            <div className="divide-y divide-ink-100">
              {result.rows.map((tx) => (
                <TransactionRow key={tx.id} transaction={tx} />
              ))}
            </div>
          </>
        )}

        {pages > 1 ? (
          <div className="flex items-center justify-between gap-3 border-t border-ink-100 px-4 py-3">
            <p className="text-[11.5px] text-ink-500">Page {page} of {pages} · {result.total} records</p>
            <div className="flex gap-2">
              <Link
                href={query({ page: Math.max(1, page - 1) })}
                aria-disabled={page <= 1}
                className={cn('btn-outline btn-sm', page <= 1 && 'pointer-events-none opacity-40')}
              >
                Previous
              </Link>
              <Link
                href={query({ page: Math.min(pages, page + 1) })}
                aria-disabled={page >= pages}
                className={cn('btn-outline btn-sm', page >= pages && 'pointer-events-none opacity-40')}
              >
                Next
              </Link>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
