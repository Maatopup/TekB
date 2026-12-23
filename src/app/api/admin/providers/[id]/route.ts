import { and, eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { providerServices, providers } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, parseJson, requestIp, withApi } from '@/lib/api';
import { decryptJson, encryptJson } from '@/lib/crypto';
import { mergeCredentials } from '@/lib/providers/base';
import { writeAudit } from '@/lib/audit';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  baseUrl: z.string().trim().url().max(300).optional().or(z.literal('')),
  status: z.enum(['ACTIVE', 'DISABLED', 'MAINTENANCE']).optional(),
  credentials: z.record(z.string(), z.string()).optional(),
  config: z.record(z.string(), z.any()).optional(),
  resetHealth: z.boolean().optional(),
});

export const PATCH = withApi(async (request, context: { params: Promise<{ id: string }> }) => {
  const auth = await requirePermission('providers');
  const { id } = await context.params;
  const body = await parseJson(request, schema);

  const [provider] = await db
    .select()
    .from(providers)
    .where(and(eq(providers.id, id), eq(providers.tenantId, auth.tenant.id)))
    .limit(1);
  if (!provider) throw new ApiError(404, 'Provider not found', 'not_found');

  const existingCredentials = decryptJson<Record<string, string>>(provider.credentialsEncrypted, {});
  const nextCredentials = body.credentials
    ? mergeCredentials(existingCredentials, body.credentials)
    : existingCredentials;
  const hasCredentials = Object.values(nextCredentials).some((value) => value && value.length > 0);

  const [updated] = await withTransaction(async (tx) =>
    tx
      .update(providers)
      .set({
        name: body.name ?? provider.name,
        baseUrl: body.baseUrl === '' ? null : body.baseUrl ?? provider.baseUrl,
        status: body.status ?? provider.status,
        credentialsEncrypted: hasCredentials ? encryptJson(nextCredentials) : provider.credentialsEncrypted,
        configJson: body.config ? { ...(provider.configJson ?? {}), ...body.config } : provider.configJson,
        secretsLastFour: hasCredentials
          ? nextCredentials.token?.slice(-4) ??
            nextCredentials.apiKey?.slice(-4) ??
            nextCredentials.username?.slice(-4) ??
            nextCredentials.email?.slice(-4) ??
            provider.secretsLastFour
          : provider.secretsLastFour,
        ...(body.resetHealth
          ? { healthStatus: 'UNKNOWN', consecutiveFailures: 0, lastError: null, lastCheckedAt: null }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(providers.id, id))
      .returning(),
  );

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.provider.updated',
    entity: 'provider',
    entityId: id,
    meta: { status: body.status, credentialsUpdated: Boolean(hasCredentials), configUpdated: Boolean(body.config) },
    ip: requestIp(request),
  });

  return ok({ provider: { ...updated, credentialsEncrypted: undefined } });
});

export const DELETE = withApi(async (request, context: { params: Promise<{ id: string }> }) => {
  const auth = await requirePermission('providers');
  const { id } = await context.params;
  const [provider] = await db
    .select()
    .from(providers)
    .where(and(eq(providers.id, id), eq(providers.tenantId, auth.tenant.id)))
    .limit(1);
  if (!provider) throw new ApiError(404, 'Provider not found', 'not_found');

  // Soft-disable instead of deleting: transaction history and audit trails must
  // keep referring to the provider that actually handled each attempt.
  await withTransaction(async (tx) => {
    await tx
      .update(providers)
      .set({ status: 'DISABLED', updatedAt: new Date() })
      .where(eq(providers.id, id));
    await tx
      .update(providerServices)
      .set({ enabled: false, updatedAt: new Date() })
      .where(and(eq(providerServices.providerId, id), eq(providerServices.tenantId, auth.tenant.id)));
  });

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.provider.disabled',
    entity: 'provider',
    entityId: id,
    ip: requestIp(request),
  });

  return ok({ disabled: true });
});
