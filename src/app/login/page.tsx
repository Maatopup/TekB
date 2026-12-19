import Link from 'next/link';
import { headers } from 'next/headers';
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
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const tenant = await getTenantOrThrow();
  const auth = await getAuth();
  if (auth) redirect(['ADMIN', 'SUPER_ADMIN', 'STAFF'].includes(auth.user.role) ? '/admin' : '/dashboard');

  const { next, error } = await searchParams;
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : undefined;
  const headerStore = await headers();
  const host = (headerStore.get('x-forwarded-host') ?? headerStore.get('host') ?? '').split(',')[0].trim().toLowerCase();
  const isPreview = process.env.PREVIEW_MODE !== 'false' || host.split(':')[0].endsWith('.e2b.app');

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
      <LoginForm next={safeNext} initialError={error} preview={isPreview} />
    </AuthShell>
  );
}
