import type { ServiceType } from '@/lib/constants';
import type {
  ProviderMappings,
  ProviderRequest,
  ProviderResult,
  ProviderRow,
  VerifyRequest,
  VerifyResult,
} from '@/lib/types';
import {
  BaseProviderAdapter,
  buildAuthHeaders,
  buildRequestBody,
  firstDefined,
  asString,
  getJson,
  getPath,
  interpretProviderResponse,
  postJson,
  resolveUrl,
} from './base';
import { getProviderSessionToken, requestWithProviderAuth } from './session-auth';

/**
 * Config-driven adapter used by the TekBHub, Maatopup and QuicklySIM presets
 * (and any other JSON-over-HTTP VTU provider). Because provider docs require a
 * logged-in account, endpoint paths, auth headers and field names are all
 * editable per tenant from the admin dashboard — no code change required.
 */
/** A homepage request can only prove DNS/TLS; it never validates credentials. */
export function isUnauthenticatedTestPath(path: string | null | undefined): boolean {
  const value = String(path ?? '').trim();
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.pathname === '/' || url.pathname === '';
  } catch {
    return value === '/';
  }
}

export class VtuProviderAdapter extends BaseProviderAdapter {
  constructor(
    public key: string,
    public label: string,
    private supported: ServiceType[] = [
      'DATA',
      'AIRTIME',
      'ELECTRICITY',
      'CABLE',
      'RECHARGE_PIN',
      'EXAM_PIN',
    ],
  ) {
    super();
  }

  supports(service: ServiceType): boolean {
    return this.supported.includes(service);
  }

  async purchase(request: ProviderRequest): Promise<ProviderResult> {
    const { provider, config, credentials } = request;
    const service = request.transaction.service;
    const network = request.transaction.network ?? '';
    const networkCodes = (config.networkCodes ?? {}) as Record<string, string>;
    const networkMapped = Boolean(networkCodes[network] ?? networkCodes[network.toUpperCase()]);

    if (config.requireNetworkCodes && (service === 'DATA' || service === 'AIRTIME') && !networkMapped) {
      return {
        outcome: 'FAILED',
        message: `Network ID missing for ${network || 'this network'}. Add networkCodes to the provider config (for example {"MTN":"1","GLO":"2","AIRTEL":"3","9MOBILE":"4"}) using the IDs from the provider dashboard.`,
        latencyMs: 0,
        httpStatus: 0,
        definitive: true,
        errorCode: 'network_mapping_missing',
      };
    }

    const timeoutMs = this.timeoutFor(config);
    let url: string;
    try {
      url = resolveUrl(provider, config, request.transaction.service);
    } catch (error) {
      return {
        outcome: 'FAILED',
        message: `${(error as Error).message}. Open Admin → Providers → Configure and add the missing endpoint/base URL.`,
        latencyMs: 0,
        httpStatus: 0,
        definitive: true,
        errorCode: 'endpoint_missing',
      };
    }
    const body = buildRequestBody(request, config);
    const auth = await requestWithProviderAuth(provider, credentials, config, {
      url,
      method: 'POST',
      body,
      timeoutMs,
    });
    const mappings = (config.mappings ?? {}) as ProviderMappings;

    if (!auth.response) {
      // A rejected dashboard login can never succeed on retry, so fail
      // definitively and let the wallet be refunded instead of leaving the
      // customer's order hanging in UNKNOWN.
      const rejected = auth.authStatus === 401 || auth.authStatus === 403;
      return {
        outcome: rejected ? 'FAILED' : 'UNKNOWN',
        message: `${auth.authError ?? 'Provider authentication failed'}. Open Admin → Providers → Configure, save the dashboard login details and test the connection.`,
        httpStatus: auth.authStatus ?? 0,
        latencyMs: auth.authLatencyMs ?? 0,
        definitive: rejected,
        errorCode: 'provider_auth_failed',
        raw: { error: auth.authError },
      };
    }
    const result = auth.response;
    if (result.error) {
      return {
        outcome: 'UNKNOWN',
        message: result.error,
        httpStatus: result.status,
        latencyMs: result.latencyMs,
        definitive: false,
        errorCode: 'network_error',
        raw: { error: result.error },
      };
    }
    return interpretProviderResponse(result.payload, {
      mappings,
      httpStatus: result.status,
      latencyMs: result.latencyMs,
    });
  }

