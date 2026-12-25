import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAuthHeaders, buildRequestBody, describeFetchFailure, mergeCredentials, postJson } from '../src/lib/providers/base';
import {
  PROVIDER_CREDENTIAL_FIELDS,
  defaultProviderConfig,
} from '../src/lib/providers/presets';
import { isPayVesselLiveReady, isSandboxReservedAccount } from '../src/lib/services/payvessel';
import type { ProviderRequest } from '../src/lib/types';

function maatopupRequest(service: ProviderRequest['transaction']['service']) {
  return {
    transaction: {
      reference: 'DAT-ABC123-XYZ',
      service,
      recipient: '08031234567',
      amount: 70_000,
      network: 'MTN',
      planCode: 'MTN-1GB',
      providerProductCode: 'MTN_DT_1GB',
      providerBillerCode: '2',
      meterType: 'prepaid',
    },
  } as ProviderRequest;
}

test('Maatopup asks for a single API key', () => {
  const fields = PROVIDER_CREDENTIAL_FIELDS.maatopup;
  assert.equal(fields.length, 1);
  assert.equal(fields[0].key, 'apiKey');
});

test('Maatopup sends the API key verbatim in the Authorization header', () => {
  const config = defaultProviderConfig('maatopup');
  const headers = buildAuthHeaders({ apiKey: 'mp_live_123' }, config as Record<string, unknown>);
  assert.equal(headers.Authorization, 'mp_live_123');
  assert.equal(headers.authorization, undefined);
});

test('TekB Hub asks for a username and password', () => {
  const fields = PROVIDER_CREDENTIAL_FIELDS.tekbhub;
  assert.deepEqual(fields.map((field) => field.key), ['username', 'password']);
});

test('TekB Hub uses the documented Basic sign-in then Token access token', () => {
  const config = defaultProviderConfig('tekbhub');
  assert.equal(config.authType, 'session-token');
  assert.equal(config.tokenEndpoint, '/api/user');
  assert.equal(config.tokenAuthPrefix, 'Basic');
  assert.equal(config.tokenHeaderPrefix, 'Token');
  assert.equal(config.tokenField, 'AccessToken');
  assert.equal(config.testEndpoint, '/api/user');
  assert.equal(config.testMethod, 'POST');
  assert.equal(config.endpoints?.DATA, '/api/data');
});

test('QuicklySIM exchanges Basic email:password for a Token access token', () => {
  const fields = PROVIDER_CREDENTIAL_FIELDS.quicklysim;
  assert.deepEqual(fields.map((field) => field.key), ['email', 'password']);
  const config = defaultProviderConfig('quicklysim');
  assert.equal(config.authType, 'session-token');
  assert.equal(config.tokenEndpoint, '/api/user');
  assert.equal(config.tokenAuthPrefix, 'Basic');
  assert.equal(config.tokenHeaderPrefix, 'Token');
  assert.equal(config.testEndpoint, '/api/user');
});

