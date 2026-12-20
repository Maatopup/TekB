import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDiscountBps, pinSellingPrice } from '../src/lib/pin-pricing';
import type { TenantSettings } from '../src/db/schema';

const product = { faceValue: 500_00, price: 485_00 };

test('recharge PINs fall back to the product price without a tenant discount', () => {
  assert.equal(pinSellingPrice(product, { pinDiscountBps: 0 }), 485_00);
});

test('a recharge PIN discount is applied to the face value', () => {
  const settings: TenantSettings = { pinDiscountBps: 300 };
  assert.equal(pinSellingPrice(product, settings), 485_00);
  assert.equal(pinSellingPrice(product, { pinDiscountBps: 400 }), 480_00);
});

test('exam PINs keep their own price when a recharge discount is configured', () => {
  const settings: TenantSettings = { pinDiscountBps: 1_000 };
  assert.equal(pinSellingPrice({ faceValue: 340_000, price: 340_000 }, settings, 'EXAM_PIN'), 340_000);
});

test('discount percentages are clamped to the 0–100% range', () => {
  assert.equal(normalizeDiscountBps(-5), 0);
  assert.equal(normalizeDiscountBps(250), 250);
  assert.equal(normalizeDiscountBps(20_000), 10_000);
  assert.equal(normalizeDiscountBps('12.6'), 13);
});
