import type {
  ProviderAdapter,
  ProviderMappings,
  ProviderRequest,
  ProviderResult,
  VerifyRequest,
  VerifyResult,
  ProviderRow,
} from '@/lib/types';
import type { ServiceType } from '@/lib/constants';

export function getPath(source: unknown, path: string | undefined): unknown {
  if (!path || source === null || source === undefined) return undefined;
  return path.split('.').reduce<unknown>((acc, key) => {
    if (acc && typeof acc === 'object' && key in (acc as Record<string, unknown>)) {
      return (acc as Record<string, unknown>)[key];
    }
    return undefined;
  }, source);
}

export function firstDefined<T>(...values: Array<T | undefined | null>): T | undefined {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

export function asString(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return undefined;
}

export function normalizeStatus(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

const DEFAULT_SUCCESS_VALUES = ['success', 'successful', 'true', '1', '00', '0', '200', 'completed', 'complete', 'approved', 'delivered'];
const DEFAULT_PENDING_VALUES = ['pending', 'processing', 'queued', 'initiated', 'awaiting'];
const DEFAULT_FAILURE_VALUES = [
  'failed',
  'failure',
  'error',
  'declined',
  'decline',
  'rejected',
  'reject',
  'denied',
  'cancelled',
  'canceled',
  'invalid',
  'insufficient',
  'insufficient_balance',
  'insufficient_funds',
  'not_successful',
  'not successful',
  'transaction failed',
  'transaction_failed',
  'false',
  '-1',
];

export interface InterpretOptions {
  mappings?: ProviderMappings;
  httpStatus?: number;
  latencyMs?: number;
}

/**
 * Interprets a provider's JSON response using configurable JSON paths.
 * Conservative by design: anything we cannot prove successful or definitively
 * failed becomes UNKNOWN so the engine can reconcile instead of double-charging.
 */
export function interpretProviderResponse(payload: unknown, options: InterpretOptions = {}): ProviderResult {
  const mappings = options.mappings ?? {};
  const successValues = (mappings.successValues ?? DEFAULT_SUCCESS_VALUES).map(normalizeStatus);
  const pendingValues = (mappings.pendingValues ?? DEFAULT_PENDING_VALUES).map(normalizeStatus);
  const failureValues = (mappings.failureValues ?? DEFAULT_FAILURE_VALUES).map(normalizeStatus);
  const canonicalFailureValues = failureValues.map((value) => value.replace(/[^a-z0-9-]/g, ''));

  const root = payload as Record<string, unknown> | null;
  const nested = (root?.data as Record<string, unknown> | undefined) ?? undefined;

  const statusValue = firstDefined(
    asString(getPath(root, mappings.statusPath ?? 'status')),
    asString(getPath(root, 'status')),
    asString(getPath(root, 'success')),
    asString(getPath(root, 'code')),
    asString(getPath(nested, 'status')),
    asString(getPath(root, 'data.status')),
  );
  const normalized = normalizeStatus(statusValue);

  const message =
    asString(getPath(root, mappings.messagePath ?? 'message')) ??
    asString(getPath(root, 'message')) ??
    asString(getPath(root, 'msg')) ??
    asString(getPath(root, 'error')) ??
    asString(getPath(nested, 'message')) ??
    undefined;

  const providerRef =
    asString(getPath(root, mappings.referencePath ?? 'reference')) ??
    asString(getPath(root, 'reference')) ??
    asString(getPath(root, 'transactionId')) ??
    asString(getPath(root, 'transaction_id')) ??
    asString(getPath(root, 'trxid')) ??
    asString(getPath(root, 'orderId')) ??
    asString(getPath(root, 'order_id')) ??
    asString(getPath(nested, 'reference')) ??
    asString(getPath(nested, 'transactionId')) ??
    undefined;

  const customerName =
    asString(getPath(root, mappings.customerNamePath ?? 'customerName')) ??
    asString(getPath(root, 'customer_name')) ??
    asString(getPath(root, 'customer.name')) ??
    asString(getPath(nested, 'customerName')) ??
    asString(getPath(nested, 'customer_name')) ??
    undefined;

  const token =
    asString(getPath(root, mappings.tokenPath ?? 'token')) ??
    asString(getPath(root, 'meterToken')) ??
    asString(getPath(root, 'units')) ??
    asString(getPath(nested, 'token')) ??
    undefined;

  const units =
    asString(getPath(root, mappings.unitsPath ?? 'units')) ??
    asString(getPath(root, 'unit')) ??
    asString(getPath(nested, 'units')) ??
    undefined;

  const rawPins = firstDefined(
    getPath(root, mappings.pinPath ?? 'pins'),
    getPath(root, 'pin'),
    getPath(nested, 'pins'),
  );
  let pins: Array<{ serial: string; pin: string }> | undefined;
  if (Array.isArray(rawPins)) {
    pins = rawPins
      .map((entry, index) => {
        if (typeof entry === 'string') return { serial: `S${index + 1}`, pin: entry };
        const obj = entry as Record<string, unknown>;
        return {
          serial: asString(obj.serial) ?? asString(obj.serialNumber) ?? `S${index + 1}`,
          pin: asString(obj.pin) ?? asString(obj.code) ?? '',
        };
      })
      .filter((p) => p.pin);
  } else if (typeof rawPins === 'string') {
    pins = [{ serial: asString(getPath(root, mappings.serialPath ?? 'serial')) ?? 'S1', pin: rawPins }];
  }

  const httpStatus = options.httpStatus ?? 200;
  const bodyIndicator = asString(root?.success) ?? statusValue;
  const isSuccess =
    successValues.includes(normalized) ||
    (root?.success === true && !pendingValues.includes(normalized)) ||
    (typeof bodyIndicator === 'string' && successValues.includes(bodyIndicator.toLowerCase()) && !pendingValues.includes(normalized));

  // Many Nigerian VTU APIs answer HTTP 200 with {"status":"failed"} or
  // {"success":false}. Treat those as definitive failures so the routing
  // engine automatically switches to the next provider instead of parking the
  // order as an unknown/pending transaction.
  const canonicalStatus = normalized.replace(/[^a-z0-9-]/g, '');
  const explicitFailure =
    root?.success === false ||
    failureValues.includes(normalized) ||
    canonicalFailureValues.includes(canonicalStatus) ||
    /^(failed|failure|error|declined|rejected|denied|cancelled|canceled)\b/.test(normalized) ||
    /^[45]\d\d$/.test(normalized);

  if (pendingValues.includes(normalized)) {
    return {
      outcome: 'PENDING',
      providerRef,
      message: message ?? 'Provider is processing this transaction',
      customerName,
      token,
      units,
      pins,
      raw: payload,
      httpStatus,
      latencyMs: options.latencyMs,
      definitive: true,
    };
  }

  if (isSuccess && !explicitFailure) {
    return {
      outcome: 'SUCCESS',
      providerRef,
      message: message ?? 'Completed',
      customerName,
      token,
      units,
      pins,
      raw: payload,
      httpStatus,
      latencyMs: options.latencyMs,
      definitive: true,
    };
  }

  if (explicitFailure || (httpStatus >= 400 && httpStatus < 500 && httpStatus !== 429)) {
    return {
      outcome: 'FAILED',
      providerRef,
      message: message ?? `Provider rejected the request (HTTP ${httpStatus})`,
      raw: payload,
      httpStatus,
      latencyMs: options.latencyMs,
      definitive: true,
      errorCode: statusValue,
    };
  }

  return {
    outcome: 'UNKNOWN',
    providerRef,
    message: message ?? `Unrecognised provider response (HTTP ${httpStatus})`,
    raw: payload,
    httpStatus,
    latencyMs: options.latencyMs,
    definitive: false,
    errorCode: statusValue,
  };
}

/* -------------------------------------------------------------------------- */
/* HTTP client                                                                */
/* -------------------------------------------------------------------------- */

export interface AuthConfig {
  authType?: string;
  authHeader?: string;
  apiKeyHeader?: string;
  apiSecretHeader?: string;
}

/**
 * Keeps previously-saved secrets when the admin fills only one field in the
 * "replace credentials" form. Replacing the whole object meant that saving an
 * API key and then saving its secret silently erased the first value, leaving
 * providers such as PayVessel permanently "missing" one half of the pair.
 */
export function mergeCredentials(
  existing: Record<string, string>,
  incoming: Record<string, string>,
): Record<string, string> {
  const merged = { ...existing };
  for (const [key, value] of Object.entries(incoming)) {
    if (typeof value === 'string' && value.trim().length > 0) merged[key] = value;
  }
  return merged;
}

export function buildAuthHeaders(
  credentials: Record<string, string>,
  config: Record<string, unknown>,
): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const authType = (config.authType as string | undefined) ?? 'bearer';
  // API-key providers use the `apiKey` field first; older configs may still
  // carry the same value in `token`, so keep that as a fallback.
  const token =
    authType === 'api-key'
      ? credentials.apiKey ?? credentials.token ?? credentials.publicKey ?? ''
      : credentials.token ?? credentials.apiKey ?? credentials.publicKey ?? '';
  const secret = credentials.apiSecret ?? credentials.secret ?? credentials.privateKey ?? '';
  const username = credentials.username ?? credentials.email ?? '';
  const password = credentials.password ?? credentials.apiSecret ?? credentials.secret ?? '';
  // Some providers (TekB Hub included) use the Base64 of `username:password`
  // as the Authorization value instead of a pre-issued API key. A legacy
  // `token` may already contain that encoded value, so pass it through.
  const basicToken =
    !username && !password && token
      ? token
      : Buffer.from(`${username}:${password}`, 'utf8').toString('base64');

  switch (authType) {
    case 'auto': {
      // Some vendors issue a dashboard API token but still accept the account
      // email/password as HTTP Basic. Prefer the token when it has been saved;
      // otherwise fall back to Basic so an existing installation keeps working
      // while the administrator switches to the token.
      headers[(config.authHeader as string) ?? 'Authorization'] = token
        ? `Bearer ${token}`
        : `Basic ${basicToken}`;
      break;
    }
    case 'basic': {
      const prefix = typeof config.basicAuthPrefix === 'string' ? config.basicAuthPrefix : 'Basic';
      headers[(config.authHeader as string) ?? 'Authorization'] = prefix ? `${prefix} ${basicToken}` : basicToken;
      break;
    }
    case 'basic-token': {
      const prefix = typeof config.basicAuthPrefix === 'string' ? config.basicAuthPrefix : '';
      headers[(config.authHeader as string) ?? 'Authorization'] = prefix ? `${prefix} ${basicToken}` : basicToken;
      break;
    }
    case 'api-key':
      headers[(config.apiKeyHeader as string) ?? 'x-api-key'] = token;
      break;
    case 'header-pair':
      headers[(config.apiKeyHeader as string) ?? 'api-key'] = token;
      headers[(config.apiSecretHeader as string) ?? 'api-secret'] = secret;
      break;
    case 'bearer':
    default:
      headers.Authorization = `Bearer ${token}`;
      break;
  }
  return headers;
}

export function resolveUrl(provider: ProviderRow, config: Record<string, unknown>, service: ServiceType): string {
  const base = (provider.baseUrl ?? (config.baseUrl as string) ?? '').replace(/\/$/, '');
  const endpoints = (config.endpoints ?? {}) as Record<string, string>;
  const path = endpoints[service] ?? endpoints.default ?? '';
  if (!base) throw new Error('Provider base URL is not configured');
  if (!path) throw new Error(`No endpoint configured for ${service}`);
  if (/^https?:\/\//i.test(path)) return path;
  return `${base}${path.startsWith('/') ? '' : '/'}${path}`;
}

export function buildRequestBody(
  request: ProviderRequest,
  config: Record<string, unknown>,
): Record<string, unknown> {
  const mappings = (config.mappings ?? {}) as ProviderMappings;
  const amountUnit = (config.amountUnit as string) ?? 'naira';
  const amountValue =
    amountUnit === 'kobo' ? request.transaction.amount : Math.round(request.transaction.amount) / 100;

  const accountNumber = request.transaction.recipient;
  const rawNetwork = request.transaction.network ?? '';
  const rawPlan = request.transaction.providerProductCode ?? request.transaction.planCode ?? '';
  // QuicklySIM documents data_plan as an integer. Most providers accept a
  // numeric string, but send a JSON number when the preset asks for it so a
  // strict validator cannot reject an otherwise valid plan ID.
  const plan =
    config.planIdAsNumber && rawPlan !== '' && Number.isFinite(Number(rawPlan))
      ? Number(rawPlan)
      : rawPlan;
  // Some providers (Maatopup included) identify networks by a numeric ID that
  // is only visible in the provider dashboard. Admins can map it below; the
  // network name is the fallback so unmapped tenants still fail loudly at the
  // provider instead of silently using the wrong network.
  const networkCodes = (config.networkCodes ?? {}) as Record<string, string>;
  const network =
    networkCodes[rawNetwork] ?? networkCodes[rawNetwork.toUpperCase()] ?? rawNetwork;

  const canonical: Record<string, unknown> = {
    network,
    phone: accountNumber,
    recipient: accountNumber,
    meterNumber: accountNumber,
    smartcardNumber: accountNumber,
    amount: amountValue,
    plan,
    planCode: plan,
    biller: request.transaction.providerBillerCode ?? request.transaction.billerCode ?? '',
    meterType: request.transaction.meterType ?? '',
    reference: request.transaction.reference,
    quantity: 1,
    airtimeType: 'VTU',
    callbackUrl: (config.callbackUrl as string) ?? '',
  };

  const body: Record<string, unknown> = {};
  const mapping =
    mappings.requestByService?.[request.transaction.service] ?? mappings.request ?? {};
  if (Object.keys(mapping).length === 0) {
    return { ...canonical };
  }
  for (const [canonicalField, providerField] of Object.entries(mapping)) {
    if (providerField && canonicalField in canonical) {
      body[providerField] = canonical[canonicalField];
    }
  }
  return body;
}

/**
 * Turns Node's opaque `fetch failed` into an actionable message without
 * leaking credentials or query strings. The most common causes in production
 * are DNS failures, an outbound firewall, or a TLS handshake rejected by the
 * provider's host.
 */
export function describeFetchFailure(error: unknown, url: string): string {
  const err = error as Error & { cause?: unknown };
  let host = url;
  try {
    const parsed = new URL(url);
    host = parsed.host || url;
  } catch {
    /* keep the raw value */
  }

  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
    return `Request to ${host} timed out before the provider replied.`;
  }

  const cause = (err?.cause ?? {}) as { code?: string; message?: string; errno?: number };
  const code = cause.code || (cause.errno ? String(cause.errno) : '');
  const detail = err?.message || 'fetch failed';

  let hint = '';
  switch (code) {
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      hint = 'DNS lookup failed. Check the base URL or this server\'s DNS.';
      break;
    case 'ECONNREFUSED':
      hint = 'The host refused the connection. Check the base URL and port.';
      break;
    case 'ECONNRESET':
    case 'EPIPE':
      hint = 'The connection was reset. The provider may be blocking this server.';
      break;
    case 'CERT_HAS_EXPIRED':
    case 'DEPTH_ZERO_SELF_SIGNED_CERT':
    case 'UNABLE_TO_VERIFY_LEAF_SIGNATURE':
    case 'ERR_TLS_CERT_ALTNAME_INVALID':
      hint = 'TLS certificate validation failed for the provider host.';
      break;
    case 'ETIMEDOUT':
      hint = 'The network connection timed out.';
      break;
    default:
      hint =
        'The server could not complete an outbound HTTPS request. Check this host\'s internet access, firewall allowlist and DNS.';
  }

  return `Could not reach ${host} (${code || detail}). ${hint}`;
}

/**
 * POSTs without letting a same-origin slash/base redirect downgrade the
 * request to GET. `fetch` follows 301/302 redirects with GET, which is fatal
 * for APIs such as Maatopup: `/api/data` answers with a redirect to
 * `/api/data/`, and the redirected GET is rejected with "Only POST method is
 * allowed". Credentials are never forwarded to a different origin.
 */
async function postFollowingRedirects(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
): Promise<Response> {
  let current = url;
  let payload = JSON.stringify(body);
  for (let hop = 0; hop < 4; hop += 1) {
    const response = await fetch(current, {
      method: 'POST',
      headers,
      body: payload,
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'manual',
      cache: 'no-store',
    });
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;

    const location = response.headers.get('location');
    if (!location) return response;
    const next = new URL(location, current);
    if (next.origin !== new URL(current).origin) return response;

    await response.body?.cancel();
    if (response.status === 303) {
      // 303 explicitly asks the client to switch to GET.
      return fetch(next, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'follow',
        cache: 'no-store',
      });
    }
    // 301/302 keep the POST body too. A vendor redirect must not turn a
    // purchase into an unauthenticated GET that may be misread as a failure.
    current = next.toString();
    payload = JSON.stringify(body);
  }
  return fetch(current, {
    method: 'POST',
    headers,
    body: payload,
    signal: AbortSignal.timeout(timeoutMs),
    redirect: 'follow',
    cache: 'no-store',
  });
}

