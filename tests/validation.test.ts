import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeNigerianPhone, toWhatsappId, transactionSchema, kycSubmitSchema } from '../src/lib/validation';

test('normalizes Nigerian phone formats to local MSISDN', () => {
  assert.equal(normalizeNigerianPhone('08031234567'), '08031234567');
  assert.equal(normalizeNigerianPhone('+2348031234567'), '08031234567');
  assert.equal(normalizeNigerianPhone('2348031234567'), '08031234567');
  assert.equal(normalizeNigerianPhone('8031234567'), '08031234567');
  assert.equal(normalizeNigerianPhone('12345'), null);
});

test('converts to WhatsApp id', () => {
  assert.equal(toWhatsappId('08031234567'), '2348031234567');
});

test('transaction schema accepts a data purchase', () => {
  const parsed = transactionSchema.parse({
    service: 'DATA',
    planCode: 'MTN-1GB',
    recipient: '08031234567',
    idempotencyKey: 'abc-12345',
  });
  assert.equal(parsed.service, 'DATA');
});

test('transaction schema rejects unknown networks', () => {
  const result = transactionSchema.safeParse({ service: 'AIRTIME', network: 'ETISALAT', recipient: '08031234567' });
  assert.equal(result.success, false);
});

test('KYC requires an 11 digit BVN/NIN', () => {
  assert.equal(kycSubmitSchema.safeParse({ idType: 'BVN', idNumber: '12345678901', fullName: 'Ada Okafor' }).success, true);
  assert.equal(kycSubmitSchema.safeParse({ idType: 'BVN', idNumber: '123', fullName: 'Ada Okafor' }).success, false);
});
