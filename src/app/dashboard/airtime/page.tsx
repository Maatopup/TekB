import { getAuth } from '@/lib/auth';
import { getWalletForUser } from '@/lib/services/wallet';
import { ServiceTopBar } from '@/components/purchase/service-topbar';
import { Alert, Card } from '@/components/ui';
import { BuyAirtimeForm } from '@/components/purchase/buy-airtime-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Buy airtime' };

export default async function AirtimePage() {
  const auth = await getAuth();
  if (!auth) return null;
  const wallet = await getWalletForUser(auth.tenant.id, auth.user.id);

  return (
    <div className="mx-auto w-full max-w-2xl pb-10">
      <ServiceTopBar title="Buy Airtime" />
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
