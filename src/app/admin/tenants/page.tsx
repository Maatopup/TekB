import { ShieldAlert } from 'lucide-react';
import { getAuth } from '@/lib/auth';
import { PageHeader } from '@/components/page-header';
import { TenantsClient } from './tenants-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tenants' };

export default async function AdminTenantsPage() {
  const auth = await getAuth();
  if (!auth) return null;

  if (auth.user.role !== 'SUPER_ADMIN') {
    return (
      <div className="card mx-auto max-w-lg p-8 text-center">
        <ShieldAlert className="mx-auto h-8 w-8 text-amber-500" />
        <p className="mt-2 font-display text-[16px] font-bold text-ink-900">Platform administrators only</p>
        <p className="mt-1 text-[12px] text-ink-500">Tenant management is restricted to the platform owner account.</p>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Tenants"
        description={`Every brand running on ${auth.tenant.name} — isolated data, shared infrastructure.`}
      />
      <TenantsClient />
    </div>
  );
}
