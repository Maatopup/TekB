import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { pinBatches, pinItems, pinProducts } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { pinSellingPrice } from '@/lib/pin-pricing';
import { ApiError, ok, parseJson, withApi } from '@/lib/api';
import { pinProductSchema } from '@/lib/validation';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async () => {
  const auth = await requirePermission('pins');
  const products = await db
    .select({
      product: pinProducts,
      stock: sql<number>`(select count(*) from pin_items pi where pi.product_id = "pin_products"."id" and pi.status = 'AVAILABLE')`,
      sold: sql<number>`(select count(*) from pin_items pi where pi.product_id = "pin_products"."id" and pi.status = 'SOLD')`,
    })
    .from(pinProducts)
    .where(eq(pinProducts.tenantId, auth.tenant.id))
    .orderBy(asc(pinProducts.service), asc(pinProducts.sortOrder));

  const batches = await db
    .select()
    .from(pinBatches)
    .where(eq(pinBatches.tenantId, auth.tenant.id))
    .orderBy(desc(pinBatches.createdAt))
    .limit(20);

  const recentSold = await db
    .select({
      id: pinItems.id,
      serial: pinItems.serial,
      productId: pinItems.productId,
      soldAt: pinItems.soldAt,
      status: pinItems.status,
      value: pinItems.value,
    })
    .from(pinItems)
    .where(and(eq(pinItems.tenantId, auth.tenant.id), eq(pinItems.status, 'SOLD')))
    .orderBy(desc(pinItems.soldAt))
    .limit(20);

  return ok({
    products: products.map(({ product, stock, sold }) => ({
      ...product,
      effectivePrice: pinSellingPrice(product, auth.tenant.settingsJson, product.service),
      stock: Number(stock),
      sold: Number(sold),
    })),
    batches,
    recentSold,
  });
});

export const POST = withApi(async (request) => {
  const auth = await requirePermission('pins');
  const data = await parseJson(request, pinProductSchema);
  const [existing] = await db
    .select({ id: pinProducts.id })
    .from(pinProducts)
    .where(and(eq(pinProducts.tenantId, auth.tenant.id), eq(pinProducts.code, data.code)))
    .limit(1);
  if (existing) throw new ApiError(409, 'A PIN product with this code already exists', 'duplicate_code');

  const [created] = await withTransaction(async (tx) =>
    tx
      .insert(pinProducts)
      .values({
        tenantId: auth.tenant.id,
        service: data.service,
        providerKind: data.providerKind,
        code: data.code,
        name: data.name,
        description: data.description ?? null,
        faceValue: data.faceValue,
        price: data.price,
        costPrice: data.costPrice ?? 0,
        source: data.source,
        lowStockThreshold: data.lowStockThreshold ?? 10,
        isActive: data.isActive ?? true,
      })
      .returning(),
  );
  return ok({ product: created }, { status: 201 });
});

const updateSchema = pinProductSchema.partial().extend({ id: z.string().min(1) });

export const PATCH = withApi(async (request) => {
  const auth = await requirePermission('pins');
  const data = await parseJson(request, updateSchema);
  const [existing] = await db
    .select()
    .from(pinProducts)
    .where(and(eq(pinProducts.id, data.id), eq(pinProducts.tenantId, auth.tenant.id)))
    .limit(1);
  if (!existing) throw new ApiError(404, 'PIN product not found', 'not_found');

  const [updated] = await withTransaction(async (tx) =>
    tx
      .update(pinProducts)
      .set({
        name: data.name ?? existing.name,
        description: data.description ?? existing.description,
        faceValue: data.faceValue ?? existing.faceValue,
        price: data.price ?? existing.price,
        costPrice: data.costPrice ?? existing.costPrice,
        source: data.source ?? existing.source,
        lowStockThreshold: data.lowStockThreshold ?? existing.lowStockThreshold,
        isActive: data.isActive ?? existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(pinProducts.id, data.id))
      .returning(),
  );
  return ok({ product: updated });
});

export const DELETE = withApi(async (request) => {
  const auth = await requirePermission('pins');
  const id = new URL(request.url).searchParams.get('id');
  if (!id) throw new ApiError(422, 'Missing id', 'id_required');
  await withTransaction(async (tx) =>
    tx
      .update(pinProducts)
      .set({ isActive: false, updatedAt: new Date() })
      .where(and(eq(pinProducts.id, id), eq(pinProducts.tenantId, auth.tenant.id))),
  );
  return ok({ archived: true });
});
