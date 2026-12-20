import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  ChevronRight,
  Clock,
  Copy,
  Gift,
  GraduationCap,
  KeyRound,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
  Tv,
  UsersRound,
  Wallet,
  Wifi,
  Zap,
} from 'lucide-react';
import { getAuth } from '@/lib/auth';
import { getTenantOrThrow } from '@/lib/tenant';
import { userOverview } from '@/lib/services/stats';
import { formatNaira } from '@/lib/money';
import { timeOfDay } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { TransactionRow } from '@/components/transaction-row';
import { MiniBarChart } from '@/components/mini-chart';
import { Alert, Card, CardHeader, CopyButton, EmptyState, StatCard } from '@/components/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Dashboard' };

const QUICK_SERVICES = [
  { href: '/dashboard/data', label: 'Buy data', icon: Wifi, tone: 'bg-sky-50 text-sky-600' },
  { href: '/dashboard/airtime', label: 'Airtime', icon: Phone, tone: 'bg-amber-50 text-amber-600' },
  { href: '/dashboard/electricity', label: 'Electricity', icon: Zap, tone: 'bg-violet-50 text-violet-600' },
  { href: '/dashboard/cable', label: 'Cable TV', icon: Tv, tone: 'bg-rose-50 text-rose-600' },
  { href: '/dashboard/pins/recharge', label: 'Recharge PIN', icon: KeyRound, tone: 'bg-emerald-50 text-emerald-600' },
  { href: '/dashboard/pins/exam', label: 'Exam PIN', icon: GraduationCap, tone: 'bg-indigo-50 text-indigo-600' },
];

