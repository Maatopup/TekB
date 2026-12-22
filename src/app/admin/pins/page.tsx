import { PageHeader } from '@/components/page-header';
import { PinsClient } from './pins-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'PIN inventory' };

export default function AdminPinsPage() {
  return (
    <div>
      <PageHeader
        title="PIN inventory"
        description="Sell recharge and exam PINs from your own encrypted stock, or connect an external PIN API. Every PIN is issued once."
      />
      <PinsClient />
    </div>
  );
}
