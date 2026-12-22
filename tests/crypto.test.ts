import test from 'node:test';
import assert from 'node:assert/strict';
import { encrypt, decrypt, encryptJson, decryptJson, hmacSha256Hex, verifyHmac, timingSafeEqual, maskPhone } from '../src/lib/crypto';

test('encrypts and decrypts JSON payloads', () => {
  const payload = { apiKey: 'sk_live_123', nested: { ok: true } };
  const encrypted = encryptJson(payload);
  assert.notEqual(encrypted, JSON.stringify(payload));
  assert.deepEqual(decryptJson(encrypted, {}), payload);
});

test('decrypt falls back safely for tampered ciphertext', () => {
  const encrypted = encrypt('hello');
  const tampered = `${encrypted.slice(0, -2)}xx`;
  assert.equal(decrypt(tampered), '');
});

test('HMAC verification accepts the right signature only', () => {
  const body = JSON.stringify({ event: 'payment.success', amount: 5000 });
  const signature = hmacSha256Hex('secret', body);
  assert.equal(verifyHmac(body, signature, ['secret']), true);
  assert.equal(verifyHmac(body, 'deadbeef', ['secret']), false);
  assert.equal(verifyHmac(body, null, ['secret']), false);
});

test('timingSafeEqual compares equal-length strings', () => {
  assert.equal(timingSafeEqual('abc', 'abc'), true);
  assert.equal(timingSafeEqual('abc', 'abd'), false);
  assert.equal(timingSafeEqual('abc', 'ab'), false);
});

test('masks phone numbers', () => {
  assert.equal(maskPhone('08031234567'), '0803***4567');
});
