import { PageHeader } from '@/components/page-header';
import { KycClient } from './kyc-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'KYC queue' };

export default function AdminKycPage() {
  return (
    <div>
      <PageHeader
        title="KYC review"
        description="Verify customer identities before reserved accounts are issued. ID numbers are encrypted and only revealed on demand — every reveal is audited."
      />
      <KycClient />
    </div>
  );
}
