import { and, desc, eq } from 'drizzle-orm';
import { Gift, Info, Sparkles, TrendingUp, UsersRound } from 'lucide-react';
import { db } from '@/db';
import { commissionRules, referrals as referralsTable, users } from '@/db/schema';
import { getAuth } from '@/lib/auth';
import { getTenantOrThrow } from '@/lib/tenant';
import { referralStats, referralSummary } from '@/lib/services/referrals';
import { tenantPublicUrl } from '@/lib/services/whatsapp';
import { formatNaira } from '@/lib/money';
import { formatDateShort } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { EmptyState, StatCard } from '@/components/ui';
import { ReferralShare } from '@/components/referrals/referral-share';
import { cn } from '@/lib/cn';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Referrals' };

export default async function ReferralsPage() {
  const auth = await getAuth();
  if (!auth) return null;
  const tenant = await getTenantOrThrow();

  const [summary, stats, rules, referred] = await Promise.all([
    referralSummary(auth.tenant.id, auth.user.id),
    referralStats(auth.tenant.id, auth.user.id),
    db
      .select()
      .from(commissionRules)
      .where(and(eq(commissionRules.tenantId, auth.tenant.id), eq(commissionRules.isActive, true))),
    db
      .select({
        id: referralsTable.id,
        status: referralsTable.status,
        createdAt: referralsTable.createdAt,
        qualifiedAt: referralsTable.qualifiedAt,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(referralsTable)
      .innerJoin(users, eq(users.id, referralsTable.refereeId))
      .where(and(eq(referralsTable.tenantId, auth.tenant.id), eq(referralsTable.referrerId, auth.user.id)))
      .orderBy(desc(referralsTable.createdAt))
      .limit(20),
  ]);

  const link = `${tenantPublicUrl(tenant)}/register?ref=${encodeURIComponent(auth.user.referralCode)}`;

  return (
    <div>
      <PageHeader
        title="Referrals & earnings"
        description="Share your link. When friends join and transact, you earn a commission straight into your wallet."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Referrals' }]}
      />

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="relative overflow-hidden rounded-3xl bg-ink-950 p-5 text-white sm:p-6">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-brand/30 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-20 -left-10 h-48 w-48 rounded-full bg-accent/20 blur-3xl" />
          <div className="relative">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-white/80">
              <Sparkles className="h-3 w-3" /> Referral programme
            </span>
            <h2 className="mt-3 font-display text-[24px] font-extrabold leading-tight">Invite friends.<br />Earn on every purchase.</h2>
            <p className="mt-2 max-w-sm text-[12px] leading-relaxed text-white/55">
              Your code <span className="font-bold text-white">{auth.user.referralCode}</span> earns you a share of every qualifying transaction your referrals complete — automatically.
            </p>
            <ReferralShare link={link} code={auth.user.referralCode} brandName={tenant.name} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <StatCard label="Total earned" value={formatNaira(summary.totalEarned)} icon={<Gift className="h-4 w-4" />} tone="success" hint="Paid to your wallet" />
          <StatCard label="Pending" value={formatNaira(summary.pending)} icon={<TrendingUp className="h-4 w-4" />} tone="brand" hint="Clearing soon" />
          <StatCard label="Referrals" value={summary.totalReferrals} icon={<UsersRound className="h-4 w-4" />} tone="default" hint={`${summary.qualifiedReferrals} qualified`} />
          <StatCard label="Awaiting qualification" value={summary.pendingReferrals} icon={<Info className="h-4 w-4" />} tone="warning" hint="First purchase pending" />
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.3fr_0.7fr]">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3.5">
            <div>
              <p className="text-[13px] font-bold text-ink-900">Your referrals</p>
              <p className="text-[11px] text-ink-500">People who joined with your code</p>
            </div>
            <span className="badge badge-neutral">{referred.length}</span>
          </div>
          {referred.length === 0 ? (
            <EmptyState
              icon={<UsersRound className="h-5 w-5" />}
              title="No referrals yet"
              description="Share your link on WhatsApp, X or with friends to start earning."
            />
          ) : (
            <div className="divide-y divide-ink-100">
              {referred.map((person) => (
                <div key={person.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-50 text-[10px] font-bold text-brand-700">
                    {person.firstName[0]}{person.lastName[0]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold text-ink-900">{person.firstName} {person.lastName}</p>
                    <p className="text-[10.5px] text-ink-400">Joined {formatDateShort(person.createdAt)}</p>
                  </div>
                  <span className={cn('badge', person.status === 'QUALIFIED' ? 'badge-success' : 'badge-warning')}>
                    {person.status === 'QUALIFIED' ? 'Qualified' : 'Pending'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-4">
          <section className="card overflow-hidden">
            <div className="border-b border-ink-100 px-4 py-3.5">
              <p className="text-[13px] font-bold text-ink-900">Commission rates</p>
              <p className="text-[11px] text-ink-500">Set by {tenant.name}</p>
            </div>
            {rules.length === 0 ? (
              <p className="p-4 text-[11.5px] text-ink-500">Rates are being configured. Check back soon.</p>
            ) : (
              <ul className="divide-y divide-ink-100">
                {rules.map((rule) => (
                  <li key={rule.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <div>
                      <p className="text-[12px] font-semibold text-ink-900">{rule.service ? rule.service.replace('_', ' ') : 'All services'}</p>
                      {rule.minTransaction ? <p className="text-[10px] text-ink-400">Min {formatNaira(rule.minTransaction)}</p> : null}
                    </div>
                    <span className="text-[12px] font-bold text-brand-700">
                      {(rule.rateBps / 100).toFixed(rule.rateBps % 100 === 0 ? 0 : 1)}%
                      {rule.flatAmount ? ` + ${formatNaira(rule.flatAmount)}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="card p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-400">How it works</p>
            <ol className="mt-2.5 space-y-2 text-[11.5px] text-ink-600">
              <li className="flex gap-2"><span className="font-bold text-brand-700">1.</span> Share your unique link or code.</li>
              <li className="flex gap-2"><span className="font-bold text-brand-700">2.</span> They register and make a qualifying purchase.</li>
              <li className="flex gap-2"><span className="font-bold text-brand-700">3.</span> Commission lands in your wallet automatically.</li>
            </ol>
          </div>
        </div>
      </div>

      <section className="card mt-5 overflow-hidden">
        <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3.5">
          <div>
            <p className="text-[13px] font-bold text-ink-900">Commission history</p>
            <p className="text-[11px] text-ink-500">The latest earnings from your network</p>
          </div>
          <Gift className="h-4 w-4 text-ink-300" />
        </div>
        {stats.recent.length === 0 ? (
          <EmptyState icon={<Gift className="h-5 w-5" />} title="No commissions yet" description="Commissions appear here after your referrals transact." />
        ) : (
          <div className="divide-y divide-ink-100">
            {stats.recent.map((row) => (
              <div key={row.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-semibold text-ink-900">
                    {row.refereeFirstName ? `${row.refereeFirstName} ${row.refereeLastName ?? ''}`.trim() : 'Referral'} · {row.service?.replace('_', ' ') ?? 'Purchase'}
                  </p>
                  <p className="text-[10.5px] text-ink-400">{formatDateShort(row.createdAt)} · {row.transactionReference}</p>
                </div>
                <div className="text-right">
                  <p className="text-[12.5px] font-bold text-emerald-600">+{formatNaira(row.amount)}</p>
                  <span className={cn('badge !px-1.5 !py-0 !text-[9px]', row.status === 'PAID' ? 'badge-success' : row.status === 'AVAILABLE' ? 'badge-brand' : 'badge-warning')}>
                    {row.status.toLowerCase()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
