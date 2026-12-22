import { and, asc, desc, eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { storefrontCategories, storefrontItems, storefrontOrders, users } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, parseJson, withApi } from '@/lib/api';
import {
  ensureCategory,
  ensureDefaultCategories,
  normalizeCategoryName,
} from '@/lib/services/storefront';
import { storefrontItemSchema } from '@/lib/validation';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);
}

export const GET = withApi(async () => {
  const auth = await requirePermission('storefront');
  let categories = await db
    .select()
    .from(storefrontCategories)
    .where(and(eq(storefrontCategories.tenantId, auth.tenant.id), eq(storefrontCategories.isActive, true)))
    .orderBy(asc(storefrontCategories.sortOrder), asc(storefrontCategories.name));

  if (categories.length === 0) {
    await withTransaction((tx) => ensureDefaultCategories(tx, auth.tenant.id));
    categories = await db
      .select()
      .from(storefrontCategories)
      .where(and(eq(storefrontCategories.tenantId, auth.tenant.id), eq(storefrontCategories.isActive, true)))
      .orderBy(asc(storefrontCategories.sortOrder), asc(storefrontCategories.name));
  }

  const [items, orders] = await Promise.all([
    db
      .select()
      .from(storefrontItems)
      .where(eq(storefrontItems.tenantId, auth.tenant.id))
      .orderBy(asc(storefrontItems.sortOrder)),
    db
      .select({
        id: storefrontOrders.id,
        reference: storefrontOrders.reference,
        amount: storefrontOrders.amount,
        status: storefrontOrders.status,
        shippingJson: storefrontOrders.shippingJson,
        variationJson: storefrontOrders.variationJson,
        createdAt: storefrontOrders.createdAt,
        itemTitle: storefrontItems.title,
        itemCategory: storefrontItems.category,
        customerFirstName: users.firstName,
        customerLastName: users.lastName,
        customerEmail: users.email,
      })
      .from(storefrontOrders)
      .leftJoin(storefrontItems, eq(storefrontItems.id, storefrontOrders.itemId))
      .leftJoin(users, eq(users.id, storefrontOrders.userId))
      .where(eq(storefrontOrders.tenantId, auth.tenant.id))
      .orderBy(desc(storefrontOrders.createdAt))
      .limit(100),
  ]);

  return ok({
    items: items.map((item) => ({
      ...item,
      variations: item.variationsJson ?? [],
    })),
    categories,
    orders: orders.map((order) => ({
      ...order,
      itemTitle: order.itemTitle ?? 'Archived product',
      customerName:
        [order.customerFirstName, order.customerLastName].filter(Boolean).join(' ') || 'Customer',
    })),
  });
});

export const POST = withApi(async (request) => {
  const auth = await requirePermission('storefront');
  const data = await parseJson(request, storefrontItemSchema);
  const slug = data.slug || slugify(data.title);
  const [existing] = await db
    .select({ id: storefrontItems.id })
    .from(storefrontItems)
    .where(and(eq(storefrontItems.tenantId, auth.tenant.id), eq(storefrontItems.slug, slug)))
    .limit(1);
  if (existing) throw new ApiError(409, 'A storefront item with this slug exists', 'duplicate_slug');

  const category = normalizeCategoryName(data.category ?? 'DATA') || 'DATA';
  const [created] = await withTransaction(async (tx) => {
    await ensureDefaultCategories(tx, auth.tenant.id);
    await ensureCategory(tx, auth.tenant.id, category);
    return tx
      .insert(storefrontItems)
      .values({
        tenantId: auth.tenant.id,
        slug,
        title: data.title,
        description: data.description || null,
        category,
        price: data.price,
        compareAtPrice: data.compareAtPrice ?? null,
        badge: data.badge || null,
        imageUrl: data.imageUrl || null,
        planCode: data.planCode || null,
        requiresShipping:
          data.requiresShipping ?? !['DATA', 'CABLE'].includes(category),
        variationsJson: data.variations && data.variations.length > 0 ? data.variations : null,
        isActive: data.isActive ?? true,
      })
      .returning();
  });
  return ok({ item: created }, { status: 201 });
});

const updateSchema = storefrontItemSchema.partial().extend({ id: z.string().min(1) });

export const PATCH = withApi(async (request) => {
  const auth = await requirePermission('storefront');
  const data = await parseJson(request, updateSchema);
  const [existing] = await db
    .select()
    .from(storefrontItems)
    .where(and(eq(storefrontItems.id, data.id), eq(storefrontItems.tenantId, auth.tenant.id)))
    .limit(1);
  if (!existing) throw new ApiError(404, 'Storefront item not found', 'not_found');

  const category = data.category
    ? normalizeCategoryName(data.category) || existing.category
    : existing.category;

  const [updated] = await withTransaction(async (tx) => {
    await ensureCategory(tx, auth.tenant.id, category);
    return tx
      .update(storefrontItems)
      .set({
        title: data.title ?? existing.title,
        description: data.description === undefined ? existing.description : data.description || null,
        category,
        price: data.price ?? existing.price,
        compareAtPrice: data.compareAtPrice ?? existing.compareAtPrice,
        badge: data.badge === undefined ? existing.badge : data.badge || null,
        imageUrl: data.imageUrl === undefined ? existing.imageUrl : data.imageUrl || null,
        planCode: data.planCode === undefined ? existing.planCode : data.planCode || null,
        requiresShipping: data.requiresShipping ?? existing.requiresShipping,
        variationsJson:
          data.variations === undefined
            ? existing.variationsJson
            : data.variations.length > 0
              ? data.variations
              : null,
        isActive: data.isActive ?? existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(storefrontItems.id, data.id))
      .returning();
  });
  return ok({ item: updated });
});

export const DELETE = withApi(async (request) => {
  const auth = await requirePermission('storefront');
  const id = new URL(request.url).searchParams.get('id');
  if (!id) throw new ApiError(422, 'Missing id', 'id_required');
  await withTransaction(async (tx) =>
    tx
      .update(storefrontItems)
      .set({ isActive: false, updatedAt: new Date() })
      .where(and(eq(storefrontItems.id, id), eq(storefrontItems.tenantId, auth.tenant.id))),
  );
  return ok({ archived: true });
});
