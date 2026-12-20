import type { ServiceType } from '@/lib/constants';
import type { ProviderRequest, ProviderResult, ProviderRow } from '@/lib/types';
import { BaseProviderAdapter, asString, describeFetchFailure, getJson, getPath } from './base';

/**
 * PayVessel is the platform's payment/collections provider (reserved accounts
 * and wallet-funding webhooks), not a VTU fulfilment provider. It is registered
 * here so the admin connection test and health history work like every other
 * provider; purchases are handled by the VTU adapters.
 */
export class PayVesselProviderAdapter extends BaseProviderAdapter {
  key = 'payvessel';
  label = 'PayVessel';

  supports(_service: ServiceType): boolean {
    return false;
  }

  async purchase(_request: ProviderRequest): Promise<ProviderResult> {
    return {
      outcome: 'FAILED',
      message: 'PayVessel is a payment provider and cannot fulfil VTU purchases.',
      latencyMs: 0,
      httpStatus: 0,
      definitive: true,
      errorCode: 'unsupported_service',
    };
  }

  async testConnection(provider: ProviderRow, credentials: Record<string, string>) {
    if (!provider.baseUrl) {
      return { ok: false, message: 'Add the PayVessel base URL first', latencyMs: 0 };
    }
    if (!credentials.apiKey || !credentials.apiSecret) {
      return {
        ok: false,
        message: 'Add both the PayVessel API key and API secret, then run the connection test.',
        latencyMs: 0,
      };
    }

    const url = `${provider.baseUrl.replace(/\/$/, '')}/pms/api/external/request/wallet/balance/`;
    const result = await getJson(
      url,
      {
        Accept: 'application/json',
        'api-key': credentials.apiKey,
        'api-secret': credentials.apiSecret,
      },
      8000,
    );

    if (result.error) {
      return { ok: false, message: result.error, latencyMs: result.latencyMs };
    }

    const payload = result.payload as Record<string, unknown> | null;
    const providerMessage = asString(getPath(payload, 'message'));
    const suffix = providerMessage ? `: ${providerMessage}` : '';

    if (result.status === 401 || result.status === 403) {
      return {
        ok: false,
        message: `PayVessel rejected the API key or secret (HTTP ${result.status})${suffix}`,
        latencyMs: result.latencyMs,
      };
    }
    if (result.status === 404) {
      return {
        ok: false,
        message: `PayVessel wallet endpoint not found (HTTP 404). Use https://api.payvessel.com as the base URL.`,
        latencyMs: result.latencyMs,
      };
    }
    if (result.status === 429) {
      return {
        ok: false,
        message: `PayVessel is rate limiting this server (HTTP 429)${suffix}`,
        latencyMs: result.latencyMs,
      };
    }
    if (result.status >= 500) {
      return {
        ok: false,
        message: `PayVessel server error (HTTP ${result.status})${suffix}`,
        latencyMs: result.latencyMs,
      };
    }
    if (result.status >= 400) {
      return {
        ok: false,
        message: `PayVessel rejected the request (HTTP ${result.status})${suffix}`,
        latencyMs: result.latencyMs,
      };
    }
    if (payload?.status === false) {
      return {
        ok: false,
        message: `PayVessel rejected the credentials${suffix || ': check the API key and secret.'}`,
        latencyMs: result.latencyMs,
      };
    }

    return {
      ok: true,
      message: 'PayVessel connected. API key and secret accepted.',
      latencyMs: result.latencyMs,
    };
  }
}

