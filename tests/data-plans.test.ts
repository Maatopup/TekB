import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryLabel, categoryOptions, categoryValue, detectNetwork } from '../src/lib/data-plans';
import { NETWORK_META } from '../src/lib/constants';

function plan(name: string, metadata?: Record<string, unknown> | null) {
  return {
    id: name,
    code: name,
    network: 'MTN',
    name,
    size: '1GB',
    validity: '30 days',
    price: 70_000,
    metadata,
  };
}

test('uses the configured data type as the category', () => {
  assert.equal(categoryLabel(plan('1GB · 30 days', { category: 'CG' })), 'CG');
  assert.equal(categoryLabel(plan('1GB · 30 days', { category: 'DATA SHARE' })), 'DATA SHARE');
  assert.equal(categoryValue(plan('1GB', { category: 'GIFTING' })), 'gifting');
});

test('infers data types from plan names when no category is set', () => {
  assert.equal(categoryLabel(plan('MTN CG 1GB')), 'CG 30 DAYS');
  assert.equal(categoryLabel(plan('MTN Gifting 1GB')), 'GIFTING 30 DAYS');
  assert.equal(categoryLabel(plan('MTN Data Share 1GB')), 'DATA SHARE 30 DAYS');
  assert.equal(categoryLabel(plan('MTN SME 1GB')), 'SME 30 DAYS');
});

test('builds one category option per configured data type', () => {
  const options = categoryOptions([
    plan('1GB', { category: 'SME' }),
    plan('2GB', { category: 'SME' }),
    plan('3GB', { category: 'CG' }),
  ]);
  assert.deepEqual(options.map((option) => option.label), ['CG', 'SME']);
});


test('recognises current Nigerian prefixes, including 0707', () => {
  const prefixes = Object.fromEntries(
    Object.entries(NETWORK_META).map(([network, meta]) => [network, meta.prefixes]),
  );
  const expected: Record<string, string> = {
    '07079583470': 'MTN',
    '07031234567': 'MTN',
    '07091234567': 'MTN',
    '09171234567': 'MTN',
    '07081234567': 'AIRTEL',
    '09111234567': 'AIRTEL',
    '07051234567': 'GLO',
    '09091234567': '9MOBILE',
  };
  for (const [phone, network] of Object.entries(expected)) {
    assert.equal(detectNetwork(phone, prefixes), network, phone);
  }
});
