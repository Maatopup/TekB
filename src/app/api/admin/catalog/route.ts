import { and, asc, eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { billers, plans, providers } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, parseJson, withApi } from '@/lib/api';
import { planPatchSchema, planSchema } from '@/lib/validation';
import { z } from 'zod';
import { NETWORKS, SERVICES } from '@/lib/constants';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const billerSchema = z.object({
  service: z.enum(['ELECTRICITY', 'CABLE']),
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(100),
  shortName: z.string().trim().max(40).optional(),
  requiresValidation: z.boolean().optional(),
  meterTypes: z.array(z.string().max(30)).max(10).optional(),
  providerCodes: z.record(z.string(), z.string()).optional(),
  isActive: z.boolean().optional(),
});

const mutationSchema = z.discriminatedUnion('resource', [
  z.object({ resource: z.literal('plan'), data: planSchema }),
  z.object({ resource: z.literal('biller'), data: billerSchema }),
]);

const updateSchema = z.discriminatedUnion('resource', [
  z.object({ resource: z.literal('plan'), id: z.string().min(1), data: planPatchSchema }),
  z.object({ resource: z.literal('biller'), id: z.string().min(1), data: billerSchema.partial() }),
]);

export const GET = withApi(async () => {
  const auth = await requirePermission('catalog');
  const [planRows, billerRows, providerRows] = await Promise.all([
    db.select().from(plans).where(eq(plans.tenantId, auth.tenant.id)).orderBy(asc(plans.service), asc(plans.network), asc(plans.sortOrder)),
    db.select().from(billers).where(eq(billers.tenantId, auth.tenant.id)).orderBy(asc(billers.service), asc(billers.sortOrder)),
    db
      .select({
        id: providers.id,
        name: providers.name,
        slug: providers.slug,
        adapterKey: providers.adapterKey,
        status: providers.status,
        configJson: providers.configJson,
      })
      .from(providers)
      .where(and(eq(providers.tenantId, auth.tenant.id), eq(providers.kind, 'VTU')))
      .orderBy(asc(providers.name)),
  ]);
  return ok({
    plans: planRows,
    billers: billerRows,
    providers: providerRows.map(({ configJson, ...provider }) => {
      const config = (configJson ?? {}) as Record<string, unknown>;
      const networkCodeMap = (config.networkCodes ?? {}) as Record<string, string>;
      return {
        ...provider,
        requiresNetworkCodes: Boolean(config.requireNetworkCodes),
        networkCodes: Object.entries(networkCodeMap)
          .filter(([, value]) => Boolean(value))
          .map(([network]) => network.toUpperCase()),
        networkCodeValues: Object.fromEntries(
          Object.entries(networkCodeMap)
            .filter(([, value]) => Boolean(value))
            .map(([network, value]) => [network.toUpperCase(), String(value)]),
        ),
      };
    }),
    networks: NETWORKS,
    services: SERVICES,
  });
});

export const POST = withApi(async (request) => {
  const auth = await requirePermission('catalog');
  const body = await parseJson(request, mutationSchema);

  if (body.resource === 'plan') {
    const data = body.data;
    const [existing] = await db
      .select({ id: plans.id })
      .from(plans)
      .where(and(eq(plans.tenantId, auth.tenant.id), eq(plans.service, data.service), eq(plans.code, data.code)))
      .limit(1);
    if (existing) {
      throw new ApiError(
        409,
        `A plan with code ${data.code} already exists. Edit the existing plan instead.`,
        'duplicate_code',
      );
    }
    const [created] = await withTransaction(async (tx) =>
      tx
        .insert(plans)
        .values({
          tenantId: auth.tenant.id,
          service: data.service,
          network: data.network,
          code: data.code,
          name: data.name,
          size: data.size ?? null,
          validity: data.validity ?? null,
          price: data.price,
          costPrice: data.costPrice ?? 0,
          providerCodesJson: data.providerCodes ?? {},
          metadataJson: data.category ? { category: data.category } : null,
          isActive: data.isActive ?? true,
          sortOrder: data.sortOrder ?? 0,
        })
        .returning(),
    );
    return ok({ plan: created }, { status: 201 });
  }

  const data = body.data;
  const [existingBiller] = await db
    .select()
    .from(billers)
    .where(
      and(
        eq(billers.tenantId, auth.tenant.id),
        eq(billers.service, data.service),
        eq(billers.code, data.code),
      ),
    )
    .limit(1);

  // Electricity providers are frequently seeded before the tenant receives
  // their provider dashboard IDs. Adding the same disco again should configure
  // it, not fail on the unique index.
  if (existingBiller) {
    const mergedProviderCodes =
      data.providerCodes && Object.values(data.providerCodes).some(Boolean)
        ? { ...(existingBiller.providerCodesJson ?? {}), ...data.providerCodes }
        : existingBiller.providerCodesJson;
    const [updated] = await withTransaction(async (tx) =>
      tx
        .update(billers)
        .set({
          name: data.name,
          shortName: data.shortName ?? existingBiller.shortName ?? data.code,
          requiresValidation: data.requiresValidation ?? existingBiller.requiresValidation,
          meterTypesJson: data.meterTypes ?? existingBiller.meterTypesJson,
          providerCodesJson: mergedProviderCodes,
          isActive: data.isActive ?? true,
          updatedAt: new Date(),
        })
        .where(eq(billers.id, existingBiller.id))
        .returning(),
    );
    return ok({ biller: updated, updated: true });
  }

  const [created] = await withTransaction(async (tx) =>
    tx
      .insert(billers)
      .values({
        tenantId: auth.tenant.id,
        service: data.service,
        code: data.code,
        name: data.name,
        shortName: data.shortName ?? data.code,
        requiresValidation: data.requiresValidation ?? true,
        meterTypesJson: data.meterTypes ?? ['PREPAID', 'POSTPAID'],
        providerCodesJson: data.providerCodes ?? {},
        isActive: data.isActive ?? true,
      })
      .returning(),
  );
  return ok({ biller: created, updated: false }, { status: 201 });
});

