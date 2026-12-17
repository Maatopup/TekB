import test from 'node:test';
import assert from 'node:assert/strict';
import { nairaToKobo, koboToNaira, formatNaira, percentOfKobo, sumKobo } from '../src/lib/money';

test('nairaToKobo converts naira strings and numbers safely', () => {
  assert.equal(nairaToKobo(1500), 150_000);
  assert.equal(nairaToKobo('1500.55'), 150_055);
  assert.equal(nairaToKobo('1,250.10'), 125_010);
  assert.equal(nairaToKobo('not-a-number'), 0);
});

test('koboToNaira is the inverse for whole kobo', () => {
  assert.equal(koboToNaira(150_055), 1500.55);
});

test('formatNaira renders naira with two decimals', () => {
  assert.match(formatNaira(75_324_00), /₦75,324/);
  assert.match(formatNaira(75_324_55, { decimals: true }), /₦75,324\.55/);
  assert.match(formatNaira(0), /₦0/);
});

test('percentOfKobo uses basis points and rounds down', () => {
  assert.equal(percentOfKobo(100_000, 250), 2_500);
  assert.equal(percentOfKobo(99, 250), 2);
  assert.equal(percentOfKobo(100_000, 0), 0);
});

test('sumKobo never loses precision', () => {
  assert.equal(sumKobo([1, 2, 3, 4]), 10);
  assert.equal(sumKobo([]), 0);
});
