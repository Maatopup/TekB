import { requireUser } from '@/lib/auth';
import { ok, withApi } from '@/lib/api';
import { referralStats, referralSummary } from '@/lib/services/referrals';
import { tenantPublicUrl } from '@/lib/services/whatsapp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async () => {
  const auth = await requireUser();
  const [stats, summary] = await Promise.all([
    referralStats(auth.tenant.id, auth.user.id),
    referralSummary(auth.tenant.id, auth.user.id),
  ]);
  return ok({
    code: auth.user.referralCode,
    link: `${tenantPublicUrl(auth.tenant)}/register?ref=${auth.user.referralCode}`,
    summary,
    ...stats,
  });
});
