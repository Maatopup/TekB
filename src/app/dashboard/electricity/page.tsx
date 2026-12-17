import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { billers } from '@/db/schema';
import { getAuth } from '@/lib/auth';
import { getWalletForUser } from '@/lib/services/wallet';
import { PageHeader } from '@/components/page-header';
import { Alert, Card } from '@/components/ui';
import { BuyElectricityForm } from '@/components/purchase/buy-electricity-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pay electricity' };

export default async function ElectricityPage() {
  const auth = await getAuth();
  if (!auth) return null;
  const [rows, wallet] = await Promise.all([
    db
      .select()
      .from(billers)
      .where(and(eq(billers.tenantId, auth.tenant.id), eq(billers.service, 'ELECTRICITY'), eq(billers.isActive, true)))
      .orderBy(asc(billers.sortOrder)),
    getWalletForUser(auth.tenant.id, auth.user.id),
  ]);

  return (
    <div>
      <PageHeader
        title="Electricity bills"
        description="Buy prepaid tokens or pay postpaid bills. We verify the meter and show the customer name before payment."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Electricity' }]}
      />
      {rows.length === 0 ? (
        <Alert tone="warning" title="No electricity providers configured">Please contact support.</Alert>
      ) : (
        <Card className="p-4 sm:p-6">
          <BuyElectricityForm
            balance={wallet.balance}
            billers={rows.map((row) => ({
              id: row.id,
              service: row.service,
              code: row.code,
              name: row.name,
              shortName: row.shortName,
              requiresValidation: row.requiresValidation,
              meterTypes: row.meterTypesJson ?? [],
            }))}
          />
        </Card>
      )}
    </div>
  );
}
