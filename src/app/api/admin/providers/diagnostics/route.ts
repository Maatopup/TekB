import { requirePermission } from '@/lib/auth';
import { ok, withApi } from '@/lib/api';
import { getProviderRouteDiagnostics } from '@/lib/services/routing';
import { ALL_SERVICES } from '@/lib/providers/presets';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async (request) => {
  const auth = await requirePermission('providers');
  const url = new URL(request.url);
  const network = url.searchParams.get('network')?.trim() || null;
  const requested = url.searchParams.get('service');
  const services = requested && ALL_SERVICES.includes(requested as (typeof ALL_SERVICES)[number])
    ? [requested as (typeof ALL_SERVICES)[number]]
    : ALL_SERVICES;

  const diagnostics = await Promise.all(
    services.map((service) => getProviderRouteDiagnostics(auth.tenant.id, service, network)),
  );

  return ok({ diagnostics });
});