export async function postJson(
  url: string,
  body: unknown,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<{ status: number; payload: unknown; latencyMs: number; error?: string }> {
  const started = Date.now();
  try {
    const response = await postFollowingRedirects(url, headers, body, timeoutMs);
    const text = await response.text();
    let payload: unknown = text;
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      /* keep raw text */
    }
    return { status: response.status, payload, latencyMs: Date.now() - started };
  } catch (error) {
    return {
      status: 0,
      payload: null,
      latencyMs: Date.now() - started,
      error: describeFetchFailure(error, url),
    };
  }
}

export async function getJson(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<{ status: number; payload: unknown; latencyMs: number; error?: string }> {
  const started = Date.now();
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
    const text = await response.text();
    let payload: unknown = text;
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      /* keep raw text */
    }
    return { status: response.status, payload, latencyMs: Date.now() - started };
  } catch (error) {
    return {
      status: 0,
      payload: null,
      latencyMs: Date.now() - started,
      error: describeFetchFailure(error, url),
    };
  }
}

export abstract class BaseProviderAdapter implements ProviderAdapter {
  abstract key: string;
  abstract label: string;
  abstract supports(service: ServiceType): boolean;
  abstract purchase(request: ProviderRequest): Promise<ProviderResult>;
  verify?(request: VerifyRequest): Promise<VerifyResult>;
  abstract testConnection(
    provider: ProviderRow,
    credentials: Record<string, string>,
  ): Promise<{ ok: boolean; verified?: boolean; message: string; latencyMs: number }>;

  protected timeoutFor(config: Record<string, unknown>): number {
    const configured = Number(config.timeoutMs ?? 15_000);
    return Number.isFinite(configured) ? Math.min(Math.max(configured, 3000), 45_000) : 15_000;
  }
}
