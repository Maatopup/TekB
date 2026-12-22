import { PageHeader } from '@/components/page-header';
import { ReferralsClient } from './referrals-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Referrals' };

export default function AdminReferralsPage() {
  return (
    <div>
      <PageHeader
        title="Referral & commission engine"
        description="Configure rates, monitor referrals and see every commission paid to your customers."
      />
      <ReferralsClient />
    </div>
  );
}
