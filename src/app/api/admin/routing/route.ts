import { and, eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { providerServices, providers } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, parseJson, requestIp, withApi } from '@/lib/api';
import { adapterSupportsService } from '@/lib/providers/capabilities';
import { z } from 'zod';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  routes: z
    .array(
      z.object({
        providerId: z.string().min(1),
        service: z.enum(['DATA', 'AIRTIME', 'ELECTRICITY', 'CABLE', 'RECHARGE_PIN', 'EXAM_PIN']),
        enabled: z.boolean(),
        priority: z.coerce.number().int().min(1).max(999),
        remove: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(300),
});

export const PATCH = withApi(async (request) => {
  const auth = await requirePermission('providers');
  const body = await parseJson(request, schema);

  await withTransaction(async (tx) => {
    for (const route of body.routes) {
      const [provider] = await tx
        .select({ id: providers.id, name: providers.name, kind: providers.kind, adapterKey: providers.adapterKey })
        .from(providers)
        .where(and(eq(providers.id, route.providerId), eq(providers.tenantId, auth.tenant.id)))
        .limit(1);
      if (!provider) continue;

      if (route.remove) {
        await tx
          .delete(providerServices)
          .where(
            and(
              eq(providerServices.tenantId, auth.tenant.id),
              eq(providerServices.providerId, route.providerId),
              eq(providerServices.service, route.service),
            ),
          );
        continue;
      }

      if (provider.kind !== 'VTU') {
        throw new ApiError(422, `${provider.name} is not a VTU provider and cannot vend services`, 'provider_not_vtu');
      }

      const [existing] = await tx
        .select({ id: providerServices.id })
        .from(providerServices)
        .where(
          and(
            eq(providerServices.tenantId, auth.tenant.id),
            eq(providerServices.providerId, route.providerId),
            eq(providerServices.service, route.service),
          ),
        )
        .limit(1);

      if (!existing && !adapterSupportsService(provider.adapterKey, route.service)) {
        throw new ApiError(
          422,
          `${provider.name} cannot vend ${route.service.replace('_', ' ').toLowerCase()}`,
          'unsupported_service',
        );
      }

      if (existing) {
        await tx
          .update(providerServices)
          .set({ enabled: route.enabled, priority: route.priority, fallbackOrder: route.priority, updatedAt: new Date() })
          .where(eq(providerServices.id, existing.id));
      } else {
        await tx.insert(providerServices).values({
          tenantId: auth.tenant.id,
          providerId: route.providerId,
          service: route.service,
          enabled: route.enabled,
          priority: route.priority,
          fallbackOrder: route.priority,
        });
      }
    }
  });

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.routing.updated',
    meta: { routes: body.routes.length },
    ip: requestIp(request),
  });

  return ok({ updated: body.routes.length });
});

