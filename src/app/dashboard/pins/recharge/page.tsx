import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { pinProducts } from '@/db/schema';
import { getAuth } from '@/lib/auth';
import { getWalletForUser } from '@/lib/services/wallet';
import { pinStock } from '@/lib/services/pins';
import { ServiceTopBar } from '@/components/purchase/service-topbar';
import { BuyRechargePinForm } from '@/components/purchase/buy-recharge-pin-form';
import { pinSellingPrice } from '@/lib/pin-pricing';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Recharge PIN' };

export default async function RechargePinsPage() {
  const auth = await getAuth();
  if (!auth) return null;
  const [rows, stock, wallet] = await Promise.all([
    db
      .select()
      .from(pinProducts)
      .where(and(eq(pinProducts.tenantId, auth.tenant.id), eq(pinProducts.service, 'RECHARGE_PIN'), eq(pinProducts.isActive, true)))
      .orderBy(asc(pinProducts.sortOrder)),
    pinStock(auth.tenant.id),
    getWalletForUser(auth.tenant.id, auth.user.id),
  ]);

  return (
    <div className="mx-auto w-full max-w-xl pb-10">
      <ServiceTopBar title="Recharge PIN" />
      <BuyRechargePinForm
        balance={wallet.balance}
        hasTransactionPin={Boolean(auth.user.transactionPinHash)}
        products={rows.map((row) => ({
          id: row.id,
          code: row.code,
          name: row.name,
          description: row.description,
          faceValue: row.faceValue,
          price: pinSellingPrice(row, auth.tenant.settingsJson),
          source: row.source,
          stock: stock.get(row.id) ?? 0,
          network: row.providerKind,
        }))}
      />
    </div>
  );
}