test('QuicklySIM connection test POSTs /api/user with Basic auth', async () => {
  const { getAdapter } = await import('../src/lib/providers/index');
  const adapter = getAdapter('quicklysim');
  assert.ok(adapter);

  const captured: { url?: string; method?: string; headers?: Record<string, string> } = {};
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    captured.url = String(input);
    captured.method = init?.method;
    captured.headers = (init?.headers ?? {}) as Record<string, string>;
    return new Response(
      JSON.stringify({
        message: 'Authentication successful',
        AccessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test',
        balance: '1,000.00',
        token_type: 'Token',
        expires_in: 60,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  }) as typeof fetch;

  try {
    const result = await adapter.testConnection(
      {
        id: 'prv_quicklysim',
        name: 'QuicklySIM',
        baseUrl: 'https://quicklysim.com',
        configJson: defaultProviderConfig('quicklysim'),
      } as never,
      { email: 'merchant@example.com', password: 's3cret-pass' },
    );
    assert.equal(result.ok, true);
    assert.equal(result.verified, true);
    assert.match(result.message, /access token/i);
    assert.match(result.message, /balance/i);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(captured.url, 'https://quicklysim.com/api/user');
  assert.equal(captured.method, 'POST');
  assert.equal(
    captured.headers?.Authorization,
    `Basic ${Buffer.from('merchant@example.com:s3cret-pass', 'utf8').toString('base64')}`,
  );
});

test('standard Basic authentication is available when a provider requires it', () => {
  const headers = buildAuthHeaders(
    { username: 'api-user', password: 'api-pass' },
    { authType: 'basic' },
  );
  assert.equal(
    headers.Authorization,
    `Basic ${Buffer.from('api-user:api-pass', 'utf8').toString('base64')}`,
  );
});

test('Maatopup data requests use the documented field names', () => {
  const config = defaultProviderConfig('maatopup');
  const body = buildRequestBody(maatopupRequest('DATA'), config as Record<string, unknown>);
  assert.deepEqual(body, {
    network: 'MTN',
    phone: '08031234567',
    data_plan: 'MTN_DT_1GB',
    ref: 'DAT-ABC123-XYZ',
  });
});

test('network codes can map names to provider IDs', () => {
  const config = { ...defaultProviderConfig('maatopup'), networkCodes: { MTN: '1' } };
  const body = buildRequestBody(maatopupRequest('DATA'), config as Record<string, unknown>);
  assert.equal(body.network, '1');
});

test('cable requests use iucnumber and provider', () => {
  const config = defaultProviderConfig('maatopup');
  const request = maatopupRequest('CABLE');
  request.transaction.recipient = '7032104567';
  const body = buildRequestBody(request, config as Record<string, unknown>);
  assert.equal(body.iucnumber, '7032104567');
  assert.equal(body.provider, '2');
  assert.equal(body.plan, 'MTN_DT_1GB');
  assert.equal(body.ref, 'DAT-ABC123-XYZ');
});

test('network failures are explained instead of surfacing fetch failed', () => {
  const error = Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } });
  const message = describeFetchFailure(error, 'https://maatopup.com/api/transaction/status');
  assert.match(message, /Could not reach maatopup\.com/);
  assert.match(message, /ENOTFOUND/);
  assert.match(message, /DNS/);
  assert.doesNotMatch(message, /^fetch failed$/);
});

