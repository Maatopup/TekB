'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Loader2, Plug, Plus, RefreshCw, Save, Server, Settings2, ShieldAlert, Zap } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useToast } from '@/components/toast';
import { PROVIDER_CREDENTIAL_FIELDS } from '@/lib/providers/presets';

interface Provider {
  id: string;
  name: string;
  slug: string;
  adapterKey: string;
  kind: string;
  status: string;
  baseUrl: string | null;
  healthStatus: string;
  consecutiveFailures: number;
  lastError: string | null;
  lastCheckedAt: string | null;
  secretsLastFour: string | null;
  hasCredentials: boolean;
  configJson: Record<string, unknown> | null;
}

interface ProviderService {
  id: string;
  providerId: string;
  service: string;
  enabled: boolean;
  priority: number;
}

const SERVICES = ['DATA', 'AIRTIME', 'ELECTRICITY', 'CABLE', 'RECHARGE_PIN', 'EXAM_PIN'];
const ADAPTERS = [
  { value: 'mock', label: 'Sandbox simulator (mock)', kind: 'VTU' },
  { value: 'tekbhub', label: 'TekB Hub', kind: 'VTU' },
  { value: 'maatopup', label: 'Maatopup', kind: 'VTU' },
  { value: 'quicklysim', label: 'QuicklySIM', kind: 'VTU' },
  { value: 'generic', label: 'Generic JSON API', kind: 'VTU' },
  { value: 'payvessel', label: 'PayVessel (payments)', kind: 'PAYMENT' },
];

const HEALTH: Record<string, string> = {
  HEALTHY: 'badge-success',
  DEGRADED: 'badge-warning',
  DOWN: 'badge-danger',
  UNKNOWN: 'badge-neutral',
};

function credentialsFor(adapterKey: string, values: Record<string, string>): Record<string, string> {
  const fields = PROVIDER_CREDENTIAL_FIELDS[adapterKey] ?? [];
  return Object.fromEntries(
    fields.map((field) => [field.key, values[field.key] ?? '']).filter(([, value]) => value),
  );
}

function CredentialFields({
  adapterKey,
  values,
  onChange,
  compact = false,
}: {
  adapterKey: string;
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  compact?: boolean;
}) {
  const fields = PROVIDER_CREDENTIAL_FIELDS[adapterKey] ?? [];
  if (fields.length === 0) {
    return (
      <p className={cn('text-[11px] text-ink-500', compact ? 'mt-2' : 'mt-3')}>
        This adapter does not need API credentials.
      </p>
    );
  }
  return (
    <div className={cn('rounded-xl border border-ink-100 bg-ink-50/60 p-3', compact ? 'mt-2' : 'mt-3')}>
      <p className="text-[10.5px] font-bold uppercase tracking-wider text-ink-500">
        {adapterKey === 'maatopup' ? 'Maatopup API key' : 'API credentials'}
      </p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {fields.map((field) => (
          <Field key={field.key} label={field.label} htmlFor={`cred-${compact ? 'edit' : 'add'}-${field.key}`} hint={field.hint}>
            <Input
              id={`cred-${compact ? 'edit' : 'add'}-${field.key}`}
              type="password"
              autoComplete="new-password"
              value={values[field.key] ?? ''}
              onChange={(event) => onChange(field.key, event.target.value)}
              placeholder={compact ? 'Leave blank to keep current' : field.label}
            />
          </Field>
        ))}
      </div>
      {adapterKey === 'maatopup' ? (
        <p className="mt-2 text-[10.5px] leading-relaxed text-ink-500">
          Network IDs are required for data and airtime. Add them in Advanced config as
          <code className="mx-1 rounded bg-white px-1 py-0.5 font-mono text-[10px] text-ink-700">networkCodes</code>
          using the IDs shown in your Maatopup dashboard.
        </p>
      ) : null}
    </div>
  );
}

