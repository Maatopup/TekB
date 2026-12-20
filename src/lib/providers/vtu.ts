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

/**
 * Config-driven adapter used by the TekBHub, Maatopup and QuicklySIM presets
 * (and any other JSON-over-HTTP VTU provider). Because provider docs require a
 * logged-in account, endpoint paths, auth headers and field names are all
 * editable per tenant from the admin dashboard — no code change required.
 */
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
    const timeoutMs = this.timeoutFor(config);
    const url = resolveUrl(provider, config, request.transaction.service);
    const headers = buildAuthHeaders(credentials, config);
    const body = buildRequestBody(request, config);
    const result = await postJson(url, body, headers, timeoutMs);
    const mappings = (config.mappings ?? {}) as ProviderMappings;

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
    const headers = buildAuthHeaders(credentials, config);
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
    const mapping = mappings.request ?? {};
    if (Object.keys(mapping).length > 0) {
      for (const [canonicalField, providerField] of Object.entries(mapping)) {
        if (providerField && canonicalField in canonical) {
          body[providerField] = canonical[canonicalField as keyof typeof canonical];
        }
      }
    } else {
      Object.assign(body, canonical);
    }

    const response = await postJson(url, body, headers, timeoutMs);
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
      asString(getPath(payload, 'customer.name')),
      asString(getPath(payload, 'data.customerName')),
      asString(getPath(payload, 'data.customer_name')),
      asString(getPath(payload, 'name')),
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
          asString(getPath(payload, 'data.message')),
        ) ?? (success ? 'Customer verified' : 'Verification failed'),
      raw: response.payload,
    };
  }

  async testConnection(provider: ProviderRow, credentials: Record<string, string>) {
    const config = (provider.configJson ?? {}) as Record<string, unknown>;
    if (!provider.baseUrl) {
      return { ok: false, message: 'Add the provider base URL first', latencyMs: 0 };
    }
    const testPath = (config.testEndpoint as string) ?? '/';
    const url = testPath.startsWith('http')
      ? testPath
      : `${provider.baseUrl.replace(/\/$/, '')}${testPath.startsWith('/') ? '' : '/'}${testPath}`;
    const headers = buildAuthHeaders(credentials, config);
    const result = await getJson(url, headers, 8000);
    if (result.error) {
      return { ok: false, message: result.error, latencyMs: result.latencyMs };
    }
    if (result.status === 401 || result.status === 403) {
      return {
        ok: false,
        message: `Provider rejected the credentials (HTTP ${result.status}). Check the API token.`,
        latencyMs: result.latencyMs,
      };
    }
    const reachable = result.status > 0 && result.status < 500;
    return {
      ok: reachable,
      message: reachable
        ? `Reachable (HTTP ${result.status}). Validate credentials with a sandbox transaction.`
        : `Provider returned HTTP ${result.status}`,
      latencyMs: result.latencyMs,
    };
  }
}
