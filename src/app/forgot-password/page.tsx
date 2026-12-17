import Link from 'next/link';
import { MessageCircle, ShieldCheck } from 'lucide-react';
import { getTenantOrThrow } from '@/lib/tenant';
import { AuthShell } from '@/components/auth/auth-shell';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reset password' };

export default async function ForgotPasswordPage() {
  const tenant = await getTenantOrThrow();
  const wa = tenant.whatsappNumber?.replace(/\D/g, '');

  return (
    <AuthShell
      tenant={tenant}
      title="Reset your password"
      subtitle="For your security, password resets are handled by our support team after identity verification."
      footer={
        <Link href="/login" className="font-semibold text-brand-700 hover:underline">
          Back to sign in
        </Link>
      }
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-ink-200 bg-ink-50/60 p-4 text-[13px] leading-relaxed text-ink-600">
          <p className="font-semibold text-ink-900">How to reset your password</p>
          <ol className="mt-2 list-decimal space-y-1.5 pl-4">
            <li>Contact support from your registered email address or phone number.</li>
            <li>Provide your account email and, if possible, your latest transaction reference.</li>
            <li>Support verifies your identity and issues a temporary password.</li>
            <li>Sign in and change it from Profile → Security.</li>
          </ol>
        </div>
        <div className="grid gap-2">
          {wa ? (
            <a
              href={`https://wa.me/${wa}?text=${encodeURIComponent('Hi, I need to reset my password')}`}
              target="_blank"
              rel="noreferrer"
              className="btn-primary w-full"
            >
              <MessageCircle className="h-4 w-4" /> Chat with support on WhatsApp
            </a>
          ) : null}
          {tenant.supportEmail ? (
            <a href={`mailto:${tenant.supportEmail}?subject=Password%20reset%20request`} className="btn-outline w-full">
              Email {tenant.supportEmail}
            </a>
          ) : null}
        </div>
        <p className="flex items-start gap-2 text-[11.5px] leading-relaxed text-ink-400">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          We never ask for your password or transaction PIN over WhatsApp or email. Ignore anyone who does.
        </p>
      </div>
    </AuthShell>
  );
}
