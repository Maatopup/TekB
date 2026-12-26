import { redirect } from 'next/navigation';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/db';
import { notifications } from '@/db/schema';
import { getAuth } from '@/lib/auth';
import { getWalletForUser } from '@/lib/services/wallet';
import { getReservedAccount } from '@/lib/services/payvessel';
import { DashboardShell } from '@/components/dashboard/dashboard-shell';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const auth = await getAuth();
  if (!auth) redirect('/login?next=/dashboard');

  const [wallet, account, unread] = await Promise.all([
    getWalletForUser(auth.tenant.id, auth.user.id),
    getReservedAccount(auth.user.id),
    db
      .select({ count: sql<number>`count(*)` })
      .from(notifications)
      .where(
        and(
          eq(notifications.tenantId, auth.tenant.id),
          eq(notifications.userId, auth.user.id),
          eq(notifications.channel, 'IN_APP'),
          isNull(notifications.readAt),
        ),
      ),
  ]);

  return (
    <DashboardShell
      user={{
        firstName: auth.user.firstName,
        lastName: auth.user.lastName,
        email: auth.user.email,
        emailVerified: Boolean(auth.user.emailVerifiedAt),
        role: auth.user.role,
        kycStatus: auth.user.kycStatus,
        avatarUrl: auth.user.avatarUrl,
      }}
      tenantName={auth.tenant.name}
      tenantLogoUrl={auth.tenant.logoUrl}
      balanceKobo={wallet.balance}
      unread={Number(unread[0]?.count ?? 0)}
      reservedAccountNumber={account?.accountNumber ?? null}
      hasPin={Boolean(auth.user.transactionPinHash)}
    >
      {children}
    </DashboardShell>
  );
}
