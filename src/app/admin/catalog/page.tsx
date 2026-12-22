import { PageHeader } from '@/components/page-header';
import { getAuth } from '@/lib/auth';
import { hasPermission } from '@/lib/permissions';
import { CatalogClient } from './catalog-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Plans & billers' };

export default async function AdminCatalogPage() {
  const auth = await getAuth();
  const canEditProviders = auth ? hasPermission(auth.user, 'providers') : false;
  return (
    <div>
      <PageHeader
        title="Plans & billers"
        description="Manage your sellable catalogue, pricing and margins for data, airtime, electricity and cable."
      />
      <CatalogClient canEditProviders={canEditProviders} />
    </div>
  );
}
