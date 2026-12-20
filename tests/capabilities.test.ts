import assert from 'node:assert/strict';
import test from 'node:test';
import { adapterSupportsService, ADAPTER_SERVICE_SUPPORT } from '../src/lib/providers/capabilities';

test('only offers a provider the services its adapter can vend', () => {
  assert.equal(adapterSupportsService('maatopup', 'DATA'), true);
  assert.equal(adapterSupportsService('maatopup', 'CABLE'), true);
  assert.equal(adapterSupportsService('maatopup', 'RECHARGE_PIN'), false);
  assert.equal(adapterSupportsService('quicklysim', 'AIRTIME'), true);
  assert.equal(adapterSupportsService('quicklysim', 'ELECTRICITY'), false);
});

test('payment and messaging providers cannot vend any VTU service', () => {
  assert.deepEqual(ADAPTER_SERVICE_SUPPORT.payvessel, []);
  assert.deepEqual(ADAPTER_SERVICE_SUPPORT.whatsapp, []);
  assert.equal(adapterSupportsService('payvessel', 'DATA'), false);
});

test('unknown adapters stay assignable for custom provider integrations', () => {
  assert.equal(adapterSupportsService('custom-gateway', 'DATA'), true);
});
