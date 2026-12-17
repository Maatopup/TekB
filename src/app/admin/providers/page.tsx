import { PageHeader } from '@/components/page-header';
import { ProvidersClient } from './providers-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Providers' };

export default function AdminProvidersPage() {
  return (
    <div>
      <PageHeader
        title="Providers & routing"
        description="Connect VTU APIs, switch providers per service and control automatic failover. Health checks run after every transaction."
      />
      <ProvidersClient />
    </div>
  );
}
