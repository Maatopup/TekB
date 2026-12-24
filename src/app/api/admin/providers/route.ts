import { and, asc, eq, ne, notInArray } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { providerServices, providers } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, parseJson, requestIp, withApi } from '@/lib/api';
import { providerSchema } from '@/lib/validation';
import { encryptJson } from '@/lib/crypto';
import { defaultProviderConfig } from '@/lib/providers/presets';
import { adapterSupportsService } from '@/lib/providers/capabilities';
import { ALL_SERVICES } from '@/lib/providers/presets';
import { writeAudit } from '@/lib/audit';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = providerSchema.extend({
  credentials: z.record(z.string(), z.string()).optional(),
  services: z
    .array(
      z.object({
        service: z.enum(['DATA', 'AIRTIME', 'ELECTRICITY', 'CABLE', 'RECHARGE_PIN', 'EXAM_PIN']),
        enabled: z.boolean().default(true),
        priority: z.coerce.number().int().min(1).max(999).default(10),
      }),
    )
    .optional(),
});

export const GET = withApi(async () => {
  const auth = await requirePermission('providers');
  const rows = await db
    .select()
    .from(providers)
    // The in-process sandbox adapter is retired; never expose it as a
    // connectable provider. Old rows stay in the table only for data integrity.
    .where(and(eq(providers.tenantId, auth.tenant.id), ne(providers.adapterKey, 'mock')))
    .orderBy(asc(providers.kind), asc(providers.name));

  const services = await db
    .select()
    .from(providerServices)
    .where(
      and(
        eq(providerServices.tenantId, auth.tenant.id),
        notInArray(
          providerServices.providerId,
          db
            .select({ id: providers.id })
            .from(providers)
            .where(and(eq(providers.tenantId, auth.tenant.id), eq(providers.adapterKey, 'mock'))),
        ),
      ),
    )
    .orderBy(asc(providerServices.priority));

  return ok({
    providers: rows.map((provider) => ({
      ...provider,
      credentialsEncrypted: undefined,
      hasCredentials: Boolean(provider.credentialsEncrypted),
    })),
    services,
  });
});

export const POST = withApi(async (request) => {
  const auth = await requirePermission('providers');
  const body = await parseJson(request, createSchema);

  const [existing] = await db
    .select({ id: providers.id })
    .from(providers)
    .where(and(eq(providers.tenantId, auth.tenant.id), eq(providers.slug, body.slug)))
    .limit(1);
  if (existing) throw new ApiError(409, 'A provider with this slug already exists', 'duplicate_slug');

  const config = {
    ...defaultProviderConfig(body.adapterKey),
    ...(body.config ?? {}),
  };
  const baseUrl = body.baseUrl || (config.baseUrl as string) || null;

  const created = await withTransaction(async (tx) => {
    const [provider] = await tx
      .insert(providers)
      .values({
        tenantId: auth.tenant.id,
        name: body.name,
        slug: body.slug,
        adapterKey: body.adapterKey,
        kind: body.kind,
        status: body.status,
        baseUrl,
        credentialsEncrypted: body.credentials && Object.keys(body.credentials).length > 0
          ? encryptJson(body.credentials)
          : null,
        configJson: config,
        secretsLastFour: body.credentials?.username?.slice(-4) ?? body.credentials?.email?.slice(-4) ?? body.credentials?.apiKey?.slice(-4) ?? body.credentials?.token?.slice(-4) ?? null,
      })
      .returning();

    if (body.kind === 'VTU') {
      const unsupported = (body.services ?? []).filter(
        (item) => !adapterSupportsService(body.adapterKey, item.service),
      );
      if (unsupported.length > 0) {
        throw new ApiError(
          422,
          `${body.name} cannot vend ${unsupported.map((item) => item.service.replace('_', ' ').toLowerCase()).join(', ')}`,
          'unsupported_service',
        );
      }

      const serviceList =
        body.services && body.services.length > 0
          ? body.services
          : ALL_SERVICES.filter((service) => adapterSupportsService(body.adapterKey, service)).map(
              (service, index) => ({ service, enabled: true, priority: 10 + index }),
            );
      for (const item of serviceList) {
        await tx.insert(providerServices).values({
          tenantId: auth.tenant.id,
          providerId: provider.id,
          service: item.service,
          enabled: item.enabled,
          priority: item.priority,
          fallbackOrder: item.priority,
        });
      }
    }
    return provider;
  });

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.provider.created',
    entity: 'provider',
    entityId: created.id,
    meta: { adapterKey: body.adapterKey, kind: body.kind },
    ip: requestIp(request),
  });

  return ok({ provider: { ...created, credentialsEncrypted: undefined } }, { status: 201 });
});
