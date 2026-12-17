import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTenantOrThrow } from '@/lib/tenant';
import { getAuth } from '@/lib/auth';
import { AuthShell } from '@/components/auth/auth-shell';
import { LoginForm } from '@/components/auth/login-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign in' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const tenant = await getTenantOrThrow();
  const auth = await getAuth();
  if (auth) redirect(['ADMIN', 'SUPER_ADMIN', 'STAFF'].includes(auth.user.role) ? '/admin' : '/dashboard');

  const { next } = await searchParams;
  const safeNext = next && next.startsWith('/') ? next : undefined;

  return (
    <AuthShell
      tenant={tenant}
      title="Welcome back"
      subtitle="Sign in to your wallet, transactions and services."
      footer={
        <>
          New to {tenant.name}?{' '}
          <Link href="/register" className="font-semibold text-brand-700 hover:underline">
            Create a free account
          </Link>
        </>
      }
    >
      <LoginForm next={safeNext} />
    </AuthShell>
  );
}
