import type { ProviderConfig } from '@/db/schema';
import type { ServiceType } from '@/lib/constants';

export const ALL_SERVICES: ServiceType[] = [
  'DATA',
  'AIRTIME',
  'ELECTRICITY',
  'CABLE',
  'RECHARGE_PIN',
  'EXAM_PIN',
];

const commonEndpoints: ProviderConfig['endpoints'] = {
  DATA: '/api/v1/data',
  AIRTIME: '/api/v1/airtime',
  ELECTRICITY: '/api/v1/electricity',
  CABLE: '/api/v1/cable',
  RECHARGE_PIN: '/api/v1/recharge-pin',
  EXAM_PIN: '/api/v1/exam-pin',
};

const commonMappings: ProviderConfig['mappings'] = {
  request: {
    network: 'network',
    phone: 'phone',
    plan: 'plan',
    amount: 'amount',
    biller: 'biller',
    meterType: 'meter_type',
    reference: 'reference',
    callbackUrl: 'callback_url',
  },
  statusPath: 'status',
  messagePath: 'message',
  referencePath: 'data.reference',
  customerNamePath: 'data.customer_name',
  successValues: ['success', 'successful', 'true', '00', '200', 'completed'],
  pendingValues: ['pending', 'processing', 'queued'],
};

/**
 * Starting points for the three VTU vendors requested by the business.
 * Vendor docs are behind a login, so the endpoint paths/field names below are
 * editable defaults: open Admin → API Providers, edit the provider and paste
 * the exact endpoint + field mapping from your vendor dashboard. The adapter
 * handles bearer tokens, API-key headers, header pairs, Basic/Base64
 * username:password tokens and JSON field mapping.
 */
