import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { providers } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, withApi } from '@/lib/api';
import { testProviderConnection } from '@/lib/services/routing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withApi(async (_request, context: { params: Promise<{ id: string }> }) => {
  const auth = await requirePermission('providers');
  const { id } = await context.params;
  const [provider] = await db
    .select()
    .from(providers)
    .where(and(eq(providers.id, id), eq(providers.tenantId, auth.tenant.id)))
    .limit(1);
  if (!provider) throw new ApiError(404, 'Provider not found', 'not_found');
  const result = await testProviderConnection(provider);
  return ok({ result });
});
