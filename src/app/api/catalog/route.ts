import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { billers, pinItems, pinProducts, plans, storefrontItems } from '@/db/schema';
import { getTenantOrThrow } from '@/lib/tenant';
import { ok, withApi } from '@/lib/api';
import { NETWORKS, SERVICES } from '@/lib/constants';
import { getAuth } from '@/lib/auth';
import { sql } from 'drizzle-orm';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async (request) => {
  const tenant = await getTenantOrThrow();
  const url = new URL(request.url);
  const service = url.searchParams.get('service');
  const network = url.searchParams.get('network');
  const auth = await getAuth();

  const planConditions = [eq(plans.tenantId, tenant.id), eq(plans.isActive, true)];
  if (service && ['DATA', 'CABLE', 'AIRTIME'].includes(service)) {
    planConditions.push(eq(plans.service, service));
  }
  if (network) planConditions.push(eq(plans.network, network));

  const planRows = await db
    .select()
    .from(plans)
    .where(and(...planConditions))
    .orderBy(asc(plans.sortOrder), asc(plans.price));

  const billerRows = await db
    .select()
    .from(billers)
    .where(and(eq(billers.tenantId, tenant.id), eq(billers.isActive, true)))
    .orderBy(asc(billers.sortOrder));

  const pinRows = await db
    .select({
      product: pinProducts,
      stock: sql<number>`(select count(*) from pin_items pi where pi.product_id = "pin_products"."id" and pi.status = 'AVAILABLE')`,
    })
    .from(pinProducts)
    .where(and(eq(pinProducts.tenantId, tenant.id), eq(pinProducts.isActive, true)))
    .orderBy(asc(pinProducts.sortOrder));

  const storeRows = await db
    .select()
    .from(storefrontItems)
    .where(and(eq(storefrontItems.tenantId, tenant.id), eq(storefrontItems.isActive, true)))
    .orderBy(asc(storefrontItems.sortOrder));

  const [recent] = auth
    ? await db
        .select({ count: sql<number>`count(*)` })
        .from(pinItems)
        .where(and(eq(pinItems.tenantId, tenant.id), eq(pinItems.status, 'SOLD')))
        .limit(1)
    : [{ count: 0 }];
  void recent;

  return ok({
    services: SERVICES,
    networks: NETWORKS,
    plans: planRows.map((plan) => ({
      id: plan.id,
      service: plan.service,
      network: plan.network,
      code: plan.code,
      name: plan.name,
      size: plan.size,
      validity: plan.validity,
      price: plan.price,
      isActive: plan.isActive,
      metadata: plan.metadataJson,
    })),
    billers: billerRows.map((biller) => ({
      id: biller.id,
      service: biller.service,
      code: biller.code,
      name: biller.name,
      shortName: biller.shortName,
      logoUrl: biller.logoUrl,
      requiresValidation: biller.requiresValidation,
      meterTypes: biller.meterTypesJson ?? [],
    })),
    pinProducts: pinRows.map(({ product, stock }) => ({
      id: product.id,
      service: product.service,
      providerKind: product.providerKind,
      code: product.code,
      name: product.name,
      description: product.description,
      faceValue: product.faceValue,
      price: product.price,
      source: product.source,
      stock: Number(stock),
      lowStockThreshold: product.lowStockThreshold,
    })),
    storefront: storeRows.map((item) => ({
      id: item.id,
      slug: item.slug,
      title: item.title,
      description: item.description,
      category: item.category,
      price: item.price,
      compareAtPrice: item.compareAtPrice,
      badge: item.badge,
      planCode: item.planCode,
      imageUrl: item.imageUrl,
      requiresShipping: item.requiresShipping,
      variations: item.variationsJson ?? [],
    })),
  });
});
