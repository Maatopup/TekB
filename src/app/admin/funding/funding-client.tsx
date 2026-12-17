'use client';

import { useCallback, useEffect, useState } from 'react';
import { Banknote, CheckCircle2, Loader2, Plus, Search, Wallet } from 'lucide-react';
import { api, ApiClientError, formatNairaClient } from '@/lib/client';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal } from '@/components/ui';
import { useToast } from '@/components/toast';

interface PaymentRow {
  payment: {
    id: string;
    reference: string;
    provider: string;
    method: string;
    amount: number;
    fee: number;
    status: string;
    senderName: string | null;
    senderBank: string | null;
    narration: string | null;
    createdAt: string;
    paidAt: string | null;
  };
  firstName: string | null;
  lastName: string | null;
  email: string | null;
}

interface Customer {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  balance: number;
}

const STATUSES = ['', 'SUCCESS', 'PENDING', 'FAILED'] as const;

export function FundingClient() {
  const { toast } = useToast();
  const [status, setStatus] = useState('');
  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [totals, setTotals] = useState({ total: 0, count: 0 });
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Customer[]>([]);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [amount, setAmount] = useState('1000');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ payments: PaymentRow[]; totals: { total: number; count: number } }>(`/api/admin/funding${status ? `?status=${status}` : ''}`);
      setRows(data.payments);
      setTotals(data.totals);
    } catch (err) {
      toast({ title: 'Could not load payments', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, [status, toast]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const data = await api<{ users: Customer[] }>(`/api/admin/users?q=${encodeURIComponent(query)}&limit=6`);
        setResults(data.users);
      } catch {
        setResults([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, open]);

  async function credit() {
    if (!selected) {
      setError('Select a customer first');
      return;
    }
    const amountKobo = Math.round(Number(amount) * 100);
    if (!Number.isFinite(amountKobo) || amountKobo < 100) {
      setError('Minimum credit is ₦1');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api('/api/admin/funding', {
        method: 'POST',
        json: { userId: selected.id, amountKobo, note: note || undefined },
      });
      toast({ title: 'Wallet credited', description: `${formatNairaClient(amountKobo)} added to ${selected.firstName}.`, tone: 'success' });
      setOpen(false);
      setSelected(null);
      setQuery('');
      setNote('');
      void load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not credit wallet');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-3.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-ink-400">Successful funding</p>
          <p className="mt-1 font-display text-[17px] font-extrabold text-ink-900">{formatNairaClient(totals.total)}</p>
        </div>
        <div className="card p-3.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-ink-400">Payments</p>
          <p className="mt-1 font-display text-[17px] font-extrabold text-ink-900">{totals.count}</p>
        </div>
        <div className="col-span-2 flex items-center justify-end">
          <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Manual credit</Button>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 p-3">
          <div className="flex gap-1.5">
            {STATUSES.map((value) => (
              <button key={value || 'all'} type="button" onClick={() => setStatus(value)} className={cn('rounded-full px-3 py-1.5 text-[11px] font-semibold', status === value ? 'bg-ink-900 text-white' : 'bg-ink-100 text-ink-600')}>
                {value ? value.toLowerCase() : 'all'}
              </button>
            ))}
          </div>
          <p className="text-[10.5px] text-ink-400">Reserved-account transfers & manual credits</p>
        </div>

        {loading ? <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-12" />)}</div> : rows.length === 0 ? (
          <p className="p-8 text-center text-[12px] text-ink-500">No payments yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Customer</th><th>Reference</th><th>Amount</th><th>Method</th><th>Status</th><th>Date</th></tr></thead>
              <tbody>
                {rows.map(({ payment, firstName, lastName, email }) => (
                  <tr key={payment.id}>
                    <td>
                      <p className="font-semibold text-ink-900">{firstName ? `${firstName} ${lastName}` : 'Unknown'}</p>
                      <p className="text-[10px] text-ink-400">{email ?? payment.senderName ?? '—'}</p>
                    </td>
                    <td className="font-mono text-[10.5px]">{payment.reference}</td>
                    <td className="font-semibold">{formatNairaClient(payment.amount)}</td>
                    <td className="text-[10.5px] uppercase text-ink-500">{payment.method.replace('_', ' ')}<p className="text-[9.5px] normal-case">{payment.provider}</p></td>
                    <td><span className={cn('badge !text-[9px]', payment.status === 'SUCCESS' ? 'badge-success' : payment.status === 'FAILED' ? 'badge-danger' : 'badge-warning')}>{payment.status.toLowerCase()}</span></td>
                    <td className="whitespace-nowrap text-[10px] text-ink-500">{formatDateTime(payment.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Manual wallet credit"
        description="Use for bank-transfer reconciliation or goodwill refunds. Fully audited."
        footer={<><Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button><Button onClick={credit} loading={busy}><Wallet className="h-4 w-4" /> Credit wallet</Button></>}
      >
        <div className="space-y-3">
          <Field label="Find customer" htmlFor="fund-query">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <Input id="fund-query" className="pl-9" value={query} onChange={(e) => { setQuery(e.target.value); setSelected(null); }} placeholder="Email, phone or name" />
            </div>
          </Field>
          {results.length > 0 && !selected ? (
            <div className="max-h-40 divide-y divide-ink-100 overflow-y-auto rounded-xl border border-ink-200">
              {results.map((customer) => (
                <button key={customer.id} type="button" onClick={() => { setSelected(customer); setQuery(`${customer.firstName} ${customer.lastName}`); setResults([]); }} className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-ink-50">
                  <span>
                    <span className="block text-[12px] font-semibold text-ink-900">{customer.firstName} {customer.lastName}</span>
                    <span className="block text-[10px] text-ink-400">{customer.email}</span>
                  </span>
                  <span className="text-[10.5px] font-semibold text-ink-600">{formatNairaClient(customer.balance)}</span>
                </button>
              ))}
            </div>
          ) : null}
          {selected ? (
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-[11.5px] text-emerald-800">
              <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" /> {selected.firstName} {selected.lastName} · balance {formatNairaClient(selected.balance)}
            </p>
          ) : null}
          <Field label="Amount (₦)" htmlFor="fund-amount"><Input id="fund-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} /></Field>
          <Field label="Note" htmlFor="fund-note"><Input id="fund-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Bank transfer reconciliation" /></Field>
          {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}
        </div>
      </Modal>
    </div>
  );
}
