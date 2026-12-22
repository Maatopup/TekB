'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Layers, Pencil, Plus, Search, Tv, Wifi, Zap } from 'lucide-react';
import { api, ApiClientError, formatNairaClient } from '@/lib/client';
import { DATA_PLAN_TYPE_META, DATA_PLAN_TYPES, NETWORKS, NETWORK_META } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useToast } from '@/components/toast';

interface Plan {
  id: string;
  service: string;
  network: string;
  code: string;
  name: string;
  size: string | null;
  validity: string | null;
  price: number;
  costPrice: number | null;
  isActive: boolean;
  sortOrder: number;
  providerCodesJson: Record<string, string> | null;
  metadataJson: Record<string, unknown> | null;
}

interface ProviderOption {
  id: string;
  name: string;
  slug: string;
  adapterKey: string;
  status: string;
  requiresNetworkCodes: boolean;
  networkCodes: string[];
  networkCodeValues: Record<string, string>;
}

interface Biller {
  id: string;
  service: string;
  code: string;
  name: string;
  shortName: string | null;
  requiresValidation: boolean;
  meterTypesJson: string[] | null;
  isActive: boolean;
  providerCodesJson: Record<string, string> | null;
}

export function CatalogClient({ canEditProviders = false }: { canEditProviders?: boolean }) {
  const { toast } = useToast();
  const [tab, setTab] = useState<'plans' | 'billers'>('plans');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [billers, setBillers] = useState<Biller[]>([]);
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [serviceFilter, setServiceFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [planModal, setPlanModal] = useState<Plan | 'new' | null>(null);
  const [billerModal, setBillerModal] = useState<Biller | 'new' | null>(null);
  const [planForm, setPlanForm] = useState({
    service: 'DATA',
    network: 'MTN',
    code: '',
    name: '',
    size: '',
    validity: '',
    price: '',
    costPrice: '',
    providerCode: '',
    providerCodes: {} as Record<string, string>,
    dataType: 'SME',
    shortName: '',
    meterTypes: 'PREPAID,POSTPAID',
  });
  const [networkCodeEdits, setNetworkCodeEdits] = useState<Record<string, Record<string, string>>>({});
  const [billerForm, setBillerForm] = useState({
    service: 'ELECTRICITY',
    code: '',
    name: '',
    shortName: '',
    meterTypes: 'PREPAID,POSTPAID',
    providerCode: '',
    providerCodes: {} as Record<string, string>,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ plans: Plan[]; billers: Biller[]; providers: ProviderOption[] }>('/api/admin/catalog');
      setPlans(data.plans);
      setBillers(data.billers);
      setProviders(data.providers ?? []);
    } catch (err) {
      toast({ title: 'Could not load catalog', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void load(); }, [load]);

  const filteredPlans = useMemo(
    () => plans.filter((plan) => {
      if (serviceFilter && plan.service !== serviceFilter) return false;
      if (!query.trim()) return true;
      const q = query.toLowerCase();
      const category = typeof plan.metadataJson?.category === 'string' ? plan.metadataJson.category : '';
      return (
        plan.name.toLowerCase().includes(q) ||
        plan.code.toLowerCase().includes(q) ||
        plan.network.toLowerCase().includes(q) ||
        category.toLowerCase().includes(q)
      );
    }),
    [plans, query, serviceFilter],
  );

  const filteredBillers = useMemo(
    () => billers.filter((biller) => {
      if (serviceFilter && biller.service !== serviceFilter) return false;
      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return biller.name.toLowerCase().includes(q) || biller.code.toLowerCase().includes(q);
    }),
    [billers, query, serviceFilter],
  );

  const planProviders = useMemo(() => {
    const real = providers.filter((provider) => provider.adapterKey !== 'mock');
    return real.length > 0 ? real : providers;
  }, [providers]);

  function providerCodeCount(plan: Plan) {
    return planProviders.filter((provider) =>
      Boolean(plan.providerCodesJson?.[provider.id] ?? plan.providerCodesJson?.[provider.slug]),
    ).length;
  }

  function openPlan(plan: Plan | 'new') {
    setError(null);
    setPlanModal(plan);
    setNetworkCodeEdits(
      Object.fromEntries(providers.map((provider) => [provider.id, { ...provider.networkCodeValues }])),
    );
    if (plan === 'new') {
      setPlanForm({
        service: 'DATA',
        network: 'MTN',
        code: '',
        name: '',
        size: '',
        validity: '30 days',
        price: '',
        costPrice: '',
        providerCode: '',
        providerCodes: {},
        dataType: 'SME',
        shortName: '',
        meterTypes: 'PREPAID,POSTPAID',
      });
    } else {
      const codes = plan.providerCodesJson ?? {};
      setPlanForm({
        service: plan.service,
        network: plan.network,
        code: plan.code,
        name: plan.name,
        size: plan.size ?? '',
        validity: plan.validity ?? '',
        price: (plan.price / 100).toFixed(2),
        costPrice: ((plan.costPrice ?? 0) / 100).toFixed(2),
        providerCode: codes.primary ?? '',
        providerCodes: codes,
        dataType: typeof plan.metadataJson?.category === 'string' ? plan.metadataJson.category : 'SME',
        shortName: '',
        meterTypes: 'PREPAID,POSTPAID',
      });
    }
  }

  async function savePlan() {
    if (planModal === null) return;
    setError(null);

    if (!planForm.code.trim() || !planForm.name.trim()) {
      setError(planForm.service === 'ELECTRICITY' ? 'Enter the disco code and name' : 'Enter the plan code and display name');
      return;
    }

    setBusy(true);
    try {
      if (planForm.service === 'ELECTRICITY') {
        // Electricity is provider-based, not plan-based. Saving from here keeps
        // the workflow in one place and registers the disco under Billers.
        const result = await api<{ updated: boolean }>('/api/admin/catalog', {
          method: 'POST',
          json: {
            resource: 'biller',
            data: {
              service: 'ELECTRICITY',
              code: planForm.code,
              name: planForm.name,
              shortName: planForm.shortName || undefined,
              meterTypes: planForm.meterTypes
                .split(',')
                .map((value) => value.trim().toUpperCase())
                .filter(Boolean),
              providerCodes: planForm.providerCode ? { primary: planForm.providerCode } : {},
              requiresValidation: true,
            },
          },
        });
        toast({
          title: result.updated ? 'Electricity provider updated' : 'Electricity provider added',
          description: result.updated
            ? 'Its details and provider ID were updated. Find it under Billers.'
            : 'Find it under the Billers tab.',
          tone: 'success',
        });
        setPlanModal(null);
        setTab('billers');
        void load();
        return;
      }

      const providerCodes = Object.fromEntries(
        Object.entries(planForm.providerCodes)
          .map(([key, value]) => [key, value.trim()])
          .filter(([, value]) => Boolean(value)),
      );
      const primary = planForm.providerCode.trim();
      if (primary) providerCodes.primary = primary;
      else delete providerCodes.primary;
      const payload = {
        service: planForm.service,
        network: planForm.network,
        code: planForm.code.trim(),
        name: planForm.name.trim(),
        size: planForm.size || undefined,
        validity: planForm.validity || undefined,
        price: Math.round(Number(planForm.price || 0) * 100),
        costPrice: Math.round(Number(planForm.costPrice || 0) * 100),
        providerCodes,
        ...(planForm.service === 'DATA' ? { category: planForm.dataType } : {}),
      };
      if (planModal === 'new') {
        await api('/api/admin/catalog', { method: 'POST', json: { resource: 'plan', data: payload } });
      } else {
        await api('/api/admin/catalog', { method: 'PATCH', json: { resource: 'plan', id: planModal.id, data: payload } });
      }
      if (canEditProviders) {
        for (const provider of planProviders) {
          if (!provider.requiresNetworkCodes) continue;
          const next = Object.fromEntries(
            Object.entries(networkCodeEdits[provider.id] ?? {})
              .map(([network, value]) => [network.toUpperCase(), value.trim()])
              .filter(([, value]) => Boolean(value)),
          );
          const current = provider.networkCodeValues ?? {};
          if (JSON.stringify(next) === JSON.stringify(current)) continue;
          try {
            await api(`/api/admin/providers/${provider.id}`, {
              method: 'PATCH',
              json: { config: { networkCodes: next } },
            });
          } catch (err) {
            throw new Error(
              `Plan saved, but ${provider.name} network IDs were not updated: ${
                err instanceof ApiClientError ? err.message : 'request failed'
              }`,
            );
          }
        }
      }
      toast({ title: 'Plan saved', tone: 'success' });
      setPlanModal(null);
      void load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not save plan');
    } finally {
      setBusy(false);
    }
  }

  async function togglePlan(plan: Plan) {
    await api('/api/admin/catalog', { method: 'PATCH', json: { resource: 'plan', id: plan.id, data: { isActive: !plan.isActive } } }).catch(() => undefined);
    setPlans((current) => current.map((row) => (row.id === plan.id ? { ...row, isActive: !row.isActive } : row)));
  }

  async function archivePlan(plan: Plan) {
    if (!confirm(`Archive ${plan.name}?`)) return;
    await api(`/api/admin/catalog?resource=plan&id=${plan.id}`, { method: 'DELETE' });
    toast({ title: 'Plan archived', tone: 'success' });
    void load();
  }

  function openBiller(biller: Biller | 'new') {
    setError(null);
    setBillerModal(biller);
    if (biller === 'new') {
      setBillerForm({
        service: 'ELECTRICITY',
        code: '',
        name: '',
        shortName: '',
        meterTypes: 'PREPAID,POSTPAID',
        providerCode: '',
        providerCodes: {},
      });
    } else {
      const codes = biller.providerCodesJson ?? {};
      setBillerForm({
        service: biller.service,
        code: biller.code,
        name: biller.name,
        shortName: biller.shortName ?? '',
        meterTypes: (biller.meterTypesJson ?? []).join(','),
        providerCode: codes.primary ?? '',
        providerCodes: codes,
      });
    }
  }

  async function saveBiller() {
    if (billerModal === null) return;
    setBusy(true);
    setError(null);
    try {
      const providerCodes = Object.fromEntries(
        Object.entries(billerForm.providerCodes)
          .map(([key, value]) => [key, value.trim()])
          .filter(([, value]) => Boolean(value)),
      );
      const primary = billerForm.providerCode.trim();
      if (primary) providerCodes.primary = primary;
      else delete providerCodes.primary;
      const payload = {
        service: billerForm.service,
        code: billerForm.code,
        name: billerForm.name,
        shortName: billerForm.shortName || undefined,
        meterTypes: billerForm.meterTypes.split(',').map((v) => v.trim().toUpperCase()).filter(Boolean),
        providerCodes,
      };
      if (billerModal === 'new') {
        await api('/api/admin/catalog', { method: 'POST', json: { resource: 'biller', data: payload } });
      } else {
        await api('/api/admin/catalog', { method: 'PATCH', json: { resource: 'biller', id: billerModal.id, data: payload } });
      }
      toast({ title: 'Biller saved', tone: 'success' });
      setBillerModal(null);
      void load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not save biller');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5">
          {(['plans', 'billers'] as const).map((value) => (
            <button key={value} type="button" onClick={() => { setTab(value); setServiceFilter(''); }} className={cn('rounded-full px-3 py-1.5 text-[11.5px] font-semibold', tab === value ? 'bg-ink-900 text-white' : 'bg-white text-ink-600')}>
              {value === 'plans' ? 'Plans & bundles' : 'Billers'}
            </button>
          ))}
        </div>
        <Button size="sm" onClick={() => (tab === 'plans' ? openPlan('new') : openBiller('new'))}>
          <Plus className="h-3.5 w-3.5" /> Add {tab === 'plans' ? 'plan' : 'biller'}
        </Button>
      </div>

      <div className="card mb-4 p-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} className="input pl-9" placeholder="Search name, code or network…" />
          </div>
          <select value={serviceFilter} onChange={(e) => setServiceFilter(e.target.value)} className="input sm:w-[170px]">
            <option value="">All services</option>
            {[...new Set((tab === 'plans' ? plans : billers).map((row) => row.service))].map((service) => (
              <option key={service} value={service}>{service.replace('_', ' ')}</option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-12" />)}</div>
      ) : tab === 'plans' ? (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Plan</th><th>Network</th><th>Price</th><th>Cost</th><th>Margin</th><th>Active</th><th /></tr></thead>
              <tbody>
                {filteredPlans.map((plan) => (
                  <tr key={plan.id}>
                    <td>
                      <p className="font-semibold text-ink-900">{plan.name}</p>
                      <p className="text-[10px] text-ink-400">
                        {plan.code} · {plan.validity ?? '—'}
                        {typeof plan.metadataJson?.category === 'string' ? (
                          <span className="ml-1.5 rounded-full bg-brand-50 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-brand-700">
                            {plan.metadataJson.category}
                          </span>
                        ) : null}
                        {plan.service === 'DATA' && planProviders.length > 0 ? (
                          <span
                            className={cn(
                              'ml-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold',
                              providerCodeCount(plan) >= planProviders.length
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-700',
                            )}
                            title="Providers with their own plan ID for automatic failover"
                          >
                            {providerCodeCount(plan)}/{planProviders.length} IDs
                          </span>
                        ) : null}
                      </p>
                    </td>
                    <td className="text-[11.5px]">{plan.network}</td>
                    <td className="whitespace-nowrap font-semibold">{formatNairaClient(plan.price)}</td>
                    <td className="whitespace-nowrap text-[11.5px] text-ink-500">{formatNairaClient(plan.costPrice ?? 0)}</td>
                    <td className={cn('text-[11.5px] font-semibold', plan.price - (plan.costPrice ?? 0) > 0 ? 'text-emerald-600' : 'text-rose-600')}>
                      {formatNairaClient(plan.price - (plan.costPrice ?? 0))}
                    </td>
                    <td>
                      <button type="button" onClick={() => togglePlan(plan)} className={cn('badge !text-[9px]', plan.isActive ? 'badge-success' : 'badge-neutral')}>{plan.isActive ? 'active' : 'off'}</button>
                    </td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <button type="button" onClick={() => openPlan(plan)} className="grid h-7 w-7 place-items-center rounded-lg text-ink-500 hover:bg-ink-100" title="Edit"><Pencil className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => archivePlan(plan)} className="grid h-7 w-7 place-items-center rounded-lg text-rose-500 hover:bg-rose-50" title="Archive"><Archive className="h-3.5 w-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredPlans.length === 0 ? <tr><td colSpan={7} className="py-8 text-center text-[12px] text-ink-500">No plans match your filter.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredBillers.map((biller) => (
            <div key={biller.id} className="card p-4">
              <div className="flex items-start justify-between">
                <span className={cn('grid h-9 w-9 place-items-center rounded-xl', biller.service === 'ELECTRICITY' ? 'bg-amber-50 text-amber-600' : 'bg-rose-50 text-rose-600')}>
                  {biller.service === 'ELECTRICITY' ? <Zap className="h-4 w-4" /> : <Tv className="h-4 w-4" />}
                </span>
                <span className={cn('badge !text-[9px]', biller.isActive ? 'badge-success' : 'badge-neutral')}>{biller.isActive ? 'active' : 'off'}</span>
              </div>
              <p className="mt-2 font-display text-[13.5px] font-bold text-ink-900">{biller.name}</p>
              <p className="text-[10.5px] text-ink-400">{biller.code} · {biller.service.replace('_', ' ')}</p>
              <p className="mt-1 text-[10.5px] text-ink-500">{(biller.meterTypesJson ?? []).join(' · ') || 'No meter types'}</p>
              <div className="mt-3 flex gap-1.5">
                <Button size="sm" variant="outline" onClick={() => openBiller(biller)}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                <Button size="sm" variant="ghost" onClick={async () => { await api('/api/admin/catalog', { method: 'PATCH', json: { resource: 'biller', id: biller.id, data: { isActive: !biller.isActive } } }); void load(); }}>
                  {biller.isActive ? 'Disable' : 'Enable'}
                </Button>
              </div>
            </div>
          ))}
          {filteredBillers.length === 0 ? <p className="col-span-full py-8 text-center text-[12px] text-ink-500">No billers match your filter.</p> : null}
        </div>
      )}

      <Modal
        open={planModal !== null}
        onClose={() => setPlanModal(null)}
        title={
          planForm.service === 'ELECTRICITY'
            ? 'Add electricity provider'
            : planModal === 'new'
              ? 'Add plan'
              : 'Edit plan'
        }
        description={
          planForm.service === 'ELECTRICITY'
            ? 'Electricity uses discos rather than bundles. Entering an existing disco code updates that provider instead of creating a duplicate.'
            : 'Prices are in naira — provider costs determine your margin.'
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setPlanModal(null)} disabled={busy}>Cancel</Button>
            <Button onClick={savePlan} loading={busy}>
              {planForm.service === 'ELECTRICITY' ? 'Save electricity provider' : 'Save plan'}
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Service" htmlFor="pl-service" className="sm:col-span-2">
            <Select
              id="pl-service"
              value={planForm.service}
              disabled={planModal !== 'new'}
              onChange={(e) => {
                const service = e.target.value;
                setPlanForm({
                  ...planForm,
                  service,
                  network: service === 'DATA' || service === 'AIRTIME' ? 'MTN' : '',
                });
              }}
            >
              <option value="DATA">Data</option>
              <option value="AIRTIME">Airtime</option>
              <option value="CABLE">Cable TV</option>
              <option value="ELECTRICITY">Electricity</option>
            </Select>
          </Field>

          {planForm.service === 'ELECTRICITY' ? (
            <>
              <Field label="Disco code" htmlFor="pl-code" hint="e.g. IKEDC">
                <Input id="pl-code" value={planForm.code} onChange={(e) => setPlanForm({ ...planForm, code: e.target.value.toUpperCase() })} placeholder="IKEDC" />
              </Field>
              <Field label="Display name" htmlFor="pl-name">
                <Input id="pl-name" value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} placeholder="Ikeja Electric" />
              </Field>
              <Field label="Short name" htmlFor="pl-short">
                <Input id="pl-short" value={planForm.shortName} onChange={(e) => setPlanForm({ ...planForm, shortName: e.target.value })} placeholder="Ikeja" />
              </Field>
              <Field label="Meter types" htmlFor="pl-meter" hint="Comma separated">
                <Input id="pl-meter" value={planForm.meterTypes} onChange={(e) => setPlanForm({ ...planForm, meterTypes: e.target.value })} placeholder="PREPAID,POSTPAID" />
              </Field>
              <Field label="Provider biller ID" htmlFor="pl-pcode" hint="The disco ID from your provider dashboard" className="sm:col-span-2">
                <Input id="pl-pcode" value={planForm.providerCode} onChange={(e) => setPlanForm({ ...planForm, providerCode: e.target.value })} placeholder="e.g. 2" />
              </Field>
            </>
          ) : (
            <>
              <Field label={planForm.service === 'CABLE' ? 'Provider code' : 'Network'} htmlFor="pl-network">
                {planForm.service === 'CABLE' ? (
                  <Input id="pl-network" value={planForm.network} onChange={(e) => setPlanForm({ ...planForm, network: e.target.value.toUpperCase() })} placeholder="DSTV" />
                ) : (
                  <Select id="pl-network" value={planForm.network} onChange={(e) => setPlanForm({ ...planForm, network: e.target.value })}>
                    {NETWORKS.map((network) => <option key={network} value={network}>{NETWORK_META[network].label}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Plan code" htmlFor="pl-code">
                <Input id="pl-code" value={planForm.code} onChange={(e) => setPlanForm({ ...planForm, code: e.target.value.toUpperCase() })} placeholder="MTN-1GB-30D" />
              </Field>
              <Field label="Display name" htmlFor="pl-name">
                <Input id="pl-name" value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} placeholder="1GB · 30 days" />
              </Field>
              {planForm.service === 'DATA' ? (
                <Field label="Data type" htmlFor="pl-datatype" hint="Shown as a category on the Buy Data page">
                  <Select id="pl-datatype" value={planForm.dataType} onChange={(e) => setPlanForm({ ...planForm, dataType: e.target.value })}>
                    {DATA_PLAN_TYPES.map((type) => (
                      <option key={type} value={type}>{DATA_PLAN_TYPE_META[type].label}</option>
                    ))}
                  </Select>
                </Field>
              ) : null}
              <Field label="Size" htmlFor="pl-size"><Input id="pl-size" value={planForm.size} onChange={(e) => setPlanForm({ ...planForm, size: e.target.value })} placeholder="1GB" /></Field>
              <Field label="Validity" htmlFor="pl-validity"><Input id="pl-validity" value={planForm.validity} onChange={(e) => setPlanForm({ ...planForm, validity: e.target.value })} placeholder="30 days" /></Field>
              <Field label="Selling price (₦)" htmlFor="pl-price"><Input id="pl-price" inputMode="decimal" value={planForm.price} onChange={(e) => setPlanForm({ ...planForm, price: e.target.value })} /></Field>
              <Field label="Provider cost (₦)" htmlFor="pl-cost"><Input id="pl-cost" inputMode="decimal" value={planForm.costPrice} onChange={(e) => setPlanForm({ ...planForm, costPrice: e.target.value })} /></Field>
              <Field label="Default provider plan ID" htmlFor="pl-pcode" hint="Fallback used only when the provider-specific ID below is blank" className="sm:col-span-2">
                <Input id="pl-pcode" value={planForm.providerCode} onChange={(e) => setPlanForm({ ...planForm, providerCode: e.target.value })} placeholder="Provider dashboard plan ID" />
              </Field>

              <div className="mt-1 rounded-xl border border-ink-200 bg-ink-50/60 p-3 sm:col-span-2">
                <p className="text-[11.5px] font-bold text-ink-900">Provider plan IDs for automatic switch</p>
                <p className="mt-0.5 text-[10.5px] leading-relaxed text-ink-600">
                  Automatic failover tries each provider in priority order. Every provider needs its own plan ID
                  {planForm.service === 'DATA' ? ' and network ID' : ''}; reusing another provider&apos;s ID makes the backup fail too.
                </p>
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {planProviders.map((provider) => {
                    const network = planForm.network.toUpperCase();
                    const editedNetworkId = networkCodeEdits[provider.id]?.[network] ?? '';
                    const missingNetwork =
                      planForm.service === 'DATA' &&
                      provider.requiresNetworkCodes &&
                      !editedNetworkId.trim();
                    return (
                      <div key={provider.id} className="rounded-lg border border-ink-200 bg-white p-2.5">
                        <Field
                          label={provider.name}
                          htmlFor={`pl-provider-${provider.id}`}
                          hint={provider.status === 'ACTIVE' ? provider.adapterKey : `${provider.adapterKey} · ${provider.status.toLowerCase()}`}
                        >
                          <Input
                            id={`pl-provider-${provider.id}`}
                            value={planForm.providerCodes[provider.id] ?? ''}
                            onChange={(e) =>
                              setPlanForm({
                                ...planForm,
                                providerCodes: { ...planForm.providerCodes, [provider.id]: e.target.value },
                              })
                            }
                            placeholder="Provider plan ID"
                          />
                        </Field>
                        {planForm.service === 'DATA' && provider.requiresNetworkCodes ? (
                          <div className={cn('mt-2 rounded-lg p-2', missingNetwork ? 'bg-amber-50' : 'bg-ink-50')}>
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[9.5px] font-bold uppercase tracking-wider text-ink-500">Network IDs</p>
                              <span className={cn('text-[9px] font-bold', missingNetwork ? 'text-amber-700' : 'text-emerald-700')}>
                                {missingNetwork ? `${network} missing` : `${network} saved`}
                              </span>
                            </div>
                            {canEditProviders ? (
                              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                                {NETWORKS.map((item) => (
                                  <label key={item} className="flex items-center gap-1.5 rounded-md bg-white px-1.5 py-1 ring-1 ring-ink-200">
                                    <span className="w-11 shrink-0 text-[8.5px] font-bold text-ink-500">{item}</span>
                                    <input
                                      inputMode="numeric"
                                      value={networkCodeEdits[provider.id]?.[item] ?? ''}
                                      onChange={(e) =>
                                        setNetworkCodeEdits((current) => ({
                                          ...current,
                                          [provider.id]: {
                                            ...(current[provider.id] ?? {}),
                                            [item]: e.target.value,
                                          },
                                        }))
                                      }
                                      placeholder="ID"
                                      className="h-5 w-full min-w-0 bg-transparent text-[10px] font-semibold text-ink-900 outline-none"
                                    />
                                  </label>
                                ))}
                              </div>
                            ) : (
                              <p className="mt-1 text-[10px] leading-snug text-amber-700">
                                <Link href="/admin/providers" target="_blank" className="underline">Add the {network} ID in Providers &amp; routing</Link>
                              </p>
                            )}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                  {planProviders.length === 0 ? (
                    <p className="text-[10.5px] text-ink-500">Connect a VTU provider first.</p>
                  ) : null}
                </div>
              </div>
            </>
          )}
        </div>
        {error ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}
      </Modal>

      <Modal
        open={billerModal !== null}
        onClose={() => setBillerModal(null)}
        title={billerModal === 'new' ? 'Add biller' : 'Edit biller'}
        footer={<><Button variant="outline" onClick={() => setBillerModal(null)} disabled={busy}>Cancel</Button><Button onClick={saveBiller} loading={busy}>Save biller</Button></>}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Service" htmlFor="b-service">
            <Select id="b-service" value={billerForm.service} onChange={(e) => setBillerForm({ ...billerForm, service: e.target.value })}>
              <option value="ELECTRICITY">Electricity</option>
              <option value="CABLE">Cable TV</option>
            </Select>
          </Field>
          <Field label="Code" htmlFor="b-code"><Input id="b-code" value={billerForm.code} onChange={(e) => setBillerForm({ ...billerForm, code: e.target.value.toUpperCase() })} placeholder="IKEDC" /></Field>
          <Field label="Name" htmlFor="b-name"><Input id="b-name" value={billerForm.name} onChange={(e) => setBillerForm({ ...billerForm, name: e.target.value })} /></Field>
          <Field label="Short name" htmlFor="b-short"><Input id="b-short" value={billerForm.shortName} onChange={(e) => setBillerForm({ ...billerForm, shortName: e.target.value })} /></Field>
          <Field label="Meter types" htmlFor="b-meter" hint="Comma separated"><Input id="b-meter" value={billerForm.meterTypes} onChange={(e) => setBillerForm({ ...billerForm, meterTypes: e.target.value })} /></Field>
          <Field label="Default provider biller ID" htmlFor="b-pcode" hint="Fallback used when a provider-specific ID below is blank"><Input id="b-pcode" value={billerForm.providerCode} onChange={(e) => setBillerForm({ ...billerForm, providerCode: e.target.value })} placeholder="e.g. 3" /></Field>
        </div>

        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
          <p className="text-[11.5px] font-bold text-ink-900">Provider unit IDs</p>
          <p className="mt-0.5 text-[10.5px] leading-relaxed text-ink-600">
            Each provider has its own ID for this {billerForm.service === 'ELECTRICITY' ? 'disco' : 'biller'} (sometimes shown as
            &quot;unit provider ID&quot;). Copy it from that provider&apos;s dashboard. This is what stops the
            &quot;Unit Provider Id Required&quot; error.
          </p>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {providers.map((provider) => (
              <Field
                key={provider.id}
                label={provider.name}
                htmlFor={`b-provider-${provider.id}`}
                hint={`${provider.adapterKey} · ${provider.status.toLowerCase()}`}
              >
                <Input
                  id={`b-provider-${provider.id}`}
                  value={billerForm.providerCodes[provider.id] ?? ''}
                  onChange={(e) =>
                    setBillerForm({
                      ...billerForm,
                      providerCodes: { ...billerForm.providerCodes, [provider.id]: e.target.value },
                    })
                  }
                  placeholder="Provider dashboard ID"
                />
              </Field>
            ))}
            {providers.length === 0 ? (
              <p className="text-[10.5px] text-ink-500 sm:col-span-2">No VTU providers yet. Add one under Providers &amp; routing.</p>
            ) : null}
          </div>
        </div>
        {error ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}
      </Modal>
    </div>
  );
}
