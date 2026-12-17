import { and, eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { providerServices, providers } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { ApiError, ok, parseJson, requestIp, withApi } from '@/lib/api';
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
      }),
    )
    .min(1)
    .max(100),
});

export const PATCH = withApi(async (request) => {
  const auth = await requireAdmin();
  const body = await parseJson(request, schema);

  await withTransaction(async (tx) => {
    for (const route of body.routes) {
      const [provider] = await tx
        .select({ id: providers.id })
        .from(providers)
        .where(and(eq(providers.id, route.providerId), eq(providers.tenantId, auth.tenant.id)))
        .limit(1);
      if (!provider) continue;
      const [existing] = await tx
        .select({ id: providerServices.id })
        .from(providerServices)
        .where(
          and(
            eq(providerServices.providerId, route.providerId),
            eq(providerServices.service, route.service),
          ),
        )
        .limit(1);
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

void ApiError;
