'use client';

import { useCallback, useEffect, useState } from 'react';
import { Gift, Percent, Plus, Save, Trophy, UserRound } from 'lucide-react';
import { api, ApiClientError, formatNairaClient } from '@/lib/client';
import { formatDateShort } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useToast } from '@/components/toast';

interface Rule {
  id: string;
  name: string;
  service: string | null;
  rateBps: number;
  flatAmount: number;
  minTransaction: number;
  holdHours: number;
  isActive: boolean;
}

interface ReferralRow {
  referral: { id: string; status: string; createdAt: string; code: string };
  referrerFirst: string;
  referrerLast: string;
  referrerEmail: string;
}

interface CommissionRow {
  commission: { id: string; amount: number; status: string; createdAt: string; kind: string };
  firstName: string;
  lastName: string;
  email: string;
}

interface TopReferrer {
  referrerId: string;
  firstName: string;
  lastName: string;
  email: string;
  total: number;
  count: number;
}

export function ReferralsClient() {
  const { toast } = useToast();
  const [rules, setRules] = useState<Rule[]>([]);
  const [referrals, setReferrals] = useState<ReferralRow[]>([]);
  const [commissions, setCommissions] = useState<CommissionRow[]>([]);
  const [top, setTop] = useState<TopReferrer[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Rule | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', service: '', rate: '5', flat: '0', min: '0', hold: '0' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ rules: Rule[]; referrals: ReferralRow[]; commissions: CommissionRow[]; topReferrers: TopReferrer[] }>('/api/admin/referrals');
      setRules(data.rules);
      setReferrals(data.referrals);
      setCommissions(data.commissions);
      setTop(data.topReferrers);
    } catch (err) {
      toast({ title: 'Could not load referrals', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void load(); }, [load]);

  function open(rule: Rule | 'new') {
    setEditing(rule);
    setError(null);
    if (rule === 'new') {
      setForm({ name: '', service: '', rate: '5', flat: '0', min: '0', hold: '0' });
    } else {
      setForm({
        name: rule.name,
        service: rule.service ?? '',
        rate: String(rule.rateBps / 100),
        flat: String(rule.flatAmount / 100),
        min: String(rule.minTransaction / 100),
        hold: String(rule.holdHours),
      });
    }
  }

  async function save() {
    if (editing === null) return;
    setBusy(true);
    setError(null);
    try {
      const payload = {
        name: form.name,
        service: form.service || '',
        rateBps: Math.round(Number(form.rate || 0) * 100),
        flatAmount: Math.round(Number(form.flat || 0) * 100),
        minTransaction: Math.round(Number(form.min || 0) * 100),
        holdHours: Number(form.hold || 0),
      };
      if (editing === 'new') {
        await api('/api/admin/referrals', { method: 'POST', json: payload });
      } else {
        await api('/api/admin/referrals', { method: 'PATCH', json: { id: editing.id, ...payload } });
      }
      toast({ title: 'Commission rule saved', tone: 'success' });
      setEditing(null);
      void load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not save rule');
    } finally {
      setBusy(false);
    }
  }

  const totalPaid = commissions.filter((row) => row.commission.status === 'PAID').reduce((acc, row) => acc + row.commission.amount, 0);
  const totalPending = commissions.filter((row) => row.commission.status !== 'PAID').reduce((acc, row) => acc + row.commission.amount, 0);

  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Referrals', value: referrals.length },
          { label: 'Qualified', value: referrals.filter((r) => r.referral.status === 'QUALIFIED').length },
          { label: 'Commission paid', value: formatNairaClient(totalPaid) },
          { label: 'Pending payout', value: formatNairaClient(totalPending) },
        ].map((stat) => (
          <div key={stat.label} className="card p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-ink-400">{stat.label}</p>
            <p className="mt-1 font-display text-[17px] font-extrabold text-ink-900">{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
            <div>
              <p className="text-[12.5px] font-bold text-ink-900">Commission rules</p>
              <p className="text-[10.5px] text-ink-500">Applied automatically on qualifying purchases</p>
            </div>
            <Button size="sm" onClick={() => open('new')}><Plus className="h-3.5 w-3.5" /> Add rule</Button>
          </div>
          {loading ? <div className="p-4"><div className="skeleton h-20" /></div> : rules.length === 0 ? (
            <p className="p-6 text-center text-[12px] text-ink-500">No rules yet — add your first commission rule.</p>
          ) : (
            <div className="divide-y divide-ink-100">
              {rules.map((rule) => (
                <div key={rule.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-700"><Percent className="h-3.5 w-3.5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-semibold text-ink-900">{rule.name}</p>
                    <p className="text-[10px] text-ink-400">{rule.service?.replace('_', ' ') ?? 'All services'} · min {formatNairaClient(rule.minTransaction)} · hold {rule.holdHours}h</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[12px] font-bold text-brand-700">{(rule.rateBps / 100).toFixed(2)}%</p>
                    {rule.flatAmount ? <p className="text-[9.5px] text-ink-400">+ {formatNairaClient(rule.flatAmount)}</p> : null}
                  </div>
                  <span className={cn('badge !text-[9px]', rule.isActive ? 'badge-success' : 'badge-neutral')}>{rule.isActive ? 'on' : 'off'}</span>
                  <button type="button" onClick={() => open(rule)} className="text-[11px] font-semibold text-brand-700 hover:underline">Edit</button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card overflow-hidden">
          <div className="border-b border-ink-100 px-4 py-3">
            <p className="text-[12.5px] font-bold text-ink-900">Top referrers</p>
            <p className="text-[10.5px] text-ink-500">By commission earned</p>
          </div>
          {top.length === 0 ? (
            <p className="p-6 text-center text-[12px] text-ink-500">No payouts yet.</p>
          ) : (
            <div className="divide-y divide-ink-100">
              {top.map((person, index) => (
                <div key={person.referrerId} className="flex items-center gap-2.5 px-4 py-2.5">
                  <span className={cn('grid h-6 w-6 place-items-center rounded-full text-[9px] font-bold', index === 0 ? 'bg-amber-100 text-amber-700' : 'bg-ink-100 text-ink-500')}>{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-semibold text-ink-900">{person.firstName} {person.lastName}</p>
                    <p className="truncate text-[9.5px] text-ink-400">{person.count} commissions</p>
                  </div>
                  <p className="text-[11px] font-bold text-ink-900">{formatNairaClient(Number(person.total))}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <div className="card overflow-hidden">
          <div className="border-b border-ink-100 px-4 py-3"><p className="text-[12.5px] font-bold text-ink-900">Recent referrals</p></div>
          {referrals.length === 0 ? <p className="p-4 text-[11.5px] text-ink-500">No referrals yet.</p> : (
            <div className="divide-y divide-ink-100">
              {referrals.slice(0, 12).map((row) => (
                <div key={row.referral.id} className="flex items-center gap-2 px-4 py-2.5">
                  <UserRound className="h-3.5 w-3.5 text-ink-300" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-semibold text-ink-900">{row.referrerFirst} {row.referrerLast}</p>
                    <p className="truncate text-[9.5px] text-ink-400">{row.referrerEmail} · {row.referral.code}</p>
                  </div>
                  <span className={cn('badge !text-[9px]', row.referral.status === 'QUALIFIED' ? 'badge-success' : 'badge-warning')}>{row.referral.status.toLowerCase()}</span>
                  <span className="text-[9.5px] text-ink-400">{formatDateShort(row.referral.createdAt)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card overflow-hidden">
          <div className="border-b border-ink-100 px-4 py-3"><p className="text-[12.5px] font-bold text-ink-900">Commission ledger</p></div>
          {commissions.length === 0 ? <p className="p-4 text-[11.5px] text-ink-500">No commissions recorded.</p> : (
            <div className="divide-y divide-ink-100">
              {commissions.slice(0, 12).map((row) => (
                <div key={row.commission.id} className="flex items-center gap-2 px-4 py-2.5">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-50 text-emerald-600"><Gift className="h-3 w-3" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-semibold text-ink-900">{row.firstName} {row.lastName}</p>
                    <p className="truncate text-[9.5px] text-ink-400">{row.email} · {row.commission.kind.toLowerCase()}</p>
                  </div>
                  <p className="text-[11px] font-bold text-ink-900">{formatNairaClient(row.commission.amount)}</p>
                  <span className={cn('badge !text-[9px]', row.commission.status === 'PAID' ? 'badge-success' : 'badge-warning')}>{row.commission.status.toLowerCase()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'New commission rule' : 'Edit commission rule'}
        description="Rates apply to successful transactions only."
        footer={<><Button variant="outline" onClick={() => setEditing(null)} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}><Save className="h-3.5 w-3.5" /> Save rule</Button></>}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Rule name" htmlFor="r-name" className="sm:col-span-2"><Input id="r-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Standard data commission" /></Field>
          <Field label="Service" htmlFor="r-service">
            <Select id="r-service" value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value })}>
              <option value="">All services</option>
              {['DATA', 'AIRTIME', 'ELECTRICITY', 'CABLE', 'RECHARGE_PIN', 'EXAM_PIN'].map((service) => <option key={service} value={service}>{service.replace('_', ' ')}</option>)}
            </Select>
          </Field>
          <Field label="Rate (%)" htmlFor="r-rate"><Input id="r-rate" inputMode="decimal" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} /></Field>
          <Field label="Flat bonus (₦)" htmlFor="r-flat"><Input id="r-flat" inputMode="decimal" value={form.flat} onChange={(e) => setForm({ ...form, flat: e.target.value })} /></Field>
          <Field label="Minimum transaction (₦)" htmlFor="r-min"><Input id="r-min" inputMode="decimal" value={form.min} onChange={(e) => setForm({ ...form, min: e.target.value })} /></Field>
          <Field label="Hold period (hours)" htmlFor="r-hold" hint="Delay before commission is credited"><Input id="r-hold" inputMode="numeric" value={form.hold} onChange={(e) => setForm({ ...form, hold: e.target.value })} /></Field>
        </div>
        {error ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}
      </Modal>
    </div>
  );
}
