import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { billers, plans } from '@/db/schema';
import { getAuth } from '@/lib/auth';
import { getWalletForUser } from '@/lib/services/wallet';
import { PageHeader } from '@/components/page-header';
import { Alert, Card } from '@/components/ui';
import { BuyCableForm } from '@/components/purchase/buy-cable-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Cable TV' };

export default async function CablePage() {
  const auth = await getAuth();
  if (!auth) return null;
  const [billerRows, planRows, wallet] = await Promise.all([
    db
      .select()
      .from(billers)
      .where(and(eq(billers.tenantId, auth.tenant.id), eq(billers.service, 'CABLE'), eq(billers.isActive, true)))
      .orderBy(asc(billers.sortOrder)),
    db
      .select()
      .from(plans)
      .where(and(eq(plans.tenantId, auth.tenant.id), eq(plans.service, 'CABLE'), eq(plans.isActive, true)))
      .orderBy(asc(plans.sortOrder)),
    getWalletForUser(auth.tenant.id, auth.user.id),
  ]);

  return (
    <div>
      <PageHeader
        title="Cable TV subscriptions"
        description="Renew DStv, GOtv and StarTimes instantly. We verify the smartcard and show the account holder before payment."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Cable TV' }]}
      />
      {billerRows.length === 0 ? (
        <Alert tone="warning" title="No cable providers configured">Please contact support.</Alert>
      ) : (
        <Card className="p-4 sm:p-6">
          <BuyCableForm
            balance={wallet.balance}
            billers={billerRows.map((row) => ({
              id: row.id,
              service: row.service,
              code: row.code,
              name: row.name,
              shortName: row.shortName,
              requiresValidation: row.requiresValidation,
              meterTypes: row.meterTypesJson ?? [],
            }))}
            plans={planRows.map((row) => ({
              id: row.id,
              code: row.code,
              name: row.name,
              network: row.network,
              price: row.price,
              validity: row.validity,
            }))}
          />
        </Card>
      )}
    </div>
  );
}
