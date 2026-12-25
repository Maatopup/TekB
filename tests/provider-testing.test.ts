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
