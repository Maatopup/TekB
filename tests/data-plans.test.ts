import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryLabel, categoryOptions, categoryValue } from '../src/lib/data-plans';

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
