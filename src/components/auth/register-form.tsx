'use client';

import { useState } from 'react';
import { Eye, EyeOff, Gift, Mail, Phone, User, UserPlus, LockKeyhole } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client';
import { Button, Field, Input } from '@/components/ui';
import { useToast } from '@/components/toast';
import { cookiesAvailable, storePreviewToken } from '@/lib/preview';

export function RegisterForm({ referral, next }: { referral?: string; next?: string }) {
  const { toast } = useToast();
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: '',
    referralCode: referral ?? '',
  });
  const [show, setShow] = useState(false);
  const [terms, setTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!terms) {
      setError('Please accept the terms of service to continue.');
      return;
    }
    setLoading(true);
    try {
      const result = await api<{ previewToken?: string; emailVerificationRequired?: boolean }>('/api/auth/register', {
        method: 'POST',
        json: { ...form, acceptTerms: true },
      });
      if (result.previewToken) storePreviewToken(result.previewToken);
      toast({
        title: 'Account created 🎉',
        description: result.emailVerificationRequired
          ? 'Check your inbox to verify your email address.'
          : 'Fund your wallet to start buying.',
        tone: 'success',
      });
      const destination = next || '/dashboard';
      if (!cookiesAvailable() && result.previewToken) {
        const fallback = new URL(destination, window.location.origin);
        fallback.searchParams.set('__preview', result.previewToken);
        window.location.assign(fallback.toString());
        return;
      }
      // Full navigation so the new session cookie is applied immediately.
      window.location.assign(destination);
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Unable to create your account';
      setError(message);
      toast({ title: 'Registration failed', description: message, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] font-medium text-rose-700" role="alert">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        <Field label="First name" htmlFor="firstName">
          <Input
            id="firstName"
            autoComplete="given-name"
            required
            placeholder="Adaeze"
            icon={<User className="h-4 w-4" />}
            value={form.firstName}
            onChange={update('firstName')}
          />
        </Field>
        <Field label="Last name" htmlFor="lastName">
          <Input
            id="lastName"
            autoComplete="family-name"
            required
            placeholder="Okafor"
            value={form.lastName}
            onChange={update('lastName')}
          />
        </Field>
      </div>

      <Field label="Email address" htmlFor="regEmail">
        <Input
          id="regEmail"
          type="email"
          autoComplete="email"
          required
          placeholder="you@example.com"
          icon={<Mail className="h-4 w-4" />}
          value={form.email}
          onChange={update('email')}
        />
      </Field>

      <Field label="Nigerian phone number" htmlFor="phone" hint="Use the same number on WhatsApp to transact there.">
        <Input
          id="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          placeholder="08031234567"
          icon={<Phone className="h-4 w-4" />}
          value={form.phone}
          onChange={update('phone')}
        />
      </Field>

      <Field label="Password" htmlFor="regPassword" hint="At least 8 characters, including a number.">
        <div className="relative">
          <Input
            id="regPassword"
            type={show ? 'text' : 'password'}
            autoComplete="new-password"
            required
            placeholder="Create a strong password"
            icon={<LockKeyhole className="h-4 w-4" />}
            value={form.password}
            onChange={update('password')}
            className="pr-11"
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-700"
            aria-label={show ? 'Hide password' : 'Show password'}
          >
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </Field>

      <Field label="Referral code (optional)" htmlFor="referral">
        <Input
          id="referral"
          placeholder="e.g. ADAEZE01"
          icon={<Gift className="h-4 w-4" />}
          value={form.referralCode}
          onChange={update('referralCode')}
          className="uppercase"
        />
      </Field>

      <label className="flex items-start gap-2.5 text-[12px] leading-relaxed text-ink-600">
        <input
          type="checkbox"
          checked={terms}
          onChange={(e) => setTerms(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-ink-300 text-brand focus:ring-brand"
        />
        <span>
          I agree to the <a href="/legal/terms" className="font-medium text-brand-700 hover:underline">Terms of Service</a> and{' '}
          <a href="/legal/privacy" className="font-medium text-brand-700 hover:underline">Privacy Policy</a>.
        </span>
      </label>

      <Button type="submit" loading={loading} className="w-full" icon={<UserPlus className="h-4 w-4" />}>
        Create my free account
      </Button>
    </form>
  );
}
