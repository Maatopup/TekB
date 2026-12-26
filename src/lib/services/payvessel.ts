import { and, desc, eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import {
  kycSubmissions,
  payments,
  providers,
  reservedAccounts,
  users,
} from '@/db/schema';
import { decrypt, decryptJson, encryptJson, generateReference, hmacSha512Hex, sha256, timingSafeEqual } from '@/lib/crypto';
import { env } from '@/lib/env';
import { ApiError } from '@/lib/api';
import { nairaToKobo } from '@/lib/money';
import type { Tenant, User } from '@/lib/types';
import { creditWalletTx } from './wallet';
import { notifyWalletFunded } from '@/lib/notifications';

export interface PayVesselCredentials {
  apiKey?: string;
  apiSecret?: string;
  businessId?: string;
  webhookSecret?: string;
  bankCodes?: string[];
}

export interface PayVesselProvider {
  id: string;
  name: string;
  baseUrl: string;
  status: string;
  credentials: PayVesselCredentials;
  config: Record<string, unknown>;
}

export function isPayVesselLiveReady(provider: PayVesselProvider | null): boolean {
  return Boolean(
    provider &&
    provider.status === 'ACTIVE' &&
    provider.credentials.apiKey &&
    provider.credentials.apiSecret,
  );
}

export function isSandboxReservedAccount(
  account: Pick<typeof reservedAccounts.$inferSelect, 'bankName' | 'rawJson'>,
): boolean {
  const raw = (account.rawJson ?? {}) as Record<string, unknown>;
  return raw.simulated === true || /sandbox/i.test(account.bankName);
}

export async function getPayVesselProvider(tenantId: string): Promise<PayVesselProvider | null> {
  const [provider] = await db
    .select()
    .from(providers)
    .where(
      and(
        eq(providers.tenantId, tenantId),
        eq(providers.adapterKey, 'payvessel'),
        eq(providers.kind, 'PAYMENT'),
      ),
    )
    .limit(1);
  if (!provider) return null;
  const credentials = decryptJson<PayVesselCredentials>(provider.credentialsEncrypted, {});
  const config = (provider.configJson ?? {}) as Record<string, unknown>;
  return {
    id: provider.id,
    name: provider.name,
    baseUrl: (provider.baseUrl ?? env.payvessel.baseUrl).replace(/\/$/, ''),
    status: provider.status,
    credentials,
    config,
  };
}

interface PayVesselBank {
  bankName: string;
  accountNumber: string;
  accountName: string;
  account_type?: string;
  trackingReference?: string;
  expire_date?: string;
}

interface PayVesselResponse {
  status?: boolean;
  message?: string;
  service?: string;
  banks?: PayVesselBank[];
  data?: { banks?: PayVesselBank[] };
}

function extractBanks(payload: PayVesselResponse): PayVesselBank[] {
  return payload.banks ?? payload.data?.banks ?? [];
}

/**
 * Creates (or returns) the customer's dedicated STATIC reserved account.
 * Requires KYC VERIFIED — enforced here as well as in the UI/API.
 * Live API keys are required; `forceSandbox` is retained only for internal
 * fixtures. Customer-facing calls never create a simulated account.
 */
export async function createReservedAccount(input: {
  tenant: Tenant;
  user: User;
  forceSandbox?: boolean;
}): Promise<typeof reservedAccounts.$inferSelect> {
  const [existing] = await db
    .select()
    .from(reservedAccounts)
    .where(eq(reservedAccounts.userId, input.user.id))
    .limit(1);

  if (input.user.kycStatus !== 'VERIFIED') {
    throw new ApiError(
      403,
      'Complete KYC verification to receive your dedicated wallet funding account.',
      'kyc_required',
    );
  }

  const provider = await getPayVesselProvider(input.tenant.id);
  const liveConfigured = isPayVesselLiveReady(provider);
  const replacingSandbox =
    Boolean(existing) && existing!.status === 'ACTIVE' && isSandboxReservedAccount(existing!);

  // Keep an existing live account. A test account is replaced automatically
  // once live PayVessel keys have been saved, even if the tenant-wide demo
  // switch is still set to SANDBOX. Credentials decide whether money moves.
  if (existing && existing.status === 'ACTIVE' && !(liveConfigured && replacingSandbox)) return existing;

  const sandbox = Boolean(input.forceSandbox);
  if (!sandbox && !liveConfigured) {
    throw new Error('PayVessel live API keys are not connected for this tenant.');
  }

  const [kyc] = await db
    .select()
    .from(kycSubmissions)
    .where(and(eq(kycSubmissions.userId, input.user.id), eq(kycSubmissions.status, 'VERIFIED')))
    .orderBy(desc(kycSubmissions.createdAt))
    .limit(1);

  const idNumber = kyc ? decrypt(kyc.idNumberEncrypted) : '';
  const bankCodes = (provider?.credentials.bankCodes as string[] | undefined) ??
    (provider?.config.bankCodes as string[] | undefined) ?? ['120001'];
  const accountType = (provider?.config.accountType as string) ?? 'STATIC';
  const trackingReference = generateReference('PVA');

  if (sandbox) {
    const accountNumber = `9${String(Date.now()).slice(-9)}`;
    const values = {
      tenantId: input.tenant.id,
      userId: input.user.id,
      provider: 'PAYVESSEL',
      bankName: '9PSB (Sandbox)',
      bankCode: '120001',
      accountNumber,
      accountName: `${input.user.firstName} ${input.user.lastName}`.toUpperCase(),
      accountType: 'STATIC',
      trackingReference,
      status: 'ACTIVE',
      rawJson: {
        simulated: true,
        note: 'Sandbox reserved account. Add live PayVessel API keys to issue a real account.',
      },
    };
    const [saved] = await withTransaction(async (tx) =>
      existing
        ? tx
            .update(reservedAccounts)
            .set({ ...values, updatedAt: new Date() })
            .where(eq(reservedAccounts.id, existing.id))
            .returning()
        : tx.insert(reservedAccounts).values(values).returning(),
    );
    return saved;
  }

  if (!provider) {
    throw new ApiError(503, 'Wallet funding is not configured for this tenant.', 'payment_not_configured');
  }

  const name = `${input.user.firstName} ${input.user.lastName}`.toUpperCase();
  const body = {
    email: input.user.email,
    name,
    phoneNumber: input.user.phone,
    bankcode: bankCodes,
    account_type: accountType,
    businessid: provider.credentials.businessId ?? (provider.config.businessId as string) ?? '',
    ...(kyc?.idType === 'BVN' && idNumber ? { bvn: idNumber } : {}),
    ...(kyc?.idType === 'NIN' && idNumber ? { nin: idNumber } : {}),
  };

  let payload: PayVesselResponse = {};
  try {
    const response = await fetch(`${provider.baseUrl}/pms/api/external/request/customerReservedAccount/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': provider.credentials.apiKey!,
        'api-secret': provider.credentials.apiSecret!,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    payload = (await response.json().catch(() => ({}))) as PayVesselResponse;
    if (!response.ok || payload.status === false) {
      throw new Error(payload.message ?? `PayVessel returned HTTP ${response.status}`);
    }
  } catch (error) {
    console.error('[payvessel] reserved account creation failed', (error as Error).message);
    throw new ApiError(502, 'We could not create your funding account right now. Please try again or contact support.', 'payvessel_error');
  }

  const bank = extractBanks(payload)[0];
  if (!bank?.accountNumber) {
    throw new ApiError(502, 'PayVessel did not return an account number', 'payvessel_error');
  }

  const values = {
    tenantId: input.tenant.id,
    userId: input.user.id,
    provider: 'PAYVESSEL',
    bankName: bank.bankName,
    bankCode: bankCodes[0] ?? '120001',
    accountNumber: bank.accountNumber,
    accountName: bank.accountName,
    accountType: bank.account_type ?? accountType,
    trackingReference: bank.trackingReference ?? trackingReference,
    status: 'ACTIVE',
    rawJson: payload as unknown as Record<string, unknown>,
  };
  const [saved] = await withTransaction(async (tx) =>
    existing
      ? tx
          .update(reservedAccounts)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(reservedAccounts.id, existing.id))
          .returning()
      : tx.insert(reservedAccounts).values(values).returning(),
  );

  return saved;
}

export async function getReservedAccount(userId: string) {
  const [account] = await db
    .select()
    .from(reservedAccounts)
    .where(eq(reservedAccounts.userId, userId))
    .limit(1);
  return account ?? null;
}

/* -------------------------------------------------------------------------- */
/* Webhook                                                                    */
/* -------------------------------------------------------------------------- */

export interface PayVesselWebhookResult {
  handled: boolean;
  message: string;
  duplicate?: boolean;
  rejected?: boolean;
  signatureValid?: boolean;
  tenantId?: string;
  userId?: string;
  amountKobo?: number;
}

function extractWebhookFields(payload: Record<string, unknown>): {
  accountNumber: string;
  amountKobo: number;
  reference: string;
  status: string;
  narration?: string;
  senderName?: string;
  senderBank?: string;
} {
  const data = (payload.data as Record<string, unknown> | undefined) ?? payload;
  const accountNumber = String(
    data.accountNumber ?? data.account_number ?? data.virtualAccount ?? data.virtual_account ?? data.account ?? '',
  ).trim();
  const rawAmount =
    data.amount ?? data.transactionAmount ?? data.transaction_amount ?? data.settledAmount ?? 0;
  const numeric = typeof rawAmount === 'string' ? Number(rawAmount.replace(/[^0-9.]/g, '')) : Number(rawAmount);
  // PayVessel sends NGN major units. Allow providers that send kobo via config later.
  const amountKobo = Math.round(numeric * 100);
  // Never generate a random reference here: an untagged callback would then
  // credit the wallet on every provider retry. The caller falls back to a hash
  // of the raw body, which is stable for duplicate deliveries.
  const reference = String(
    data.reference ?? data.transactionReference ?? data.trackingReference ?? data.sessionId ?? '',
  );
  const status = String(data.status ?? data.transactionStatus ?? 'SUCCESS').toUpperCase();
  return {
    accountNumber,
    amountKobo,
    reference,
    status,
    narration: (data.narration ?? data.description) as string | undefined,
    senderName: (data.senderName ?? data.sender_name) as string | undefined,
    senderBank: (data.senderBank ?? data.sender_bank) as string | undefined,
  };
}

/**
 * Credits a wallet from a verified PayVessel payment notification.
 * Idempotent: the provider reference and wallet ledger reference are unique.
 */
export async function handlePayVesselWebhook(input: {
  rawBody: string;
  signature: string | null;
  payload: Record<string, unknown>;
}): Promise<PayVesselWebhookResult> {
  const fields = extractWebhookFields(input.payload);

  if (!fields.accountNumber) {
    return { handled: false, message: 'Missing account number' };
  }

  const [account] = await db
    .select()
    .from(reservedAccounts)
    .where(eq(reservedAccounts.accountNumber, fields.accountNumber))
    .limit(1);
  if (!account) return { handled: false, message: 'Unknown reserved account' };

  const provider = await getPayVesselProvider(account.tenantId);
  const secrets = [
    provider?.credentials.webhookSecret,
    env.payvessel.webhookSecret,
  ].filter(Boolean) as string[];

  if (secrets.length > 0 && input.signature) {
    const provided = input.signature.includes('=')
      ? input.signature.split('=').pop()!
      : input.signature;
    const valid = secrets.some((secret) =>
      timingSafeEqual(hmacSha512Hex(secret, input.rawBody), provided),
    );
    if (!valid) {
      return {
        handled: false,
        rejected: true,
        signatureValid: false,
        message: 'Invalid webhook signature',
        tenantId: account.tenantId,
      };
    }
  } else if (!input.signature && env.isProd && secrets.length > 0) {
    return {
      handled: false,
      rejected: true,
      signatureValid: false,
      message: 'Missing webhook signature',
      tenantId: account.tenantId,
    };
  }

  if (!['SUCCESS', 'SUCCESSFUL', 'COMPLETED', 'PAID', 'CREDITED'].includes(fields.status)) {
    return { handled: false, message: `Ignored status ${fields.status}`, tenantId: account.tenantId };
  }
  if (fields.amountKobo <= 0) {
    return { handled: false, message: 'Invalid amount', tenantId: account.tenantId };
  }

  if (!fields.reference) {
    fields.reference = `PVHASH-${sha256(input.rawBody).slice(0, 40)}`;
  }

  type Outcome = { duplicate: boolean; balance: number; paymentId: string };
  let outcome: Outcome;
  try {
    outcome = await withTransaction(async (tx): Promise<Outcome> => {
      const [existing] = await tx
        .select({ id: payments.id })
        .from(payments)
        .where(eq(payments.reference, fields.reference))
        .limit(1);
      if (existing) return { duplicate: true, balance: 0, paymentId: existing.id };

      const [payment] = await tx
        .insert(payments)
        .values({
          tenantId: account.tenantId,
          userId: account.userId,
          reference: fields.reference,
          provider: 'PAYVESSEL',
          providerRef: fields.reference,
          method: 'RESERVED_ACCOUNT',
          amount: fields.amountKobo,
          status: 'SUCCESS',
          narration: fields.narration ?? 'Wallet funding',
          senderName: fields.senderName ?? null,
          senderBank: fields.senderBank ?? null,
          accountNumber: fields.accountNumber,
          paidAt: new Date(),
          rawJson: input.payload,
          walletReference: `FUND-${fields.reference}`,
        })
        .returning();

      const credited = await creditWalletTx(tx, {
        tenantId: account.tenantId,
        userId: account.userId,
        amountKobo: fields.amountKobo,
        source: 'FUNDING',
        reference: `FUND-${fields.reference}`,
        description: `Wallet funding via reserved account ${fields.accountNumber}`,
        paymentId: payment.id,
        metadata: { provider: 'PAYVESSEL', senderName: fields.senderName, senderBank: fields.senderBank },
      });

      return { duplicate: false, balance: credited.balanceAfter, paymentId: payment.id };
    });
  } catch (error) {
    // Concurrent deliveries can both pass the SELECT above. The unique
    // payments.reference / wallet_ledger.reference indexes abort the loser's
    // whole transaction (so no wallet credit survives); answer the retry with
    // the winner instead of a 500.
    const message = String((error as Error | null)?.message ?? '');
    if (/UNIQUE constraint failed: (payments\.reference|wallet_ledger\.reference)/i.test(message)) {
      const [existing] = await db
        .select({ id: payments.id })
        .from(payments)
        .where(eq(payments.reference, fields.reference))
        .limit(1);
      if (existing) {
        return {
          handled: true,
          duplicate: true,
          message: 'Payment already processed',
          tenantId: account.tenantId,
          userId: account.userId,
          amountKobo: fields.amountKobo,
        };
      }
    }
    throw error;
  }

  if (!outcome.duplicate) {
    await notifyWalletFunded(
      account.tenantId,
      account.userId,
      fields.amountKobo,
      outcome.balance,
      fields.reference,
    );
  }

  return {
    handled: true,
    duplicate: outcome.duplicate,
    signatureValid: secrets.length > 0 ? true : undefined,
    message: outcome.duplicate ? 'Payment already processed' : 'Wallet credited',
    tenantId: account.tenantId,
    userId: account.userId,
    amountKobo: fields.amountKobo,
  };
}

export async function listPayments(tenantId: string, limit = 20) {
  return db
    .select({
      payment: payments,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
    })
    .from(payments)
    .leftJoin(users, eq(users.id, payments.userId))
    .where(eq(payments.tenantId, tenantId))
    .orderBy(desc(payments.createdAt))
    .limit(limit);
}

export async function upsertPayVesselProvider(input: {
  tenantId: string;
  baseUrl?: string;
  credentials: PayVesselCredentials;
  config?: Record<string, unknown>;
  enabled: boolean;
}) {
  const [existing] = await db
    .select()
    .from(providers)
    .where(
      and(
        eq(providers.tenantId, input.tenantId),
        eq(providers.adapterKey, 'payvessel'),
        eq(providers.kind, 'PAYMENT'),
      ),
    )
    .limit(1);

  const encrypted = encryptJson(input.credentials);
  if (existing) {
    const [updated] = await withTransaction(async (tx) =>
      tx
        .update(providers)
        .set({
          baseUrl: input.baseUrl ?? existing.baseUrl,
          credentialsEncrypted: encrypted,
          configJson: { ...(existing.configJson ?? {}), ...(input.config ?? {}) },
          status: input.enabled ? 'ACTIVE' : 'DISABLED',
          secretsLastFour: input.credentials.apiKey?.slice(-4) ?? existing.secretsLastFour,
          updatedAt: new Date(),
        })
        .where(eq(providers.id, existing.id))
        .returning(),
    );
    return updated;
  }

  const [created] = await withTransaction(async (tx) =>
    tx
      .insert(providers)
      .values({
        tenantId: input.tenantId,
        name: 'PayVessel',
        slug: 'payvessel',
        adapterKey: 'payvessel',
        kind: 'PAYMENT',
        status: input.enabled ? 'ACTIVE' : 'DISABLED',
        baseUrl: input.baseUrl ?? env.payvessel.baseUrl,
        credentialsEncrypted: encrypted,
        configJson: input.config ?? {},
        secretsLastFour: input.credentials.apiKey?.slice(-4) ?? null,
      })
      .returning(),
  );
  return created;
}
