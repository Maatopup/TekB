import { PageHeader } from '@/components/page-header';
import { StorefrontClient } from './storefront-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Storefront' };

export default function AdminStorefrontPage() {
  return (
    <div>
      <PageHeader title="Storefront" description="Manage deals, product categories, variations and shipped orders for the customer store." />
      <StorefrontClient />
    </div>
  );
}
