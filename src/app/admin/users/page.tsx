import { getAuth } from '@/lib/auth';
import { resolvePermissions } from '@/lib/permissions';
import { PageHeader } from '@/components/page-header';
import { UsersClient } from './users-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Customers' };

export default async function AdminUsersPage() {
  const auth = await getAuth();
  if (!auth) return null;
  return (
    <div>
      <PageHeader
        title="Customers"
        description="Search accounts, adjust wallets, review KYC state and manage access."
      />
      <UsersClient
        canManageRoles={auth.user.role === 'SUPER_ADMIN'}
        canAdjustWallet={auth.user.role === 'ADMIN' || auth.user.role === 'SUPER_ADMIN'}
        canVerifyKyc={resolvePermissions(auth.user).includes('kyc')}
      />
    </div>
  );
}
