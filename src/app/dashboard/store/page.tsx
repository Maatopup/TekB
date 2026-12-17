import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { storefrontItems } from '@/db/schema';
import { getAuth } from '@/lib/auth';
import { getWalletForUser } from '@/lib/services/wallet';
import { PageHeader } from '@/components/page-header';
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
    <div>
      <PageHeader
        title="Deals store"
        description="Hand-picked data bundles and TV offers at special prices — pay straight from your wallet."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Store' }]}
      />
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
