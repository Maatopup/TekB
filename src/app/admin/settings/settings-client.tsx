'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, ImageIcon, Palette, Save, ShieldAlert, Trash2, Upload } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client';
import { Button, Field, Input, Select } from '@/components/ui';
import { useToast } from '@/components/toast';

export interface TenantSettingsView {
  name: string;
  legalName: string | null;
  tagline: string | null;
  description: string | null;
  primaryColor: string;
  accentColor: string;
  logoUrl: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  whatsappNumber: string | null;
  kycRequiredForFunding: boolean;
  storefrontEnabled: boolean;
  referralEnabled: boolean;
  whatsappEnabled: boolean;
  maintenanceMode: boolean;
  apiMode: string;
  settings: {
    fees?: { fundingFeeBps?: number; minFunding?: number; maxFunding?: number };
    limits?: { dailySpend?: number; singleTransaction?: number };
    airtimeDiscountBps?: number;
    pinDiscountBps?: number;
    supportHours?: string;
    seo?: { title?: string; description?: string };
  };
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-ink-100 py-3 last:border-0">
      <div>
        <p className="text-[12.5px] font-semibold text-ink-900">{label}</p>
        {hint ? <p className="text-[10.5px] text-ink-400">{hint}</p> : null}
      </div>
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className={`relative h-5 w-9 shrink-0 rounded-full transition ${checked ? 'bg-brand' : 'bg-ink-200'}`} aria-label={label}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
    </div>
  );
}

