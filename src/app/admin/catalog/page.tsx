import { PageHeader } from '@/components/page-header';
import { CatalogClient } from './catalog-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Plans & billers' };

export default function AdminCatalogPage() {
  return (
    <div>
      <PageHeader
        title="Plans & billers"
        description="Manage your sellable catalogue, pricing and margins for data, airtime, electricity and cable."
      />
      <CatalogClient />
    </div>
  );
}
