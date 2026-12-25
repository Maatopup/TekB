import test from 'node:test';
import assert from 'node:assert/strict';
import { VtuProviderAdapter, isUnauthenticatedTestPath } from '../src/lib/providers/vtu';
import type { ProviderRow } from '../src/lib/types';

test('homepage-only provider checks are classified as unauthenticated', () => {
  assert.equal(isUnauthenticatedTestPath('/'), true);
  assert.equal(isUnauthenticatedTestPath(''), true);
  assert.equal(isUnauthenticatedTestPath('   '), true);
  assert.equal(isUnauthenticatedTestPath('https://tekbhub.com/'), true);
  assert.equal(isUnauthenticatedTestPath('/api/v1/balance'), false);
  assert.equal(isUnauthenticatedTestPath('https://tekbhub.com/api/v1/balance'), false);
});

test('a homepage test endpoint is not reported as a successful credential check', async () => {
  const adapter = new VtuProviderAdapter('tekbhub', 'TekB Hub');
  const provider = {
    baseUrl: 'https://tekbhub.com',
    configJson: { authType: 'basic-token', testEndpoint: '/' },
  } as unknown as ProviderRow;

  const result = await adapter.testConnection(provider, {
    username: 'demo-user',
    password: 'demo-pass',
  });

  assert.equal(result.ok, false);
  assert.equal(result.verified, false);
  assert.match(result.message, /not verified/i);
  assert.match(result.message, /test endpoint/i);
});

function quicklyPurchase(providerId: string) {
  return {
    tenant: { id: 'tnt_test' },
    provider: {
      id: providerId,
      name: 'QuicklySIM',
      baseUrl: 'https://quicklysim.com',
      configJson: {},
    },
    config: {
      baseUrl: 'https://quicklysim.com',
      authType: 'session-token',
      tokenEndpoint: '/api/user',
      tokenAuthPrefix: 'Basic',
      tokenHeaderPrefix: 'Token',
      tokenField: 'AccessToken',
      endpoints: { DATA: '/api/data' },
      planIdAsNumber: true,
      mappings: {
        requestByService: {
          DATA: { phone: 'phone', plan: 'data_plan', reference: 'request-id' },
        },
      },
    },
    credentials: { email: 'merchant@example.com', password: 's3cret-pass' },
    transaction: {
      reference: 'DAT-TEST-001',
      service: 'DATA',
      recipient: '08012345678',
      amount: 50_000,
      network: 'MTN',
      providerProductCode: '421',
    },
  };
}

test('QuicklySIM signs in once, then sends Authorization: Token and documented data fields', async () => {
  const adapter = new VtuProviderAdapter('quicklysim', 'QuicklySIM');
  const requests: Array<{ url: string; authorization: string; body: Record<string, unknown> }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    requests.push({ url, authorization: headers.Authorization, body });
    if (url.endsWith('/api/user')) {
      return new Response(
        JSON.stringify({
          message: 'Authentication successful',
          AccessToken: 'jwt-access-token-123',
          balance: '1,000.00',
          token_type: 'Token',
          expires_in: 60,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(
      JSON.stringify({ status: 'success', message: 'MTN DATA 1GB successful', data: { reference: 'QS-1' } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    const first = await adapter.purchase(quicklyPurchase('prv_quick_test') as never);
    const second = await adapter.purchase(quicklyPurchase('prv_quick_test') as never);
    assert.equal(first.outcome, 'SUCCESS');
    assert.equal(second.outcome, 'SUCCESS');
  } finally {
    globalThis.fetch = originalFetch;
  }

  const signIns = requests.filter((entry) => entry.url.endsWith('/api/user'));
  const purchases = requests.filter((entry) => entry.url.endsWith('/api/data'));
  assert.equal(signIns.length, 1, 'the access token should be reused until it expires');
  assert.equal(purchases.length, 2);
  assert.equal(
    signIns[0].authorization,
    `Basic ${Buffer.from('merchant@example.com:s3cret-pass', 'utf8').toString('base64')}`,
  );
  assert.equal(purchases[0].authorization, 'Token jwt-access-token-123');
  assert.deepEqual(purchases[0].body, {
    phone: '08012345678',
    data_plan: 421,
    'request-id': 'DAT-TEST-001',
  });
});

test('a rejected provider login fails the purchase definitively', async () => {
  const adapter = new VtuProviderAdapter('tekbhub', 'TekB Hub');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ message: 'Invalid username or password' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  let result: Awaited<ReturnType<typeof adapter.purchase>> | undefined;
  try {
    result = await adapter.purchase(quicklyPurchase('prv_tekb_reject') as never);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(result?.outcome, 'FAILED');
  assert.equal(result?.definitive, true);
  assert.equal(result?.errorCode, 'provider_auth_failed');
  assert.match(result?.message ?? '', /rejected the dashboard login/i);
});

test('an expired access token is refreshed once and the purchase is retried', async () => {
  const adapter = new VtuProviderAdapter('quicklysim', 'QuicklySIM');
  const calls: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith('/api/user')) {
      const token = calls.filter((entry) => entry.endsWith('/api/user')).length === 1
        ? 'expired-token'
        : 'fresh-token';
      return new Response(JSON.stringify({ AccessToken: token }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (calls.filter((entry) => entry.endsWith('/api/data')).length === 1) {
      return new Response(JSON.stringify({ message: 'Token expired' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ status: 'success' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  let result: Awaited<ReturnType<typeof adapter.purchase>> | undefined;
  try {
    result = await adapter.purchase(quicklyPurchase('prv_quick_refresh') as never);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(result?.outcome, 'SUCCESS');
  assert.equal(calls.filter((entry) => entry.endsWith('/api/user')).length, 2);
  assert.equal(calls.filter((entry) => entry.endsWith('/api/data')).length, 2);
});
