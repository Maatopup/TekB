import { and, asc, eq, inArray } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { providerHealthLogs, providerServices, providers } from '@/db/schema';
import { decryptJson } from '@/lib/crypto';
import { getAdapter } from '@/lib/providers';
import { resolveUrl } from '@/lib/providers/base';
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
    const config = (row.provider.configJson ?? {}) as Record<string, unknown>;
    const requiresCredentials =
      NEEDS_CREDENTIALS.has(row.provider.adapterKey) && ((config.authType as string | undefined) ?? 'bearer') !== 'none';
    if (requiresCredentials) {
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
  if (result.verified === false) {
    // No authenticated endpoint was tested. Clear a previous false-positive
    // green tick without counting this against the provider's circuit breaker.
    await db
      .update(providers)
      .set({ healthStatus: 'UNKNOWN', consecutiveFailures: 0, lastCheckedAt: new Date() })
      .where(eq(providers.id, provider.id));
    return result;
  }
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


export interface ProviderRouteDiagnostic {
  providerId: string;
  providerName: string;
  adapterKey: string;
  providerStatus: string;
  routeEnabled: boolean;
  priority: number;
  hasCredentials: boolean;
  endpoint: string | null;
  purchaseUrl: string | null;
  networkMappingRequired: boolean;
  networkCodes: string[];
  ready: boolean;
  issueCode: string | null;
  issue: string | null;
}

export interface ServiceDiagnostics {
  service: ServiceType;
  network: string | null;
  readyCount: number;
  routes: ProviderRouteDiagnostic[];
  summary: string;
}

/**
 * Explains, route by route, whether a purchase would actually leave the
 * server. The live routing query deliberately drops unusable providers; this
 * diagnostic keeps them and records the exact reason so an administrator can
 * fix a silent "service unavailable" without reading server logs.
 */
export async function getProviderRouteDiagnostics(
  tenantId: string,
  service: ServiceType,
  network?: string | null,
): Promise<ServiceDiagnostics> {
  const rows = await db
    .select({ provider: providers, route: providerServices })
    .from(providerServices)
    .innerJoin(providers, eq(providers.id, providerServices.providerId))
    .where(and(eq(providerServices.tenantId, tenantId), eq(providerServices.service, service)))
    .orderBy(asc(providerServices.priority), asc(providerServices.fallbackOrder));

  const routes: ProviderRouteDiagnostic[] = rows.map(({ provider, route }) => {
    const config = (provider.configJson ?? {}) as Record<string, unknown>;
    const adapter = getAdapter(provider.adapterKey);
    const credentials = decryptJson<Record<string, string>>(provider.credentialsEncrypted, {});
    const usableCredentials = Boolean(
      credentials.token ||
        credentials.apiKey ||
        credentials.publicKey ||
        ((credentials.username || credentials.email) && credentials.password),
    );
    const authType = (config.authType as string | undefined) ?? 'bearer';
    const needsCredentials = NEEDS_CREDENTIALS.has(provider.adapterKey) && authType !== 'none';
    // The sandbox simulator answers in-process; it has no URL or endpoint.
    const needsTransport = provider.adapterKey !== 'mock';
    const endpoints = (config.endpoints ?? {}) as Record<string, string>;
    const endpoint = endpoints[service] ?? endpoints.default ?? null;
    const networkCodeMap = (config.networkCodes ?? {}) as Record<string, string>;
    const networkCodes = Object.entries(networkCodeMap)
      .filter(([, value]) => Boolean(value))
      .map(([key]) => key);
    const networkMapped = network
      ? Boolean(networkCodeMap[network] ?? networkCodeMap[network.toUpperCase()])
      : true;
    const networkMappingRequired = Boolean(
      config.requireNetworkCodes && (service === 'DATA' || service === 'AIRTIME'),
    );

    let issueCode: string | null = null;
    let issue: string | null = null;
    const fail = (code: string, message: string) => {
      if (!issueCode) {
        issueCode = code;
        issue = message;
      }
    };

    if (provider.kind !== 'VTU') fail('not_vtu', `${provider.name} is not a VTU provider.`);
    if (!['ACTIVE', 'MAINTENANCE'].includes(provider.status)) {
      fail('provider_disabled', `${provider.name} is ${provider.status.toLowerCase()}; enable it or use another provider.`);
    }
    if (!route.enabled) fail('route_disabled', `The ${service} route for ${provider.name} is switched off.`);
    if (!adapter) fail('adapter_missing', `No adapter is installed for “${provider.adapterKey}”.`);
    else if (!adapter.supports(service)) {
      fail('adapter_unsupported', `The ${provider.adapterKey} adapter cannot vend ${service}.`);
    }
    if (needsCredentials && !usableCredentials) {
      fail('credentials_missing', `${provider.name} has no usable API credentials saved.`);
    }
    if (needsTransport && !provider.baseUrl) fail('base_url_missing', `${provider.name} has no base URL.`);
    if (needsTransport && !endpoint) fail('endpoint_missing', `${provider.name} has no ${service} endpoint in its config.`);
    if (networkMappingRequired && network && !networkMapped) {
      fail(
        'network_mapping_missing',
        `${provider.name} needs a networkCodes entry for ${network}. Add the numeric ID from the provider dashboard.`,
      );
    } else if (networkMappingRequired && !network && networkCodes.length === 0) {
      fail(
        'network_mapping_missing',
        `${provider.name} requires networkCodes for data/airtime, but no network IDs are saved. Add them from the provider dashboard.`,
      );
    }

    let purchaseUrl: string | null = null;
    if (needsTransport && !issueCode && provider.baseUrl && endpoint) {
      try {
        purchaseUrl = resolveUrl(provider, config, service);
      } catch (error) {
        fail('endpoint_invalid', (error as Error).message);
      }
    }

    return {
      providerId: provider.id,
      providerName: provider.name,
      adapterKey: provider.adapterKey,
      providerStatus: provider.status,
      routeEnabled: route.enabled,
      priority: route.priority,
      hasCredentials: usableCredentials,
      endpoint,
      purchaseUrl,
      networkMappingRequired,
      networkCodes,
      ready: !issueCode,
      issueCode,
      issue,
    };
  });

  const readyCount = routes.filter((route) => route.ready).length;
  const summary =
    routes.length === 0
      ? `No provider is assigned to ${service}. Assign one in Smart routing below.`
      : readyCount === 0
        ? `${routes.length} provider route${routes.length === 1 ? '' : 's'} exist for ${service}, but none can process a purchase. ${routes[0]?.issue ?? ''}`.trim()
        : `${readyCount} of ${routes.length} provider route${routes.length === 1 ? '' : 's'} ready for ${service}.`;

  return { service, network: network ?? null, readyCount, routes, summary };
}
