'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BadgeCheck,
  Ban,
  KeyRound,
  Loader2,
  MoreHorizontal,
  Search,
  ShieldCheck,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { api, ApiClientError, formatNairaClient } from '@/lib/client';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useToast } from '@/components/toast';

interface AdminUser {
  id: string;
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
  role: string;
  status: string;
  kycStatus: string;
  emailVerifiedAt: string | null;
  referralCode: string;
  createdAt: string;
  lastLoginAt: string | null;
  balance: number;
  txCount: number;
  spent: number;
}

type Action = 'credit' | 'debit' | 'suspend' | 'activate' | 'role' | 'reset-password' | 'verify-kyc' | 'verify-email';

export function UsersClient({
  canManageRoles,
  canAdjustWallet,
  canVerifyKyc,
}: {
  canManageRoles: boolean;
  canAdjustWallet: boolean;
  canVerifyKyc: boolean;
}) {
  const { toast } = useToast();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [kyc, setKyc] = useState('');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<AdminUser | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [amount, setAmount] = useState('1000');
  const [reason, setReason] = useState('');
  const [role, setRole] = useState('USER');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (status) params.set('status', status);
      if (kyc) params.set('kyc', kyc);
      params.set('limit', '50');
      const data = await api<{ users: AdminUser[]; total: number }>(`/api/admin/users?${params}`);
      setUsers(data.users);
      setTotal(data.total);
    } catch (err) {
      toast({ title: 'Could not load customers', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, [query, status, kyc, toast]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 250);
    return () => clearTimeout(timer);
  }, [load]);

  function open(user: AdminUser, next: Action) {
    setSelected(user);
    setAction(next);
    setError(null);
    setReason('');
    setAmount('1000');
    setPassword('');
    setRole(user.role === 'SUPER_ADMIN' ? 'ADMIN' : user.role);
  }

  async function submit() {
    if (!selected || !action) return;
    setBusy(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = { action, reason: reason || undefined };
      if (action === 'credit' || action === 'debit') payload.amountKobo = Math.round(Number(amount) * 100);
      if (action === 'role') payload.role = role;
      if (action === 'reset-password') payload.password = password;
      await api(`/api/admin/users/${selected.id}`, { method: 'PATCH', json: payload });
      toast({ title: 'Customer updated', tone: 'success' });
      setAction(null);
      setSelected(null);
      void load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  const titles: Record<Action, string> = {
    credit: 'Credit wallet',
    debit: 'Debit wallet',
    suspend: 'Suspend customer',
    activate: 'Activate customer',
    role: 'Change role',
    'reset-password': 'Reset password',
    'verify-kyc': 'Manually verify KYC',
    'verify-email': 'Manually verify email',
  };

  return (
    <div>
      <div className="card mb-4 p-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, email or phone…" className="input pl-9" />
          </div>
          <select value={status} onChange={(event) => setStatus(event.target.value)} className="input sm:w-[150px]">
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
          <select value={kyc} onChange={(event) => setKyc(event.target.value)} className="input sm:w-[160px]">
            <option value="">All KYC</option>
            <option value="VERIFIED">Verified</option>
            <option value="PENDING">Pending</option>
            <option value="UNVERIFIED">Unverified</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
          <p className="text-[12.5px] font-bold text-ink-900">Customers</p>
          <p className="text-[11px] text-ink-400">{total} total</p>
        </div>
        {loading ? (
          <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-12" />)}</div>
        ) : users.length === 0 ? (
          <p className="p-8 text-center text-[12.5px] text-ink-500">No customers match this filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Customer</th><th>Wallet</th><th>KYC</th><th>Status</th><th>Joined</th><th className="text-right">Actions</th></tr></thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <p className="font-semibold text-ink-900">{user.firstName} {user.lastName}</p>
                      <p className="text-[10px] text-ink-400">{user.email} · {user.phone}</p>
                      {!user.emailVerifiedAt ? (
                        <span className="mt-1 inline-flex rounded bg-amber-50 px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-wider text-amber-700">email unverified</span>
                      ) : null}
                    </td>
                    <td>
                      <p className="font-semibold">{formatNairaClient(user.balance)}</p>
                      <p className="text-[10px] text-ink-400">{user.txCount} orders</p>
                    </td>
                    <td>
                      <span className={cn('badge !text-[9px]', user.kycStatus === 'VERIFIED' ? 'badge-success' : user.kycStatus === 'PENDING' ? 'badge-warning' : 'badge-neutral')}>{user.kycStatus.toLowerCase()}</span>
                    </td>
                    <td>
                      <span className={cn('badge !text-[9px]', user.status === 'ACTIVE' ? 'badge-success' : 'badge-danger')}>{user.status.toLowerCase()}</span>
                      {user.role !== 'USER' ? <p className="mt-0.5 text-[9px] font-bold uppercase tracking-wider text-brand-700">{user.role}</p> : null}
                    </td>
                    <td className="whitespace-nowrap text-[10.5px] text-ink-500">{formatDateTime(user.createdAt)}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        {canAdjustWallet ? (
                          <>
                            <button type="button" title="Credit wallet" onClick={() => open(user, 'credit')} className="grid h-7 w-7 place-items-center rounded-lg text-emerald-600 hover:bg-emerald-50"><Wallet className="h-3.5 w-3.5" /></button>
                            <button type="button" title="Debit wallet" onClick={() => open(user, 'debit')} className="grid h-7 w-7 place-items-center rounded-lg text-rose-600 hover:bg-rose-50"><Wallet className="h-3.5 w-3.5" /></button>
                          </>
                        ) : null}
                        <button type="button" title="More actions" onClick={() => open(user, user.status === 'ACTIVE' ? 'suspend' : 'activate')} className="grid h-7 w-7 place-items-center rounded-lg text-ink-500 hover:bg-ink-100"><MoreHorizontal className="h-3.5 w-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(action && selected)}
        onClose={() => {
          setAction(null);
          setSelected(null);
        }}
        title={action ? titles[action] : ''}
        description={selected ? `${selected.firstName} ${selected.lastName} · ${selected.email}` : ''}
        footer={
          <>
            <Button variant="outline" onClick={() => { setAction(null); setSelected(null); }} disabled={busy}>Cancel</Button>
            <Button onClick={submit} loading={busy} variant={action === 'debit' || action === 'suspend' ? 'danger' : 'primary'}>Confirm</Button>
          </>
        }
      >
        <div className="space-y-3">
          {action === 'credit' || action === 'debit' ? (
            <>
              <Field label="Amount (₦)" htmlFor="amount">
                <Input id="amount" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value.replace(/[^0-9.]/g, ''))} />
              </Field>
              <Field label="Reason / note" htmlFor="reason">
                <Input id="reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. goodwill refund" />
              </Field>
              <p className="text-[11px] text-ink-500">Current balance: <span className="font-semibold text-ink-900">{selected ? formatNairaClient(selected.balance) : ''}</span></p>
            </>
          ) : null}

          {action === 'suspend' ? <p className="text-[12px] text-ink-600">The customer will not be able to sign in or transact until reactivated.</p> : null}
          {action === 'activate' ? <p className="text-[12px] text-ink-600">Restore full access to this account.</p> : null}
          {action === 'verify-kyc' ? <p className="text-[12px] text-ink-600">Mark this customer as KYC verified. Only use after reviewing valid documents.</p> : null}
          {action === 'verify-email' ? <p className="text-[12px] text-ink-600">Mark this email address as verified when the customer received the link but it expired, or when delivery failed after you confirmed ownership.</p> : null}

          {action === 'role' ? (
            <Field label="New role" htmlFor="role">
              <Select id="role" value={role} onChange={(event) => setRole(event.target.value)}>
                <option value="USER">Customer</option>
                <option value="STAFF">Staff</option>
                <option value="ADMIN">Admin</option>
              </Select>
            </Field>
          ) : null}

          {action === 'reset-password' ? (
            <Field label="New password" htmlFor="pw" hint="At least 8 characters">
              <Input id="pw" value={password} onChange={(event) => setPassword(event.target.value)} />
            </Field>
          ) : null}

          {action === 'suspend' || action === 'activate' ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => { setAction('role'); setError(null); }} className="btn-outline btn-sm" disabled={!canManageRoles}><ShieldCheck className="h-3.5 w-3.5" /> Change role</button>
              <button type="button" onClick={() => { setAction('reset-password'); setError(null); }} className="btn-outline btn-sm"><KeyRound className="h-3.5 w-3.5" /> Reset password</button>
              {canVerifyKyc && selected?.kycStatus !== 'VERIFIED' ? (
                <button type="button" onClick={() => { setAction('verify-kyc'); setError(null); }} className="btn-outline btn-sm"><BadgeCheck className="h-3.5 w-3.5" /> Verify KYC</button>
              ) : null}
              {selected && !selected.emailVerifiedAt ? (
                <button type="button" onClick={() => { setAction('verify-email'); setError(null); }} className="btn-outline btn-sm"><BadgeCheck className="h-3.5 w-3.5" /> Verify email</button>
              ) : null}
            </div>
          ) : null}

          {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}
        </div>
      </Modal>
    </div>
  );
}
