import { env } from './env';
import type { Tenant } from './types';

/**
 * Canonical public origin for a tenant. Custom domains win; otherwise use a
 * tenant subdomain when one is routed, and fall back to the app URL + /t/slug.
 * Used for referral links, WhatsApp replies and email verification links so
 * they always land on the brand the customer signed up with.
 */
export function tenantPublicUrl(tenant: Tenant): string {
  if (tenant.domain) return `https://${tenant.domain.replace(/^https?:\/\//, '').replace(/\/$/, '')}`;
  const rootDomain = env.rootDomain;
  if (
    rootDomain &&
    !['localhost', '127.0.0.1'].includes(rootDomain) &&
    tenant.slug !== env.defaultTenantSlug
  ) {
    return `https://${tenant.slug}.${rootDomain}`;
  }
  return `${env.appUrl.replace(/\/$/, '')}/t/${tenant.slug}`;
}
