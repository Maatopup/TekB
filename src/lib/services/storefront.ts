import { and, eq, sql } from 'drizzle-orm';
import type { Tx } from '@/db';
import { storefrontCategories } from '@/db/schema';
import { ApiError } from '@/lib/api';

const DEFAULT_CATEGORIES = [
  { name: 'DATA', slug: 'data', sortOrder: 10 },
  { name: 'CABLE', slug: 'cable', sortOrder: 20 },
] as const;

export function slugifyCategory(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);
}

export function normalizeCategoryName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toUpperCase().slice(0, 40);
}

/** Adds Data/Cable categories for tenants created after the migration ran. */
export async function ensureDefaultCategories(tx: Tx, tenantId: string): Promise<void> {
  const [row] = await tx
    .select({ count: sql<number>`count(*)` })
    .from(storefrontCategories)
    .where(eq(storefrontCategories.tenantId, tenantId));
  if (Number(row?.count ?? 0) > 0) return;
  await tx.insert(storefrontCategories).values(
    DEFAULT_CATEGORIES.map((category) => ({
      tenantId,
      name: category.name,
      slug: category.slug,
      sortOrder: category.sortOrder,
      isActive: true,
    })),
  );
}

/** Finds a category by name or creates it, so the admin never has to leave the product form. */
export async function ensureCategory(tx: Tx, tenantId: string, rawName: string) {
  const name = normalizeCategoryName(rawName);
  if (!name) throw new ApiError(422, 'Enter a category name', 'category_required');
  const slug = slugifyCategory(name);
  if (!slug) throw new ApiError(422, 'Enter a valid category name', 'invalid_category');

  const [existing] = await tx
    .select()
    .from(storefrontCategories)
    .where(and(eq(storefrontCategories.tenantId, tenantId), eq(storefrontCategories.slug, slug)))
    .limit(1);
  if (existing) {
    if (!existing.isActive) {
      const [reactivated] = await tx
        .update(storefrontCategories)
        .set({ isActive: true, updatedAt: new Date() })
        .where(eq(storefrontCategories.id, existing.id))
        .returning();
      return reactivated;
    }
    return existing;
  }

  const [last] = await tx
    .select({ sortOrder: storefrontCategories.sortOrder })
    .from(storefrontCategories)
    .where(eq(storefrontCategories.tenantId, tenantId))
    .orderBy(sql`${storefrontCategories.sortOrder} desc`)
    .limit(1);

  const [created] = await tx
    .insert(storefrontCategories)
    .values({
      tenantId,
      name,
      slug,
      sortOrder: Number(last?.sortOrder ?? 0) + 10,
      isActive: true,
    })
    .returning();
  return created;
}
