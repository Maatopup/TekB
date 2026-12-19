'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Eye, EyeOff, LogIn, Mail, LockKeyhole } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client';
import { Button, Field, Input } from '@/components/ui';
import { useToast } from '@/components/toast';

export function LoginForm({ next }: { next?: string }) {
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const result = await api<{ user: { role: string } }>('/api/auth/login', {
        method: 'POST',
        json: { email, password },
      });
      // Confirm the browser actually retained the session cookie before
      // navigating; otherwise an iframe with blocked third-party cookies
      // would silently bounce back to this page.
      const session = await api<{ authenticated: boolean }>('/api/auth/session');
      if (!session.authenticated) {
        setError(
          'Signed in, but this embedded preview is blocking cookies. Open the app in a new browser tab and sign in there.',
        );
        toast({ title: 'Preview blocked cookies', description: 'Open the app in a new tab to continue.', tone: 'warning' });
        return;
      }
      toast({ title: 'Welcome back', tone: 'success' });
      const isAdmin = ['SUPER_ADMIN', 'ADMIN', 'STAFF'].includes(result.user.role);
      const destination = next || (isAdmin ? '/admin' : '/dashboard');
      // A full navigation guarantees the freshly issued session cookie is
      // sent with the dashboard request, including in an embedded preview.
      window.location.assign(destination);
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Unable to sign in right now';
      setError(message);
      toast({ title: 'Sign in failed', description: message, tone: 'error' });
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

      <Field label="Email address" htmlFor="email">
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="you@example.com"
          icon={<Mail className="h-4 w-4" />}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>

      <Field label="Password" htmlFor="password">
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={show ? 'text' : 'password'}
            autoComplete="current-password"
            required
            placeholder="Your password"
            icon={<LockKeyhole className="h-4 w-4" />}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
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

      <div className="flex items-center justify-between text-[12.5px]">
        <label className="flex items-center gap-2 text-ink-600">
          <input type="checkbox" className="h-4 w-4 rounded border-ink-300 text-brand focus:ring-brand" defaultChecked />
          Keep me signed in
        </label>
        <Link href="/forgot-password" className="font-medium text-brand-700 hover:underline">
          Forgot password?
        </Link>
      </div>

      <Button type="submit" loading={loading} className="w-full" icon={<LogIn className="h-4 w-4" />}>
        Sign in
      </Button>

      <p className="text-center text-[11.5px] leading-relaxed text-ink-400">
        Sessions last 30 days and refresh automatically while you use the app. We never log you out for changing networks.
      </p>
    </form>
  );
}
