'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Eye, EyeOff, LogIn, Mail, LockKeyhole } from 'lucide-react';
import { Button, Field, Input } from '@/components/ui';

/**
 * A native HTML form: authentication happens in a server redirect, so it keeps
 * working when JavaScript is stale, disabled, or the preview blocks cookies.
 */
export function LoginForm({
  next,
  initialError,
  preview,
}: {
  next?: string;
  initialError?: string;
  preview?: boolean;
}) {
  const [show, setShow] = useState(false);

  return (
    <form action="/api/auth/login-form" method="post" className="space-y-4">
      {initialError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] font-medium text-rose-700" role="alert">
          {initialError}
        </div>
      ) : null}

      <input type="hidden" name="next" value={next ?? ''} />
      <input type="hidden" name="preview" value={preview ? '1' : '0'} />

      <Field label="Email address" htmlFor="email">
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="you@example.com"
          icon={<Mail className="h-4 w-4" />}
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
            className="pr-11"
          />
          <button
            type="button"
            onClick={() => setShow((value) => !value)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-700"
            aria-label={show ? 'Hide password' : 'Show password'}
          >
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </Field>

      <div className="flex items-center justify-between text-[12.5px]">
        <label className="flex items-center gap-2 text-ink-600">
          <input type="checkbox" name="remember" className="h-4 w-4 rounded border-ink-300 text-brand focus:ring-brand" defaultChecked />
          Keep me signed in
        </label>
        <Link href="/forgot-password" className="font-medium text-brand-700 hover:underline">
          Forgot password?
        </Link>
      </div>

      <Button type="submit" className="w-full" icon={<LogIn className="h-4 w-4" />}>
        Sign in
      </Button>

      <p className="text-center text-[11.5px] leading-relaxed text-ink-400">
        Sessions last 30 days and refresh automatically while you use the app. We never log you out for changing networks.
      </p>
    </form>
  );
}
