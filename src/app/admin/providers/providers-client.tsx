'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, KeyRound, Loader2, Plug, Plus, RefreshCw, Save, Server, Settings2, ShieldAlert, X, Zap } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useToast } from '@/components/toast';
import { PROVIDER_CREDENTIAL_FIELDS, defaultProviderConfig } from '@/lib/providers/presets';
import { adapterSupportsService } from '@/lib/providers/capabilities';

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

interface RouteDiagnostic {
  providerId: string;
  providerName: string;
  adapterKey: string;
  providerStatus: string;
  routeEnabled: boolean;
  priority: number;
  hasCredentials: boolean;
  endpoint: string | null;
  purchaseUrl: string | null;
  networkMappingRequired: boolean;
  networkCodes: string[];
  ready: boolean;
  issueCode: string | null;
  issue: string | null;
}

interface ServiceDiagnostics {
  service: string;
  network: string | null;
  readyCount: number;
  routes: RouteDiagnostic[];
  summary: string;
}

interface ProviderService {
  id: string;
  providerId: string;
  service: string;
  enabled: boolean;
  priority: number;
  /** Local-only row created from the assign dropdown, not saved yet. */
  pending?: boolean;
  /** Marked for deletion; sent to the API with remove: true on save. */
  remove?: boolean;
}

const SERVICES = ['DATA', 'AIRTIME', 'ELECTRICITY', 'CABLE', 'RECHARGE_PIN', 'EXAM_PIN'] as const;
const NETWORK_KEYS = ['MTN', 'GLO', 'AIRTEL', '9MOBILE'] as const;

function networkCodesFrom(config: Record<string, unknown> | null | undefined): Record<string, string> {
  const raw = config?.networkCodes;
  const saved = raw && typeof raw === 'object' ? (raw as Record<string, string>) : {};
  const lookup = new Map(Object.entries(saved).map(([key, value]) => [key.toUpperCase(), value]));
  return Object.fromEntries(NETWORK_KEYS.map((network) => [network, lookup.get(network) ?? '']));
}

function requiresNetworkIds(provider: Provider): boolean {
  return (
    provider.adapterKey === 'maatopup' ||
    Boolean((provider.configJson as Record<string, unknown> | null)?.requireNetworkCodes)
  );
}

function networkCodeStatus(provider: Provider): number {
  const codes = networkCodesFrom(provider.configJson);
  return NETWORK_KEYS.filter((network) => Boolean(codes[network]?.trim())).length;
}
const ADAPTERS = [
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
              type={field.key === 'username' || field.key === 'email' ? 'text' : 'password'}
              autoComplete={field.key === 'email' ? 'email' : field.key === 'username' ? 'username' : 'new-password'}
              value={values[field.key] ?? ''}
              onChange={(event) => onChange(field.key, event.target.value)}
              placeholder={compact ? 'Leave blank to keep current' : field.label}
            />
          </Field>
        ))}
      </div>
      {adapterKey === 'maatopup' ? (
        <p className="mt-2 text-[10.5px] leading-relaxed text-ink-500">
          Network IDs are required for data and airtime. Use the <strong>Network IDs</strong> fields below
          (under Advanced config) and copy the IDs from your Maatopup dashboard/API docs.
        </p>
      ) : null}
    </div>
  );
}

