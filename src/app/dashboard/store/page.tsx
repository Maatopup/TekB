import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { storefrontItems } from '@/db/schema';
import { getAuth } from '@/lib/auth';
import { getWalletForUser } from '@/lib/services/wallet';
import { ServiceTopBar } from '@/components/purchase/service-topbar';
import { StoreGrid } from '@/components/store/store-grid';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Store' };

export default async function StorePage() {
  const auth = await getAuth();
  if (!auth) return null;
  const [rows, wallet] = await Promise.all([
    db
      .select()
      .from(storefrontItems)
      .where(and(eq(storefrontItems.tenantId, auth.tenant.id), eq(storefrontItems.isActive, true)))
      .orderBy(asc(storefrontItems.sortOrder)),
    getWalletForUser(auth.tenant.id, auth.user.id),
  ]);

  return (
    <div className="mx-auto w-full max-w-2xl pb-10">
      <ServiceTopBar title="Store" />
      <StoreGrid
        balance={wallet.balance}
        defaultPhone={auth.user.phone}
        items={rows.map((row) => ({
          id: row.id,
          slug: row.slug,
          title: row.title,
          description: row.description,
          category: row.category,
          price: row.price,
          compareAtPrice: row.compareAtPrice,
          badge: row.badge,
          planCode: row.planCode,
        }))}
      />
    </div>
  );
}
