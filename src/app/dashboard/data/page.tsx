import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { plans } from '@/db/schema';
import { getAuth } from '@/lib/auth';
import { getWalletForUser } from '@/lib/services/wallet';
import { BuyDataForm } from '@/components/purchase/buy-data-form';
import { ServiceTopBar } from '@/components/purchase/service-topbar';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Buy Data' };

export default async function BuyDataPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>;
}) {
  const auth = await getAuth();
  if (!auth) return null;
  const { plan } = await searchParams;
  const [rows, wallet] = await Promise.all([
    db
      .select()
      .from(plans)
      .where(and(eq(plans.tenantId, auth.tenant.id), eq(plans.service, 'DATA'), eq(plans.isActive, true)))
      .orderBy(asc(plans.sortOrder), asc(plans.price)),
    getWalletForUser(auth.tenant.id, auth.user.id),
  ]);

  return (
    <div className="mx-auto w-full max-w-xl pb-10">
      <ServiceTopBar title="Buy Data" />
      <BuyDataForm
        plans={rows.map((row) => ({
          id: row.id,
          code: row.code,
          network: row.network,
          name: row.name,
          size: row.size,
          validity: row.validity,
          price: row.price,
          metadata: row.metadataJson,
        }))}
        balance={wallet.balance}
        initialPlan={plan}
        hasTransactionPin={Boolean(auth.user.transactionPinHash)}
      />
    </div>
  );
}