  async verify(request: VerifyRequest): Promise<VerifyResult> {
    const { provider, config, credentials } = request;
    const timeoutMs = this.timeoutFor(config);
    const perService = (config.verifyEndpoints ?? {}) as Record<string, string>;
    const verifyPath = perService[request.service] ?? (config.verifyEndpoint as string) ?? '/api/v1/verify';
    const base = (provider.baseUrl ?? '').replace(/\/$/, '');
    const url = /^https?:\/\//i.test(verifyPath) ? verifyPath : `${base}${verifyPath}`;
    const mappings = (config.mappings ?? {}) as ProviderMappings;

    const canonical = {
      biller: request.providerBillerCode ?? request.billerCode,
      phone: request.recipient,
      recipient: request.recipient,
      meterNumber: request.recipient,
      meterType: request.meterType ?? '',
      service: request.service,
    };
    const body: Record<string, unknown> = {};
    const mapping = mappings.requestByService?.[request.service] ?? mappings.request ?? {};
    if (Object.keys(mapping).length > 0) {
      for (const [canonicalField, providerField] of Object.entries(mapping)) {
        if (providerField && canonicalField in canonical) {
          body[providerField] = canonical[canonicalField as keyof typeof canonical];
        }
      }
    } else {
      Object.assign(body, canonical);
    }

    // TekB Hub and several Nigerian VTU APIs call the disco ID `provider` (or
    // `provider_id`) rather than `biller`. Send the aliases too so a saved unit
    // provider ID is not rejected with "Unit Provider Id Required" just because
    // the field name differed.
    if (this.key === 'tekbhub') {
      body.provider ??= canonical.biller;
      body.provider_id ??= canonical.biller;
      body.disco ??= canonical.biller;
      body.meter_number ??= canonical.meterNumber;
      body.meter_type ??= canonical.meterType;
    }

    const auth = await requestWithProviderAuth(provider, credentials, config, {
      url,
      method: 'POST',
      body,
      timeoutMs,
    });
    if (!auth.response) {
      return {
        success: false,
        message: auth.authError ?? 'Provider authentication failed',
        raw: { error: auth.authError },
      };
    }
    const response = auth.response;
    if (response.error) {
      return { success: false, message: response.error, raw: { error: response.error } };
    }
    const payload = response.payload as Record<string, unknown> | null;
    const success =
      payload?.success === true ||
      ['success', '00', '200', 'true'].includes(String(payload?.status ?? '').toLowerCase());
    const name = firstDefined(
      asString(getPath(payload, mappings.customerNamePath ?? 'customerName')),
      asString(getPath(payload, 'customer_name')),
      asString(getPath(payload, 'Customer_Name')),
      asString(getPath(payload, 'customer.name')),
      asString(getPath(payload, 'data.customerName')),
      asString(getPath(payload, 'data.customer_name')),
      asString(getPath(payload, 'content.Customer_Name')),
      asString(getPath(payload, 'name')),
      asString(getPath(payload, 'data.name')),
    );
    return {
      success: success && !!name,
      customerName: name,
      address: firstDefined(
        asString(getPath(payload, 'address')),
        asString(getPath(payload, 'customer.address')),
        asString(getPath(payload, 'data.address')),
      ),
      meterType: request.meterType,
      accountNumber: request.recipient,
      message:
        firstDefined(
          asString(getPath(payload, 'message')),
          asString(getPath(payload, 'msg')),
          asString(getPath(payload, 'data.message')),
          asString(getPath(payload, 'error')),
          asString(getPath(payload, 'data.error')),
          asString(getPath(payload, 'detail')),
        ) ?? (success ? 'Customer verified' : 'Verification failed'),
      raw: response.payload,
    };
  }