export default async function DashboardHomePage() {
  const auth = await getAuth();
  if (!auth) return null;
  const tenant = await getTenantOrThrow();
  const overview = await userOverview(auth.tenant.id, auth.user.id);

  const verified = auth.user.kycStatus === 'VERIFIED';
  const pendingTx = overview.recent.filter((tx) => ['PENDING', 'PROCESSING'].includes(tx.status));
  const wa = tenant.whatsappNumber?.replace(/\D/g, '');

  return (
    <div>
      <PageHeader
        title={`${timeOfDay()}, ${auth.user.firstName}`}
        description="Your wallet, services and recent activity at a glance."
      />

      {!verified ? (
        <Alert
          tone={auth.user.kycStatus === 'PENDING' ? 'info' : 'warning'}
          title={
            auth.user.kycStatus === 'PENDING'
              ? 'KYC under review'
              : 'Verify your identity to unlock wallet funding'
          }
          className="mb-5"
          action={
            auth.user.kycStatus !== 'PENDING' ? (
              <Link href="/dashboard/kyc" className="btn-dark btn-sm shrink-0">
                Start KYC
              </Link>
            ) : null
          }
        >
          {auth.user.kycStatus === 'PENDING'
            ? 'Our compliance team is reviewing your submission. You will be notified once verified.'
            : 'Verified customers get a dedicated bank account number that funds their wallet automatically.'}
        </Alert>
      ) : null}

      {pendingTx.length > 0 ? (
        <Alert tone="info" title={`${pendingTx.length} transaction${pendingTx.length > 1 ? 's' : ''} being confirmed`} className="mb-5">
          We are waiting for the provider to confirm. If it fails, your wallet is refunded automatically — you can track progress in{' '}
          <Link href="/dashboard/transactions?status=PROCESSING" className="font-semibold underline">transactions</Link>.
        </Alert>
      ) : null}

      {/* Wallet hero card */}
      <div className="relative w-full max-w-full overflow-hidden rounded-2xl bg-ink-950 p-4 text-white shadow-lift sm:rounded-3xl sm:p-6">
        <div
          className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full opacity-40 blur-3xl"
          style={{ background: tenant.primaryColor }}
        />
        <div className="pointer-events-none absolute -bottom-24 -left-10 h-52 w-52 rounded-full bg-accent/20 blur-3xl" />
        <div className="relative">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-white/45 sm:text-[10.5px] sm:tracking-[0.18em]">Available balance</p>
              <p className="mt-1.5 break-words font-display text-[28px] font-extrabold leading-none tracking-tight sm:mt-2 sm:text-[38px]">
                {formatNaira(overview.wallet.balance)}
              </p>
              <p className="mt-1.5 text-[10.5px] text-white/45 sm:mt-1 sm:text-[11.5px]">{overview.wallet.currency} · Ledger verified</p>
            </div>
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/10 sm:h-10 sm:w-10">
              <Wallet className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
          </div>

          {overview.reservedAccount ? (
            <div className="mt-3.5 rounded-xl border border-white/10 bg-white/[0.06] p-3 sm:mt-5 sm:rounded-2xl sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-white/40 sm:text-[9.5px] sm:tracking-[0.16em]">Your funding account</p>
                  <p className="mt-0.5 break-all font-display text-[16px] font-bold tracking-wide sm:mt-1 sm:text-[18px]">{overview.reservedAccount.accountNumber}</p>
                  <p className="text-[10px] leading-snug text-white/50 sm:text-[11px]">
                    {overview.reservedAccount.bankName} · {overview.reservedAccount.accountName}
                  </p>
                </div>
                <CopyButton value={overview.reservedAccount.accountNumber} label="Copy" className="bg-white/10 text-white hover:bg-white/20" />
              </div>
            </div>
          ) : (
            <Link
              href={verified ? '/dashboard/wallet' : '/dashboard/kyc'}
              className="mt-3.5 flex items-center justify-between gap-3 rounded-xl border border-dashed border-white/20 bg-white/[0.04] p-3 transition hover:bg-white/[0.08] sm:mt-5 sm:rounded-2xl sm:p-4"
            >
              <div className="min-w-0">
                <p className="text-[11.5px] font-semibold sm:text-[12px]">Get your dedicated funding account</p>
                <p className="text-[10px] leading-snug text-white/50 sm:text-[11px]">{verified ? 'Generate your reserved account number' : 'Complete KYC to unlock it'}</p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-white/50" />
            </Link>
          )}

          <div className="mt-3.5 flex flex-wrap gap-1.5 sm:mt-5 sm:gap-2">
            <Link href="/dashboard/wallet" className="rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-ink-900 hover:bg-white/90 sm:px-3 sm:py-2 sm:text-[12px]">
              Fund wallet
            </Link>
            <Link href="/dashboard/transactions" className="rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/15 sm:px-3 sm:py-2 sm:text-[12px]">
              <span className="sm:hidden">Transactions</span>
              <span className="hidden sm:inline">View transactions</span>
            </Link>
            {wa ? (
              <a
                href={`https://wa.me/${wa}?text=${encodeURIComponent(`Hi, I need help with my ${tenant.name} wallet`)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/15 sm:px-3 sm:py-2 sm:text-[12px]"
              >
                <span className="sm:hidden">WhatsApp</span>
                <span className="hidden sm:inline">WhatsApp support</span>
              </a>
            ) : null}
          </div>
        </div>
      </div>

      {/* Quick services */}
      <section className="mt-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-[15px] font-bold text-ink-900">Quick services</h2>
          <span className="text-[11px] text-ink-400">Tap to buy in seconds</span>
        </div>
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
          {QUICK_SERVICES.map((service) => {
            const Icon = service.icon;
            return (
              <Link key={service.href} href={service.href} className="group card flex flex-col items-center gap-2 px-2 py-4 text-center transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-card">
                <span className={`grid h-9 w-9 place-items-center rounded-xl ${service.tone} transition group-hover:scale-105`}>
                  <Icon className="h-4 w-4" />
                </span>
                <span className="text-[10.5px] font-semibold text-ink-700">{service.label}</span>
              </Link>
            );
          })}
        </div>

        {/* Account stats, kept below the service shortcuts */}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <StatCard
            label="Transactions"
            value={overview.counts.total}
            icon={<Clock className="h-4 w-4" />}
            tone="brand"
            hint={`${overview.counts.success} successful`}
          />
          <StatCard
            label="Total spent"
            value={formatNaira(overview.counts.spent, { compact: true })}
            icon={<ArrowUpRight className="h-4 w-4" />}
            tone="default"
            hint="Lifetime successful"
          />
          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[12px] font-medium uppercase tracking-wider text-ink-500">Referral earnings</p>
                <p className="mt-2 font-display text-[26px] font-bold leading-none tracking-tight text-ink-900">
                  {formatNaira(overview.referrals.totalEarned)}
                </p>
                <p className="mt-2 text-[12px] text-ink-500">
                  {overview.referrals.qualifiedReferrals} qualified of {overview.referrals.totalReferrals} referrals
                </p>
              </div>
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent/10 text-amber-600">
                <Gift className="h-4 w-4" />
              </span>
            </div>
            <Link href="/dashboard/referrals" className="mt-3 inline-flex items-center gap-1 text-[12px] font-semibold text-brand-700 hover:underline">
              Refer &amp; earn <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Card>
        </div>
      </section>

      <div className="mt-6 grid gap-4 lg:grid-cols-[1.35fr_0.65fr]">
        {/* Recent transactions */}
        <Card className="overflow-hidden">
          <CardHeader
            title="Recent transactions"
            description="Live status from every provider"
            action={
              <Link href="/dashboard/transactions" className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand-700 hover:underline">
                View all <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          {overview.recent.length === 0 ? (
            <EmptyState
              icon={<Clock className="h-5 w-5" />}
              title="No transactions yet"
              description="Your purchases will appear here with live provider status."
              action={<Link href="/dashboard/data" className="btn-primary btn-sm">Buy data</Link>}
            />
          ) : (
            <div className="divide-y divide-ink-100">
              {overview.recent.map((tx) => (
                <TransactionRow key={tx.id} transaction={tx} />
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-ink-400">Last 7 days</p>
                <p className="mt-1 font-display text-[19px] font-extrabold text-ink-900">
                  {formatNaira(overview.series.reduce((acc, point) => acc + point.volume, 0), { compact: true })}
                </p>
              </div>
              <span className="rounded-lg bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700">Spend</span>
            </div>
            <MiniBarChart data={overview.series} className="mt-4" formatValue={(v) => formatNaira(v, { compact: true })} />
          </Card>

          <Card className="p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-400">Account status</p>
            <div className="mt-3 space-y-2.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="flex items-center gap-2 text-ink-600"><BadgeCheck className="h-4 w-4 text-emerald-500" /> KYC verification</span>
                <span className={verified ? 'font-semibold text-emerald-600' : 'font-semibold text-amber-600'}>
                  {auth.user.kycStatus.toLowerCase()}
                </span>
              </div>
              <div className="flex items-center justify-between text-[12px]">
                <span className="flex items-center gap-2 text-ink-600"><ShieldCheck className="h-4 w-4 text-brand-600" /> Reserved account</span>
                <span className="font-semibold text-ink-800">{overview.reservedAccount ? 'Active' : 'Not set up'}</span>
              </div>
              <div className="flex items-center justify-between text-[12px]">
                <span className="flex items-center gap-2 text-ink-600"><UsersRound className="h-4 w-4 text-violet-500" /> Referrals</span>
                <span className="font-semibold text-ink-800">{overview.referrals.totalReferrals}</span>
              </div>
            </div>
            {!verified ? (
              <Link href="/dashboard/kyc" className="btn-outline btn-sm mt-4 w-full">
                <ShieldCheck className="h-3.5 w-3.5" /> Complete KYC
              </Link>
            ) : null}
          </Card>

          <div className="rounded-2xl bg-gradient-to-br from-brand-50 to-accent/10 p-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-brand-700" />
              <p className="text-[12px] font-bold text-ink-900">Shop the store</p>
            </div>
            <p className="mt-1 text-[11.5px] text-ink-600">Hand-picked data and TV deals at reseller prices.</p>
            <Link href="/dashboard/store" className="mt-2 inline-flex items-center gap-1 text-[11.5px] font-semibold text-brand-700 hover:underline">
              Browse deals <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="card flex items-center gap-4 p-5">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><MessageCircle className="h-5 w-5" /></span>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-ink-900">Buy on WhatsApp</p>
            <p className="text-[11.5px] text-ink-500">Use your wallet without opening the site.</p>
          </div>
          <Link href="/dashboard/support" className="ml-auto btn-ghost btn-sm shrink-0">Open <ChevronRight className="h-3.5 w-3.5" /></Link>
        </div>
        <div className="card flex items-center gap-4 p-5">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-ink-100 text-ink-600"><UsersRound className="h-5 w-5" /></span>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-ink-900">Invite friends</p>
            <p className="text-[11.5px] text-ink-500">Earn commission on their purchases.</p>
          </div>
          <Link href="/dashboard/referrals" className="ml-auto btn-ghost btn-sm shrink-0">Invite <ChevronRight className="h-3.5 w-3.5" /></Link>
        </div>
      </div>
    </div>
  );
}
