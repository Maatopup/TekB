'use client';

import { useState } from 'react';
import Link from 'next/link';
import { MailWarning, Send } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client';
import { useToast } from '@/components/toast';

export function VerifyEmailBanner({ email }: { email: string }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function resend() {
    setBusy(true);
    try {
      const data = await api<{ sent: boolean; message?: string }>('/api/auth/resend-verification', {
        method: 'POST',
      });
      setSent(true);
      toast({
        title: data.sent ? 'Verification email sent' : 'Email already verified',
        description: data.message ?? `Check ${email} for the link.`,
        tone: 'success',
      });
    } catch (error) {
      toast({
        title: 'Could not send the email',
        description: error instanceof ApiClientError ? error.message : undefined,
        tone: 'error',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-4 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2.5">
        <MailWarning className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <div>
          <p className="text-[12px] font-bold text-amber-900">
            {sent ? 'Verification email sent' : 'Verify your email address'}
          </p>
          <p className="text-[11px] leading-relaxed text-amber-800/80">
            {sent
              ? `We sent a new link to ${email}. It expires in 24 hours.`
              : `Confirm ${email} so receipts and security alerts reach you.`}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 pl-6 sm:pl-0">
        <Link href="/verify-email" className="text-[11px] font-semibold text-amber-900 underline">
          Open page
        </Link>
        <button
          type="button"
          onClick={resend}
          disabled={busy || sent}
          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-900 px-2.5 py-1.5 text-[10.5px] font-semibold text-white disabled:opacity-50"
        >
          <Send className="h-3 w-3" /> {busy ? 'Sending…' : sent ? 'Sent' : 'Resend link'}
        </button>
      </div>
    </div>
  );
}
