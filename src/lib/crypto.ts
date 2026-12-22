import crypto from 'node:crypto';
import { env } from './env';

/* -------------------------------------------------------------------------- */
/* Symmetric encryption (AES-256-GCM) for provider secrets & KYC identifiers  */
/* -------------------------------------------------------------------------- */

function key(): Buffer {
  return crypto.createHash('sha256').update(env.encryptionKey, 'utf8').digest();
}

export function encrypt(plaintext: string): string {
  if (!plaintext) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`;
}

export function decrypt(payload: string | null | undefined): string {
  if (!payload) return '';
  try {
    const parts = payload.split('.');
    if (parts.length !== 4 || parts[0] !== 'v1') return '';
    const [, ivB64, tagB64, dataB64] = parts;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key(),
      Buffer.from(ivB64, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return '';
  }
}

export function encryptJson(value: unknown): string {
  return encrypt(JSON.stringify(value));
}

export function decryptJson<T>(payload: string | null | undefined, fallback: T): T {
  if (!payload) return fallback;
  try {
    return JSON.parse(decrypt(payload)) as T;
  } catch (error) {
    console.error('[crypto] failed to decrypt JSON payload', (error as Error).message);
    return fallback;
  }
}

/* -------------------------------------------------------------------------- */
/* Hashing & comparison                                                        */
/* -------------------------------------------------------------------------- */

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function hashToken(value: string): string {
  return crypto.createHmac('sha256', env.authSecret).update(value).digest('hex');
}

export function hmacSha256Hex(secret: string, body: string): string {
  return crypto.createHmac('sha256', secret).update(body, 'utf8').digest('hex');
}

export function hmacSha512Hex(secret: string, body: string): string {
  return crypto.createHmac('sha512', secret).update(body, 'utf8').digest('hex');
}

export function timingSafeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/* -------------------------------------------------------------------------- */
/* Identifiers                                                                 */
/* -------------------------------------------------------------------------- */

const REF_ALPHABET = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function randomString(length: number, alphabet = REF_ALPHABET): string {
  let out = '';
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function generateReference(prefix: string): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${randomString(6)}`;
}

export function generateReferralCode(firstName: string): string {
  const base = firstName.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 5) || 'TEKB';
  return `${base}${randomString(6)}`;
}

export function generateApiKey(): { key: string; prefix: string; hash: string } {
  const prefix = `tk_${randomString(6, 'abcdefghijklmnopqrstuvwxyz0123456789')}`;
  const secret = randomString(32);
  const key = `${prefix}_${secret}`;
  return { key, prefix, hash: sha256(key) };
}

export function maskIdentifier(value: string): string {
  if (!value) return '';
  if (value.length <= 4) return '*'.repeat(value.length);
  return `${'*'.repeat(Math.max(0, value.length - 4))}${value.slice(-4)}`;
}

export function maskPhone(phone: string): string {
  if (phone.length < 7) return phone;
  return `${phone.slice(0, 4)}***${phone.slice(-4)}`;
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return email;
  return `${local.slice(0, 2)}***@${domain}`;
}

/** Constant-time compare for webhook signatures that may arrive as sha256=... */
export function verifyHmac(rawBody: string, signature: string | null, secrets: string[], algo: 'sha256' | 'sha512' = 'sha256'): boolean {
  if (!signature || secrets.length === 0) return false;
  const provided = signature.includes('=') ? signature.split('=').pop()! : signature;
  for (const secret of secrets.filter(Boolean)) {
    const expected = algo === 'sha256' ? hmacSha256Hex(secret, rawBody) : hmacSha512Hex(secret, rawBody);
    if (timingSafeEqual(expected, provided)) return true;
  }
  return false;
}
