import { requirePermission } from '@/lib/auth';
import { ok, withApi } from '@/lib/api';
import { listKycSubmissions } from '@/lib/services/kyc';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async (request) => {
  const auth = await requirePermission('kyc');
  const status = new URL(request.url).searchParams.get('status') ?? undefined;
  const submissions = await listKycSubmissions(auth.tenant.id, status);
  return ok({ submissions });
});
