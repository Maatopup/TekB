import assert from 'node:assert/strict';
import test from 'node:test';
import { interpretProviderResponse } from '../src/lib/providers/base';

test('HTTP 200 failed payloads are definitive failures so routing can switch providers', () => {
  const result = interpretProviderResponse(
    { status: 'failed', message: 'Insufficient provider balance' },
    { httpStatus: 200, latencyMs: 42 },
  );
  assert.equal(result.outcome, 'FAILED');
  assert.equal(result.definitive, true);
  assert.equal(result.message, 'Insufficient provider balance');
});

test('success:false is treated as a definitive failure even with HTTP 200', () => {
  const result = interpretProviderResponse({ success: false, message: 'Declined' }, { httpStatus: 200 });
  assert.equal(result.outcome, 'FAILED');
  assert.equal(result.definitive, true);
});

test('failure wording with spaces or punctuation is still definitive', () => {
  assert.equal(interpretProviderResponse({ status: 'Transaction Failed' }, { httpStatus: 200 }).outcome, 'FAILED');
  assert.equal(interpretProviderResponse({ status: 'Not Successful' }, { httpStatus: 200 }).outcome, 'FAILED');
  assert.equal(interpretProviderResponse({ status: 'Failed - insufficient balance' }, { httpStatus: 200 }).outcome, 'FAILED');
});

test('provider failure status codes in the body are definitive failures', () => {
  const result = interpretProviderResponse({ status: '502', message: 'Upstream error' }, { httpStatus: 200 });
  assert.equal(result.outcome, 'FAILED');
  assert.equal(result.definitive, true);
});

test('successful and pending payloads keep their existing behaviour', () => {
  assert.equal(interpretProviderResponse({ status: 'success' }, { httpStatus: 200 }).outcome, 'SUCCESS');
  assert.equal(interpretProviderResponse({ status: 'pending' }, { httpStatus: 200 }).outcome, 'PENDING');
});

test('unrecognised payloads remain unknown rather than triggering a second charge', () => {
  const result = interpretProviderResponse({ weird: 'shape' }, { httpStatus: 200 });
  assert.equal(result.outcome, 'UNKNOWN');
  assert.equal(result.definitive, false);
});