export function ProvidersClient() {
  const { toast } = useToast();
  const [providers, setProviders] = useState<Provider[]>([]);
  const [services, setServices] = useState<ProviderService[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savingRoutes, setSavingRoutes] = useState(false);

  const [form, setForm] = useState({
    name: '',
    slug: '',
    adapterKey: 'mock',
    baseUrl: '',
    config: '{}',
    services: ['DATA', 'AIRTIME', 'ELECTRICITY', 'CABLE', 'RECHARGE_PIN', 'EXAM_PIN'],
    credentials: {} as Record<string, string>,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ providers: Provider[]; services: ProviderService[] }>('/api/admin/providers');
      setProviders(data.providers);
      setServices(data.services);
    } catch (err) {
      toast({ title: 'Could not load providers', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void load(); }, [load]);

  async function addProvider() {
    setError(null);
    try {
      JSON.parse(form.config || '{}');
    } catch {
      setError('Config must be valid JSON');
      return;
    }
    setBusyId('add');
    try {
      await api('/api/admin/providers', {
        method: 'POST',
        json: {
          name: form.name,
          slug: form.slug || form.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          adapterKey: form.adapterKey,
          kind: ADAPTERS.find((adapter) => adapter.value === form.adapterKey)?.kind ?? 'VTU',
          status: 'ACTIVE',
          baseUrl: form.baseUrl || undefined,
          credentials: credentialsFor(form.adapterKey, form.credentials),
          config: JSON.parse(form.config || '{}'),
          services: form.services.map((service, index) => ({ service, enabled: true, priority: 10 + index })),
        },
      });
      toast({ title: 'Provider connected', tone: 'success' });
      setAddOpen(false);
      setForm({ name: '', slug: '', adapterKey: 'mock', baseUrl: '', config: '{}', services: [...SERVICES], credentials: {} });
      void load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not add provider');
    } finally {
      setBusyId(null);
    }
  }

  async function saveProvider() {
    if (!editing) return;
    setError(null);
    let parsedConfig: Record<string, unknown>;
    try {
      parsedConfig = JSON.parse(form.config || '{}') as Record<string, unknown>;
    } catch {
      setError('Provider config must be valid JSON');
      return;
    }
    setBusyId(editing.id);
    try {
      await api(`/api/admin/providers/${editing.id}`, {
        method: 'PATCH',
        json: {
          name: editing.name,
          baseUrl: editing.baseUrl ?? '',
          status: editing.status,
          config: parsedConfig,
          ...(Object.values(credentialsFor(editing.adapterKey, form.credentials)).some(Boolean)
            ? { credentials: credentialsFor(editing.adapterKey, form.credentials) }
            : {}),
        },
      });
      toast({ title: 'Provider updated', tone: 'success' });
      setEditing(null);
      void load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not update provider');
    } finally {
      setBusyId(null);
    }
  }

  async function testProvider(provider: Provider) {
    setBusyId(provider.id);
    try {
      const data = await api<{ result: { ok: boolean; message: string; latencyMs?: number } }>(`/api/admin/providers/${provider.id}/test`, { method: 'POST' });
      toast({
        title: data.result.ok ? 'Provider reachable' : 'Provider check failed',
        description: `${data.result.message}${data.result.latencyMs ? ` (${data.result.latencyMs}ms)` : ''}`,
        tone: data.result.ok ? 'success' : 'error',
      });
      void load();
    } catch (err) {
      toast({ title: 'Connection test failed', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setBusyId(null);
    }
  }

  async function toggleStatus(provider: Provider) {
    setBusyId(provider.id);
    try {
      await api(`/api/admin/providers/${provider.id}`, {
        method: 'PATCH',
        json: { status: provider.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE' },
      });
      void load();
    } finally {
      setBusyId(null);
    }
  }

  const routesByService = useMemo(() => {
    const map = new Map<string, ProviderService[]>();
    for (const service of SERVICES) {
      map.set(
        service,
        services
          .filter((row) => row.service === service)
          .sort((a, b) => a.priority - b.priority),
      );
    }
    return map;
  }, [services]);

  function updateRoute(id: string, patch: Partial<ProviderService>) {
    setServices((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  async function saveRoutes() {
    setSavingRoutes(true);
    try {
      const payload = services
        .filter((row) => SERVICES.includes(row.service))
        .map((row) => ({ providerId: row.providerId, service: row.service, enabled: row.enabled, priority: row.priority }));
      await api('/api/admin/routing', { method: 'PATCH', json: { routes: payload } });
      toast({ title: 'Routing saved', description: 'Failover order updated instantly.', tone: 'success' });
      void load();
    } catch (err) {
      toast({ title: 'Could not save routing', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setSavingRoutes(false);
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <span className="badge badge-success">{providers.filter((p) => p.status === 'ACTIVE').length} active</span>
          <span className="badge badge-danger">{providers.filter((p) => p.healthStatus === 'DOWN').length} down</span>
          <span className="badge badge-neutral">{providers.length} total</span>
        </div>
        <Button size="sm" onClick={() => { setAddOpen(true); setError(null); }}><Plus className="h-3.5 w-3.5" /> Connect provider</Button>
      </div>

      {loading ? (
        <div className="grid gap-3 md:grid-cols-2">{[0, 1].map((i) => <div key={i} className="skeleton h-40" />)}</div>
      ) : providers.length === 0 ? (
        <div className="card p-10 text-center">
          <Plug className="mx-auto h-8 w-8 text-ink-300" />
          <p className="mt-2 text-[13px] font-semibold text-ink-700">No providers connected</p>
          <p className="text-[11.5px] text-ink-500">Connect TekB Hub, Maatopup, QuicklySIM or the sandbox simulator.</p>
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {providers.map((provider) => (
            <div key={provider.id} className="card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <span className={cn('grid h-9 w-9 place-items-center rounded-xl', provider.status === 'ACTIVE' ? 'bg-brand-50 text-brand-700' : 'bg-ink-100 text-ink-400')}>
                    <Server className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="font-display text-[13.5px] font-bold text-ink-900">{provider.name}</p>
                    <p className="text-[10px] text-ink-400">{provider.adapterKey} · {provider.kind} · ••••{provider.secretsLastFour ?? '----'}</p>
                  </div>
                </div>
                <span className={cn('badge !text-[9px]', HEALTH[provider.healthStatus] ?? 'badge-neutral')}>{provider.healthStatus.toLowerCase()}</span>
              </div>

              <div className="mt-3 flex flex-wrap gap-2 text-[10px]">
                <span className={cn('badge !text-[9px]', provider.status === 'ACTIVE' ? 'badge-success' : 'badge-neutral')}>{provider.status.toLowerCase()}</span>
                <span className="badge !text-[9px] badge-neutral">{provider.consecutiveFailures} consecutive fails</span>
                {!provider.hasCredentials ? <span className="badge !text-[9px] badge-warning">No credentials</span> : null}
                <span className="badge !text-[9px] badge-neutral">{provider.baseUrl ? 'Custom URL' : 'Default URL'}</span>
              </div>

              {provider.lastError ? (
                <p className="mt-2 flex items-start gap-1 rounded-lg bg-rose-50 px-2 py-1.5 text-[10px] text-rose-700">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" /> {provider.lastError}
                </p>
              ) : null}
              <p className="mt-2 text-[9.5px] text-ink-400">Last checked {provider.lastCheckedAt ? formatDateTime(provider.lastCheckedAt) : 'never'}</p>

              <div className="mt-3 flex flex-wrap gap-1.5">
                <Button size="sm" variant="outline" onClick={() => testProvider(provider)} loading={busyId === provider.id} icon={busyId !== provider.id ? <Activity className="h-3.5 w-3.5" /> : undefined}>
                  Test
                </Button>
                <Button size="sm" variant="ghost" onClick={() => { setEditing(provider); setError(null); setForm((f) => ({ ...f, credentials: {}, config: JSON.stringify(provider.configJson ?? {}, null, 2) })); }}>
                  <Settings2 className="h-3.5 w-3.5" /> Configure
                </Button>
                <Button size="sm" variant={provider.status === 'ACTIVE' ? 'ghost' : 'primary'} onClick={() => toggleStatus(provider)}>
                  {provider.status === 'ACTIVE' ? 'Disable' : 'Enable'}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="card mt-5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-4 py-3">
          <div>
            <p className="text-[13px] font-bold text-ink-900">Smart routing & failover</p>
            <p className="text-[11px] text-ink-500">Lower priority runs first. On failure we automatically try the next healthy provider.</p>
          </div>
          <Button size="sm" onClick={saveRoutes} loading={savingRoutes}><Save className="h-3.5 w-3.5" /> Save routing</Button>
        </div>
        <div className="divide-y divide-ink-100">
          {SERVICES.map((service) => {
            const rows = routesByService.get(service) ?? [];
            return (
              <div key={service} className="p-4">
                <div className="flex items-center gap-2">
                  <Zap className="h-3.5 w-3.5 text-brand-600" />
                  <p className="text-[12px] font-bold text-ink-900">{service.replace('_', ' ')}</p>
                  {rows.length === 0 ? <span className="text-[10px] text-ink-400">no provider mapped</span> : null}
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {rows.map((route) => {
                    const provider = providers.find((p) => p.id === route.providerId);
                    return (
                      <div key={route.id} className="flex items-center gap-2 rounded-lg border border-ink-200 px-2.5 py-2">
                        <input
                          type="checkbox"
                          checked={route.enabled}
                          onChange={(event) => updateRoute(route.id, { enabled: event.target.checked })}
                          className="h-3.5 w-3.5 rounded border-ink-300 text-brand-600"
                          aria-label={`Enable ${provider?.name ?? ''} for ${service}`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11px] font-semibold text-ink-800">{provider?.name ?? 'Provider'}</p>
                          <p className="text-[9px] text-ink-400">{provider?.healthStatus.toLowerCase() ?? 'unknown'}</p>
                        </div>
                        <input
                          type="number"
                          min={1}
                          max={999}
                          value={route.priority}
                          onChange={(event) => updateRoute(route.id, { priority: Number(event.target.value) })}
                          className="w-14 rounded-md border border-ink-200 px-1.5 py-1 text-center text-[10.5px]"
                          aria-label="Priority"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Connect a provider"
        description="Credentials are encrypted at rest with AES-256-GCM."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setAddOpen(false)} disabled={busyId === 'add'}>Cancel</Button>
            <Button onClick={addProvider} loading={busyId === 'add'}>Connect provider</Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Provider name" htmlFor="p-name"><Input id="p-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="TekB Hub" /></Field>
          <Field label="Adapter" htmlFor="p-adapter">
            <Select id="p-adapter" value={form.adapterKey} onChange={(e) => setForm({ ...form, adapterKey: e.target.value })}>
              {ADAPTERS.map((adapter) => <option key={adapter.value} value={adapter.value}>{adapter.label}</option>)}
            </Select>
          </Field>
          <Field label="Base URL (optional)" htmlFor="p-url" className="sm:col-span-2"><Input id="p-url" value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} placeholder="https://provider.com" /></Field>
        </div>
        <CredentialFields
          adapterKey={form.adapterKey}
          values={form.credentials}
          onChange={(key, value) => setForm((current) => ({ ...current, credentials: { ...current.credentials, [key]: value } }))}
        />
        <Field label="Advanced config (JSON)" htmlFor="p-config" hint="Endpoint paths and field mappings — prefilled from adapter presets" className="mt-3">
          <textarea id="p-config" rows={4} className="input font-mono text-[11px]" value={form.config} onChange={(e) => setForm({ ...form, config: e.target.value })} />
        </Field>
        <div className="mt-3">
          <p className="label">Services</p>
          <div className="flex flex-wrap gap-2">
            {SERVICES.map((service) => (
              <button
                key={service}
                type="button"
                onClick={() => setForm((f) => ({ ...f, services: f.services.includes(service) ? f.services.filter((s) => s !== service) : [...f.services, service] }))}
                className={cn('rounded-full border px-2.5 py-1 text-[10.5px] font-semibold', form.services.includes(service) ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 text-ink-500')}
              >
                {service.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>
        {error ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}
      </Modal>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Configure ${editing?.name ?? ''}`}
        description="Leave credential fields blank to keep existing secrets."
        footer={
          <>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={Boolean(busyId)}>Cancel</Button>
            <Button onClick={saveProvider} loading={Boolean(busyId)}>Save changes</Button>
          </>
        }
      >
        {editing ? (
          <div className="space-y-3">
            <Field label="Display name" htmlFor="e-name"><Input id="e-name" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></Field>
            <Field label="Base URL" htmlFor="e-url"><Input id="e-url" value={editing.baseUrl ?? ''} onChange={(e) => setEditing({ ...editing, baseUrl: e.target.value })} /></Field>
            <Field label="Status" htmlFor="e-status">
              <Select id="e-status" value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })}>
                <option value="ACTIVE">Active</option>
                <option value="DISABLED">Disabled</option>
                <option value="MAINTENANCE">Maintenance</option>
              </Select>
            </Field>
            <Field
              label="Advanced config (JSON)"
              htmlFor="e-config"
              hint="Endpoints, auth header, field mappings and provider network IDs."
            >
              <textarea
                id="e-config"
                rows={7}
                className="input font-mono text-[11px]"
                value={form.config}
                onChange={(event) => setForm({ ...form, config: event.target.value })}
              />
            </Field>
            <div className="rounded-xl bg-ink-50 p-3">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-ink-500">Replace credentials</p>
              <p className="mt-0.5 text-[10.5px] text-ink-500">Only the credentials this provider needs are shown.</p>
              <CredentialFields
                adapterKey={editing.adapterKey}
                values={form.credentials}
                compact
                onChange={(key, value) => setForm((current) => ({ ...current, credentials: { ...current.credentials, [key]: value } }))}
              />
            </div>
            {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
