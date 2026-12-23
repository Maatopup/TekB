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
        // QuicklySIM's API lives directly under /api (not /api/v1). Its
        // dashboard issues a JWT/API token sent as Bearer; the account
        // email/password are also accepted as Basic for older accounts, so
        // `auto` uses the token when present and falls back to Basic.
        authType: 'auto',
        timeoutMs: 20000,
        endpoints: {
          DATA: '/api/data',
          AIRTIME: '/api/topup',
        },
        statusEndpoint: '',
        testEndpoint: '/api/user',
        testMethod: 'GET',
        mappings: { ...commonMappings },
        amountUnit: 'naira',
      };
    case 'tekbhub':
    default:
      return {
        baseUrl: 'https://tekbhub.com',
        // TekB Hub authenticates every request with the Base64-encoded
        // `username:password` string in the Authorization header. The value is
        // sent verbatim (no Bearer/Basic prefix), exactly as documented.
        authType: 'basic-token',
        timeoutMs: 20000,
        endpoints: { ...commonEndpoints },
        verifyEndpoint: '/api/v1/verify-customer',
        statusEndpoint: '/api/v1/transactions/{reference}',
        testEndpoint: '/',
        mappings: { ...commonMappings },
        amountUnit: 'naira',
      };
  }
}

export const PROVIDER_CREDENTIAL_FIELDS: Record<string, Array<{ key: string; label: string; hint?: string }>> = {
  tekbhub: [
    { key: 'username', label: 'API username', hint: 'Found in your TekB Hub dashboard → API credentials' },
    { key: 'password', label: 'API password', hint: 'Combined with the username and Base64-encoded as the Authorization token' },
  ],
  maatopup: [
    {
      key: 'apiKey',
      label: 'API key',
      hint: 'Maatopup dashboard → Developer → API key. This is the only credential Maatopup needs.',
    },
  ],
  quicklysim: [
    {
      key: 'token',
      label: 'API token / JWT',
      hint: 'QuicklySIM dashboard → API docs. Sent as Authorization: Bearer <token>. Recommended.',
    },
    {
      key: 'email',
      label: 'Account email (optional fallback)',
      hint: 'Only used when no API token is saved; sent with the password as Basic auth.',
    },
    { key: 'password', label: 'Password (optional fallback)' },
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