export function defaultProviderConfig(adapterKey: string): ProviderConfig {
  switch (adapterKey) {
    case 'maatopup':
      // Endpoint paths follow the published Maatopup API: services live under
      // /api/<service> (not /api/v1), verification is service-specific, and
      // transaction lookups use /api/transaction/status.
      return {
        baseUrl: 'https://maatopup.com',
        // Maatopup authenticates with a single API token sent in the
        // Authorization header. Its API does not use a Bearer prefix and has
        // no separate secret key, so the value must be sent verbatim.
        authType: 'api-key',
        apiKeyHeader: 'Authorization',
        timeoutMs: 20000,
        endpoints: {
          DATA: '/api/data',
          AIRTIME: '/api/airtime',
          ELECTRICITY: '/api/electricity',
          CABLE: '/api/cabletv',
          EXAM_PIN: '/api/exam',
        },
        verifyEndpoint: '/api/electricity/verify',
        verifyEndpoints: {
          ELECTRICITY: '/api/electricity/verify',
          CABLE: '/api/cabletv/verify',
        },
        statusEndpoint: '/api/transaction/status',
        // Status lookups are POST-only as well.
        statusMethod: 'POST',
        testEndpoint: '/api/transaction/status',
        // The status endpoint only answers POST. Testing it with GET produced
        // a misleading "Only POST method is allowed" failure in the dashboard.
        testMethod: 'POST',
        // Maatopup validates the numeric network ID, not the network name, and
        // silently falls back to its first network when the value is not an
        // integer. Require an explicit mapping so we never send MTN traffic to
        // the wrong network.
        requireNetworkCodes: true,
        // Maatopup's published API expects `ref` and service-specific field
        // names (`data_plan`, `provider`, `meternumber`, `iucnumber`).
        mappings: {
          ...commonMappings,
          messagePath: 'msg',
          referencePath: 'ref',
          requestByService: {
            DATA: {
              network: 'network',
              phone: 'phone',
              plan: 'data_plan',
              reference: 'ref',
            },
            AIRTIME: {
              network: 'network',
              phone: 'phone',
              amount: 'amount',
              airtimeType: 'airtime_type',
              reference: 'ref',
            },
            ELECTRICITY: {
              biller: 'provider',
              phone: 'phone',
              recipient: 'meternumber',
              amount: 'amount',
              meterType: 'metertype',
              reference: 'ref',
            },
            CABLE: {
              biller: 'provider',
              phone: 'phone',
              recipient: 'iucnumber',
              plan: 'plan',
              reference: 'ref',
            },
            EXAM_PIN: {
              plan: 'provider',
              quantity: 'quantity',
              reference: 'ref',
            },
          },
        },
        amountUnit: 'naira',
      };
    case 'quicklysim':
      return {
        baseUrl: 'https://quicklysim.com',
        // Published QuicklySIM flow:
        //   1. POST /api/user with `Authorization: Basic base64(email:password)`
        //   2. Read the short-lived `AccessToken` from the JSON response
        //   3. Send `Authorization: Token {AccessToken}` on /api/data etc.
        // Sending Basic to /api/data is rejected even when the password is
        // correct, which is what made purchases fail after a green test.
        authType: 'session-token',
        tokenEndpoint: '/api/user',
        tokenMethod: 'POST',
        tokenAuthPrefix: 'Basic',
        tokenHeaderPrefix: 'Token',
        tokenField: 'AccessToken',
        // The docs say the token lasts 30 minutes even though the example
        // response shows expires_in: 60. Refresh before the shorter window.
        tokenTtlSeconds: 1500,
        timeoutMs: 20000,
        endpoints: {
          DATA: '/api/data',
          AIRTIME: '/api/topup',
        },
        statusEndpoint: '',
        testEndpoint: '/api/user',
        testMethod: 'POST',
        planIdAsNumber: true,
        mappings: {
          ...commonMappings,
          requestByService: {
            DATA: {
              phone: 'phone',
              plan: 'data_plan',
              reference: 'request-id',
            },
            AIRTIME: {
              network: 'network',
              phone: 'phone',
              amount: 'amount',
              reference: 'request-id',
            },
          },
        },
        amountUnit: 'naira',
      };
    case 'tekbhub':
    default:
      return {
        baseUrl: 'https://tekbhub.com',
        // Published TekB Hub flow (API Reference → Authentication):
        //   POST https://tekbhub.com/api/user
        //   Authorization: Basic base64(username:password)
        // The response contains an AccessToken which must be used for the
        // actual purchase calls. The old config sent the Base64 credential
        // itself on every request, so /api/data answered 401.
        authType: 'session-token',
        tokenEndpoint: '/api/user',
        tokenMethod: 'POST',
        tokenAuthPrefix: 'Basic',
        tokenHeaderPrefix: 'Token',
        tokenField: 'AccessToken',
        tokenTtlSeconds: 1500,
        timeoutMs: 20000,
        endpoints: {
          ...commonEndpoints,
          // TekB Hub and QuicklySIM expose the same documented API layout for
          // data/airtime; the /api/v1 paths were guesses and returned 404.
          DATA: '/api/data',
          AIRTIME: '/api/topup',
        },
        verifyEndpoint: '/api/v1/verify-customer',
        statusEndpoint: '/api/v1/transactions/{reference}',
        testEndpoint: '/api/user',
        testMethod: 'POST',
        planIdAsNumber: true,
        mappings: {
          ...commonMappings,
          requestByService: {
            DATA: {
              phone: 'phone',
              plan: 'data_plan',
              reference: 'request-id',
            },
            AIRTIME: {
              network: 'network',
              phone: 'phone',
              amount: 'amount',
              reference: 'request-id',
            },
          },
        },
        amountUnit: 'naira',
      };
  }
}

export const PROVIDER_CREDENTIAL_FIELDS: Record<string, Array<{ key: string; label: string; hint?: string }>> = {
  tekbhub: [
    { key: 'username', label: 'API username', hint: 'TekB Hub dashboard → API credentials. Sent with the password as Basic Base64(username:password).' },
    { key: 'password', label: 'API password', hint: 'Exchanged at POST /api/user for an AccessToken used by purchases.' },
  ],
  maatopup: [
    {
      key: 'apiKey',
      label: 'API key',
      hint: 'Maatopup dashboard → Developer → API key. This is the only credential Maatopup needs.',
    },
  ],
  quicklysim: [
    { key: 'email', label: 'Account email', hint: 'The email address on your QuicklySIM dashboard account' },
    { key: 'password', label: 'Password', hint: 'Exchanged at POST /api/user for an AccessToken used by purchases.' },
  ],
  generic: [
    { key: 'token', label: 'Token / API key' },
    { key: 'apiSecret', label: 'API secret (header-pair auth)' },
  ],
  mock: [],
  payvessel: [
    { key: 'apiKey', label: 'PayVessel API key' },
    { key: 'apiSecret', label: 'PayVessel API secret' },
    { key: 'businessId', label: 'Business ID' },
    { key: 'webhookSecret', label: 'Webhook secret (optional override)' },
  ],
};
