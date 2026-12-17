'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Eye, EyeOff, FileText, Loader2, ShieldCheck, X } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal } from '@/components/ui';
import { useToast } from '@/components/toast';

interface Submission {
  submission: {
    id: string;
    idType: string;
    idNumberMasked: string;
    fullName: string | null;
    dateOfBirth: string | null;
    documentUrl: string | null;
    status: string;
    reviewNote: string | null;
    createdAt: string;
    verifiedAt: string | null;
  };
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
}

const FILTERS = ['PENDING', 'APPROVED', 'REJECTED', ''] as const;

export function KycClient() {
  const { toast } = useToast();
  const [status, setStatus] = useState<string>('PENDING');
  const [rows, setRows] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Submission | null>(null);
  const [decision, setDecision] = useState<'APPROVED' | 'REJECTED' | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ submissions: Submission[] }>(`/api/admin/kyc${status ? `?status=${status}` : ''}`);
      setRows(data.submissions);
    } catch (err) {
      toast({ title: 'Could not load KYC submissions', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, [status, toast]);

  useEffect(() => { void load(); }, [load]);

  async function reveal(id: string) {
    try {
      const data = await api<{ idNumber: string }>(`/api/admin/kyc/${id}`);
      setRevealed((current) => ({ ...current, [id]: data.idNumber }));
    } catch (err) {
      toast({ title: 'Could not reveal ID', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    }
  }

  async function submit() {
    if (!selected || !decision) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/api/admin/kyc/${selected.submission.id}`, {
        method: 'POST',
        json: { decision, note: note || undefined },
      });
      toast({ title: `KYC ${decision.toLowerCase()}`, tone: 'success' });
      setSelected(null);
      setDecision(null);
      setNote('');
      void load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="no-scrollbar mb-4 flex gap-1.5 overflow-x-auto">
        {FILTERS.map((filter) => (
          <button
            key={filter || 'all'}
            type="button"
            onClick={() => setStatus(filter)}
            className={cn('whitespace-nowrap rounded-full px-3 py-1.5 text-[11.5px] font-semibold', status === filter ? 'bg-ink-900 text-white' : 'bg-white text-ink-600 hover:bg-ink-100')}
          >
            {filter ? filter.toLowerCase() : 'All submissions'}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-24" />)}</div>
      ) : rows.length === 0 ? (
        <div className="card p-10 text-center">
          <ShieldCheck className="mx-auto h-8 w-8 text-ink-300" />
          <p className="mt-2 text-[13px] font-semibold text-ink-700">Nothing in this queue</p>
          <p className="text-[11.5px] text-ink-500">Submissions appear here as customers verify their identity.</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {rows.map((row) => {
            const submission = row.submission;
            const idShown = revealed[submission.id];
            return (
              <div key={submission.id} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-display text-[14px] font-bold text-ink-900">{row.firstName} {row.lastName}</p>
                    <p className="text-[10.5px] text-ink-400">{row.email} · {row.phone}</p>
                  </div>
                  <span className={cn('badge !text-[9px]', submission.status === 'PENDING' ? 'badge-warning' : submission.status === 'APPROVED' ? 'badge-success' : 'badge-danger')}>
                    {submission.status.toLowerCase()}
                  </span>
                </div>

                <dl className="mt-3 space-y-1.5 text-[11.5px]">
                  <div className="flex justify-between"><dt className="text-ink-500">Legal name</dt><dd className="font-semibold text-ink-900">{submission.fullName ?? '—'}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink-500">{submission.idType}</dt>
                    <dd className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-ink-900">
                      {idShown ?? submission.idNumberMasked}
                      <button type="button" onClick={() => (idShown ? setRevealed(({ [submission.id]: _x, ...rest }) => rest) : reveal(submission.id))} className="text-ink-400 hover:text-ink-700" aria-label="Toggle ID visibility">
                        {idShown ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                      </button>
                    </dd>
                  </div>
                  <div className="flex justify-between"><dt className="text-ink-500">Date of birth</dt><dd className="text-ink-800">{submission.dateOfBirth ?? '—'}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink-500">Submitted</dt><dd className="text-ink-800">{formatDateTime(submission.createdAt)}</dd></div>
                </dl>

                {submission.documentUrl ? (
                  <a href={submission.documentUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[10.5px] font-semibold text-brand-700 hover:underline">
                    <FileText className="h-3 w-3" /> View document
                  </a>
                ) : null}
                {submission.reviewNote ? <p className="mt-2 rounded-lg bg-rose-50 px-2 py-1.5 text-[10.5px] text-rose-700">Note: {submission.reviewNote}</p> : null}

                {submission.status === 'PENDING' ? (
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" className="flex-1" onClick={() => { setSelected(row); setDecision('APPROVED'); setError(null); }}>
                      <Check className="h-3.5 w-3.5" /> Approve
                    </Button>
                    <Button size="sm" variant="outline" className="flex-1" onClick={() => { setSelected(row); setDecision('REJECTED'); setError(null); }}>
                      <X className="h-3.5 w-3.5" /> Reject
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(selected && decision)}
        onClose={() => { setSelected(null); setDecision(null); }}
        title={decision === 'APPROVED' ? 'Approve KYC submission' : 'Reject KYC submission'}
        description={selected ? `${selected.firstName} ${selected.lastName} · ${selected.submission.idType} ${selected.submission.idNumberMasked}` : ''}
        footer={
          <>
            <Button variant="outline" onClick={() => { setSelected(null); setDecision(null); }} disabled={busy}>Cancel</Button>
            <Button onClick={submit} loading={busy} variant={decision === 'REJECTED' ? 'danger' : 'primary'}>
              {decision === 'APPROVED' ? 'Approve & verify' : 'Reject submission'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-[12px] text-ink-600">
            {decision === 'APPROVED'
              ? 'The customer becomes fully verified and can generate a reserved funding account. A notification and email will be sent.'
              : 'The customer will be notified with your note and can submit again.'}
          </p>
          <Field label={decision === 'APPROVED' ? 'Internal note (optional)' : 'Reason for rejection'} htmlFor="kyc-note">
            <Input id="kyc-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder={decision === 'APPROVED' ? 'Documents match' : 'Name does not match NIN record'} />
          </Field>
          {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}
        </div>
      </Modal>
    </div>
  );
}
