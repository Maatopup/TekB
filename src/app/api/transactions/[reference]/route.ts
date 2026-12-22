import { requireUser } from '@/lib/auth';
import { ok, withApi } from '@/lib/api';
import { getTransactionDetail } from '@/lib/services/purchase';
import { isAdminRole } from '@/lib/constants';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async (_request, context: { params: Promise<{ reference: string }> }) => {
  const auth = await requireUser();
  const { reference } = await context.params;
  const detail = await getTransactionDetail(
    auth.tenant.id,
    auth.user.id,
    decodeURIComponent(reference),
    isAdminRole(auth.user.role),
  );
  return ok({ transaction: detail });
});
