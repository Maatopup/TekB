import { and, desc, eq } from 'drizzle-orm';
import { ArrowDownLeft, ArrowUpRight, Clock3, Landmark, Receipt } from 'lucide-react';
import { db } from '@/db';
import { payments, walletLedger } from '@/db/schema';
import { getAuth } from '@/lib/auth';
import { getWalletForUser } from '@/lib/services/wallet';
import { getPayVesselProvider, getReservedAccount, isPayVesselLiveReady } from '@/lib/services/payvessel';
import { formatNaira } from '@/lib/money';
import { formatDateTime } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { EmptyState, StatCard } from '@/components/ui';
import { FundingCard } from '@/components/wallet/funding-card';
import { cn } from '@/lib/cn';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Wallet' };

const SOURCE_META: Record<string, { label: string; positive: boolean }> = {
  FUNDING: { label: 'Wallet funding', positive: true },
  PURCHASE: { label: 'Purchase', positive: false },
  REFUND: { label: 'Automatic refund', positive: true },
  COMMISSION: { label: 'Referral commission', positive: true },
  ADJUSTMENT: { label: 'Adjustment', positive: true },
  REVERSAL: { label: 'Reversal', positive: true },
};

export default async function WalletPage() {
  const auth = await getAuth();
  if (!auth) return null;

  const [wallet, account, provider, ledger, funding] = await Promise.all([
    getWalletForUser(auth.tenant.id, auth.user.id),
    getReservedAccount(auth.user.id),
    getPayVesselProvider(auth.tenant.id),
    db
      .select()
      .from(walletLedger)
      .where(and(eq(walletLedger.tenantId, auth.tenant.id), eq(walletLedger.userId, auth.user.id)))
      .orderBy(desc(walletLedger.createdAt))
      .limit(25),
    db
      .select()
      .from(payments)
      .where(and(eq(payments.tenantId, auth.tenant.id), eq(payments.userId, auth.user.id)))
      .orderBy(desc(payments.createdAt))
      .limit(10),
  ]);

  const funded = ledger.filter((row) => row.amount > 0).reduce((acc, row) => acc + row.amount, 0);
  const spent = ledger.filter((row) => row.amount < 0 && row.source === 'PURCHASE').reduce((acc, row) => acc + Math.abs(row.amount), 0);

  return (
    <div>
      <PageHeader
        title="Wallet"
        description="Fund once, pay for every service instantly. All movements are recorded in your ledger."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Wallet' }]}
      />

      <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <FundingCard
          balance={wallet.balance}
          verified={auth.user.kycStatus === 'VERIFIED'}
          providerReady={isPayVesselLiveReady(provider)}
          providerConfigured={Boolean(provider)}
          providerStatus={provider?.status ?? null}
          account={
            account
              ? {
                  accountNumber: account.accountNumber,
                  accountName: account.accountName,
                  bankName: account.bankName,
                  bankCode: account.bankCode,
                }
              : null
          }
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <div className="grid grid-cols-2 gap-4">
            <StatCard label="Money in" value={formatNaira(funded, { compact: true })} icon={<ArrowDownLeft className="h-4 w-4" />} tone="success" hint="Lifetime credits" />
            <StatCard label="Money out" value={formatNaira(spent, { compact: true })} icon={<ArrowUpRight className="h-4 w-4" />} tone="default" hint="Service purchases" />
          </div>
          <div className="card p-5">
            <div className="flex items-center gap-2">
              <Landmark className="h-4 w-4 text-brand-700" />
              <p className="text-[12.5px] font-bold text-ink-900">Funding made simple</p>
            </div>
            <ol className="mt-3 space-y-2 text-[11.5px] text-ink-600">
              <li className="flex gap-2"><span className="text-ink-400">1.</span> Copy your dedicated account number above.</li>
              <li className="flex gap-2"><span className="text-ink-400">2.</span> Send a transfer from any Nigerian bank app.</li>
              <li className="flex gap-2"><span className="text-ink-400">3.</span> Your wallet is credited automatically in seconds.</li>
            </ol>
            <p className="mt-3 rounded-lg bg-ink-50 px-3 py-2 text-[10.5px] text-ink-500">
              Transfers from any bank are accepted. There is no funding fee.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.35fr_0.65fr]">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3.5">
            <div>
              <p className="text-[13px] font-bold text-ink-900">Wallet ledger</p>
              <p className="text-[11px] text-ink-500">Every credit and debit, oldest to newest</p>
            </div>
            <Receipt className="h-4 w-4 text-ink-300" />
          </div>
          {ledger.length === 0 ? (
            <EmptyState icon={<Receipt className="h-5 w-5" />} title="No wallet activity" description="Fund your wallet to start transacting." />
          ) : (
            <div className="divide-y divide-ink-100">
              {ledger.map((row) => {
                const meta = SOURCE_META[row.source] ?? { label: row.source, positive: row.amount > 0 };
                return (
                  <div key={row.id} className="flex items-center gap-3 px-4 py-3">
                    <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-lg', row.amount > 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-ink-100 text-ink-500')}>
                      {row.amount > 0 ? <ArrowDownLeft className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-semibold text-ink-900">{meta.label}</p>
                      <p className="truncate text-[10.5px] text-ink-400">{row.description} · {formatDateTime(row.createdAt)}</p>
                    </div>
                    <div className="text-right">
                      <p className={cn('text-[12.5px] font-bold', row.amount > 0 ? 'text-emerald-600' : 'text-ink-900')}>
                        {row.amount > 0 ? '+' : '−'}{formatNaira(Math.abs(row.amount))}
                      </p>
                      <p className="text-[9.5px] text-ink-400">Bal {formatNaira(row.balanceAfter)}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="card overflow-hidden">
          <div className="border-b border-ink-100 px-4 py-3.5">
            <p className="text-[13px] font-bold text-ink-900">Recent transfers</p>
            <p className="text-[11px] text-ink-500">Incoming payments from your bank</p>
          </div>
          {funding.length === 0 ? (
            <div className="p-5 text-center">
              <Clock3 className="mx-auto h-6 w-6 text-ink-300" />
              <p className="mt-2 text-[11.5px] text-ink-500">No transfers yet.</p>
              {account ? <p className="mt-1 text-[10.5px] text-ink-400">Send to {account.accountNumber}</p> : null}
            </div>
          ) : (
            <div className="divide-y divide-ink-100">
              {funding.map((payment) => (
                <div key={payment.id} className="flex items-center justify-between gap-2 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-semibold text-ink-900">
                      {payment.senderName ?? 'Bank transfer'}
                    </p>
                    <p className="text-[10px] text-ink-400">{formatDateTime(payment.createdAt)} · {payment.reference}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[12px] font-bold text-ink-900">{formatNaira(payment.amount)}</p>
                    <span className={cn('badge !px-1.5 !py-0 !text-[9px]', payment.status === 'SUCCESS' ? 'badge-success' : payment.status === 'FAILED' ? 'badge-danger' : 'badge-warning')}>
                      {payment.status.toLowerCase()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
