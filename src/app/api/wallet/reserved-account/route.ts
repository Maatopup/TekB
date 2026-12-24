import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { users } from '@/db/schema';
import { requireUser } from '@/lib/auth';
import { ApiError, ok, withApi } from '@/lib/api';
import {
  createReservedAccount,
  getPayVesselProvider,
  getReservedAccount,
  isPayVesselLiveReady,
  isSandboxReservedAccount,
} from '@/lib/services/payvessel';
import { notify } from '@/lib/notifications';
import { NOTIFICATION_EVENTS } from '@/lib/constants';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withApi(async () => {
  const auth = await requireUser();
  if (auth.tenant.kycRequiredForFunding && auth.user.kycStatus !== 'VERIFIED') {
    throw new ApiError(
      403,
      'Complete KYC verification first. Verified customers get a dedicated account number automatically.',
      'kyc_required',
    );
  }

  const [existing, provider] = await Promise.all([
    getReservedAccount(auth.user.id),
    getPayVesselProvider(auth.tenant.id),
  ]);
  const liveReady = isPayVesselLiveReady(provider);
  const upgradeSandbox = Boolean(existing && isSandboxReservedAccount(existing) && liveReady);
  if (existing && !upgradeSandbox) return ok({ account: existing, created: false });
  if (!liveReady) {
    throw new ApiError(
      503,
      'Live funding accounts are not available yet. An administrator needs to connect PayVessel with live API keys.',
      'provider_not_configured',
    );
  }

  const account = await createReservedAccount({ tenant: auth.tenant, user: auth.user });

  const [freshUser] = await db.select().from(users).where(eq(users.id, auth.user.id)).limit(1);
  if (freshUser) {
    await notify({
      tenantId: auth.tenant.id,
      userId: auth.user.id,
      event: NOTIFICATION_EVENTS.RESERVED_ACCOUNT_CREATED,
      title: 'Your funding account is ready',
      body: `A dedicated wallet funding account has been reserved for you at ${account.bankName}: ${account.accountNumber}. Transfers credit your wallet automatically.`,
      channels: ['IN_APP', 'EMAIL'],
      metadata: { accountNumber: account.accountNumber },
    });
  }

  return ok({ account, created: true }, { status: 201 });
});
