import { and, asc, eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { storefrontItems } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, parseJson, withApi } from '@/lib/api';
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
  const items = await db
    .select()
    .from(storefrontItems)
    .where(eq(storefrontItems.tenantId, auth.tenant.id))
    .orderBy(asc(storefrontItems.sortOrder));
  return ok({ items });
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

  const [created] = await withTransaction(async (tx) =>
    tx
      .insert(storefrontItems)
      .values({
        tenantId: auth.tenant.id,
        slug,
        title: data.title,
        description: data.description || null,
        category: data.category ?? 'DATA',
        price: data.price,
        compareAtPrice: data.compareAtPrice ?? null,
        badge: data.badge || null,
        imageUrl: data.imageUrl || null,
        planCode: data.planCode || null,
        isActive: data.isActive ?? true,
      })
      .returning(),
  );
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

  const [updated] = await withTransaction(async (tx) =>
    tx
      .update(storefrontItems)
      .set({
        title: data.title ?? existing.title,
        description: data.description === undefined ? existing.description : data.description || null,
        category: data.category ?? existing.category,
        price: data.price ?? existing.price,
        compareAtPrice: data.compareAtPrice ?? existing.compareAtPrice,
        badge: data.badge === undefined ? existing.badge : data.badge || null,
        imageUrl: data.imageUrl === undefined ? existing.imageUrl : data.imageUrl || null,
        planCode: data.planCode === undefined ? existing.planCode : data.planCode || null,
        isActive: data.isActive ?? existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(storefrontItems.id, data.id))
      .returning(),
  );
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
