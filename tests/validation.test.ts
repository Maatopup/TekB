import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeNigerianPhone, toWhatsappId, transactionSchema, kycSubmitSchema, whatsappContactSchema } from '../src/lib/validation';
import { deriveFaceValueKobo, groupPin } from '../src/lib/pin-format';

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

test('transaction schema accepts a business name for recharge PIN cards', () => {
  const parsed = transactionSchema.parse({
    service: 'RECHARGE_PIN',
    pinProductId: 'pp_mtn_100',
    businessName: '  Adaeze Digital Services  ',
  });
  assert.equal(parsed.businessName, 'Adaeze Digital Services');
  assert.equal(
    transactionSchema.safeParse({
      service: 'RECHARGE_PIN',
      businessName: 'x'.repeat(81),
    }).success,
    false,
  );
});

test('transaction schema rejects unknown networks', () => {
  const result = transactionSchema.safeParse({ service: 'AIRTIME', network: 'ETISALAT', recipient: '08031234567' });
  assert.equal(result.success, false);
});

test('KYC requires an 11 digit BVN/NIN', () => {
  assert.equal(kycSubmitSchema.safeParse({ idType: 'BVN', idNumber: '12345678901', fullName: 'Ada Okafor' }).success, true);
  assert.equal(kycSubmitSchema.safeParse({ idType: 'BVN', idNumber: '123', fullName: 'Ada Okafor' }).success, false);
});

test('plan schema allows cable provider codes and data types', async () => {
  const { planSchema } = await import('../src/lib/validation');
  const cable = planSchema.safeParse({
    service: 'CABLE',
    network: 'DSTV',
    code: 'DSTV-COMPACT',
    name: 'DSTV Compact',
    price: 1200000,
  });
  assert.equal(cable.success, true);

  const data = planSchema.safeParse({
    service: 'DATA',
    network: 'MTN',
    code: 'MTN-CG-1GB',
    name: 'MTN CG 1GB',
    price: 70000,
    category: 'CG',
  });
  assert.equal(data.success, true);

  const wrongNetwork = planSchema.safeParse({
    service: 'DATA',
    network: 'DSTV',
    code: 'BAD',
    name: 'Bad plan',
    price: 100,
  });
  assert.equal(wrongNetwork.success, false);
});


test('groups recharge PINs into readable blocks', () => {
  assert.equal(groupPin('20015003000750117592'), '2001 5003 0007 5011 7592');
  assert.equal(groupPin('2001-5003-0007'), '2001 5003 0007');
  assert.equal(groupPin('1234'), '1234');
  assert.equal(groupPin(''), '');
});

test('derives face value from legacy PIN product names', () => {
  assert.equal(deriveFaceValueKobo('MTN ₦100 Recharge PIN', 9700), 10000);
  assert.equal(deriveFaceValueKobo('Airtel NGN 1,000 top-up', 9600), 100000);
  assert.equal(deriveFaceValueKobo('Recharge PIN', 9700), 9700);
});


test('WhatsApp bot contact details accept numbers and blank fields', () => {
  const parsed = whatsappContactSchema.parse({
    whatsappNumber: '2348031234567',
    supportPhone: '08031234567',
    supportEmail: 'support@tekb.ng',
    supportHours: 'Mon–Sat, 8am – 8pm WAT',
  });
  assert.equal(parsed.supportPhone, '08031234567');
  assert.equal(whatsappContactSchema.safeParse({ supportEmail: 'not-an-email' }).success, false);
  assert.equal(whatsappContactSchema.safeParse({ supportPhone: '', supportEmail: '' }).success, true);
});
