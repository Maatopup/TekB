import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { plans, storefrontItems, supportContacts } from '@/db/schema';
import { getTenantOrThrow } from '@/lib/tenant';
import { ok, withApi } from '@/lib/api';
import { publicTenant } from '@/lib/serializers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async () => {
  const tenant = await getTenantOrThrow();
  const [planRows, items, contacts] = await Promise.all([
    db
      .select()
      .from(plans)
      .where(and(eq(plans.tenantId, tenant.id), eq(plans.isActive, true)))
      .orderBy(asc(plans.sortOrder)),
    db
      .select()
      .from(storefrontItems)
      .where(and(eq(storefrontItems.tenantId, tenant.id), eq(storefrontItems.isActive, true)))
      .orderBy(asc(storefrontItems.sortOrder)),
    db
      .select()
      .from(supportContacts)
      .where(and(eq(supportContacts.tenantId, tenant.id), eq(supportContacts.isActive, true)))
      .orderBy(asc(supportContacts.sortOrder)),
  ]);
  return ok({
    tenant: publicTenant(tenant),
    plans: planRows,
    storefront: items,
    support: contacts,
  });
});
