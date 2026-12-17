import { PageHeader } from '@/components/page-header';
import { StorefrontClient } from './storefront-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Storefront' };

export default function AdminStorefrontPage() {
  return (
    <div>
      <PageHeader title="Storefront deals" description="Curate limited-time offers that appear on the landing page and customer store." />
      <StorefrontClient />
    </div>
  );
}
