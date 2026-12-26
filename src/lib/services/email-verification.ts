import { randomBytes } from 'node:crypto';
import { and, eq, isNull, lt } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { emailVerificationTokens, notifications, users } from '@/db/schema';
import { sha256 } from '@/lib/crypto';
import { sendNotificationEmail, emailProviderStatus, type EmailDeliveryResult } from '@/lib/email';
import { NOTIFICATION_EVENTS } from '@/lib/constants';
import { env } from '@/lib/env';
import { tenantPublicUrl } from '@/lib/public-url';
import type { Tenant, User } from '@/lib/types';

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export function hashEmailVerificationToken(raw: string): string {
  return sha256(raw.trim());
}

/** Email verification is only enforced when a real mail provider is set up. */
export function emailVerificationAvailable(): boolean {
  return emailProviderStatus().configured;
}

export interface EmailVerificationDelivery {
  required: boolean;
  status: EmailDeliveryResult['status'] | 'ALREADY_VERIFIED';
  provider: EmailDeliveryResult['provider'] | 'none';
  verificationUrl?: string;
  expiresAt?: Date;
}

/**
 * Issues a single-use, 24-hour email verification link. Older unused links are
 * revoked first so only the newest email can be used.
 */
export async function issueEmailVerification(input: {
  tenant: Tenant;
  user: Pick<User, 'id' | 'tenantId' | 'firstName' | 'lastName' | 'email' | 'emailVerifiedAt'>;
}): Promise<EmailVerificationDelivery> {
  if (input.user.emailVerifiedAt) {
    return { required: false, status: 'ALREADY_VERIFIED', provider: 'none' };
  }

  const rawToken = randomBytes(32).toString('base64url');
  const tokenHash = hashEmailVerificationToken(rawToken);
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);
  const url = `${tenantPublicUrl(input.tenant)}/verify-email?token=${encodeURIComponent(rawToken)}`;

  await withTransaction(async (tx) => {
    await tx
      .delete(emailVerificationTokens)
      .where(and(eq(emailVerificationTokens.userId, input.user.id), isNull(emailVerificationTokens.usedAt)));
    await tx.delete(emailVerificationTokens).where(lt(emailVerificationTokens.expiresAt, new Date()));
    await tx.insert(emailVerificationTokens).values({
      tenantId: input.tenant.id,
      userId: input.user.id,
      tokenHash,
      expiresAt,
    });
  });

  const delivery = await sendNotificationEmail({
    tenant: input.tenant,
    to: input.user.email,
    toName: `${input.user.firstName} ${input.user.lastName}`.trim(),
    recipientName: input.user.firstName,
    event: NOTIFICATION_EVENTS.EMAIL_VERIFICATION,
    title: 'Verify your email address',
    body: [
      `Confirm that ${input.user.email} belongs to you so ${input.tenant.name} can send receipts, delivery alerts and security notices.`,
      'This link expires in 24 hours and can only be used once.',
      "If you didn't create this account, you can safely ignore this email.",
    ].join('\n\n'),
    metadata: { Expires: '24 hours', Account: input.user.email },
    cta: { label: 'Verify my email', url },
  });

  await db.insert(notifications).values({
    tenantId: input.tenant.id,
    userId: input.user.id,
    event: NOTIFICATION_EVENTS.EMAIL_VERIFICATION,
    title: 'Verify your email address',
    body: 'We sent a one-time verification link to your email inbox.',
    channel: 'EMAIL',
    status: delivery.status,
    sentAt: new Date(),
    metadataJson: { emailVerification: true, provider: delivery.provider },
  });

  if (delivery.status === 'SIMULATED') {
    console.info('[email-verification] email provider not configured; verification URL:', url);
  }

  return {
    required: true,
    status: delivery.status,
    provider: delivery.provider,
    expiresAt,
    ...(!env.isProd ? { verificationUrl: url } : {}),
  };
}

export type VerifyEmailResult =
  | { ok: true; user: User; alreadyVerified: boolean }
  | { ok: false; reason: 'invalid' | 'used' | 'expired' };

export async function verifyEmailToken(rawToken: string): Promise<VerifyEmailResult> {
  const tokenHash = hashEmailVerificationToken(rawToken);
  const [token] = await db
    .select()
    .from(emailVerificationTokens)
    .where(eq(emailVerificationTokens.tokenHash, tokenHash))
    .limit(1);

  if (!token) return { ok: false, reason: 'invalid' };
  if (token.usedAt) return { ok: false, reason: 'used' };
  if (token.expiresAt.getTime() <= Date.now()) return { ok: false, reason: 'expired' };

  const [existing] = await db.select().from(users).where(eq(users.id, token.userId)).limit(1);
  if (!existing) return { ok: false, reason: 'invalid' };
  if (existing.emailVerifiedAt) {
    await db.update(emailVerificationTokens).set({ usedAt: new Date() }).where(eq(emailVerificationTokens.id, token.id));
    return { ok: true, user: existing, alreadyVerified: true };
  }

  const now = new Date();
  await withTransaction(async (tx) => {
    await tx.update(emailVerificationTokens).set({ usedAt: now }).where(eq(emailVerificationTokens.id, token.id));
    await tx.update(users).set({ emailVerifiedAt: now, updatedAt: now }).where(eq(users.id, token.userId));
  });

  return { ok: true, user: { ...existing, emailVerifiedAt: now }, alreadyVerified: false };
}
