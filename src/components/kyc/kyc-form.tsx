'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client';
import { Button, Field, Input } from '@/components/ui';
import { useToast } from '@/components/toast';

export function KycForm({ defaultName, rejected }: { defaultName: string; rejected: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [idType, setIdType] = useState<'BVN' | 'NIN'>('BVN');
  const [idNumber, setIdNumber] = useState('');
  const [fullName, setFullName] = useState(defaultName);
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [documentUrl, setDocumentUrl] = useState('');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!/^\d{11}$/.test(idNumber)) {
      setError(`${idType} must be exactly 11 digits`);
      return;
    }
    if (fullName.trim().length < 3) {
      setError('Enter your full legal name');
      return;
    }
    setLoading(true);
    try {
      await api('/api/kyc', {
        method: 'POST',
        json: {
          idType,
          idNumber,
          fullName: fullName.trim(),
          dateOfBirth: dateOfBirth || undefined,
          documentUrl: documentUrl.trim() || undefined,
        },
      });
      setDone(true);
      toast({ title: 'KYC submitted', description: 'We will notify you once it is reviewed.', tone: 'success' });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not submit your KYC');
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
        <ShieldCheck className="mx-auto h-8 w-8 text-emerald-600" />
        <p className="mt-2 font-display text-[17px] font-bold text-ink-900">Submission received</p>
        <p className="mt-1 text-[12px] text-ink-600">Our compliance team reviews submissions within a few minutes during business hours.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {rejected ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] text-amber-800">
          Your previous submission was not approved. Please check your details and submit again.
        </div>
      ) : null}

      <div>
        <p className="label">Identity document</p>
        <div className="grid grid-cols-2 gap-2">
          {(['BVN', 'NIN'] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setIdType(type)}
              className={`rounded-xl border px-3 py-2.5 text-[12.5px] font-semibold transition ${
                idType === type ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-600'
              }`}
            >
              {type === 'BVN' ? 'BVN (bank verification)' : 'NIN (national ID)'}
            </button>
          ))}
        </div>
      </div>

      <Field label={`${idType} number`} htmlFor="idNumber" hint="11 digits, exactly as registered with your bank or NIMC">
        <div className="relative">
          <Input
            id="idNumber"
            type={show ? 'text' : 'password'}
            inputMode="numeric"
            maxLength={11}
            placeholder="22212345678"
            value={idNumber}
            onChange={(event) => setIdNumber(event.target.value.replace(/\D/g, ''))}
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-600"
            aria-label={show ? 'Hide number' : 'Show number'}
          >
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </Field>

      <Field label="Full legal name" htmlFor="fullName" hint="Must match the name on your ID">
        <Input id="fullName" value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Amina Ibrahim Musa" />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date of birth" htmlFor="dob" hint="Optional but speeds up review">
          <Input id="dob" type="date" value={dateOfBirth} onChange={(event) => setDateOfBirth(event.target.value)} />
        </Field>
        <Field label="Document upload link" htmlFor="doc" hint="Optional image or PDF link">
          <Input id="doc" type="url" placeholder="https://…" value={documentUrl} onChange={(event) => setDocumentUrl(event.target.value)} />
        </Field>
      </div>

      {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-[12px] font-medium text-rose-700">{error}</p> : null}

      <div className="flex items-start gap-2 rounded-xl bg-ink-50 p-3 text-[10.5px] leading-relaxed text-ink-500">
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        Your {idType} is encrypted at rest and never shown in full. It is only shared with our regulated banking partner to create your reserved account.
      </div>

      <Button type="submit" loading={loading} className="w-full" size="lg">Submit for verification</Button>
    </form>
  );
}
