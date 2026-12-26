import assert from 'node:assert/strict';
import test from 'node:test';
import { NIGERIAN_STATES } from '../src/lib/constants';
import {
  shippingAddressSchema,
  storeOrderSchema,
  storefrontItemSchema,
} from '../src/lib/validation';
import { normalizeCategoryName, slugifyCategory } from '../src/lib/services/storefront';

test('covers all 36 states and the FCT', () => {
  assert.equal(NIGERIAN_STATES.length, 37);
  assert.ok(NIGERIAN_STATES.includes('Kano'));
  assert.ok(NIGERIAN_STATES.includes('FCT - Abuja'));
});

test('accepts a complete Nigerian delivery address', () => {
  const parsed = shippingAddressSchema.parse({
    name: 'Amina Bello',
    phone: '08031234567',
    street: '12 Zoo Road, Sabon Gari',
    city: 'Kano',
    state: 'Kano',
  });
  assert.equal(parsed.phone, '08031234567');
  assert.equal(parsed.state, 'Kano');
});

test('rejects an unknown state or invalid delivery phone', () => {
  assert.throws(() =>
    shippingAddressSchema.parse({
      name: 'Amina Bello',
      phone: '08031234567',
      street: '12 Zoo Road',
      city: 'Kano',
      state: 'Atlantis',
    }),
  );
  assert.throws(() =>
    shippingAddressSchema.parse({
      name: 'Amina Bello',
      phone: '12345',
      street: '12 Zoo Road',
      city: 'Kano',
      state: 'Kano',
    }),
  );
});

test('store orders require an idempotency key and shipping details', () => {
  assert.throws(() => storeOrderSchema.parse({ itemId: 'item-1' }));
  const parsed = storeOrderSchema.parse({
    itemId: 'item-1',
    shipping: {
      name: 'Amina Bello',
      phone: '08031234567',
      street: '12 Zoo Road',
      city: 'Kano',
      state: 'Kano',
    },
    idempotencyKey: 'order-key-123',
  });
  assert.equal(parsed.saveAddress, undefined);
});

test('storefront items accept categories and variations', () => {
  const parsed = storefrontItemSchema.parse({
    title: 'Bluetooth speaker',
    category: 'Gadgets',
    price: 1500000,
    requiresShipping: true,
    variations: [
      { name: 'Colour', options: ['Black', 'Blue'] },
      { name: 'Warranty', options: ['6 months', '1 year'] },
    ],
  });
  assert.equal(parsed.requiresShipping, true);
  assert.equal(parsed.variations?.length, 2);
});

test('category names normalise to readable slugs', () => {
  assert.equal(normalizeCategoryName('  phones & accessories '), 'PHONES & ACCESSORIES');
  assert.equal(slugifyCategory('Phones & Accessories'), 'phones-accessories');
});