export function SettingsClient({ tenant }: { tenant: TenantSettingsView }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(tenant.logoUrl);
  const [logoBusy, setLogoBusy] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({
    name: tenant.name,
    legalName: tenant.legalName ?? '',
    tagline: tenant.tagline ?? '',
    description: tenant.description ?? '',
    primaryColor: tenant.primaryColor,
    accentColor: tenant.accentColor,
    supportEmail: tenant.supportEmail ?? '',
    supportPhone: tenant.supportPhone ?? '',
    whatsappNumber: tenant.whatsappNumber ?? '',
    kycRequiredForFunding: tenant.kycRequiredForFunding,
    storefrontEnabled: tenant.storefrontEnabled,
    referralEnabled: tenant.referralEnabled,
    whatsappEnabled: tenant.whatsappEnabled,
    maintenanceMode: tenant.maintenanceMode,
    apiMode: tenant.apiMode,
    fundingFee: String((tenant.settings.fees?.fundingFeeBps ?? 0) / 100),
    minFunding: String((tenant.settings.fees?.minFunding ?? 0) / 100),
    maxFunding: String((tenant.settings.fees?.maxFunding ?? 0) / 100),
    dailySpend: String((tenant.settings.limits?.dailySpend ?? 0) / 100),
    singleTransaction: String((tenant.settings.limits?.singleTransaction ?? 0) / 100),
    airtimeDiscount: String((tenant.settings.airtimeDiscountBps ?? 0) / 100),
    pinDiscount: String((tenant.settings.pinDiscountBps ?? 0) / 100),
    supportHours: tenant.settings.supportHours ?? '',
    seoTitle: tenant.settings.seo?.title ?? '',
    seoDescription: tenant.settings.seo?.description ?? '',
  });

  async function uploadLogo(file: File) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Logo must be a PNG, JPG or WebP image');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Logo must be 2 MB or smaller');
      return;
    }

    setLogoBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.append('file', file);
      const result = await api<{ logoUrl: string }>('/api/admin/settings/logo', {
        method: 'POST',
        body,
      });
      setLogoUrl(result.logoUrl);
      toast({ title: 'Logo updated', description: 'Your new logo is live across the platform.', tone: 'success' });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not upload the logo');
    } finally {
      setLogoBusy(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  }

  async function removeLogo() {
    if (!window.confirm('Remove the uploaded logo and go back to the letter mark?')) return;
    setLogoBusy(true);
    setError(null);
    try {
      await api('/api/admin/settings/logo', { method: 'DELETE' });
      setLogoUrl(null);
      toast({ title: 'Logo removed', description: 'The default letter mark is back in place.', tone: 'success' });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not remove the logo');
    } finally {
      setLogoBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const saved = await api<{
        tenant: { name: string; legalName: string | null; tagline: string | null; description: string | null };
        settings: TenantSettingsView['settings'];
      }>('/api/admin/settings', {
        method: 'PATCH',
        json: {
          name: form.name,
          tagline: form.tagline,
          description: form.description,
          primaryColor: form.primaryColor,
          accentColor: form.accentColor,
          supportEmail: form.supportEmail,
          supportPhone: form.supportPhone,
          whatsappNumber: form.whatsappNumber,
          kycRequiredForFunding: form.kycRequiredForFunding,
          storefrontEnabled: form.storefrontEnabled,
          referralEnabled: form.referralEnabled,
          whatsappEnabled: form.whatsappEnabled,
          maintenanceMode: form.maintenanceMode,
          apiMode: form.apiMode,
          settings: {
            fees: {
              fundingFeeBps: Math.round(Number(form.fundingFee || 0) * 100),
              minFunding: Math.round(Number(form.minFunding || 0) * 100),
              maxFunding: Math.round(Number(form.maxFunding || 0) * 100),
            },
            limits: {
              dailySpend: Math.round(Number(form.dailySpend || 0) * 100),
              singleTransaction: Math.round(Number(form.singleTransaction || 0) * 100),
            },
            airtimeDiscountBps: Math.min(10_000, Math.max(0, Math.round(Number(form.airtimeDiscount || 0) * 100))),
            pinDiscountBps: Math.min(9_900, Math.max(0, Math.round(Number(form.pinDiscount || 0) * 100))),
            supportHours: form.supportHours,
            seo: { title: form.seoTitle, description: form.seoDescription },
          },
        },
      });
      setForm((current) => ({
        ...current,
        name: saved.tenant.name,
        legalName: saved.tenant.legalName ?? '',
        tagline: saved.tenant.tagline ?? '',
        description: saved.tenant.description ?? '',
        airtimeDiscount: String((saved.settings.airtimeDiscountBps ?? 0) / 100),
        pinDiscount: String((saved.settings.pinDiscountBps ?? 0) / 100),
        seoTitle: saved.settings.seo?.title ?? '',
        seoDescription: saved.settings.seo?.description ?? '',
      }));
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
      toast({ title: 'Settings saved', description: 'Branding, limits and discounts are live.', tone: 'success' });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not save settings');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {form.maintenanceMode ? (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] text-amber-900">
          <ShieldAlert className="h-4 w-4" /> Maintenance mode is ON — customers cannot transact until you switch it off.
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="card p-5">
          <p className="font-display text-[15px] font-bold text-ink-900">Brand identity</p>
          <p className="text-[11px] text-ink-500">Shown across the site, receipts and emails.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-3 rounded-xl border border-dashed border-ink-200 bg-ink-50/60 p-3 sm:col-span-2 sm:flex-row sm:items-center">
              <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-ink-200 bg-white p-1.5">
                {logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logoUrl} alt="Current logo" className="h-full w-full object-contain" />
                ) : (
                  <span className="font-display text-[18px] font-extrabold text-ink-300">
                    {(form.name || 'T').slice(0, 1).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-900">
                  <ImageIcon className="h-3.5 w-3.5 text-ink-400" /> Brand logo
                </p>
                <p className="mt-0.5 text-[10.5px] leading-relaxed text-ink-500">
                  PNG, JPG or WebP up to 2 MB. Shown in the header, footer, sign-in pages, dashboards, 404 page, browser tab and installed app.
                  A transparent background works best.
                </p>
                {logoBusy ? <p className="mt-1 text-[10.5px] font-medium text-brand-700">Uploading…</p> : null}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void uploadLogo(file);
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={logoBusy}
                  onClick={() => logoInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" /> {logoUrl ? 'Replace' : 'Upload logo'}
                </Button>
                {logoUrl ? (
                  <Button type="button" variant="ghost" size="sm" onClick={removeLogo} disabled={logoBusy}>
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </Button>
                ) : null}
              </div>
            </div>
            <Field
              label="Website name"
              htmlFor="s-name"
              className="sm:col-span-2"
              hint="Updates the header, footer, page titles, PWA name, emails, receipts, WhatsApp bot and legal pages."
            >
              <Input id="s-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field
              label="Legal company name"
              htmlFor="s-legal"
              className="sm:col-span-2"
              hint="Used on legal pages and the copyright line. The old brand name is replaced here when you rename the site."
            >
              <Input id="s-legal" value={form.legalName} onChange={(e) => setForm({ ...form, legalName: e.target.value })} placeholder="Example Digital Services Ltd" />
            </Field>
            <Field label="Tagline" htmlFor="s-tagline" className="sm:col-span-2"><Input id="s-tagline" value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} /></Field>
            <Field label="Description" htmlFor="s-desc" className="sm:col-span-2"><textarea id="s-desc" rows={2} className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            <Field label="Primary colour" htmlFor="s-primary">
              <div className="flex gap-2">
                <input id="s-primary" type="color" value={form.primaryColor} onChange={(e) => setForm({ ...form, primaryColor: e.target.value })} className="h-10 w-12 shrink-0 rounded-lg border border-ink-200" />
                <Input value={form.primaryColor} onChange={(e) => setForm({ ...form, primaryColor: e.target.value })} />
              </div>
            </Field>
            <Field label="Accent colour" htmlFor="s-accent">
              <div className="flex gap-2">
                <input id="s-accent" type="color" value={form.accentColor} onChange={(e) => setForm({ ...form, accentColor: e.target.value })} className="h-10 w-12 shrink-0 rounded-lg border border-ink-200" />
                <Input value={form.accentColor} onChange={(e) => setForm({ ...form, accentColor: e.target.value })} />
              </div>
            </Field>
          </div>

          <div className="mt-5 border-t border-ink-100 pt-4">
            <p className="font-display text-[14px] font-bold text-ink-900">Contact & support</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="Support email" htmlFor="s-email"><Input id="s-email" value={form.supportEmail} onChange={(e) => setForm({ ...form, supportEmail: e.target.value })} /></Field>
              <Field label="Support phone" htmlFor="s-phone"><Input id="s-phone" value={form.supportPhone} onChange={(e) => setForm({ ...form, supportPhone: e.target.value })} /></Field>
              <Field label="WhatsApp bot number" htmlFor="s-wa"><Input id="s-wa" value={form.whatsappNumber} onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })} /></Field>
              <Field label="Support hours" htmlFor="s-hours"><Input id="s-hours" value={form.supportHours} onChange={(e) => setForm({ ...form, supportHours: e.target.value })} /></Field>
            </div>
          </div>

          <div className="mt-5 border-t border-ink-100 pt-4">
            <p className="font-display text-[14px] font-bold text-ink-900">SEO</p>
            <div className="mt-3 space-y-3">
              <Field
                label="Meta title"
                htmlFor="s-seo-title"
                hint="Leave blank to generate it from your website name. The old name is replaced automatically when you rename the site."
              ><Input id="s-seo-title" value={form.seoTitle} onChange={(e) => setForm({ ...form, seoTitle: e.target.value })} /></Field>
              <Field label="Meta description" htmlFor="s-seo-desc" hint="Leave blank to use your tagline or website description."><textarea id="s-seo-desc" rows={2} className="input" value={form.seoDescription} onChange={(e) => setForm({ ...form, seoDescription: e.target.value })} /></Field>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="card p-5">
            <p className="font-display text-[14px] font-bold text-ink-900">Features</p>
            <div className="mt-1">
              <Toggle checked={form.storefrontEnabled} onChange={(v) => setForm({ ...form, storefrontEnabled: v })} label="Storefront" hint="Show deals page" />
              <Toggle checked={form.referralEnabled} onChange={(v) => setForm({ ...form, referralEnabled: v })} label="Referral programme" hint="Codes and commissions" />
              <Toggle checked={form.whatsappEnabled} onChange={(v) => setForm({ ...form, whatsappEnabled: v })} label="WhatsApp bot" hint="Transactions over WhatsApp" />
              <Toggle checked={form.kycRequiredForFunding} onChange={(v) => setForm({ ...form, kycRequiredForFunding: v })} label="KYC before funding" hint="Reserved accounts need verified identity" />
              <Toggle checked={form.maintenanceMode} onChange={(v) => setForm({ ...form, maintenanceMode: v })} label="Maintenance mode" hint="Pause all purchases" />
            </div>
          </div>

          <div className="card p-5">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-brand-700" />
              <p className="font-display text-[14px] font-bold text-ink-900">API mode</p>
            </div>
            <Field label="Environment" htmlFor="s-mode" className="mt-2" hint="Live calls real providers; sandbox simulates outcomes.">
              <Select id="s-mode" value={form.apiMode} onChange={(e) => setForm({ ...form, apiMode: e.target.value })}>
                <option value="SANDBOX">Sandbox</option>
                <option value="LIVE">Live</option>
              </Select>
            </Field>
          </div>

          <div className="card p-5">
            <p className="font-display text-[14px] font-bold text-ink-900">Fees & limits</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="Funding fee (%)" htmlFor="s-fee"><Input id="s-fee" inputMode="decimal" value={form.fundingFee} onChange={(e) => setForm({ ...form, fundingFee: e.target.value })} /></Field>
              <Field label="Min funding (₦)" htmlFor="s-minf"><Input id="s-minf" inputMode="decimal" value={form.minFunding} onChange={(e) => setForm({ ...form, minFunding: e.target.value })} /></Field>
              <Field label="Max funding (₦)" htmlFor="s-maxf"><Input id="s-maxf" inputMode="decimal" value={form.maxFunding} onChange={(e) => setForm({ ...form, maxFunding: e.target.value })} /></Field>
              <Field label="Daily spend limit (₦)" htmlFor="s-daily"><Input id="s-daily" inputMode="decimal" value={form.dailySpend} onChange={(e) => setForm({ ...form, dailySpend: e.target.value })} /></Field>
              <Field label="Single transaction (₦)" htmlFor="s-single" className="sm:col-span-2"><Input id="s-single" inputMode="decimal" value={form.singleTransaction} onChange={(e) => setForm({ ...form, singleTransaction: e.target.value })} /></Field>
            </div>
          </div>

          <div className="card p-5">
            <p className="font-display text-[14px] font-bold text-ink-900">Discounts</p>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-500">Control airtime margin and the customer price of recharge PINs.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field
                label="Airtime discount (%)"
                htmlFor="s-airtime-discount"
                hint="Provider discount used to calculate cost. Customers still pay face value."
              >
                <Input
                  id="s-airtime-discount"
                  inputMode="decimal"
                  min={0}
                  max={100}
                  step="0.1"
                  value={form.airtimeDiscount}
                  onChange={(e) => setForm({ ...form, airtimeDiscount: e.target.value })}
                />
              </Field>
              <Field
                label="Recharge PIN discount (%)"
                htmlFor="s-pin-discount"
                hint="Percentage off face value charged to customers. 0 uses each product's price."
              >
                <Input
                  id="s-pin-discount"
                  inputMode="decimal"
                  min={0}
                  max={99}
                  step="0.1"
                  value={form.pinDiscount}
                  onChange={(e) => setForm({ ...form, pinDiscount: e.target.value })}
                />
              </Field>
            </div>
          </div>
        </div>
      </div>

      {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}

      <div className="sticky bottom-4 flex justify-end">
        <Button onClick={save} loading={busy} size="lg">
          {saved ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />} {saved ? 'Saved' : 'Save settings'}
        </Button>
      </div>
    </div>
  );
}
