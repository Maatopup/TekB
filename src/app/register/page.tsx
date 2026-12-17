import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTenantOrThrow } from '@/lib/tenant';
import { getAuth } from '@/lib/auth';
import { AuthShell } from '@/components/auth/auth-shell';
import { RegisterForm } from '@/components/auth/register-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Create account' };

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string; next?: string }>;
}) {
  const tenant = await getTenantOrThrow();
  const auth = await getAuth();
  if (auth) redirect('/dashboard');

  const { ref, next } = await searchParams;
  const safeNext = next && next.startsWith('/') ? next : undefined;

  return (
    <AuthShell
      tenant={tenant}
      title="Create your account"
      subtitle="A wallet, instant services and automatic refunds — in under a minute."
      footer={
        <>
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-brand-700 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <RegisterForm referral={ref} next={safeNext} />
    </AuthShell>
  );
}
