import test from 'node:test';
import assert from 'node:assert/strict';
import { issueVerificationToken, verifyVerificationToken } from '../src/lib/services/verification-token';

test('issues a signed verification token that round-trips', async () => {
  const token = await issueVerificationToken({
    tenantId: 'tn_test',
    service: 'ELECTRICITY',
    billerCode: 'IKEDC',
    recipient: '04123456789',
    customerName: 'MUSA IBRAHIM',
  });
  const payload = await verifyVerificationToken(token);
  assert.equal(payload?.recipient, '04123456789');
  assert.equal(payload?.customerName, 'MUSA IBRAHIM');
  assert.equal(payload?.service, 'ELECTRICITY');
});

test('rejects tampered tokens', async () => {
  const token = await issueVerificationToken({
    tenantId: 'tn_test',
    service: 'CABLE',
    billerCode: 'DSTV',
    recipient: '1234567890',
    customerName: 'ADA',
  });
  const [header, payload, signature] = token.split('.');
  const tampered = `${header}.${payload}.${signature.slice(0, -3)}abc`;
  assert.equal(await verifyVerificationToken(tampered), null);
  assert.equal(await verifyVerificationToken(undefined), null);
});
