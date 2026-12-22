'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  Check,
  KeyRound,
  Laptop,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  ShieldCheck,
  Smartphone,
  UserRound,
} from 'lucide-react';
import { api, ApiClientError, formatDateClient } from '@/lib/client';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Select, Textarea } from '@/components/ui';
import { useToast } from '@/components/toast';
import { NIGERIAN_STATES } from '@/lib/constants';

export interface SessionView {
  id: string;
  platform: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string | null;
  current: boolean;
}

export interface ProfileUser {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  notifyEmail: boolean;
  notifySms: boolean;
  notifyPush: boolean;
  notifyWhatsapp: boolean;
  shippingName: string | null;
  shippingPhone: string | null;
  shippingStreet: string | null;
  shippingCity: string | null;
  shippingState: string | null;
  hasPin: boolean;
  createdAt: string;
  kycStatus: string;
}

const TABS = [
  { id: 'personal', label: 'Personal details', icon: UserRound },
  { id: 'security', label: 'Security', icon: Lock },
  { id: 'sessions', label: 'Devices & sessions', icon: Laptop },
  { id: 'notifications', label: 'Notifications', icon: Bell },
] as const;

type TabId = (typeof TABS)[number]['id'];

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn('relative h-5 w-9 shrink-0 rounded-full transition', checked ? 'bg-brand' : 'bg-ink-200')}
      aria-label={label}
    >
      <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
    </button>
  );
}

