import { ok, withApi } from '@/lib/api';
import { getAuth } from '@/lib/auth';
import { getWalletForUser } from '@/lib/services/wallet';
import { getReservedAccount } from '@/lib/services/payvessel';
import { publicTenant, publicUser, publicWallet } from '@/lib/serializers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async () => {
  const auth = await getAuth();
  if (!auth) return ok({ authenticated: false });
  const wallet = await getWalletForUser(auth.tenant.id, auth.user.id);
  const account = await getReservedAccount(auth.user.id);
  return ok({
    authenticated: true,
    user: publicUser(auth.user),
    tenant: publicTenant(auth.tenant),
    wallet: publicWallet(wallet),
    reservedAccount: account
      ? {
          accountNumber: account.accountNumber,
          bankName: account.bankName,
          accountName: account.accountName,
          status: account.status,
        }
      : null,
  });
});
