'use client';

import { useCallback, useEffect, useState } from 'react';
import { Building2, Check, Copy, ExternalLink, Globe2, KeyRound, Plus, Users } from 'lucide-react';
import { api, ApiClientError, copyToClipboard, formatNairaClient } from '@/lib/client';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal } from '@/components/ui';
import { useToast } from '@/components/toast';

interface TenantRow {
  id: string;
  name: string;
  slug: string;
  domain: string | null;
  status: string;
  apiMode: string;
  primaryColor: string;
  isPlatform: boolean;
  userCount: number;
  txCount: number;
  volume: number;
  walletFloat: number;
  createdAt: string;
}

export function TenantsClient() {
  const { toast } = useToast();
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [form, setForm] = useState({
    name: '',
    slug: '',
    domain: '',
    primaryColor: '#0F766E',
    accentColor: '#F59E0B',
    adminEmail: '',
    adminFirstName: '',
    adminLastName: '',
    adminPhone: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ tenants: TenantRow[] }>('/api/admin/tenants');
      setTenants(data.tenants);
    } catch (err) {
      toast({ title: 'Could not load tenants', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void load(); }, [load]);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ admin: { email: string; temporaryPassword: string } }>('/api/admin/tenants', {
        method: 'POST',
        json: { ...form, domain: form.domain || undefined, adminPhone: form.adminPhone || undefined },
      });
      setCreated({ email: data.admin.email, password: data.admin.temporaryPassword });
      setOpen(false);
      setForm({ name: '', slug: '', domain: '', primaryColor: '#0F766E', accentColor: '#F59E0B', adminEmail: '', adminFirstName: '', adminLastName: '', adminPhone: '' });
      void load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not create tenant');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-[11.5px] text-ink-500">{tenants.length} brands on this platform.</p>
        <Button size="sm" onClick={() => { setOpen(true); setError(null); }}><Plus className="h-3.5 w-3.5" /> New tenant</Button>
      </div>

      {loading ? <div className="grid gap-3 md:grid-cols-2">{[0, 1].map((i) => <div key={i} className="skeleton h-40" />)}</div> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {tenants.map((tenant) => (
            <div key={tenant.id} className="card overflow-hidden">
              <div className="h-1.5" style={{ background: tenant.primaryColor }} />
              <div className="p-4">
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-2">
                    <span className="grid h-9 w-9 place-items-center rounded-xl" style={{ background: `${tenant.primaryColor}18`, color: tenant.primaryColor }}><Building2 className="h-4 w-4" /></span>
                    <div>
                      <p className="font-display text-[13.5px] font-bold text-ink-900">{tenant.name}</p>
                      <p className="text-[10px] text-ink-400">{tenant.slug}{tenant.domain ? ` · ${tenant.domain}` : ''}</p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {tenant.isPlatform ? <span className="badge !text-[9px] badge-brand">platform</span> : null}
                    <span className={cn('badge !text-[9px]', tenant.status === 'ACTIVE' ? 'badge-success' : 'badge-neutral')}>{tenant.status.toLowerCase()}</span>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-ink-50 py-1.5"><p className="text-[13px] font-extrabold text-ink-900">{tenant.userCount}</p><p className="text-[8.5px] uppercase tracking-wider text-ink-400">users</p></div>
                  <div className="rounded-lg bg-ink-50 py-1.5"><p className="text-[13px] font-extrabold text-ink-900">{tenant.txCount}</p><p className="text-[8.5px] uppercase tracking-wider text-ink-400">orders</p></div>
                  <div className="rounded-lg bg-ink-50 py-1.5"><p className="text-[13px] font-extrabold text-ink-900">{formatNairaClient(tenant.volume, true)}</p><p className="text-[8.5px] uppercase tracking-wider text-ink-400">volume</p></div>
                </div>
                <div className="mt-2 flex items-center justify-between text-[10px] text-ink-400">
                  <span>Float {formatNairaClient(tenant.walletFloat)}</span>
                  <span>{tenant.apiMode.toLowerCase()}</span>
                </div>
                <div className="mt-3 flex gap-1.5">
                  <a href={`/?tenant=${tenant.slug}`} target="_blank" rel="noreferrer" className="btn-outline btn-sm flex-1"><Globe2 className="h-3.5 w-3.5" /> Visit site</a>
                  <a href={`/login?tenant=${tenant.slug}`} target="_blank" rel="noreferrer" className="btn-ghost btn-sm"><ExternalLink className="h-3.5 w-3.5" /> Admin login</a>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="card mt-5 p-5">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-brand-700" />
          <p className="text-[13px] font-bold text-ink-900">How multi-tenancy works</p>
        </div>
        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-500">
          Each brand has isolated users, wallets, transactions, providers, catalogue, referral rates and WhatsApp configuration. Resolve a brand by domain, subdomain,
          <span className="font-mono"> /t/&lt;slug&gt;</span> or <span className="font-mono">?tenant=&lt;slug&gt;</span>. New tenants are cloned from the platform catalogue; connect their live VTU provider before selling.
        </p>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Create a new tenant"
        description="A fresh brand with its own admin, wallet float and isolated data."
        size="lg"
        footer={<><Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button><Button onClick={create} loading={busy}>Create tenant</Button></>}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Business name" htmlFor="t-name"><Input id="t-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Slug" htmlFor="t-slug" hint="Used in URLs and subdomains"><Input id="t-slug" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} /></Field>
          <Field label="Custom domain" htmlFor="t-domain" hint="Optional — add a CNAME to this app"><Input id="t-domain" value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} placeholder="app.brand.com" /></Field>
          <Field label="Brand colour" htmlFor="t-color"><input id="t-color" type="color" value={form.primaryColor} onChange={(e) => setForm({ ...form, primaryColor: e.target.value })} className="h-10 w-full rounded-lg border border-ink-200" /></Field>
          <Field label="Admin email" htmlFor="t-email" className="sm:col-span-2"><Input id="t-email" type="email" value={form.adminEmail} onChange={(e) => setForm({ ...form, adminEmail: e.target.value })} /></Field>
          <Field label="Admin first name" htmlFor="t-first"><Input id="t-first" value={form.adminFirstName} onChange={(e) => setForm({ ...form, adminFirstName: e.target.value })} /></Field>
          <Field label="Admin last name" htmlFor="t-last"><Input id="t-last" value={form.adminLastName} onChange={(e) => setForm({ ...form, adminLastName: e.target.value })} /></Field>
          <Field label="Admin phone" htmlFor="t-phone" className="sm:col-span-2"><Input id="t-phone" value={form.adminPhone} onChange={(e) => setForm({ ...form, adminPhone: e.target.value })} placeholder="08031234567" /></Field>
        </div>
        {error ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}
      </Modal>

      <Modal
        open={Boolean(created)}
        onClose={() => setCreated(null)}
        title="Tenant created"
        description="Share these credentials securely — the password is shown once."
        footer={<Button onClick={() => setCreated(null)}>Done</Button>}
      >
        {created ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Admin login</p>
              <p className="mt-1 font-mono text-[13px] font-bold text-ink-900">{created.email}</p>
              <p className="font-mono text-[14px] font-bold text-ink-900">{created.password}</p>
            </div>
            <Button variant="outline" className="w-full" onClick={async () => { await copyToClipboard(`${created.email} / ${created.password}`); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy credentials'}
            </Button>
            <p className="flex items-start gap-1.5 text-[10.5px] text-ink-500"><KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0" /> The admin should change this password immediately after first login.</p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
