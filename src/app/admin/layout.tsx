import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getAuth } from '@/lib/auth';
import { canAccessAdminPath, firstAdminPath, resolvePermissions } from '@/lib/permissions';
import { AdminShell } from '@/components/admin/admin-shell';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const auth = await getAuth();
  if (!auth) redirect('/login?next=/admin');
  if (!['SUPER_ADMIN', 'ADMIN', 'STAFF'].includes(auth.user.role)) redirect('/dashboard');

  const pathname = (await headers()).get('x-pathname') ?? '/admin';
  if (!canAccessAdminPath(auth.user, pathname)) redirect(firstAdminPath(auth.user));
  const permissions = resolvePermissions(auth.user);

  return (
    <AdminShell
      user={{
        firstName: auth.user.firstName,
        lastName: auth.user.lastName,
        email: auth.user.email,
        role: auth.user.role,
        avatarUrl: auth.user.avatarUrl,
      }}
      permissions={permissions}
      hasPin={Boolean(auth.user.transactionPinHash)}
      tenant={{
        name: auth.tenant.name,
        slug: auth.tenant.slug,
        isPlatform: auth.tenant.isPlatform,
        apiMode: auth.tenant.apiMode,
        primaryColor: auth.tenant.primaryColor,
        logoUrl: auth.tenant.logoUrl,
      }}
    >
      {children}
    </AdminShell>
  );
}
