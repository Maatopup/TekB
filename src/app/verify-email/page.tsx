import Link from 'next/link';
import { getAuth } from '@/lib/auth';
import { getTenantOrThrow } from '@/lib/tenant';
import { AuthShell } from '@/components/auth/auth-shell';
import { VerifyEmailClient } from './verify-email-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Verify email' };

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const tenant = await getTenantOrThrow();
  const auth = await getAuth();
  const token = (await searchParams).token?.trim() || null;

  return (
    <AuthShell
      tenant={tenant}
      title="Verify your email"
      subtitle="A quick confirmation keeps receipts and security alerts flowing to the right inbox."
      footer={
        <>
          Need help?{' '}
          <Link href="/dashboard/support" className="font-semibold text-brand-700 hover:underline">
            Contact support
          </Link>
        </>
      }
    >
      <VerifyEmailClient
        token={token}
        signedIn={Boolean(auth)}
        email={auth?.user.email ?? null}
        alreadyVerified={Boolean(auth?.user.emailVerifiedAt)}
      />
    </AuthShell>
  );
}