  async testConnection(provider: ProviderRow, credentials: Record<string, string>) {
    const config = (provider.configJson ?? {}) as Record<string, unknown>;
    if (!provider.baseUrl) {
      return { ok: false, message: 'Add the provider base URL first', latencyMs: 0 };
    }

    const token = credentials.token ?? credentials.apiKey ?? credentials.publicKey ?? '';
    const authType = (config.authType as string | undefined) ?? 'bearer';
    const usesBasicAuth =
      authType === 'basic' || authType === 'basic-token' || authType === 'session-token';
    const canUseBasic = Boolean((credentials.username || credentials.email) && credentials.password);
    const usesAutoAuth = authType === 'auto';
    const hasCredentials = authType === 'session-token'
      ? canUseBasic
      : usesBasicAuth
        ? Boolean(credentials.username || credentials.email || credentials.password || token)
        : usesAutoAuth
          ? Boolean(token || canUseBasic)
          : Boolean(token);
    if (authType !== 'none' && !hasCredentials) {
      return {
        ok: false,
        message: usesBasicAuth || usesAutoAuth
          ? 'Add the provider login details first, then run the connection test.'
          : 'Add the provider API key first, then run the connection test.',
        latencyMs: 0,
      };
    }

    // Session-token providers have no useful API-key check: the documented
    // authentication step *is* POST /api/user with Basic email:password. A
    // successful exchange proves the exact credentials used by purchases.
    if (authType === 'session-token') {
      const session = await getProviderSessionToken(provider, credentials, config, {
        force: true,
        timeoutMs: 10_000,
      });
      if (!session.token) {
        return {
          ok: false,
          message: session.error ?? 'The provider did not issue an access token.',
          latencyMs: session.latencyMs,
        };
      }
      return {
        ok: true,
        verified: true,
        message: `Dashboard login accepted and an access token was issued${
          session.balance ? ` (balance ₦${session.balance})` : ''
        }. Purchases will use Authorization: ${String(config.tokenHeaderPrefix ?? 'Token')} {AccessToken}.`,
        latencyMs: session.latencyMs,
      };
    }

    const testPath = String(config.testEndpoint ?? '').trim();
    if (isUnauthenticatedTestPath(testPath)) {
      return {
        ok: false,
        verified: false,
        message:
          'Credentials were not verified. This provider has no authenticated test endpoint configured, and a homepage request cannot validate the login details. Add a balance or status endpoint under Configure → Connection test, then test again.',
        latencyMs: 0,
      };
    }

    const url = testPath.startsWith('http')
      ? testPath
      : `${provider.baseUrl.replace(/\/$/, '')}${testPath.startsWith('/') ? '' : '/'}${testPath}`;
    const headers = buildAuthHeaders(credentials, config);
    const testMethod = String(config.testMethod ?? 'GET').toUpperCase();
    const result = testMethod === 'POST'
      ? await postJson(url, {}, headers, 8000)
      : await getJson(url, headers, 8000);
    if (result.error) {
      return { ok: false, message: result.error, latencyMs: result.latencyMs };
    }

    const payload = result.payload as Record<string, unknown> | null;
    const providerMessage = firstDefined(
      asString(getPath(payload, 'msg')),
      asString(getPath(payload, 'message')),
      asString(getPath(payload, 'error')),
      asString(getPath(payload, 'data.message')),
    );
    const suffix = providerMessage ? `: ${providerMessage}` : '';

    if (result.status === 401) {
      return {
        ok: false,
        message: `Provider rejected the ${usesBasicAuth ? 'login details' : 'API key'} (HTTP 401)${suffix}`,
        latencyMs: result.latencyMs,
      };
    }
    if (result.status === 403) {
      // Vendors use 403 for a rejected/ malformed Authorization header, not
      // just for a permission problem. Treat it as a failed test so the admin
      // sees the problem instead of a false green tick.
      return {
        ok: false,
        message: `The provider rejected the ${usesBasicAuth || usesAutoAuth ? 'credentials' : 'API key'} (HTTP 403)${suffix}. Check the Authorization format and the saved token.`,
        latencyMs: result.latencyMs,
      };
    }
    if (result.status === 404) {
      return {
        ok: false,
        message: `Test endpoint not found (HTTP 404) at ${testPath}. Check the configured test endpoint.`,
        latencyMs: result.latencyMs,
      };
    }
    if (result.status === 429) {
      return {
        ok: false,
        message: `Provider is rate limiting this server (HTTP 429)${suffix}`,
        latencyMs: result.latencyMs,
      };
    }
    if (result.status >= 500) {
      return {
        ok: false,
        message: `Provider server error (HTTP ${result.status})${suffix}`,
        latencyMs: result.latencyMs,
      };
    }
    if (result.status >= 400) {
      // 400/405/422 from an auth-gated endpoint means the token got past
      // authentication and the provider is complaining about the test payload.
      return {
        ok: true,
        verified: true,
        message: `API reachable and the ${usesBasicAuth ? 'login details were' : 'API key was'} accepted (HTTP ${result.status})${suffix}`,
        latencyMs: result.latencyMs,
      };
    }
    return {
      ok: true,
      verified: true,
      message: `API reachable and the ${usesBasicAuth ? 'login details were' : 'API key was'} accepted (HTTP ${result.status})${suffix}`,
      latencyMs: result.latencyMs,
    };
  }
}
