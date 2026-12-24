'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  KeyRound,
  Loader2,
  Lock,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  ShieldCheck,
  UserCog,
  UserPlus,
} from 'lucide-react';
import { api, ApiClientError } from '@/lib/client';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal } from '@/components/ui';
import { useToast } from '@/components/toast';
import { DEFAULT_STAFF_PERMISSIONS, STAFF_PERMISSIONS, type StaffPermission } from '@/lib/permissions';

interface StaffMember {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  status: string;
  permissions: StaffPermission[];
  lastLoginAt: string | null;
  createdAt: string;
}

interface Candidate {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  status: string;
  kycStatus: string;
  createdAt: string;
}

type Editor = 'create' | 'promote' | 'permissions' | 'password' | 'suspend' | 'activate' | null;

const GROUPS = [...new Set(STAFF_PERMISSIONS.map((item) => item.group))];

export function StaffClient() {
  const { toast } = useToast();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState<Editor>(null);
  const [selected, setSelected] = useState<StaffMember | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [permissions, setPermissions] = useState<StaffPermission[]>([...DEFAULT_STAFF_PERMISSIONS]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [candidateQuery, setCandidateQuery] = useState('');
  const [candidateLoading, setCandidateLoading] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ staff: StaffMember[]; canManage: boolean }>('/api/admin/staff');
      setStaff(data.staff);
      setCanManage(data.canManage);
    } catch (err) {
      toast({
        title: 'Could not load staff',
        description: err instanceof ApiClientError ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  function resetForm() {
    setFirstName('');
    setLastName('');
    setEmail('');
    setPhone('');
    setPassword('');
    setPermissions([...DEFAULT_STAFF_PERMISSIONS]);
    setError(null);
  }

  function openCreate() {
    resetForm();
    setSelected(null);
    setEditor('create');
  }

  async function loadCandidates(query = candidateQuery) {
    setCandidateLoading(true);
    try {
      const data = await api<{ candidates: Candidate[] }>(
        `/api/admin/staff/candidates?q=${encodeURIComponent(query.trim())}`,
      );
      setCandidates(data.candidates);
    } catch (err) {
      toast({
        title: 'Could not load customers',
        description: err instanceof ApiClientError ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setCandidateLoading(false);
    }
  }

  function openPromote() {
    resetForm();
    setSelected(null);
    setSelectedCandidate(null);
    setCandidateQuery('');
    setCandidates([]);
    setEditor('promote');
    void loadCandidates('');
  }

  function openPermissions(member: StaffMember) {
    setSelected(member);
    setPermissions([...member.permissions]);
    setError(null);
    setEditor('permissions');
  }

  function openPassword(member: StaffMember) {
    setSelected(member);
    setPassword('');
    setError(null);
    setEditor('password');
  }

  function openStatus(member: StaffMember) {
    setSelected(member);
    setError(null);
    setEditor(member.status === 'ACTIVE' ? 'suspend' : 'activate');
  }

  function togglePermission(permission: StaffPermission) {
    setPermissions((current) =>
      current.includes(permission) ? current.filter((item) => item !== permission) : [...current, permission],
    );
  }

  function close() {
    if (busy) return;
    setEditor(null);
    setSelected(null);
    setSelectedCandidate(null);
    setError(null);
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (editor === 'create') {
        await api('/api/admin/staff', {
          method: 'POST',
          json: {
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            email: email.trim(),
            phone: phone.trim(),
            password,
            permissions,
          },
        });
        toast({ title: 'Staff account created', tone: 'success' });
      } else if (editor === 'promote') {
        if (!selectedCandidate) throw new Error('Select a customer first');
        await api('/api/admin/staff/promote', {
          method: 'POST',
          json: { userId: selectedCandidate.id, permissions },
        });
        toast({
          title: 'Customer promoted to staff',
          description: `${selectedCandidate.firstName} ${selectedCandidate.lastName} can now sign in to the admin console.`,
          tone: 'success',
        });
      } else if (selected && editor === 'permissions') {
        await api(`/api/admin/staff/${selected.id}`, {
          method: 'PATCH',
          json: { action: 'permissions', permissions },
        });
        toast({ title: 'Permissions updated', tone: 'success' });
      } else if (selected && editor === 'password') {
        await api(`/api/admin/staff/${selected.id}`, {
          method: 'PATCH',
          json: { action: 'reset-password', password },
        });
        toast({ title: 'Password reset', tone: 'success' });
      } else if (selected && (editor === 'suspend' || editor === 'activate')) {
        await api(`/api/admin/staff/${selected.id}`, {
          method: 'PATCH',
          json: { action: editor },
        });
        toast({ title: editor === 'suspend' ? 'Staff account suspended' : 'Staff account reactivated', tone: 'success' });
      }
      setEditor(null);
      setSelected(null);
      setSelectedCandidate(null);
      setError(null);
      resetForm();
      void load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  const canSubmit =
    editor === 'create'
      ? Boolean(
          firstName.trim() &&
            lastName.trim() &&
            email.trim() &&
            phone.trim() &&
            password.length >= 8 &&
            permissions.length > 0,
        )
      : editor === 'promote'
        ? Boolean(selectedCandidate && permissions.length > 0)
        : editor === 'permissions'
        ? permissions.length > 0
        : editor === 'password'
          ? password.length >= 8
          : true;

  const title =
    editor === 'create'
      ? 'Add staff account'
      : editor === 'promote'
        ? 'Promote an existing customer'
        : editor === 'permissions'
        ? 'Assign permissions'
        : editor === 'password'
          ? 'Reset password'
          : editor === 'suspend'
            ? 'Suspend staff account'
            : editor === 'activate'
              ? 'Reactivate staff account'
              : '';

  return (
    <div>
      <div className="card mb-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700">
            <UserCog className="h-5 w-5" />
          </span>
          <div>
            <p className="text-[13px] font-bold text-ink-900">Staff accounts</p>
            <p className="mt-0.5 max-w-[560px] text-[11.5px] leading-relaxed text-ink-500">
              Create a separate login for each team member and tick only the admin sections they need. Admins and
              platform owners always have full access.
            </p>
          </div>
        </div>
        {canManage ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={openPromote}>
              <UserPlus className="h-4 w-4" /> Promote customer
            </Button>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Add staff
            </Button>
          </div>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-ink-100 px-3 py-2 text-[10.5px] font-semibold text-ink-500">
            <Lock className="h-3.5 w-3.5" /> View only
          </span>
        )}
      </div>

      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
          <p className="text-[12.5px] font-bold text-ink-900">Team</p>
          <p className="text-[11px] text-ink-400">{staff.length} staff</p>
        </div>
        {loading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-14" />
            ))}
          </div>
        ) : staff.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <UserCog className="mx-auto h-8 w-8 text-ink-300" />
            <p className="mt-2 text-[12.5px] font-semibold text-ink-700">No staff accounts yet</p>
            <p className="mt-1 text-[11px] text-ink-400">
              Add a staff login so your team can work without sharing the owner password.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Staff member</th>
                  <th>Access</th>
                  <th>Status</th>
                  <th>Last sign-in</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <p className="font-semibold text-ink-900">
                        {member.firstName} {member.lastName}
                      </p>
                      <p className="text-[10px] text-ink-400">
                        {member.email} · {member.phone}
                      </p>
                    </td>
                    <td>
                      <div className="flex max-w-[290px] flex-wrap gap-1">
                        {member.permissions.length === 0 ? (
                          <span className="badge badge-neutral !text-[9px]">no access</span>
                        ) : (
                          member.permissions.slice(0, 4).map((permission) => {
                            const item = STAFF_PERMISSIONS.find((entry) => entry.key === permission);
                            return (
                              <span key={permission} className="badge badge-neutral !text-[9px]">
                                {item?.label ?? permission}
                              </span>
                            );
                          })
                        )}
                        {member.permissions.length > 4 ? (
                          <span className="badge badge-neutral !text-[9px]">+{member.permissions.length - 4}</span>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      <span
                        className={cn(
                          'badge !text-[9px]',
                          member.status === 'ACTIVE' ? 'badge-success' : 'badge-danger',
                        )}
                      >
                        {member.status.toLowerCase()}
                      </span>
                    </td>
                    <td className="whitespace-nowrap text-[10.5px] text-ink-500">
                      {member.lastLoginAt ? formatDateTime(member.lastLoginAt) : 'Never'}
                    </td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          title="Edit permissions"
                          onClick={() => openPermissions(member)}
                          disabled={!canManage}
                          className="grid h-7 w-7 place-items-center rounded-lg text-brand-700 hover:bg-brand-50 disabled:opacity-40"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Reset password"
                          onClick={() => openPassword(member)}
                          disabled={!canManage}
                          className="grid h-7 w-7 place-items-center rounded-lg text-ink-500 hover:bg-ink-100 disabled:opacity-40"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title={member.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                          onClick={() => openStatus(member)}
                          disabled={!canManage}
                          className={cn(
                            'grid h-7 w-7 place-items-center rounded-lg disabled:opacity-40',
                            member.status === 'ACTIVE'
                              ? 'text-rose-600 hover:bg-rose-50'
                              : 'text-emerald-600 hover:bg-emerald-50',
                          )}
                        >
                          {member.status === 'ACTIVE' ? (
                            <PauseCircle className="h-3.5 w-3.5" />
                          ) : (
                            <PlayCircle className="h-3.5 w-3.5" />
                          )}
                        </button>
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
        open={Boolean(editor)}
        onClose={close}
        title={title}
        description={
          editor === 'promote'
            ? 'Give an existing customer admin access without creating a second login. Their wallet, orders and profile stay unchanged.'
            : selected
              ? `${selected.firstName} ${selected.lastName} · ${selected.email}`
              : 'They sign in at the normal login page with this email and password.'
        }
        footer={
          <>
            <Button variant="outline" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button
              onClick={submit}
              loading={busy}
              disabled={!canSubmit}
              variant={editor === 'suspend' ? 'danger' : 'primary'}
            >
              {editor === 'create' ? 'Create staff account' : editor === 'promote' ? 'Promote to staff' : 'Save changes'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {editor === 'create' ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="First name" htmlFor="staff-first">
                  <Input id="staff-first" value={firstName} onChange={(event) => setFirstName(event.target.value)} />
                </Field>
                <Field label="Last name" htmlFor="staff-last">
                  <Input id="staff-last" value={lastName} onChange={(event) => setLastName(event.target.value)} />
                </Field>
              </div>
              <Field label="Email address" htmlFor="staff-email" hint="They use this to sign in">
                <Input
                  id="staff-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="name@yourbusiness.com"
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Phone number" htmlFor="staff-phone">
                  <Input
                    id="staff-phone"
                    inputMode="tel"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="08012345678"
                  />
                </Field>
                <Field label="Temporary password" htmlFor="staff-password" hint="At least 8 characters">
                  <Input
                    id="staff-password"
                    type="text"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Share it privately"
                  />
                </Field>
              </div>
            </>
          ) : null}

          {editor === 'promote' ? (
            <div className="space-y-2">
              <div className="flex gap-2">
                <Input
                  value={candidateQuery}
                  onChange={(event) => setCandidateQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      void loadCandidates();
                    }
                  }}
                  placeholder="Search customer by name, email or phone"
                />
                <Button variant="outline" onClick={() => void loadCandidates()} loading={candidateLoading} type="button">
                  <Search className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="max-h-[220px] overflow-y-auto rounded-xl border border-ink-200 scrollbar-thin">
                {candidateLoading ? (
                  <p className="px-3 py-4 text-center text-[11.5px] text-ink-400">Loading customers…</p>
                ) : candidates.length === 0 ? (
                  <p className="px-3 py-4 text-center text-[11.5px] text-ink-400">
                    No customer accounts found. Try a different name, email or phone.
                  </p>
                ) : (
                  candidates.map((candidate) => {
                    const active = selectedCandidate?.id === candidate.id;
                    return (
                      <button
                        key={candidate.id}
                        type="button"
                        onClick={() => setSelectedCandidate(candidate)}
                        className={cn(
                          'flex w-full items-center justify-between gap-3 border-b border-ink-100 px-3 py-2 text-left last:border-0',
                          active ? 'bg-brand-50' : 'hover:bg-ink-50',
                        )}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-[12px] font-semibold text-ink-900">
                            {candidate.firstName} {candidate.lastName}
                          </span>
                          <span className="block truncate text-[10.5px] text-ink-400">
                            {candidate.email} · {candidate.phone}
                          </span>
                        </span>
                        <span className={cn('badge !text-[9px]', candidate.kycStatus === 'VERIFIED' ? 'badge-success' : 'badge-neutral')}>
                          {candidate.kycStatus === 'VERIFIED' ? 'verified' : candidate.kycStatus.toLowerCase()}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
              {selectedCandidate ? (
                <p className="rounded-lg bg-brand-50 px-3 py-2 text-[11px] text-brand-900">
                  Promoting <strong>{selectedCandidate.firstName} {selectedCandidate.lastName}</strong>. They keep their
                  existing password and sign in at the same login page.
                </p>
              ) : null}
            </div>
          ) : null}

          {editor === 'password' ? (
            <Field label="New password" htmlFor="staff-new-password" hint="At least 8 characters">
              <Input
                id="staff-new-password"
                type="text"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>
          ) : null}

          {editor === 'suspend' ? (
            <p className="text-[12px] leading-relaxed text-ink-600">
              They will be signed out and cannot access the admin console until you reactivate the account.
            </p>
          ) : null}
          {editor === 'activate' ? (
            <p className="text-[12px] leading-relaxed text-ink-600">
              Restore this staff member&apos;s access with the permissions already assigned.
            </p>
          ) : null}

          {editor === 'create' || editor === 'promote' || editor === 'permissions' ? (
            <div className="rounded-xl border border-ink-200">
              <div className="flex items-center justify-between border-b border-ink-100 px-3 py-2">
                <p className="text-[11.5px] font-bold text-ink-900">Admin sections</p>
                <p className="text-[10px] text-ink-400">{permissions.length} selected</p>
              </div>
              <div className="max-h-[310px] space-y-3 overflow-y-auto p-3 scrollbar-thin">
                {GROUPS.map((group) => (
                  <div key={group}>
                    <p className="mb-1.5 text-[9px] font-bold uppercase tracking-[0.16em] text-ink-400">{group}</p>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {STAFF_PERMISSIONS.filter((item) => item.group === group).map((permission) => {
                        const checked = permissions.includes(permission.key);
                        return (
                          <button
                            key={permission.key}
                            type="button"
                            onClick={() => togglePermission(permission.key)}
                            className={cn(
                              'flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[11.5px] transition',
                              checked
                                ? 'border-brand-300 bg-brand-50 text-brand-900'
                                : 'border-ink-200 bg-white text-ink-600 hover:bg-ink-50',
                            )}
                          >
                            <span
                              className={cn(
                                'grid h-4 w-4 shrink-0 place-items-center rounded border',
                                checked ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300',
                              )}
                            >
                              {checked ? <Check className="h-3 w-3" /> : null}
                            </span>
                            {permission.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}
          {busy ? (
            <p className="flex items-center gap-1.5 text-[10.5px] text-ink-400">
              <Loader2 className="h-3 w-3 animate-spin" /> Working…
            </p>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
