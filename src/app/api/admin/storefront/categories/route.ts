import { and, asc, eq, sql } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { storefrontCategories, storefrontItems } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, parseJson, withApi } from '@/lib/api';
import {
  ensureDefaultCategories,
  normalizeCategoryName,
  slugifyCategory,
} from '@/lib/services/storefront';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z.object({ name: z.string().trim().min(1).max(40) });
const updateSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(40),
});

export const GET = withApi(async () => {
  const auth = await requirePermission('storefront');
  const rows = await db
    .select()
    .from(storefrontCategories)
    .where(and(eq(storefrontCategories.tenantId, auth.tenant.id), eq(storefrontCategories.isActive, true)))
    .orderBy(asc(storefrontCategories.sortOrder), asc(storefrontCategories.name));
  return ok({ categories: rows });
});

export const POST = withApi(async (request) => {
  const auth = await requirePermission('storefront');
  const data = await parseJson(request, createSchema);
  const name = normalizeCategoryName(data.name);
  const slug = slugifyCategory(name);
  if (!name || !slug) throw new ApiError(422, 'Enter a valid category name', 'invalid_category');

  const category = await withTransaction(async (tx) => {
    await ensureDefaultCategories(tx, auth.tenant.id);
    const [existing] = await tx
      .select()
      .from(storefrontCategories)
      .where(and(eq(storefrontCategories.tenantId, auth.tenant.id), eq(storefrontCategories.slug, slug)))
      .limit(1);
    if (existing) {
      if (!existing.isActive) {
        return (await tx
          .update(storefrontCategories)
          .set({ isActive: true, updatedAt: new Date() })
          .where(eq(storefrontCategories.id, existing.id))
          .returning())[0];
      }
      throw new ApiError(409, 'That category already exists', 'duplicate_category');
    }
    const [last] = await tx
      .select({ sortOrder: storefrontCategories.sortOrder })
      .from(storefrontCategories)
      .where(eq(storefrontCategories.tenantId, auth.tenant.id))
      .orderBy(sql`${storefrontCategories.sortOrder} desc`)
      .limit(1);
    return (await tx
      .insert(storefrontCategories)
      .values({
        tenantId: auth.tenant.id,
        name,
        slug,
        sortOrder: Number(last?.sortOrder ?? 0) + 10,
        isActive: true,
      })
      .returning())[0];
  });

  return ok({ category }, { status: 201 });
});

export const PATCH = withApi(async (request) => {
  const auth = await requirePermission('storefront');
  const data = await parseJson(request, updateSchema);
  const name = normalizeCategoryName(data.name);
  const slug = slugifyCategory(name);
  if (!name || !slug) throw new ApiError(422, 'Enter a valid category name', 'invalid_category');

  const category = await withTransaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(storefrontCategories)
      .where(
        and(
          eq(storefrontCategories.id, data.id),
          eq(storefrontCategories.tenantId, auth.tenant.id),
        ),
      )
      .limit(1);
    if (!existing) throw new ApiError(404, 'Category not found', 'not_found');

    const [clash] = await tx
      .select({ id: storefrontCategories.id })
      .from(storefrontCategories)
      .where(and(eq(storefrontCategories.tenantId, auth.tenant.id), eq(storefrontCategories.slug, slug)))
      .limit(1);
    if (clash && clash.id !== existing.id) {
      throw new ApiError(409, 'That category already exists', 'duplicate_category');
    }

    await tx
      .update(storefrontItems)
      .set({ category: name, updatedAt: new Date() })
      .where(and(eq(storefrontItems.tenantId, auth.tenant.id), eq(storefrontItems.category, existing.name)));

    return (await tx
      .update(storefrontCategories)
      .set({ name, slug, updatedAt: new Date() })
      .where(eq(storefrontCategories.id, existing.id))
      .returning())[0];
  });
  return ok({ category });
});

export const DELETE = withApi(async (request) => {
  const auth = await requirePermission('storefront');
  const id = new URL(request.url).searchParams.get('id');
  if (!id) throw new ApiError(422, 'Missing id', 'id_required');

  await withTransaction(async (tx) => {
    const [category] = await tx
      .select()
      .from(storefrontCategories)
      .where(
        and(
          eq(storefrontCategories.id, id),
          eq(storefrontCategories.tenantId, auth.tenant.id),
        ),
      )
      .limit(1);
    if (!category) throw new ApiError(404, 'Category not found', 'not_found');

    const [used] = await tx
      .select({ count: sql<number>`count(*)` })
      .from(storefrontItems)
      .where(
        and(
          eq(storefrontItems.tenantId, auth.tenant.id),
          eq(storefrontItems.category, category.name),
        ),
      );
    if (Number(used?.count ?? 0) > 0) {
      throw new ApiError(409, 'Move products out of this category before removing it', 'category_in_use');
    }
    await tx
      .update(storefrontCategories)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(storefrontCategories.id, category.id));
  });
  return ok({ archived: true });
});
