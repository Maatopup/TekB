'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Mail, Send } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client';
import { Button } from '@/components/ui';
import { useToast } from '@/components/toast';

type State = 'idle' | 'verifying' | 'verified' | 'error';

export function VerifyEmailClient({
  token,
  signedIn,
  email,
  alreadyVerified,
}: {
  token: string | null;
  signedIn: boolean;
  email: string | null;
  alreadyVerified: boolean;
}) {
  const { toast } = useToast();
  const [state, setState] = useState<State>(alreadyVerified ? 'verified' : token ? 'verifying' : 'idle');
  const [message, setMessage] = useState<string | null>(
    alreadyVerified ? 'Your email address is already verified.' : null,
  );
  const [resending, setResending] = useState(false);
  const [sent, setSent] = useState(false);
  const [devUrl, setDevUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!token || alreadyVerified) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await api<{ verified: boolean; email: string }>('/api/auth/verify-email', {
          method: 'POST',
          json: { token },
        });
        if (cancelled) return;
        setState('verified');
        setMessage(`${data.email} is verified. You can continue using your account.`);
      } catch (error) {
        if (cancelled) return;
        setState('error');
        setMessage(error instanceof ApiClientError ? error.message : 'We could not verify this link.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, alreadyVerified]);

  async function resend() {
    setResending(true);
    try {
      const data = await api<{ sent: boolean; status?: string; verificationUrl?: string; message?: string }>(
        '/api/auth/resend-verification',
        { method: 'POST' },
      );
      setSent(true);
      setDevUrl(data.verificationUrl ?? null);
      toast({
        title: data.sent ? 'Verification email sent' : 'Already verified',
        description: data.message ?? (email ? `Check ${email} for the new link.` : undefined),
        tone: 'success',
      });
    } catch (error) {
      toast({
        title: 'Could not send the email',
        description: error instanceof ApiClientError ? error.message : undefined,
        tone: 'error',
      });
    } finally {
      setResending(false);
    }
  }

  if (state === 'verifying') {
    return (
      <div className="py-8 text-center">
        <Loader2 className="mx-auto h-7 w-7 animate-spin text-brand-600" />
        <p className="mt-3 text-[13px] font-semibold text-ink-800">Verifying your email…</p>
        <p className="mt-1 text-[11.5px] text-ink-500">This only takes a moment.</p>
      </div>
    );
  }

  if (state === 'verified') {
    return (
      <div className="py-6 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
        <p className="mt-3 text-[15px] font-bold text-ink-900">Email verified ✅</p>
        <p className="mx-auto mt-1 max-w-[360px] text-[12px] leading-relaxed text-ink-500">{message}</p>
        <div className="mt-5 flex justify-center gap-2">
          <Link href={signedIn ? '/dashboard' : '/login'} className="btn-primary btn-sm">
            {signedIn ? 'Go to dashboard' : 'Sign in'}
          </Link>
        </div>
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div className="py-6 text-center">
        <AlertTriangle className="mx-auto h-9 w-9 text-amber-500" />
        <p className="mt-3 text-[14px] font-bold text-ink-900">Link could not be verified</p>
        <p className="mx-auto mt-1 max-w-[370px] text-[12px] leading-relaxed text-ink-500">{message}</p>
        {signedIn ? (
          <Button className="mt-4" onClick={resend} loading={resending} icon={<Send className="h-3.5 w-3.5" />}>
            Send a new link
          </Button>
        ) : (
          <Link href="/login" className="btn-primary btn-sm mt-4 inline-flex">Sign in for a new link</Link>
        )}
      </div>
    );
  }

  return (
    <div className="py-6 text-center">
      <Mail className="mx-auto h-9 w-9 text-brand-600" />
      <p className="mt-3 text-[14px] font-bold text-ink-900">Check your inbox</p>
      <p className="mx-auto mt-1 max-w-[370px] text-[12px] leading-relaxed text-ink-500">
        {sent
          ? `We sent a fresh verification link${email ? ` to ${email}` : ''}. It expires in 24 hours.`
          : `Open the verification link we emailed${email ? ` to ${email}` : ''}. If it has expired, request a new one.`}
      </p>
      {signedIn ? (
        <Button className="mt-4" onClick={resend} loading={resending} icon={<Send className="h-3.5 w-3.5" />}>
          Resend verification email
        </Button>
      ) : (
        <Link href="/login" className="btn-primary btn-sm mt-4 inline-flex">Sign in to resend</Link>
      )}
      {devUrl ? (
        <p className="mt-4 break-all rounded-lg bg-ink-50 px-3 py-2 text-[10px] text-ink-500">
          Development link: <a className="font-semibold text-brand-700 underline" href={devUrl}>{devUrl}</a>
        </p>
      ) : null}
    </div>
  );
}
