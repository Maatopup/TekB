import { getAuth } from '@/lib/auth';
import { getWalletForUser } from '@/lib/services/wallet';
import { PageHeader } from '@/components/page-header';
import { Alert, Card } from '@/components/ui';
import { BuyAirtimeForm } from '@/components/purchase/buy-airtime-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Buy airtime' };

export default async function AirtimePage() {
  const auth = await getAuth();
  if (!auth) return null;
  const wallet = await getWalletForUser(auth.tenant.id, auth.user.id);

  return (
    <div>
      <PageHeader
        title="Airtime top-up"
        description="Instant airtime on all Nigerian networks, delivered to any number."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Airtime' }]}
      />
      {wallet.balance < 5000 ? (
        <Alert tone="warning" title="Low wallet balance" className="mb-5">
          Fund your wallet to top up airtime.
        </Alert>
      ) : null}
      <Card className="p-4 sm:p-6">
        <BuyAirtimeForm balance={wallet.balance} defaultPhone={auth.user.phone} />
      </Card>
    </div>
  );
}
