import { requirePermission } from '@/lib/auth';
import { ok, withApi } from '@/lib/api';
import { adminOverview, platformTenants } from '@/lib/services/stats';
import { publicTenant } from '@/lib/serializers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async () => {
  const auth = await requirePermission('overview');
  const overview = await adminOverview(auth.tenant.id);
  const tenants = auth.user.role === 'SUPER_ADMIN' ? await platformTenants() : undefined;
  return ok({ overview, tenant: publicTenant(auth.tenant), tenants });
});
