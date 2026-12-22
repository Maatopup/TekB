import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Banknote,
  CircleAlert,
  CreditCard,
  Mail,
  MessageSquare,
  PackageX,
  Phone,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
  Wifi,
  Zap,
} from 'lucide-react';
import { getAuth } from '@/lib/auth';
import { adminOverview, whatsappOverview } from '@/lib/services/stats';
import { formatNaira } from '@/lib/money';
import { formatDateTime } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { MiniBarChart } from '@/components/mini-chart';
import { Card, CardHeader, EmptyState } from '@/components/ui';
import { cn } from '@/lib/cn';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin overview' };

const HEALTH_TONE: Record<string, string> = {
  HEALTHY: 'badge-success',
  DEGRADED: 'badge-warning',
  DOWN: 'badge-danger',
  UNKNOWN: 'badge-neutral',
};

export default async function AdminOverviewPage() {
  const auth = await getAuth();
  if (!auth) return null;
  const [data, whatsapp] = await Promise.all([
    adminOverview(auth.tenant.id),
    whatsappOverview(auth.tenant.id),
  ]);

  return (
    <div>
      <PageHeader
        title="Business overview"
        description={`Live performance for ${auth.tenant.name}.`}
        actions={
          <>
            <Link href="/admin/transactions" className="btn-outline btn-sm">All transactions</Link>
            <Link href="/admin/providers" className="btn-dark btn-sm">Provider health <ArrowRight className="h-3.5 w-3.5" /></Link>
          </>
        }
      />

      {data.lowStockAlerts.length > 0 ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] text-amber-900">
          <PackageX className="h-4 w-4 shrink-0" />
          <span className="font-semibold">{data.lowStockAlerts.length} PIN product(s) low on stock:</span>
          <span className="text-amber-700">{data.lowStockAlerts.map((item) => item.name).join(', ')}</span>
          <Link href="/admin/pins" className="ml-auto font-bold underline">Upload PINs</Link>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Today’s volume', value: formatNaira(data.today.volume), hint: `${data.today.count} orders today`, icon: TrendingUp, tone: 'text-emerald-600 bg-emerald-50' },
          { label: 'Today’s profit', value: formatNaira(data.today.profit), hint: `Month ${formatNaira(data.month.profit, { compact: true })}`, icon: Banknote, tone: 'text-brand-700 bg-brand-50' },
          { label: 'Wallet float', value: formatNaira(data.walletFloat, { compact: true }), hint: 'Customer balances held', icon: Wallet, tone: 'text-violet-600 bg-violet-50' },
          { label: 'Customers', value: data.users.total, hint: `${data.users.verified} verified`, icon: Users, tone: 'text-sky-600 bg-sky-50' },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="card p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-ink-400">{stat.label}</p>
                  <p className="mt-1.5 font-display text-[22px] font-extrabold tracking-tight text-ink-950">{stat.value}</p>
                  <p className="mt-0.5 text-[10.5px] text-ink-400">{stat.hint}</p>
                </div>
                <span className={cn('grid h-9 w-9 place-items-center rounded-xl', stat.tone)}><Icon className="h-4 w-4" /></span>
              </div>
            </div>
          );
        })}
      </div>

      {whatsapp ? (
        <div className="mt-4 rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-emerald-600 text-white shadow-sm">
                <MessageSquare className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-display text-[15px] font-extrabold text-ink-950">WhatsApp bot</p>
                  <span className={cn('badge !text-[9px]', whatsapp.enabled ? 'badge-success' : 'badge-neutral')}>
                    {whatsapp.enabled ? 'enabled' : 'off'}
                  </span>
                  <span className={cn('badge !text-[9px]', whatsapp.providerStatus === 'ACTIVE' ? 'badge-success' : whatsapp.providerStatus === 'DISABLED' ? 'badge-neutral' : 'badge-warning')}>
                    {whatsapp.providerStatus ? whatsapp.providerStatus.toLowerCase() : 'not configured'}
                  </span>
                </div>
                <p className="mt-1 max-w-2xl text-[11.5px] leading-relaxed text-ink-600">
                  Customers can buy on WhatsApp — and you can run a real transaction from this site with the bot console.
                  No WhatsApp app or phone switching needed.
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10.5px] text-ink-500">
                  <span className="inline-flex items-center gap-1.5"><Phone className="h-3 w-3 text-emerald-600" /> {whatsapp.supportPhone ?? 'Add support phone'}</span>
                  <span className="inline-flex items-center gap-1.5"><Mail className="h-3 w-3 text-emerald-600" /> {whatsapp.supportEmail ?? 'Add support email'}</span>
                  <span className="inline-flex items-center gap-1.5"><MessageSquare className="h-3 w-3 text-emerald-600" /> {whatsapp.botNumber ? `wa.me/${whatsapp.botNumber.replace(/\D/g, '')}` : 'Add bot number'}</span>
                  <span className="font-semibold text-ink-600">{whatsapp.activeSessions} active chats · {whatsapp.messages7d} messages this week</span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/admin/whatsapp#console" className="btn-dark btn-sm">
                Open bot console <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link href="/admin/support" className="btn-outline btn-sm">Contact numbers</Link>
            </div>
          </div>
        </div>
      ) : null}

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink-400">Revenue · last 14 days</p>
              <p className="mt-1 font-display text-[24px] font-extrabold text-ink-950">{formatNaira(data.month.volume)}</p>
              <p className="text-[11px] text-ink-500">This month · {data.month.count} orders · {data.month.successRate}% success</p>
            </div>
            <div className="flex gap-2 text-[10px]">
              <span className="rounded-lg bg-emerald-50 px-2 py-1 font-bold text-emerald-700">{data.today.count} today</span>
              {data.today.processing > 0 ? <span className="rounded-lg bg-sky-50 px-2 py-1 font-bold text-sky-700">{data.today.processing} processing</span> : null}
              {data.today.failed > 0 ? <span className="rounded-lg bg-rose-50 px-2 py-1 font-bold text-rose-700">{data.today.failed} failed</span> : null}
            </div>
          </div>
          <MiniBarChart data={data.series} className="mt-5 h-40" formatValue={(v) => formatNaira(v, { compact: true })} />
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-400">Provider health</p>
            <Link href="/admin/providers" className="text-[11px] font-semibold text-brand-700 hover:underline">Manage</Link>
          </div>
          <div className="mt-3 space-y-2.5">
            {data.providers.length === 0 ? (
              <p className="text-[12px] text-ink-500">No VTU providers configured yet.</p>
            ) : (
              data.providers.slice(0, 5).map((provider) => (
                <div key={provider.id} className="flex items-center gap-2.5">
                  <span className={cn('grid h-8 w-8 place-items-center rounded-lg', provider.status === 'ACTIVE' ? 'bg-brand-50 text-brand-700' : 'bg-ink-100 text-ink-400')}>
                    <Wifi className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-semibold text-ink-900">{provider.name}</p>
                    <p className="text-[10px] text-ink-400">{provider.adapterKey} · {provider.consecutiveFailures} fails</p>
                  </div>
                  <span className={cn('badge !text-[9px]', HEALTH_TONE[provider.healthStatus] ?? 'badge-neutral')}>{provider.healthStatus.toLowerCase()}</span>
                </div>
              ))
            )}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Link href="/admin/kyc" className="rounded-xl bg-amber-50 p-3">
              <ShieldCheck className="h-4 w-4 text-amber-600" />
              <p className="mt-1.5 font-display text-[18px] font-extrabold text-ink-900">{data.kycPending}</p>
              <p className="text-[10px] text-ink-500">KYC awaiting review</p>
            </Link>
            <Link href="/admin/referrals" className="rounded-xl bg-violet-50 p-3">
              <Zap className="h-4 w-4 text-violet-600" />
              <p className="mt-1.5 font-display text-[18px] font-extrabold text-ink-900">{formatNaira(data.commissions.pending, { compact: true })}</p>
              <p className="text-[10px] text-ink-500">Commission pending</p>
            </Link>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.35fr_0.65fr]">
        <Card className="overflow-hidden">
          <CardHeader
            title="Latest orders"
            description="Across web, WhatsApp and API"
            action={<Link href="/admin/transactions" className="text-[11.5px] font-semibold text-brand-700 hover:underline">View all</Link>}
          />
          {data.recent.length === 0 ? (
            <EmptyState icon={<CreditCard className="h-5 w-5" />} title="No orders yet" description="Transactions will appear as soon as customers start buying." />
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr><th>Customer</th><th>Service</th><th>Amount</th><th>Status</th><th>Time</th></tr>
                </thead>
                <tbody>
                  {data.recent.map(({ transaction, firstName, lastName }) => (
                    <tr key={transaction.id}>
                      <td>
                        <p className="font-semibold text-ink-900">{firstName} {lastName}</p>
                        <p className="text-[10px] text-ink-400">{transaction.recipient}</p>
                      </td>
                      <td className="whitespace-nowrap text-[11.5px]">{transaction.service.replace('_', ' ')}<p className="text-[10px] text-ink-400">{transaction.planName ?? '—'}</p></td>
                      <td className="font-semibold">{formatNaira(transaction.amount)}</td>
                      <td>
                        <span className={cn('badge !text-[9px]', transaction.status === 'SUCCESS' ? 'badge-success' : transaction.status === 'FAILED' ? 'badge-danger' : 'badge-warning')}>
                          {transaction.status.toLowerCase()}
                        </span>
                      </td>
                      <td className="whitespace-nowrap text-[10.5px] text-ink-500">{formatDateTime(transaction.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-400">Service mix · this month</p>
            <div className="mt-3 space-y-2.5">
              {data.topServices.length === 0 ? <p className="text-[12px] text-ink-500">No data yet.</p> : data.topServices.map((service) => {
                const max = Math.max(...data.topServices.map((s) => Number(s.count)), 1);
                return (
                  <div key={service.service}>
                    <div className="flex items-center justify-between text-[11.5px]">
                      <span className="font-medium text-ink-700">{service.service.replace('_', ' ')}</span>
                      <span className="text-ink-500">{service.count} · {formatNaira(Number(service.volume), { compact: true })}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-100">
                      <div className="h-full rounded-full bg-brand" style={{ width: `${Math.round((Number(service.count) / max) * 100)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card className="p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-400">Needs attention</p>
            <div className="mt-3 space-y-2">
              <Link href="/admin/kyc" className="flex items-center justify-between rounded-lg bg-ink-50 px-3 py-2.5 text-[11.5px] hover:bg-ink-100">
                <span className="flex items-center gap-2 text-ink-700"><ShieldCheck className="h-3.5 w-3.5 text-amber-500" /> KYC submissions</span>
                <span className="font-bold text-ink-900">{data.kycPending}</span>
              </Link>
              <Link href="/admin/transactions?status=PROCESSING" className="flex items-center justify-between rounded-lg bg-ink-50 px-3 py-2.5 text-[11.5px] hover:bg-ink-100">
                <span className="flex items-center gap-2 text-ink-700"><CircleAlert className="h-3.5 w-3.5 text-sky-500" /> Processing orders</span>
                <span className="font-bold text-ink-900">{data.today.processing}</span>
              </Link>
              <Link href="/admin/pins" className="flex items-center justify-between rounded-lg bg-ink-50 px-3 py-2.5 text-[11.5px] hover:bg-ink-100">
                <span className="flex items-center gap-2 text-ink-700"><PackageX className="h-3.5 w-3.5 text-rose-500" /> Low PIN stock</span>
                <span className="font-bold text-ink-900">{data.lowStockAlerts.length}</span>
              </Link>
            </div>
          </Card>

          <div className="rounded-2xl bg-ink-950 p-5 text-white">
            <div className="flex items-center gap-2">
              <ArrowUpRight className="h-4 w-4 text-emerald-400" />
              <p className="text-[12px] font-bold">Success rate</p>
            </div>
            <p className="mt-2 font-display text-[30px] font-extrabold">{data.month.successRate}%</p>
            <p className="text-[10.5px] text-white/45">of {data.month.count} orders this month</p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-emerald-400" style={{ width: `${data.month.successRate}%` }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
