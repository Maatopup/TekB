import { createHash } from 'node:crypto';
import {
  asString,
  buildAuthHeaders,
  firstDefined,
  getJson,
  getPath,
  postJson,
} from './base';
import type { ProviderRow } from '@/lib/types';

interface CachedToken {
  token: string;
  expiresAt: number;
}

const tokenCache = new Map<string, CachedToken>();
const TOKEN_CACHE_LIMIT = 200;

/**
 * Keeps the provider-token cache bounded. Entries are invalidated explicitly on
 * credential changes, but a long-lived Passenger worker can still accumulate
 * old provider/base-URL combinations; prune expired keys and then the oldest.
 */
function rememberToken(key: string, token: CachedToken) {
  const now = Date.now();
  for (const [cachedKey, cached] of tokenCache) {
    if (cached.expiresAt <= now) tokenCache.delete(cachedKey);
  }
  if (tokenCache.size >= TOKEN_CACHE_LIMIT) {
    const oldest = tokenCache.keys().next().value;
    if (oldest) tokenCache.delete(oldest);
  }
  tokenCache.delete(key);
  tokenCache.set(key, token);
}

function cacheKey(
  provider: ProviderRow,
  credentials: Record<string, string>,
  config: Record<string, unknown>,
): string {
  const username = credentials.username ?? credentials.email ?? '';
  const secret = credentials.password ?? '';
  const fingerprint = createHash('sha256')
    .update(`${username}:${secret}`)
    .digest('hex')
    .slice(0, 16);
  return [
    provider.id,
    provider.baseUrl ?? '',
    config.tokenEndpoint ?? '/api/user',
    fingerprint,
  ].join('|');
}

function tokenHeaders(token: string, config: Record<string, unknown>): Record<string, string> {
  const prefix =
    typeof config.tokenHeaderPrefix === 'string' ? config.tokenHeaderPrefix : 'Token';
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Authorization: prefix ? `${prefix} ${token}` : token,
  };
}

export interface SessionTokenResult {
  token?: string;
  expiresAt?: number;
  cached?: boolean;
  balance?: string;
  latencyMs: number;
  status?: number;
  error?: string;
}

/**
 * Exchanges the provider dashboard email/password (HTTP Basic) for a short-lived
 * AccessToken. TekB Hub and QuicklySIM both require `Authorization: Token
 * {AccessToken}` on purchases; resending Basic credentials to /api/data fails.
 */
