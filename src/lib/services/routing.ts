import { and, asc, eq, inArray } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { providerHealthLogs, providerServices, providers } from '@/db/schema';
import { decryptJson } from '@/lib/crypto';
import { getAdapter } from '@/lib/providers';
import type { ServiceType } from '@/lib/constants';
import type { ProviderRow, RouteProvider } from '@/lib/types';

const NEEDS_CREDENTIALS = new Set(['tekbhub', 'maatopup', 'quicklysim', 'generic']);

/**
 * Returns the ordered provider chain for a service. Providers are sorted by
 * admin priority. Providers tripped by the circuit breaker are moved to the
 * back — but still attempted if every provider is unhealthy, so a bad breaker
 * state can never permanently block sales.
 */
export async function getProviderRoutes(tenantId: string, service: ServiceType): Promise<RouteProvider[]> {
  const rows = await db
    .select({ provider: providers, route: providerServices })
    .from(providerServices)
    .innerJoin(providers, eq(providers.id, providerServices.providerId))
    .where(
      and(
        eq(providerServices.tenantId, tenantId),
        eq(providerServices.service, service),
        eq(providerServices.enabled, true),
        inArray(providers.status, ['ACTIVE', 'MAINTENANCE']),
        eq(providers.kind, 'VTU'),
      ),
    )
    .orderBy(asc(providerServices.priority), asc(providerServices.fallbackOrder));

  const routes: RouteProvider[] = [];
  for (const row of rows) {
    const adapter = getAdapter(row.provider.adapterKey);
    if (!adapter || !adapter.supports(service)) continue;
    const credentials = decryptJson<Record<string, string>>(row.provider.credentialsEncrypted, {});
    if (NEEDS_CREDENTIALS.has(row.provider.adapterKey)) {
      const usable =
        credentials.token ||
        credentials.apiKey ||
        credentials.publicKey ||
        ((credentials.username || credentials.email) && credentials.password);
      if (!usable) continue;
    }
    routes.push({
      provider: row.provider,
      serviceRowId: row.route.id,
      priority: row.route.priority,
      credentials,
    });
  }

  const isAvailable = (r: RouteProvider) =>
    r.provider.status === 'ACTIVE' &&
    !(r.provider.healthStatus === 'DOWN' && r.provider.consecutiveFailures >= 5);

  const healthy = routes.filter(isAvailable);
  const unhealthy = routes.filter((r) => !isAvailable(r));
  return [...healthy, ...unhealthy];
}

export async function recordProviderHealth(input: {
  tenantId: string;
  providerId: string;
  success: boolean;
  latencyMs: number;
  httpStatus?: number | null;
  error?: string | null;
  definitive?: boolean;
}): Promise<void> {
  try {
    await withTransaction(async (tx) => {
      const [provider] = await tx
        .select()
        .from(providers)
        .where(eq(providers.id, input.providerId))
        .limit(1);
      if (!provider) return;

      // Unknown outcomes are not the provider's fault (e.g. our timeout).
      if (!input.definitive && !input.success) {
        await tx.insert(providerHealthLogs).values({
          tenantId: input.tenantId,
          providerId: input.providerId,
          success: false,
          latencyMs: input.latencyMs,
          httpStatus: input.httpStatus ?? null,
          error: input.error ?? null,
        });
        return;
      }

      const consecutiveFailures = input.success ? 0 : provider.consecutiveFailures + 1;
      const healthStatus = input.success
        ? 'HEALTHY'
        : consecutiveFailures >= 5
          ? 'DOWN'
          : consecutiveFailures >= 2
            ? 'DEGRADED'
            : provider.healthStatus;
      const avgLatencyMs =
        provider.avgLatencyMs > 0
          ? Math.round(provider.avgLatencyMs * 0.8 + input.latencyMs * 0.2)
          : input.latencyMs;

      await tx
        .update(providers)
        .set({
          consecutiveFailures,
          healthStatus,
          avgLatencyMs,
          successCount: provider.successCount + (input.success ? 1 : 0),
          failureCount: provider.failureCount + (input.success ? 0 : 1),
          lastCheckedAt: new Date(),
          lastError: input.success ? null : input.error ?? 'Provider error',
        })
        .where(eq(providers.id, input.providerId));

      await tx.insert(providerHealthLogs).values({
        tenantId: input.tenantId,
        providerId: input.providerId,
        success: input.success,
        latencyMs: input.latencyMs,
        httpStatus: input.httpStatus ?? null,
        error: input.error ?? null,
      });
    });
  } catch (error) {
    console.error('[providers] health update failed', (error as Error).message);
  }
}

export async function testProviderConnection(provider: ProviderRow) {
  const adapter = getAdapter(provider.adapterKey);
  if (!adapter) return { ok: false, message: `No adapter registered for ${provider.adapterKey}`, latencyMs: 0 };
  const credentials = decryptJson<Record<string, string>>(provider.credentialsEncrypted, {});
  const result = await adapter.testConnection(provider, credentials);
  // A DNS/TLS/egress failure says nothing about the provider's health, so log
  // it without counting towards the routing circuit breaker.
  const networkFailure = /Could not reach|timed out before the provider/i.test(result.message);
  await recordProviderHealth({
    tenantId: provider.tenantId,
    providerId: provider.id,
    success: result.ok,
    latencyMs: result.latencyMs,
    error: result.ok ? null : result.message,
    definitive: !networkFailure,
  });
  return result;
}
