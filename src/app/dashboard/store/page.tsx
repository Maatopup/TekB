import Link from 'next/link';
import { and, asc, eq } from 'drizzle-orm';
import { MapPin } from 'lucide-react';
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
    <div className="mx-auto w-full max-w-4xl pb-10">
      <ServiceTopBar title="Store" />
      {auth.user.shippingStreet ? (
        <div className="mb-3 flex items-start justify-between gap-3 rounded-xl border border-ink-200 bg-white px-3.5 py-3">
          <div className="flex min-w-0 items-start gap-2">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-ink-400">Delivering to</p>
              <p className="truncate text-[11.5px] font-semibold text-ink-800">
                {auth.user.shippingStreet}, {auth.user.shippingCity}
              </p>
              <p className="text-[10.5px] text-ink-500">{auth.user.shippingState}</p>
            </div>
          </div>
          <Link href="/dashboard/profile" className="shrink-0 text-[11px] font-semibold text-brand-700 hover:underline">Edit</Link>
        </div>
      ) : null}
      <StoreGrid
        balance={wallet.balance}
        defaultPhone={auth.user.phone}
        hasTransactionPin={Boolean(auth.user.transactionPinHash)}
        defaultAddress={{
          name: auth.user.shippingName ?? `${auth.user.firstName} ${auth.user.lastName}`.trim(),
          phone: auth.user.shippingPhone ?? auth.user.phone,
          street: auth.user.shippingStreet ?? '',
          city: auth.user.shippingCity ?? '',
          state: auth.user.shippingState ?? '',
        }}
        items={rows.map((row) => ({
          id: row.id,
          slug: row.slug,
          title: row.title,
          description: row.description,
          category: row.category,
          price: row.price,
          compareAtPrice: row.compareAtPrice,
          badge: row.badge,
          imageUrl: row.imageUrl,
          planCode: row.planCode,
          requiresShipping: row.requiresShipping,
          variations: row.variationsJson ?? [],
        }))}
      />
    </div>
  );
}
