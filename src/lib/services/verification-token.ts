import { SignJWT, jwtVerify } from 'jose';
import { env } from '@/lib/env';
import type { ServiceType } from '@/lib/constants';

export interface VerificationPayload {
  tenantId: string;
  service: ServiceType;
  billerCode: string;
  recipient: string;
  meterType?: string;
  customerName: string;
}

const key = () => new TextEncoder().encode(`${env.authSecret}:customer-verify`);

/**
 * Short-lived signed proof that a meter/smartcard was verified by a provider.
 * The purchase API refuses electricity/cable transactions without it, so a
 * client cannot bypass customer verification.
 */
export async function issueVerificationToken(payload: VerificationPayload): Promise<string> {
  return new SignJWT({ ...payload, typ: 'customer-verify' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setIssuer('tekb')
    .setAudience('tekb-verify')
    .setExpirationTime('20m')
    .sign(key());
}

export async function verifyVerificationToken(token: string | undefined): Promise<VerificationPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), {
      issuer: 'tekb',
      audience: 'tekb-verify',
    });
    if (payload.typ !== 'customer-verify') return null;
    return {
      tenantId: String(payload.tenantId),
      service: payload.service as ServiceType,
      billerCode: String(payload.billerCode),
      recipient: String(payload.recipient),
      meterType: payload.meterType ? String(payload.meterType) : undefined,
      customerName: String(payload.customerName),
    };
  } catch {
    return null;
  }
}
