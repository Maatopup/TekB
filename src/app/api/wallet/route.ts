import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { payments, walletLedger } from '@/db/schema';
import { requireUser } from '@/lib/auth';
import { ok, withApi } from '@/lib/api';
import { getWalletForUser } from '@/lib/services/wallet';
import { getReservedAccount } from '@/lib/services/payvessel';
import { publicWallet } from '@/lib/serializers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async () => {
  const auth = await requireUser();
  const wallet = await getWalletForUser(auth.tenant.id, auth.user.id);
  const account = await getReservedAccount(auth.user.id);

  const ledger = await db
    .select()
    .from(walletLedger)
    .where(and(eq(walletLedger.tenantId, auth.tenant.id), eq(walletLedger.userId, auth.user.id)))
    .orderBy(desc(walletLedger.createdAt))
    .limit(25);

  const funding = await db
    .select()
    .from(payments)
    .where(and(eq(payments.tenantId, auth.tenant.id), eq(payments.userId, auth.user.id)))
    .orderBy(desc(payments.createdAt))
    .limit(15);

  return ok({
    wallet: publicWallet(wallet),
    reservedAccount: account
      ? {
          accountNumber: account.accountNumber,
          accountName: account.accountName,
          bankName: account.bankName,
          bankCode: account.bankCode,
          accountType: account.accountType,
          status: account.status,
          createdAt: account.createdAt,
          simulated: Boolean((account.rawJson as { simulated?: boolean } | null)?.simulated),
        }
      : null,
    ledger,
    funding,
  });
});
