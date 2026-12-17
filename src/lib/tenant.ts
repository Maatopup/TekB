import { cache } from 'react';
import { headers } from 'next/headers';
import { asc, eq, or } from 'drizzle-orm';
import { db } from '@/db';
import { tenants } from '@/db/schema';
import { env } from './env';
import type { Tenant } from './types';

const tenantCache = new Map<string, { tenant: Tenant | null; expires: number }>();
const TENANT_CACHE_TTL_MS = 30_000;

function readCached(key: string): Tenant | null | undefined {
  const entry = tenantCache.get(key);
  if (!entry) return undefined;
  if (entry.expires < Date.now()) {
    tenantCache.delete(key);
    return undefined;
  }
  return entry.tenant;
}

function writeCached(key: string, tenant: Tenant | null) {
  if (tenantCache.size > 500) tenantCache.clear();
  tenantCache.set(key, { tenant, expires: Date.now() + TENANT_CACHE_TTL_MS });
}

export function invalidateTenantCache() {
  tenantCache.clear();
}

export function tenantSlugFromHost(host: string): string | null {
  const hostname = host.split(':')[0].toLowerCase();
  if (!hostname) return null;
  if (hostname === env.rootDomain || hostname === `www.${env.rootDomain}`) return env.defaultTenantSlug;
  if (hostname.endsWith(`.${env.rootDomain}`)) {
    const sub = hostname.slice(0, -(env.rootDomain.length + 1));
    if (sub && !sub.includes('.')) return sub;
  }
  return null;
}

/**
 * Resolves the active tenant from the request host (subdomain/custom domain)
 * or the x-tenant-slug header set by middleware. Falls back to the default
 * tenant so the platform root always renders a storefront.
 */
export const resolveTenant = cache(async (): Promise<Tenant | null> => {
  const headerStore = await headers();
  const headerSlug = headerStore.get('x-tenant-slug')?.trim().toLowerCase();
  const host = headerStore.get('x-forwarded-host') ?? headerStore.get('host') ?? '';
  const hostname = host.split(':')[0].toLowerCase();
  const slug = headerSlug || tenantSlugFromHost(host);

  const cacheKey = slug ? `slug:${slug}` : `host:${hostname}`;
  const cached = readCached(cacheKey);
  if (cached !== undefined) return cached;

  let tenant: Tenant | null = null;

  if (slug) {
    tenant = (await db.select().from(tenants).where(eq(tenants.slug, slug)).limit(1))[0] ?? null;
  }

  if (!tenant && hostname) {
    tenant =
      (await db.select().from(tenants).where(eq(tenants.domain, hostname)).limit(1))[0] ?? null;
  }

  if (!tenant) {
    tenant =
      (await db.select().from(tenants).where(eq(tenants.slug, env.defaultTenantSlug)).limit(1))[0] ??
      (await db.select().from(tenants).orderBy(asc(tenants.createdAt)).limit(1))[0] ??
      null;
  }

  writeCached(cacheKey, tenant);
  return tenant;
});

export async function getTenantOrThrow(): Promise<Tenant> {
  const tenant = await resolveTenant();
  if (!tenant) {
    throw new Error('No tenant configured. Run `npm run seed` to create the default tenant.');
  }
  return tenant;
}

export async function findTenantBySlugOrDomain(value: string): Promise<Tenant | null> {
  const normalized = value.trim().toLowerCase();
  return (
    (await db
      .select()
      .from(tenants)
      .where(or(eq(tenants.slug, normalized), eq(tenants.domain, normalized)))
      .limit(1))[0] ?? null
  );
}

export function tenantDisplayName(tenant: Tenant | null): string {
  return tenant?.name ?? 'TekB';
}

export function tenantTheme(tenant: Tenant | null): { primary: string; accent: string } {
  return {
    primary: tenant?.primaryColor ?? '#0F766E',
    accent: tenant?.accentColor ?? '#F59E0B',
  };
}