test('Maatopup verification uses provider-specific field names', async () => {
  const { VtuProviderAdapter } = await import('../src/lib/providers/vtu');
  const adapter = new VtuProviderAdapter('maatopup', 'Maatopup', ['ELECTRICITY', 'CABLE']);
  const originalFetch = globalThis.fetch;
  const captured: { value?: { url: string; body: unknown } } = {};
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    captured.value = { url: String(input), body: JSON.parse(String(init?.body ?? '{}')) };
    return new Response(
      JSON.stringify({
        status: 'success',
        Status: 'successful',
        msg: 'ADA OKAFOR',
        name: 'ADA OKAFOR',
        Customer_Name: 'ADA OKAFOR',
      }),
      {
      status: 200,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  }) as typeof fetch;
  let result: Awaited<ReturnType<typeof adapter.verify>> | undefined;
  try {
    result = await adapter.verify({
      provider: {
        id: 'prv_maatopup',
        baseUrl: 'https://maatopup.com',
        configJson: defaultProviderConfig('maatopup'),
      },
      config: defaultProviderConfig('maatopup') as Record<string, unknown>,
      credentials: { apiKey: 'mp_live_123' },
      service: 'ELECTRICITY',
      billerCode: 'EKEDC',
      providerBillerCode: '2',
      recipient: '12345678901',
      meterType: 'prepaid',
    } as never);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(captured.value?.url, 'https://maatopup.com/api/electricity/verify');
  assert.equal(result?.success, true);
  assert.equal(result?.customerName, 'ADA OKAFOR');
  assert.deepEqual(captured.value?.body, {
    provider: '2',
    phone: '12345678901',
    meternumber: '12345678901',
    metertype: 'prepaid',
  });
});

test('Maatopup refuses to send an unmapped network ID', async () => {
  const { VtuProviderAdapter } = await import('../src/lib/providers/vtu');
  const adapter = new VtuProviderAdapter('maatopup', 'Maatopup', ['DATA']);
  const request = maatopupRequest('DATA');
  const result = await adapter.purchase({
    provider: {
      id: 'prv_maatopup',
      baseUrl: 'https://maatopup.com',
      configJson: defaultProviderConfig('maatopup'),
    },
    config: defaultProviderConfig('maatopup') as Record<string, unknown>,
    credentials: { apiKey: 'mp_live_123' },
    transaction: request.transaction,
  } as never);
  assert.equal(result.outcome, 'FAILED');
  assert.equal(result.errorCode, 'network_mapping_missing');
});

test('PayVessel is registered as a payment provider and tests its own credentials', async () => {
  const { getAdapter } = await import('../src/lib/providers/index');
  const adapter = getAdapter('payvessel');
  assert.ok(adapter);
  assert.equal(adapter.supports('DATA'), false);

  const provider = {
    id: 'prv_payvessel',
    name: 'PayVessel',
    baseUrl: 'https://api.payvessel.com',
    configJson: {},
  };

  const missing = await adapter.testConnection(provider as never, {});
  assert.equal(missing.ok, false);
  assert.match(missing.message, /API key and API secret/);

  const captured: { value?: { url: string; headers: Record<string, string> } } = {};
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    captured.value = {
      url: String(input),
      headers: (init?.headers ?? {}) as Record<string, string>,
    };
    return new Response(JSON.stringify({ status: true, message: 'Wallet retrieved', data: {} }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  try {
    const result = await adapter.testConnection(provider as never, {
      apiKey: 'pv_public',
      apiSecret: 'pv_secret',
    });
    assert.equal(result.ok, true);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(
    captured.value?.url,
    'https://api.payvessel.com/pms/api/external/request/wallet/balance/',
  );
  assert.equal(captured.value?.headers['api-key'], 'pv_public');
  assert.equal(captured.value?.headers['api-secret'], 'pv_secret');
  assert.equal(captured.value?.headers.Authorization, undefined);
});

test('Maatopup cable verification posts the provider and IUC number', async () => {
  const { VtuProviderAdapter } = await import('../src/lib/providers/vtu');
  const adapter = new VtuProviderAdapter('maatopup', 'Maatopup', ['CABLE']);
  const originalFetch = globalThis.fetch;
  const captured: { value?: { url: string; body: unknown } } = {};
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    captured.value = { url: String(input), body: JSON.parse(String(init?.body ?? '{}')) };
    return new Response(JSON.stringify({ status: 'success', name: 'MUSA IBRAHIM' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  let result: Awaited<ReturnType<typeof adapter.verify>> | undefined;
  try {
    result = await adapter.verify({
      provider: {
        id: 'prv_maatopup',
        baseUrl: 'https://maatopup.com',
        configJson: defaultProviderConfig('maatopup'),
      },
      config: defaultProviderConfig('maatopup') as Record<string, unknown>,
      credentials: { apiKey: 'mp_live_123' },
      service: 'CABLE',
      billerCode: 'DSTV',
      providerBillerCode: '2',
      recipient: '7032104567',
    } as never);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(captured.value?.url, 'https://maatopup.com/api/cabletv/verify');
  assert.deepEqual(captured.value?.body, { provider: '2', phone: '7032104567', iucnumber: '7032104567' });
  assert.equal(result?.success, true);
  assert.equal(result?.customerName, 'MUSA IBRAHIM');
});

test('TekB Hub verification sends the disco as provider and provider_id aliases', async () => {
  const { VtuProviderAdapter } = await import('../src/lib/providers/vtu');
  const adapter = new VtuProviderAdapter('tekbhub', 'TekB Hub', ['ELECTRICITY']);
  const originalFetch = globalThis.fetch;
  const captured: { value?: { url: string; body: Record<string, unknown>; authorization?: string } } = {};
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/api/user')) {
      return new Response(JSON.stringify({ AccessToken: 'tekb-verify-token' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const headers = (init?.headers ?? {}) as Record<string, string>;
    captured.value = {
      url,
      body: JSON.parse(String(init?.body ?? '{}')),
      authorization: headers.Authorization,
    };
    return new Response(
      JSON.stringify({ status: 'success', data: { customer_name: 'KANO CUSTOMER' } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;
  let result: Awaited<ReturnType<typeof adapter.verify>> | undefined;
  try {
    result = await adapter.verify({
      provider: {
        id: 'prv_tekbhub',
        baseUrl: 'https://tekbhub.com',
        configJson: defaultProviderConfig('tekbhub'),
      },
      config: defaultProviderConfig('tekbhub') as Record<string, unknown>,
      credentials: { username: 'user', password: 'pass' },
      service: 'ELECTRICITY',
      billerCode: 'KEDCO',
      providerBillerCode: '3',
      recipient: '12345678901',
      meterType: 'prepaid',
    } as never);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(captured.value?.url, 'https://tekbhub.com/api/v1/verify-customer');
  assert.equal(captured.value?.authorization, 'Token tekb-verify-token');
  assert.equal(captured.value?.body.provider, '3');
  assert.equal(captured.value?.body.provider_id, '3');
  assert.equal(captured.value?.body.meter_number, '12345678901');
  assert.equal(result?.success, true);
  assert.equal(result?.customerName, 'KANO CUSTOMER');
});

test('biller provider codes resolve the catalog primary value', async () => {
  const { resolveBillerProviderCode } = await import('../src/lib/services/verification');
  assert.equal(resolveBillerProviderCode({ primary: '2' }, 'prv_maatopup', 'maatopup', 'DSTV'), '2');
  assert.equal(resolveBillerProviderCode({ maatopup: '7', primary: '2' }, 'prv_x', 'maatopup', 'DSTV'), '7');
  assert.equal(resolveBillerProviderCode(null, 'prv_maatopup', 'maatopup', 'DSTV'), 'DSTV');
});


test('a missing purchase endpoint fails definitively instead of hanging as processing', async () => {
  const { VtuProviderAdapter } = await import('../src/lib/providers/vtu');
  const adapter = new VtuProviderAdapter('generic', 'Generic', ['DATA']);
  const result = await adapter.purchase({
    provider: { id: 'prv_generic', baseUrl: 'https://provider.example', configJson: {} },
    config: { authType: 'none', endpoints: {} },
    credentials: {},
    transaction: maatopupRequest('DATA').transaction,
  } as never);
  assert.equal(result.outcome, 'FAILED');
  assert.equal(result.definitive, true);
  assert.equal(result.errorCode, 'endpoint_missing');
});

test('a homepage connection test never claims the API key was accepted', async () => {
  const { getAdapter } = await import('../src/lib/providers/index');
  const adapter = getAdapter('tekbhub');
  assert.ok(adapter);
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = (async () => {
    called = true;
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  try {
    const result = await adapter.testConnection(
      {
        id: 'prv_tekbhub',
        baseUrl: 'https://tekbhub.com',
        configJson: { authType: 'api-key', testEndpoint: '/' },
      } as never,
      { apiKey: 'test-key' },
    );
    assert.equal(result.ok, false);
    assert.equal(result.verified, false);
    assert.match(result.message, /not verified/i);
    assert.match(result.message, /test endpoint/i);
    assert.equal(called, false, 'the homepage must not be requested at all');
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('POST follows a same-origin 301 redirect without downgrading to GET', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method?: string; body?: unknown }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), method: init?.method, body: init?.body });
    if (calls.length === 1) {
      return new Response(null, { status: 301, headers: { location: '/api/data/' } });
    }
    return new Response(JSON.stringify({ status: 'success' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const result = await postJson(
      'https://maatopup.com/api/data',
      { network: '1', phone: '08031234567', data_plan: 'MTN_DT_1GB', ref: 'DAT-1' },
      { Authorization: 'mp_live_123' },
      5_000,
    );
    assert.equal(result.status, 200);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.deepEqual(calls.map((call) => call.method), ['POST', 'POST']);
  assert.equal(calls[1].url, 'https://maatopup.com/api/data/');
  assert.deepEqual(JSON.parse(String(calls[1].body)), {
    network: '1',
    phone: '08031234567',
    data_plan: 'MTN_DT_1GB',
    ref: 'DAT-1',
  });
});


test('saving one credential keeps the existing secret pair intact', () => {
  const merged = mergeCredentials(
    { apiKey: 'pv_live_key', apiSecret: 'pv_live_secret' },
    { apiKey: '', apiSecret: 'pv_new_secret' },
  );
  assert.deepEqual(merged, { apiKey: 'pv_live_key', apiSecret: 'pv_new_secret' });
});

test('a sandbox reserved account is replaced once live PayVessel keys are saved', () => {
  const sandbox = isSandboxReservedAccount({ bankName: '9PSB (Sandbox)', rawJson: { simulated: true } });
  const live = isSandboxReservedAccount({ bankName: '9 Payment Service Bank', rawJson: { accountNumber: '9114530556' } });
  assert.equal(sandbox, true);
  assert.equal(live, false);

  assert.equal(
    isPayVesselLiveReady({
      id: 'prv_payvessel',
      name: 'PayVessel',
      baseUrl: 'https://api.payvessel.com',
      status: 'ACTIVE',
      credentials: { apiKey: 'key', apiSecret: 'secret' },
      config: {},
    }),
    true,
  );
  assert.equal(
    isPayVesselLiveReady({
      id: 'prv_payvessel',
      name: 'PayVessel',
      baseUrl: 'https://api.payvessel.com',
      status: 'ACTIVE',
      credentials: { apiKey: '', apiSecret: '' },
      config: {},
    }),
    false,
  );
});