export async function getProviderSessionToken(
  provider: ProviderRow,
  credentials: Record<string, string>,
  config: Record<string, unknown>,
  options: { force?: boolean; timeoutMs?: number } = {},
): Promise<SessionTokenResult> {
  const baseUrl = (provider.baseUrl ?? String(config.baseUrl ?? '')).replace(/\/$/, '');
  if (!baseUrl) {
    return { latencyMs: 0, error: 'Add the provider base URL first' };
  }

  const username = credentials.username ?? credentials.email ?? '';
  const password = credentials.password ?? '';
  if (!username || !password) {
    return {
      latencyMs: 0,
      error: 'Add the provider dashboard email/username and password, then test again.',
    };
  }

  const key = cacheKey(provider, credentials, config);
  const cached = tokenCache.get(key);
  if (!options.force && cached && cached.expiresAt > Date.now() + 30_000) {
    return { token: cached.token, expiresAt: cached.expiresAt, cached: true, latencyMs: 0 };
  }

  const endpoint = String(config.tokenEndpoint ?? '/api/user').trim() || '/api/user';
  const url = /^https?:\/\//i.test(endpoint)
    ? endpoint
    : `${baseUrl}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;
  const authPrefix =
    typeof config.tokenAuthPrefix === 'string' ? config.tokenAuthPrefix : 'Basic';
  const basic = Buffer.from(`${username}:${password}`, 'utf8').toString('base64');
  const timeoutMs = Number(
    options.timeoutMs ?? Math.min(Number(config.timeoutMs ?? 20_000), 45_000),
  );

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Authorization: authPrefix ? `${authPrefix} ${basic}` : basic,
  };
  const result = String(config.tokenMethod ?? 'POST').toUpperCase() === 'GET'
    ? await getJson(url, headers, timeoutMs)
    : await postJson(url, {}, headers, timeoutMs);

  if (result.error) return { latencyMs: result.latencyMs, error: result.error };

  const payload = result.payload as Record<string, unknown> | null;
  const providerMessage = firstDefined(
    asString(getPath(payload, 'message')),
    asString(getPath(payload, 'msg')),
    asString(getPath(payload, 'error')),
    asString(getPath(payload, 'data.message')),
  );
  const suffix = providerMessage ? `: ${providerMessage}` : '';

  if (result.status === 401 || result.status === 403) {
    return {
      latencyMs: result.latencyMs,
      status: result.status,
      error: `Provider rejected the dashboard login details (HTTP ${result.status})${suffix}`,
    };
  }
  if (result.status >= 400) {
    return {
      latencyMs: result.latencyMs,
      status: result.status,
      error: `Sign-in endpoint returned HTTP ${result.status}${suffix}. Check the tokenEndpoint and credentials.`,
    };
  }

  const tokenField = String(config.tokenField ?? 'AccessToken');
  const token = firstDefined(
    asString(getPath(payload, tokenField)),
    asString(getPath(payload, 'AccessToken')),
    asString(getPath(payload, 'access_token')),
    asString(getPath(payload, 'token')),
    asString(getPath(payload, 'data.AccessToken')),
  );
  if (!token) {
    return {
      latencyMs: result.latencyMs,
      status: result.status,
      error:
        'The provider sign-in succeeded but returned no AccessToken. Check tokenField in Advanced config and the vendor response format.',
    };
  }

  const configuredTtl = Number(config.tokenTtlSeconds);
  const expiresIn = Number(
    firstDefined(
      asString(getPath(payload, 'expires_in')),
      asString(getPath(payload, 'data.expires_in')),
    ) ?? 0,
  );
  const ttlSeconds = Number.isFinite(configuredTtl) && configuredTtl > 0
    ? configuredTtl
    : expiresIn > 0
      ? Math.min(expiresIn <= 180 ? expiresIn * 60 : expiresIn, 1500)
      : 1500;

  const expiresAt = Date.now() + Math.max(ttlSeconds, 60) * 1000;
  rememberToken(key, { token, expiresAt });

  return {
    token,
    expiresAt,
    latencyMs: result.latencyMs,
    status: result.status,
    balance: firstDefined(
      asString(getPath(payload, 'balance')),
      asString(getPath(payload, 'data.balance')),
    ),
  };
}

export function sessionTokenHeaders(
  token: string,
  config: Record<string, unknown>,
): Record<string, string> {
  return tokenHeaders(token, config);
}

export function clearProviderSessionToken(
  provider: ProviderRow,
  credentials: Record<string, string>,
  config: Record<string, unknown>,
): void {
  tokenCache.delete(cacheKey(provider, credentials, config));
}


export interface ProviderHttpResult {
  status: number;
  payload: unknown;
  latencyMs: number;
  error?: string;
}

export interface AuthenticatedResponse {
  response: ProviderHttpResult | null;
  authError?: string;
  authStatus?: number;
  authLatencyMs?: number;
}

/**
 * Sends one provider request with the correct auth for its config. Session
 * providers get their token first; a 401/403 from the resource endpoint is
 * retried once after a forced refresh so an expired cached token is invisible
 * to the customer.
 */
export async function requestWithProviderAuth(
  provider: ProviderRow,
  credentials: Record<string, string>,
  config: Record<string, unknown>,
  input: { url: string; method?: 'GET' | 'POST'; body?: unknown; timeoutMs: number },
): Promise<AuthenticatedResponse> {
  const method = (input.method ?? 'POST').toUpperCase();
  const send = (headers: Record<string, string>): Promise<ProviderHttpResult> =>
    method === 'GET'
      ? getJson(input.url, headers, input.timeoutMs)
      : postJson(input.url, input.body ?? {}, headers, input.timeoutMs);

  if (config.authType !== 'session-token') {
    return { response: await send(buildAuthHeaders(credentials, config)) };
  }

  let session = await getProviderSessionToken(provider, credentials, config, {
    timeoutMs: input.timeoutMs,
  });
  if (!session.token) {
    return {
      response: null,
      authError: session.error ?? 'Provider authentication failed',
      authStatus: session.status,
      authLatencyMs: session.latencyMs,
    };
  }

  let response = await send(sessionTokenHeaders(session.token, config));
  if (response.status === 401 || response.status === 403) {
    clearProviderSessionToken(provider, credentials, config);
    session = await getProviderSessionToken(provider, credentials, config, {
      force: true,
      timeoutMs: input.timeoutMs,
    });
    if (!session.token) {
      return {
        response,
        authError: session.error ?? 'Provider rejected the refreshed access token',
        authStatus: session.status ?? response.status,
        authLatencyMs: session.latencyMs,
      };
    }
    response = await send(sessionTokenHeaders(session.token, config));
  }
  return { response };
}