export function ProfileTabs({ user, sessions }: { user: ProfileUser; sessions: SessionView[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [tab, setTab] = useState<TabId>('personal');

  const [firstName, setFirstName] = useState(user.firstName);
  const [lastName, setLastName] = useState(user.lastName);
  const [prefs, setPrefs] = useState({
    notifyEmail: user.notifyEmail,
    notifySms: user.notifySms,
    notifyPush: user.notifyPush,
    notifyWhatsapp: user.notifyWhatsapp,
  });
  const [shipping, setShipping] = useState({
    name: user.shippingName ?? `${user.firstName} ${user.lastName}`.trim(),
    phone: user.shippingPhone ?? user.phone,
    street: user.shippingStreet ?? '',
    city: user.shippingCity ?? '',
    state: user.shippingState ?? '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinPassword, setPinPassword] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  const [revoking, setRevoking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function saveProfile() {
    setSavingProfile(true);
    setError(null);
    try {
      await api('/api/auth/profile', {
        method: 'PATCH',
        json: {
          firstName,
          lastName,
          phone: user.phone,
          ...prefs,
          shippingName: shipping.name,
          shippingPhone: shipping.phone,
          shippingStreet: shipping.street,
          shippingCity: shipping.city,
          shippingState: shipping.state,
        },
      });
      toast({ title: 'Profile updated', tone: 'success' });
      router.refresh();
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Could not update your profile';
      setError(message);
      toast({ title: 'Update failed', description: message, tone: 'error' });
    } finally {
      setSavingProfile(false);
    }
  }

  async function savePassword(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match');
      return;
    }
    setSavingPassword(true);
    try {
      await api('/api/auth/change-password', { method: 'POST', json: { currentPassword, newPassword } });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast({ title: 'Password changed', description: 'Other devices have been signed out.', tone: 'success' });
      router.refresh();
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Could not change your password';
      setError(message);
      toast({ title: 'Password change failed', description: message, tone: 'error' });
    } finally {
      setSavingPassword(false);
    }
  }

  async function savePin(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (pin !== pinConfirm) {
      setError('PINs do not match');
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setError('Transaction PIN must be 4 digits');
      return;
    }
    setSavingPin(true);
    try {
      await api('/api/auth/transaction-pin', { method: 'POST', json: { pin, currentPassword: pinPassword } });
      setPin('');
      setPinConfirm('');
      setPinPassword('');
      toast({ title: user.hasPin ? 'Transaction PIN updated' : 'Transaction PIN created', tone: 'success' });
      router.refresh();
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Could not save your PIN';
      setError(message);
      toast({ title: 'PIN update failed', description: message, tone: 'error' });
    } finally {
      setSavingPin(false);
    }
  }

  async function revokeOthers() {
    setRevoking(true);
    try {
      await api('/api/auth/sessions', { method: 'DELETE' });
      toast({ title: 'Other devices signed out', tone: 'success' });
      router.refresh();
    } finally {
      setRevoking(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
      <nav className="no-scrollbar flex gap-1.5 overflow-x-auto lg:flex-col">
        {TABS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setError(null);
              }}
              className={cn(
                'flex shrink-0 items-center gap-2 rounded-xl px-3 py-2.5 text-[12px] font-semibold transition',
                tab === item.id ? 'bg-ink-900 text-white' : 'bg-white text-ink-600 hover:bg-ink-100',
              )}
            >
              <Icon className="h-4 w-4" /> {item.label}
            </button>
          );
        })}
      </nav>

      <div className="card p-5">
        {tab === 'personal' ? (
          <div className="space-y-4">
            <div>
              <p className="font-display text-[16px] font-bold text-ink-900">Personal details</p>
              <p className="text-[11.5px] text-ink-500">Keep your name up to date — it must match your KYC record.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="First name" htmlFor="firstName"><Input id="firstName" value={firstName} onChange={(e) => setFirstName(e.target.value)} /></Field>
              <Field label="Last name" htmlFor="lastName"><Input id="lastName" value={lastName} onChange={(e) => setLastName(e.target.value)} /></Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Email address" htmlFor="email" hint="Contact support to change your email"><Input id="email" value={user.email} disabled /></Field>
              <Field label="Phone number" htmlFor="phone" hint="Used for the WhatsApp bot"><Input id="phone" value={user.phone} disabled /></Field>
            </div>

            <div className="border-t border-ink-200 pt-4">
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 text-brand-700" />
                <div>
                  <p className="font-display text-[14px] font-bold text-ink-900">Shipping address</p>
                  <p className="text-[11.5px] text-ink-500">Used to prefill delivery details when you order a shipped product from the store.</p>
                </div>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Recipient name" htmlFor="ship-name">
                  <Input id="ship-name" value={shipping.name} onChange={(e) => setShipping({ ...shipping, name: e.target.value })} placeholder="Full name" />
                </Field>
                <Field label="Delivery phone" htmlFor="ship-phone">
                  <Input id="ship-phone" type="tel" inputMode="tel" value={shipping.phone} onChange={(e) => setShipping({ ...shipping, phone: e.target.value })} placeholder="08031234567" />
                </Field>
                <Field label="Street address" htmlFor="ship-street" className="sm:col-span-2">
                  <Textarea id="ship-street" rows={2} value={shipping.street} onChange={(e) => setShipping({ ...shipping, street: e.target.value })} placeholder="House number, street, area, landmark" />
                </Field>
                <Field label="City / town" htmlFor="ship-city">
                  <Input id="ship-city" value={shipping.city} onChange={(e) => setShipping({ ...shipping, city: e.target.value })} placeholder="Kano" />
                </Field>
                <Field label="State" htmlFor="ship-state">
                  <Select id="ship-state" value={shipping.state} onChange={(e) => setShipping({ ...shipping, state: e.target.value })}>
                    <option value="">Select state</option>
                    {NIGERIAN_STATES.map((state) => <option key={state} value={state}>{state}</option>)}
                  </Select>
                </Field>
              </div>
            </div>

            <div className="rounded-xl bg-ink-50 p-3 text-[11px] text-ink-500">
              Account created {formatDateClient(user.createdAt)} · KYC {user.kycStatus.toLowerCase()}
            </div>
            {error ? <p className="text-[12px] font-medium text-rose-600">{error}</p> : null}
            <Button onClick={saveProfile} loading={savingProfile}><Check className="h-4 w-4" /> Save changes</Button>
          </div>
        ) : null}

        {tab === 'security' ? (
          <div className="space-y-6">
            <div>
              <p className="font-display text-[16px] font-bold text-ink-900">Password</p>
              <p className="text-[11.5px] text-ink-500">Use at least 8 characters with letters and numbers.</p>
              <form onSubmit={savePassword} className="mt-3 space-y-3">
                <Field label="Current password" htmlFor="cur"><Input id="cur" type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" /></Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="New password" htmlFor="new"><Input id="new" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" /></Field>
                  <Field label="Confirm new password" htmlFor="confirm"><Input id="confirm" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" /></Field>
                </div>
                {error ? <p className="text-[12px] font-medium text-rose-600">{error}</p> : null}
                <Button type="submit" loading={savingPassword}><KeyRound className="h-4 w-4" /> Update password</Button>
              </form>
            </div>

            <div id="transaction-pin" className="scroll-mt-24 border-t border-ink-100 pt-5">
              <div className="flex items-center gap-2">
                <p className="font-display text-[16px] font-bold text-ink-900">Transaction PIN</p>
                <span className={cn('badge', user.hasPin ? 'badge-success' : 'badge-warning')}>{user.hasPin ? 'Set' : 'Not set'}</span>
              </div>
              <p className="text-[11.5px] text-ink-500">An extra 4-digit check for purchases and withdrawals.</p>
              <form onSubmit={savePin} className="mt-3 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="New 4-digit PIN" htmlFor="pin"><Input id="pin" type="password" inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></Field>
                  <Field label="Confirm PIN" htmlFor="pin2"><Input id="pin2" type="password" inputMode="numeric" maxLength={4} value={pinConfirm} onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ''))} /></Field>
                </div>
                <Field label="Account password" htmlFor="pinpass"><Input id="pinpass" type="password" value={pinPassword} onChange={(e) => setPinPassword(e.target.value)} autoComplete="current-password" /></Field>
                <Button type="submit" variant="dark" loading={savingPin}><ShieldCheck className="h-4 w-4" /> {user.hasPin ? 'Change PIN' : 'Create PIN'}</Button>
              </form>
            </div>
          </div>
        ) : null}

        {tab === 'sessions' ? (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-display text-[16px] font-bold text-ink-900">Devices & sessions</p>
                <p className="text-[11.5px] text-ink-500">Sessions stay signed in for 30 days and renew quietly while you use the app.</p>
              </div>
              <Button variant="outline" size="sm" onClick={revokeOthers} loading={revoking} icon={!revoking ? <LogOut className="h-3.5 w-3.5" /> : undefined}>
                Sign out other devices
              </Button>
            </div>
            <div className="mt-4 divide-y divide-ink-100">
              {sessions.map((session) => (
                <div key={session.id} className="flex items-center gap-3 py-3">
                  <span className={cn('grid h-9 w-9 place-items-center rounded-xl', session.current ? 'bg-brand-50 text-brand-700' : 'bg-ink-100 text-ink-500')}>
                    {session.platform === 'ANDROID' || session.platform === 'IOS' ? <Smartphone className="h-4 w-4" /> : <Laptop className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold text-ink-900">
                      {session.platform.toLowerCase()} {session.current ? <span className="ml-1 badge badge-success !py-0 !text-[9px]">This device</span> : null}
                    </p>
                    <p className="truncate text-[10.5px] text-ink-400">{session.userAgent ?? 'Unknown device'} · {session.ip ?? '—'}</p>
                  </div>
                  <p className="shrink-0 text-[10px] text-ink-400">{formatDateClient(session.lastSeenAt ?? session.createdAt)}</p>
                </div>
              ))}
              {sessions.length === 0 ? <p className="py-4 text-[12px] text-ink-500">No active sessions found.</p> : null}
            </div>
          </div>
        ) : null}

        {tab === 'notifications' ? (
          <div>
            <p className="font-display text-[16px] font-bold text-ink-900">Notification preferences</p>
            <p className="text-[11.5px] text-ink-500">Choose how we reach you about transactions and account activity.</p>
            <div className="mt-4 divide-y divide-ink-100">
              {([
                ['notifyEmail', 'Email', 'Receipts and account updates'],
                ['notifySms', 'SMS', 'Critical alerts and OTPs'],
                ['notifyPush', 'Push', 'Instant alerts on this device'],
                ['notifyWhatsapp', 'WhatsApp', 'Transaction confirmations on WhatsApp'],
              ] as const).map(([key, label, hint]) => (
                <div key={key} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-[12.5px] font-semibold text-ink-900">{label}</p>
                    <p className="text-[10.5px] text-ink-400">{hint}</p>
                  </div>
                  <Toggle
                    checked={prefs[key]}
                    label={label}
                    onChange={(value) => setPrefs((current) => ({ ...current, [key]: value }))}
                  />
                </div>
              ))}
            </div>
            <Button onClick={saveProfile} loading={savingProfile} className="mt-4"><Check className="h-4 w-4" /> Save preferences</Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