function NetworkCodeFields({
  values,
  onChange,
  required,
}: {
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  required: boolean;
}) {
  const missing = NETWORK_KEYS.filter((network) => !values[network]?.trim());
  return (
    <div
      id="network-ids-section"
      className={cn(
        'mt-2 rounded-xl border p-3',
        required && missing.length > 0 ? 'border-amber-300 bg-amber-50/70' : 'border-ink-200 bg-ink-50/50',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-bold text-ink-800">Network IDs</p>
        <span className={cn('badge !text-[9px]', missing.length === 0 ? 'badge-success' : 'badge-warning')}>
          {NETWORK_KEYS.length - missing.length}/{NETWORK_KEYS.length} filled
        </span>
      </div>
      <p className="mt-1 text-[10.5px] leading-relaxed text-ink-600">
        {required
          ? 'This provider needs its own numeric IDs for data and airtime. Open your provider dashboard/API docs and copy the ID for each network below. Data and airtime cannot leave the site until these are filled.'
          : 'Optional. Only fill these if your provider uses numeric network IDs instead of MTN/GLO/AIRTEL/9MOBILE names.'}
      </p>
      {required && missing.length > 0 ? (
        <p className="mt-1 text-[10.5px] font-semibold text-amber-800">
          Still missing: {missing.join(', ')}
        </p>
      ) : null}
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {NETWORK_KEYS.map((network) => (
          <Field key={network} label={network} htmlFor={`network-code-${network}`}>
            <Input
              id={`network-code-${network}`}
              inputMode="numeric"
              value={values[network] ?? ''}
              onChange={(event) => onChange(network, event.target.value)}
              placeholder="Provider ID"
            />
          </Field>
        ))}
      </div>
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
  const [diagnostics, setDiagnostics] = useState<ServiceDiagnostics[]>([]);
  const [diagnosticsLoading, setDiagnosticsLoading] = useState(true);

  const [networkCodes, setNetworkCodes] = useState<Record<string, string>>({});
  const [testEndpoint, setTestEndpoint] = useState('');
  const [testMethod, setTestMethod] = useState('GET');

  const [form, setForm] = useState({
    name: '',
    slug: '',
    adapterKey: 'tekbhub',
    baseUrl: '',
    config: '{}',
    services: ['DATA', 'AIRTIME', 'ELECTRICITY', 'CABLE', 'RECHARGE_PIN', 'EXAM_PIN'],
    credentials: {} as Record<string, string>,
  });

  const loadDiagnostics = useCallback(async () => {
    setDiagnosticsLoading(true);
    try {
      const data = await api<{ diagnostics: ServiceDiagnostics[] }>('/api/admin/providers/diagnostics');
      setDiagnostics(data.diagnostics);
    } catch {
      // Readiness is a helpful extra; the provider list still works without it.
      setDiagnostics([]);
    } finally {
      setDiagnosticsLoading(false);
    }
  }, []);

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
    await loadDiagnostics();
  }, [toast, loadDiagnostics]);

  useEffect(() => { void load(); }, [load]);

  function openAdd() {
    setError(null);
    setNetworkCodes({});
    setTestEndpoint('');
    setTestMethod('GET');
    setForm({
      name: '',
      slug: '',
      adapterKey: 'tekbhub',
      baseUrl: '',
      config: '{}',
      services: [...SERVICES],
      credentials: {},
    });
    setAddOpen(true);
  }

  function openConfig(provider: Provider) {
    const config = (provider.configJson ?? {}) as Record<string, unknown>;
    setNetworkCodes(networkCodesFrom(config));
    setTestEndpoint(String(config.testEndpoint ?? ''));
    setTestMethod(String(config.testMethod ?? 'GET').toUpperCase());
    setEditing(provider);
    setError(null);
    setForm((current) => ({
      ...current,
      credentials: {},
      config: JSON.stringify(config, null, 2),
    }));
  }

  function mergedConfig(base: string, includeConnectionTest = true): Record<string, unknown> {
    const parsed = JSON.parse(base || '{}') as Record<string, unknown>;
    const codes = Object.fromEntries(
      Object.entries(networkCodes)
        .map(([key, value]) => [key, value.trim()])
        .filter(([, value]) => Boolean(value)),
    );
    if (Object.keys(codes).length > 0) {
      parsed.networkCodes = { ...((parsed.networkCodes as Record<string, string>) ?? {}), ...codes };
    }
    if (includeConnectionTest) {
      const endpoint = testEndpoint.trim();
      if (endpoint) parsed.testEndpoint = endpoint;
      else delete parsed.testEndpoint;
      parsed.testMethod = testMethod;
    }
    return parsed;
  }

  function restoreRecommended() {
    const adapterKey = editing?.adapterKey ?? form.adapterKey;
    let current: Record<string, unknown> = {};
    try {
      current = JSON.parse(form.config || '{}') as Record<string, unknown>;
    } catch {
      /* replace invalid JSON with the preset */
    }
    const defaults = defaultProviderConfig(adapterKey) as Record<string, unknown>;
    const codes = {
      ...((current.networkCodes as Record<string, string>) ?? {}),
      ...networkCodes,
    };
    setTestEndpoint(String(defaults.testEndpoint ?? ''));
    setTestMethod(String(defaults.testMethod ?? 'GET').toUpperCase());
    setForm((value) => ({
      ...value,
      config: JSON.stringify(
        {
          ...defaults,
          ...(codes && Object.keys(codes as Record<string, string>).length > 0 ? { networkCodes: codes } : {}),
        },
        null,
        2,
      ),
    }));
  }

  async function addProvider() {
    setError(null);
    let parsedConfig: Record<string, unknown>;
    try {
      parsedConfig = mergedConfig(form.config, false);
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
          config: parsedConfig,
          services: form.services.map((service, index) => ({ service, enabled: true, priority: 10 + index })),
        },
      });
      toast({ title: 'Provider connected', tone: 'success' });
      setAddOpen(false);
      setForm({ name: '', slug: '', adapterKey: 'tekbhub', baseUrl: '', config: '{}', services: [...SERVICES], credentials: {} });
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
      parsedConfig = mergedConfig(form.config);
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
          // Saving corrected credentials/endpoints should clear the stale red
          // failure banner immediately; the next test or sale records fresh
          // health.
          resetHealth: true,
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
      const data = await api<{ result: { ok: boolean; verified?: boolean; message: string; latencyMs?: number } }>(`/api/admin/providers/${provider.id}/test`, { method: 'POST' });
      const unverified = data.result.verified === false;
      toast({
        title: unverified
          ? 'Credentials not verified'
          : data.result.ok
            ? 'Credentials accepted'
            : 'Provider check failed',
        description: `${data.result.message}${data.result.latencyMs ? ` (${data.result.latencyMs}ms)` : ''}`,
        tone: unverified ? 'warning' : data.result.ok ? 'success' : 'error',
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
          .filter((row) => row.service === service && !row.remove)
          .sort((a, b) => a.priority - b.priority),
      );
    }
    return map;
  }, [services]);

  function updateRoute(id: string, patch: Partial<ProviderService>) {
    setServices((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function assignProvider(service: string, providerId: string) {
    const existing = services.find((row) => row.providerId === providerId && row.service === service);
    if (existing) {
      updateRoute(existing.id, { remove: false, enabled: true });
      return;
    }
    const rows = services.filter((row) => row.service === service && !row.remove);
    const priority = rows.length > 0 ? Math.max(...rows.map((row) => row.priority)) + 10 : 10;
    setServices((current) => [
      ...current,
      {
        id: `pending-${service}-${providerId}`,
        providerId,
        service,
        enabled: true,
        priority,
        pending: true,
      },
    ]);
  }

  function unassignRoute(route: ProviderService) {
    setServices((current) =>
      route.pending
        ? current.filter((row) => row.id !== route.id)
        : current.map((row) => (row.id === route.id ? { ...row, remove: true } : row)),
    );
  }

  async function saveRoutes() {
    setSavingRoutes(true);
    try {
      const payload = services
        .filter((row) => (SERVICES as readonly string[]).includes(row.service))
        .map((row) => ({
          providerId: row.providerId,
          service: row.service,
          enabled: row.enabled,
          priority: row.priority,
          ...(row.remove ? { remove: true } : {}),
        }));
      if (payload.length === 0) {
        toast({ title: 'No provider routes to save', description: 'Assign a provider to a service first.', tone: 'error' });
        return;
      }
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
        <Button size="sm" onClick={openAdd}><Plus className="h-3.5 w-3.5" /> Connect provider</Button>
      </div>

      {providers
        .filter((provider) => requiresNetworkIds(provider) && networkCodeStatus(provider) < NETWORK_KEYS.length)
        .map((provider) => (
          <div key={`network-warning-${provider.id}`} className="card mb-4 flex flex-col gap-3 border-amber-300 bg-amber-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700">
                <KeyRound className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[12.5px] font-bold text-ink-900">Network IDs missing for {provider.name}</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-ink-600">
                  Data and airtime are blocked until all four IDs are saved. Copy them from your {provider.name}{' '}
                  dashboard/API docs — do not guess.
                </p>
              </div>
            </div>
            <Button size="sm" onClick={() => openConfig(provider)}>
              <KeyRound className="h-3.5 w-3.5" /> Add network IDs
            </Button>
          </div>
        ))}

      <div className="card mb-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-4 py-3">
          <div>
            <p className="flex items-center gap-1.5 text-[13px] font-bold text-ink-900">
              <ShieldAlert className="h-4 w-4 text-brand-600" /> Purchase readiness
            </p>
            <p className="text-[11px] text-ink-500">
              This is the exact check a sale performs before your wallet is debited. A red section means the order
              cannot leave this server.
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => void loadDiagnostics()} loading={diagnosticsLoading} icon={diagnosticsLoading ? undefined : <RefreshCw className="h-3.5 w-3.5" />}>
            Re-check
          </Button>
        </div>
        {diagnosticsLoading && diagnostics.length === 0 ? (
          <div className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => <div key={i} className="skeleton h-16" />)}
          </div>
        ) : diagnostics.length === 0 ? (
          <p className="p-4 text-[11.5px] text-ink-500">Connect a provider to see purchase readiness.</p>
        ) : (
          <div className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-3">
            {diagnostics.map((item) => {
              const blocked = item.readyCount === 0;
              const critical = blocked && (item.service === 'DATA' || item.service === 'AIRTIME');
              return (
                <div
                  key={item.service}
                  className={cn(
                    'rounded-xl border px-3 py-2.5',
                    critical ? 'border-rose-200 bg-rose-50/60' : blocked ? 'border-amber-200 bg-amber-50/50' : 'border-emerald-200 bg-emerald-50/40',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11.5px] font-bold text-ink-900">{item.service.replace('_', ' ')}</p>
                    <span className={cn('badge !text-[9px]', blocked ? 'badge-danger' : 'badge-success')}>
                      {blocked ? 'blocked' : `${item.readyCount} ready`}
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] leading-relaxed text-ink-600">{item.summary}</p>
                  {item.routes.length > 0 ? (
                    <div className="mt-1.5 space-y-0.5">
                      {item.routes.slice(0, 3).map((route) => (
                        <p key={route.providerId} className="truncate text-[9.5px] text-ink-500">
                          <span className={route.ready ? 'font-semibold text-emerald-700' : 'font-semibold text-rose-700'}>
                            {route.ready ? '✓' : '×'} {route.providerName}
                          </span>
                          {route.ready
                            ? ` · ${route.adapterKey === 'mock' ? 'in-process sandbox' : route.endpoint ?? 'purchase endpoint'}${route.networkMappingRequired ? ` · IDs: ${route.networkCodes.length > 0 ? route.networkCodes.join(', ') : 'missing'}` : ''}`
                            : ` · ${route.issue}`}
                        </p>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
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
                {requiresNetworkIds(provider) ? (
                  <span className={cn('badge !text-[9px]', networkCodeStatus(provider) === NETWORK_KEYS.length ? 'badge-success' : 'badge-warning')}>
                    Network IDs {networkCodeStatus(provider)}/{NETWORK_KEYS.length}
                  </span>
                ) : null}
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
                <Button size="sm" variant="ghost" onClick={() => openConfig(provider)}>
                  <Settings2 className="h-3.5 w-3.5" /> Configure
                </Button>
                {requiresNetworkIds(provider) ? (
                  <Button
                    size="sm"
                    variant={networkCodeStatus(provider) === NETWORK_KEYS.length ? 'outline' : 'primary'}
                    onClick={() => openConfig(provider)}
                  >
                    <KeyRound className="h-3.5 w-3.5" /> {networkCodeStatus(provider) === NETWORK_KEYS.length ? 'Network IDs' : 'Add network IDs'}
                  </Button>
                ) : null}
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
            <p className="text-[11px] text-ink-500">Assign any compatible provider to each service. Lower priority runs first; on failure we try the next healthy provider.</p>
          </div>
          <Button size="sm" onClick={saveRoutes} loading={savingRoutes}><Save className="h-3.5 w-3.5" /> Save routing</Button>
        </div>
        <div className="divide-y divide-ink-100">
          {SERVICES.map((service) => {
            const rows = routesByService.get(service) ?? [];
            const assignedIds = new Set(rows.map((row) => row.providerId));
            const availableProviders = providers.filter(
              (provider) =>
                provider.kind === 'VTU' &&
                !assignedIds.has(provider.id) &&
                adapterSupportsService(provider.adapterKey, service),
            );
            return (
              <div key={service} className="p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Zap className="h-3.5 w-3.5 text-brand-600" />
                  <p className="text-[12px] font-bold text-ink-900">{service.replace('_', ' ')}</p>
                  {rows.length === 0 ? (
                    <span className="badge badge-warning !text-[9px]">no provider assigned</span>
                  ) : (
                    <span className="text-[10px] text-ink-400">
                      {rows.filter((row) => row.enabled).length} of {rows.length} enabled
                    </span>
                  )}
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {rows.map((route) => {
                    const provider = providers.find((p) => p.id === route.providerId);
                    const supported = provider
                      ? adapterSupportsService(provider.adapterKey, service)
                      : false;
                    return (
                      <div
                        key={route.id}
                        className={cn(
                          'flex items-center gap-2 rounded-lg border px-2.5 py-2',
                          supported ? 'border-ink-200' : 'border-amber-300 bg-amber-50/60',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={route.enabled}
                          onChange={(event) => updateRoute(route.id, { enabled: event.target.checked })}
                          className="h-3.5 w-3.5 rounded border-ink-300 text-brand-600"
                          aria-label={`Enable ${provider?.name ?? ''} for ${service}`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11px] font-semibold text-ink-800">{provider?.name ?? 'Provider'}</p>
                          <p className={cn('text-[9px]', supported ? 'text-ink-400' : 'font-semibold text-amber-700')}>
                            {supported
                              ? `${provider?.healthStatus.toLowerCase() ?? 'unknown'}${route.pending ? ' · unsaved' : ''}`
                              : 'adapter cannot vend this service'}
                          </p>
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
                        <button
                          type="button"
                          onClick={() => unassignRoute(route)}
                          className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-ink-400 transition hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Remove ${provider?.name ?? 'provider'} from ${service}`}
                          title="Remove assignment"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
                {availableProviders.length > 0 ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <select
                      value=""
                      onChange={(event) => {
                        if (event.target.value) assignProvider(service, event.target.value);
                      }}
                      className="select h-8 w-full max-w-[240px] py-1 text-[11px]"
                      aria-label={`Assign a provider to ${service}`}
                    >
                      <option value="">Assign a provider…</option>
                      {availableProviders.map((provider) => (
                        <option key={provider.id} value={provider.id}>
                          {provider.name}
                          {provider.status !== 'ACTIVE' ? ` (${provider.status.toLowerCase()})` : ''}
                        </option>
                      ))}
                    </select>
                    <span className="text-[10px] text-ink-400">Saved with the routing changes.</span>
                  </div>
                ) : null}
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
            <Select
              id="p-adapter"
              value={form.adapterKey}
              onChange={(e) => {
                const adapterKey = e.target.value;
                setForm({
                  ...form,
                  adapterKey,
                  services: SERVICES.filter((service) => adapterSupportsService(adapterKey, service)),
                });
              }}
            >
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
        <NetworkCodeFields
          values={networkCodes}
          required={form.adapterKey === 'maatopup'}
          onChange={(key, value) => setNetworkCodes((current) => ({ ...current, [key]: value }))}
        />
        <div className="mt-3 flex items-center justify-between gap-2">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-ink-500">Advanced config (JSON)</p>
          <button type="button" onClick={restoreRecommended} className="text-[10px] font-semibold text-brand-700 hover:underline">Restore recommended endpoints</button>
        </div>
        <textarea id="p-config" rows={4} className="input mt-1 font-mono text-[11px]" value={form.config} onChange={(e) => setForm({ ...form, config: e.target.value })} />
        <div className="mt-3">
          <p className="label">Services</p>
          <div className="flex flex-wrap gap-2">
            {SERVICES.filter((service) => adapterSupportsService(form.adapterKey, service)).map((service) => (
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
          {adapterSupportsService(form.adapterKey, 'DATA') ? null : (
            <p className="mt-2 text-[10.5px] text-ink-500">This provider does not vend VTU services.</p>
          )}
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
            <div className="rounded-xl border border-ink-200 bg-ink-50/50 p-3">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-ink-500">Connection test</p>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-ink-500">
                The test must call an authenticated balance, status or sign-in endpoint. A homepage
                URL only proves the domain is online. TekB Hub and QuicklySIM sign in at
                <code className="mx-1">POST /api/user</code> and only pass when an AccessToken is
                returned.
              </p>
              <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_110px]">
                <Field
                  label="Authenticated test / sign-in endpoint"
                  htmlFor="e-test-endpoint"
                  hint="Path or full URL, e.g. /api/user or /api/v1/balance"
                >
                  <Input
                    id="e-test-endpoint"
                    value={testEndpoint}
                    onChange={(event) => setTestEndpoint(event.target.value)}
                    placeholder="/api/v1/balance"
                  />
                </Field>
                <Field label="Method" htmlFor="e-test-method">
                  <Select
                    id="e-test-method"
                    value={testMethod}
                    onChange={(event) => setTestMethod(event.target.value)}
                  >
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                  </Select>
                </Field>
              </div>
              {!testEndpoint.trim() || testEndpoint.trim() === '/' ? (
                <p className="mt-2 text-[10.5px] font-semibold text-amber-700">
                  No authenticated endpoint is set, so the connection test will report “Credentials
                  not verified” instead of a false green tick.
                </p>
              ) : null}
            </div>
            <NetworkCodeFields
              values={networkCodes}
              required={editing.adapterKey === 'maatopup'}
              onChange={(key, value) => setNetworkCodes((current) => ({ ...current, [key]: value }))}
            />
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-ink-500">Advanced config (JSON)</p>
              <button type="button" onClick={restoreRecommended} className="text-[10px] font-semibold text-brand-700 hover:underline">Restore recommended endpoints</button>
            </div>
            <textarea
              id="e-config"
              rows={7}
              className="input font-mono text-[11px]"
              value={form.config}
              onChange={(event) => setForm({ ...form, config: event.target.value })}
            />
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
