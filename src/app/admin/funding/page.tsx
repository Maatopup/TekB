import { PageHeader } from '@/components/page-header';
import { FundingClient } from './funding-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Funding & payments' };

export default function AdminFundingPage() {
  return (
    <div>
      <PageHeader
        title="Funding & payments"
        description="Monitor reserved-account transfers and credit wallets manually when reconciliation needs a hand."
      />
      <FundingClient />
    </div>
  );
}
