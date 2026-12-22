import Link from 'next/link';
import { Printer } from 'lucide-react';
import { getAuth } from '@/lib/auth';
import { listPinCards } from '@/lib/services/pin-cards';
import { PageHeader } from '@/components/page-header';
import { PinCardMerge } from '@/components/pin-card-merge';
import { EmptyState } from '@/components/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Print PIN cards' };

export default async function PinCardsPage() {
  const auth = await getAuth();
  if (!auth) return null;

  const cards = await listPinCards({
    tenantId: auth.tenant.id,
    userId: auth.user.id,
    limit: 50,
  });
  const fallbackName = `${auth.user.firstName} ${auth.user.lastName}`.trim() || auth.tenant.name;

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="Print PIN cards"
        description="Merge several purchased recharge PINs into one print job, or send them to a 58mm mini printer."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Recharge PINs', href: '/dashboard/pins/recharge' }, { label: 'Print cards' }]}
        actions={<Link href="/dashboard/pins/recharge" className="btn-primary btn-sm">Buy PIN</Link>}
      />

      {cards.length === 0 ? (
        <EmptyState
          icon={<Printer className="h-5 w-5" />}
          title="No PIN cards yet"
          description="Buy a recharge PIN first. Your successful PIN purchases will appear here for printing."
          action={<Link href="/dashboard/pins/recharge" className="btn-primary btn-sm">Buy recharge PIN</Link>}
        />
      ) : (
        <PinCardMerge
          fallbackName={fallbackName}
          cards={cards.map((card) => ({
            reference: card.reference,
            network: card.network,
            faceValue: card.faceValue,
            productName: card.productName,
            businessName: card.businessName,
            serial: card.serial,
            createdAt: card.createdAt.toISOString(),
          }))}
        />
      )}
    </div>
  );
}