export const PATCH = withApi(async (request) => {
  const auth = await requirePermission('catalog');
  const body = await parseJson(request, updateSchema);

  if (body.resource === 'plan') {
    const [existing] = await db
      .select()
      .from(plans)
      .where(and(eq(plans.id, body.id), eq(plans.tenantId, auth.tenant.id)))
      .limit(1);
    if (!existing) throw new ApiError(404, 'Plan not found', 'not_found');
    const data = body.data;
    const [updated] = await withTransaction(async (tx) =>
      tx
        .update(plans)
        .set({
          name: data.name ?? existing.name,
          network: data.network ?? existing.network,
          size: data.size ?? existing.size,
          validity: data.validity ?? existing.validity,
          price: data.price ?? existing.price,
          costPrice: data.costPrice ?? existing.costPrice,
          providerCodesJson: data.providerCodes ?? existing.providerCodesJson,
          metadataJson: data.category
            ? { ...(existing.metadataJson ?? {}), category: data.category }
            : existing.metadataJson,
          isActive: data.isActive ?? existing.isActive,
          sortOrder: data.sortOrder ?? existing.sortOrder,
          updatedAt: new Date(),
        })
        .where(eq(plans.id, body.id))
        .returning(),
    );
    return ok({ plan: updated });
  }

  const [existing] = await db
    .select()
    .from(billers)
    .where(and(eq(billers.id, body.id), eq(billers.tenantId, auth.tenant.id)))
    .limit(1);
  if (!existing) throw new ApiError(404, 'Biller not found', 'not_found');
  const data = body.data;
  const [updated] = await withTransaction(async (tx) =>
    tx
      .update(billers)
      .set({
        name: data.name ?? existing.name,
        shortName: data.shortName ?? existing.shortName,
        requiresValidation: data.requiresValidation ?? existing.requiresValidation,
        meterTypesJson: data.meterTypes ?? existing.meterTypesJson,
        providerCodesJson: data.providerCodes ?? existing.providerCodesJson,
        isActive: data.isActive ?? existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(billers.id, body.id))
      .returning(),
  );
  return ok({ biller: updated });
});

export const DELETE = withApi(async (request) => {
  const auth = await requirePermission('catalog');
  const url = new URL(request.url);
  const resource = url.searchParams.get('resource');
  const id = url.searchParams.get('id');
  if (!id) throw new ApiError(422, 'Missing id', 'id_required');

  if (resource === 'plan') {
    await withTransaction(async (tx) =>
      tx
        .update(plans)
        .set({ isActive: false, updatedAt: new Date() })
        .where(and(eq(plans.id, id), eq(plans.tenantId, auth.tenant.id))),
    );
  } else {
    await withTransaction(async (tx) =>
      tx
        .update(billers)
        .set({ isActive: false, updatedAt: new Date() })
        .where(and(eq(billers.id, id), eq(billers.tenantId, auth.tenant.id))),
    );
  }
  return ok({ archived: true });
});
