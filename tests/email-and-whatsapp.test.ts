import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getTableConfig } from 'drizzle-orm/sqlite-core';
import { emailVerificationTokens, whatsappMessages } from '../src/db/schema';
import { hashEmailVerificationToken } from '../src/lib/services/email-verification';
import {
  normalizeWhatsappAccessToken,
  resolveWhatsappPhoneNumberId,
  whatsappErrorHint,
} from '../src/lib/messaging';

test('WhatsApp inbound message ids have a tenant-scoped unique guard', () => {
  const indexes = getTableConfig(whatsappMessages).indexes;
  const guard = indexes.find((entry) => entry.config.name === 'whatsapp_messages_message_uq');
  assert.ok(guard, 'missing whatsapp dedupe index');
  assert.equal(guard?.config.unique, true);
  assert.deepEqual(guard?.config.columns?.map((column) => (column as unknown as { name?: string }).name), ['tenant_id', 'message_id']);
  assert.ok(guard?.config.where, 'message ids should be unique only when present');
});

test('email verification tokens are stored by hash and indexed', () => {
  const first = hashEmailVerificationToken('  token-value  ');
  const second = hashEmailVerificationToken('token-value');
  assert.equal(first, second);
  assert.equal(first.length, 64);
  assert.notEqual(first, hashEmailVerificationToken('token-value-2'));

  const config = getTableConfig(emailVerificationTokens);
  assert.ok(config.indexes.some((entry) => entry.config.name === 'email_verification_tokens_hash_uq' && entry.config.unique));
});

test('migration 0013 adds the WhatsApp guard and email token table', () => {
  const sql = fs.readFileSync('drizzle/0013_email_verification_and_whatsapp_dedupe.sql', 'utf8');
  assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_messages_message_uq/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS email_verification_tokens/);
  assert.match(sql, /GROUP BY tenant_id, message_id/);
});

test('WhatsApp sending resolves the phone number id saved in provider config', () => {
  assert.equal(
    resolveWhatsappPhoneNumberId({ phoneNumberId: '1457501307452279' }, { accessToken: 'token' }),
    '1457501307452279',
  );
  assert.equal(
    resolveWhatsappPhoneNumberId({ phoneNumberId: '  ' }, { phoneNumberId: 'legacy-id' }),
    'legacy-id',
  );
  assert.equal(resolveWhatsappPhoneNumberId({}, {}), '');
});

test('WhatsApp access tokens are normalised before a Meta request', () => {
  assert.equal(normalizeWhatsappAccessToken('  EAAG123  '), 'EAAG123');
  assert.equal(normalizeWhatsappAccessToken('Bearer EAAG123'), 'EAAG123');
  assert.equal(normalizeWhatsappAccessToken('bearer   EAAG123'), 'EAAG123');
  assert.equal(normalizeWhatsappAccessToken('"EAAG123"'), 'EAAG123');
  assert.equal(normalizeWhatsappAccessToken(null), '');
});

test('Meta authorization errors produce an actionable token hint', () => {
  const hint = whatsappErrorHint({ errorCode: 190, error: 'Authorization Error', httpStatus: 401 });
  assert.match(hint ?? '', /whatsapp_business_messaging/);
  assert.match(hint ?? '', /System User token/);
  assert.match(
    whatsappErrorHint({ errorCode: 131030, error: 'Recipient not allowed' }) ?? '',
    /allow list/,
  );
});
