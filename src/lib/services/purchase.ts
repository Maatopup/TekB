import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db, isIdempotencyConflict, withTransaction, type Tx } from '@/db';
import {
  billers,
  pinItems,
  pinProducts,
  plans,
  providers,
  storefrontItems,
  storefrontOrders,
  transactionAttempts,
  transactions,
  users,
  type TenantSettings,
} from '@/db/schema';
import { ApiError } from '@/lib/api';
import { generateReference } from '@/lib/crypto';
import { getAdapter } from '@/lib/providers';
import type { ProviderResult, PurchaseInput, Tenant, User } from '@/lib/types';
import { NOTIFICATION_EVENTS, type ServiceType } from '@/lib/constants';
import { normalizeNigerianPhone } from '@/lib/validation';
import { notifyAdmins, notifyTransaction } from '@/lib/notifications';
import { formatNaira } from '@/lib/money';
import { getProviderRouteDiagnostics, getProviderRoutes, recordProviderHealth } from './routing';
import { verifyVerificationToken } from './verification-token';
import { debitWalletTx, creditWalletTx } from './wallet';
import { finalizePinTx, releasePinTx, reservePinTx } from './pins';
import { normalizeDiscountBps, pinSellingPrice } from '@/lib/pin-pricing';
import { rewardReferral } from './referrals';

const SERVICE_PREFIX: Record<ServiceType, string> = {
  DATA: 'DAT',
  AIRTIME: 'AIR',
  ELECTRICITY: 'ELC',
  CABLE: 'CAB',
  RECHARGE_PIN: 'RCP',
  EXAM_PIN: 'EXP',
};

const MAX_ATTEMPTS = 4;

interface PreparedPurchase {
  service: ServiceType;
  amountKobo: number;
  costKobo: number;
  recipient: string;
  recipientName: string | null;
  network: string | null;
  planCode: string | null;
  planName: string | null;
  billerCode: string | null;
  meterType: string | null;
  providerCodes: Record<string, string>;
  billerProviderCodes: Record<string, string> | null;
  pinProduct: typeof pinProducts.$inferSelect | null;
  storefrontItem: typeof storefrontItems.$inferSelect | null;
  meta: Record<string, unknown>;
}

function assertPhone(value: string): string {
  const phone = normalizeNigerianPhone(value);
  if (!phone) throw new ApiError(422, 'Enter a valid Nigerian phone number (e.g. 08031234567)', 'invalid_recipient');
  return phone;
}

function assertMeterNumber(value: string): string {
  const digits = value.replace(/\s/g, '');
  if (!/^\d{6,20}$/.test(digits)) {
    throw new ApiError(422, 'Enter a valid meter / smartcard number', 'invalid_recipient');
  }
  return digits;
}

function tenantSettings(tenant: Tenant): TenantSettings {
  return (tenant.settingsJson ?? {}) as TenantSettings;
}

export async function preparePurchase(tenant: Tenant, user: User, input: PurchaseInput): Promise<PreparedPurchase> {
  const settings = tenantSettings(tenant);
  const service = input.service;

  let amountKobo = input.amount ?? 0;
  let costKobo = 0;
  let recipient = input.recipient?.trim() ?? '';
  let recipientName = input.recipientName?.trim() || null;
  let network: string | null = input.network ?? null;
  let planCode: string | null = input.planCode ?? null;
  let planName: string | null = null;
  let billerCode: string | null = input.billerCode ?? null;
  let meterType: string | null = input.meterType ?? null;
  let providerCodes: Record<string, string> = {};
  let billerProviderCodes: Record<string, string> | null = null;
  let pinProduct: PreparedPurchase['pinProduct'] = null;
  let storefrontItem: PreparedPurchase['storefrontItem'] = null;
  const meta: Record<string, unknown> = {};

  if (input.storefrontItemId) {
    const [item] = await db
      .select()
      .from(storefrontItems)
      .where(
        and(
          eq(storefrontItems.id, input.storefrontItemId),
          eq(storefrontItems.tenantId, tenant.id),
          eq(storefrontItems.isActive, true),
        ),
      )
      .limit(1);
    if (!item) throw new ApiError(404, 'Storefront item unavailable', 'not_found');
    if (item.requiresShipping) {
      throw new ApiError(
        422,
        'This product needs a delivery address. Complete the order from the store page.',
        'shipping_required',
      );
    }
    storefrontItem = item;
    planCode = item.planCode ?? planCode;
    amountKobo = item.price;
    meta.storefrontItemId = item.id;
    if (input.storefrontVariation && Object.keys(input.storefrontVariation).length > 0) {
      const groups = item.variationsJson ?? [];
      for (const [name, value] of Object.entries(input.storefrontVariation)) {
        const group = groups.find((candidate) => candidate.name === name);
        if (!group || !group.options.includes(value)) {
          throw new ApiError(422, `Choose a valid ${name.toLowerCase()} option`, 'invalid_variation');
        }
      }
      meta.storefrontVariation = input.storefrontVariation;
    }
  }

  switch (service) {
    case 'DATA': {
      if (!planCode) throw new ApiError(422, 'Choose a data plan', 'plan_required');
      const [plan] = await db
        .select()
        .from(plans)
        .where(
          and(
            eq(plans.tenantId, tenant.id),
            eq(plans.service, 'DATA'),
            eq(plans.code, planCode),
            eq(plans.isActive, true),
          ),
        )
        .limit(1);
      if (!plan) throw new ApiError(404, 'Data plan not found or inactive', 'plan_not_found');
      recipient = assertPhone(recipient);
      amountKobo = storefrontItem ? storefrontItem.price : plan.price;
      costKobo = plan.costPrice;
      network = plan.network;
      planName = plan.name;
      providerCodes = plan.providerCodesJson ?? {};
      meta.size = plan.size;
      meta.validity = plan.validity;
      break;
    }
    case 'AIRTIME': {
      const normalizedNetwork = (input.network ?? network ?? '').toUpperCase();
      if (!['MTN', 'GLO', 'AIRTEL', '9MOBILE'].includes(normalizedNetwork)) {
        throw new ApiError(422, 'Choose a network', 'network_required');
      }
      network = normalizedNetwork;
      recipient = assertPhone(recipient);
      if (amountKobo < 50_00) throw new ApiError(422, 'Minimum airtime purchase is ₦50', 'amount_too_low');
      if (amountKobo > 50_000_00) throw new ApiError(422, 'Maximum airtime purchase is ₦50,000', 'amount_too_high');
      const discountBps = normalizeDiscountBps(settings.airtimeDiscountBps);
      costKobo = Math.round(amountKobo * (1 - discountBps / 10_000));
      meta.discountBps = discountBps;
      break;
    }
    case 'ELECTRICITY': {
      if (!billerCode) throw new ApiError(422, 'Choose an electricity provider', 'biller_required');
      const [biller] = await db
        .select()
        .from(billers)
        .where(
          and(
            eq(billers.tenantId, tenant.id),
            eq(billers.service, 'ELECTRICITY'),
            eq(billers.code, billerCode),
            eq(billers.isActive, true),
          ),
        )
        .limit(1);
      if (!biller) throw new ApiError(404, 'Electricity provider not found', 'biller_not_found');
      recipient = assertMeterNumber(recipient);
      if (amountKobo < 100_00) throw new ApiError(422, 'Minimum electricity purchase is ₦100', 'amount_too_low');
      if (amountKobo > 500_000_00) throw new ApiError(422, 'Maximum electricity purchase is ₦500,000', 'amount_too_high');
      meterType = (meterType ?? 'PREPAID').toUpperCase();
      const verified = await verifyVerificationToken(input.verificationToken);
      if (!verified || verified.tenantId !== tenant.id || verified.service !== 'ELECTRICITY' || verified.recipient !== recipient) {
        throw new ApiError(428, 'Verify the meter number before payment', 'verification_required');
      }
      recipientName = verified.customerName;
      billerProviderCodes = biller.providerCodesJson ?? null;
      planName = biller.name;
      costKobo = amountKobo;
      meta.address = null;
      meta.meterType = meterType;
      break;
    }
    case 'CABLE': {
      if (!billerCode) throw new ApiError(422, 'Choose a cable provider', 'biller_required');
      if (!planCode) throw new ApiError(422, 'Choose a cable package', 'plan_required');
      const [biller] = await db
        .select()
        .from(billers)
        .where(
          and(
            eq(billers.tenantId, tenant.id),
            eq(billers.service, 'CABLE'),
            eq(billers.code, billerCode),
            eq(billers.isActive, true),
          ),
        )
        .limit(1);
      if (!biller) throw new ApiError(404, 'Cable provider not found', 'biller_not_found');
      const [plan] = await db
        .select()
        .from(plans)
        .where(
          and(
            eq(plans.tenantId, tenant.id),
            eq(plans.service, 'CABLE'),
            eq(plans.code, planCode),
            eq(plans.isActive, true),
          ),
        )
        .limit(1);
      if (!plan) throw new ApiError(404, 'Cable package not found', 'plan_not_found');
      recipient = assertMeterNumber(recipient);
      const verified = await verifyVerificationToken(input.verificationToken);
      if (!verified || verified.tenantId !== tenant.id || verified.service !== 'CABLE' || verified.recipient !== recipient) {
        throw new ApiError(428, 'Verify the smartcard number before payment', 'verification_required');
      }
      recipientName = verified.customerName;
      amountKobo = plan.price;
      costKobo = plan.costPrice;
      network = biller.code;
      planName = `${biller.name} · ${plan.name}`;
      providerCodes = plan.providerCodesJson ?? {};
      billerProviderCodes = biller.providerCodesJson ?? null;
      meta.smartcard = recipient;
      break;
    }
    case 'RECHARGE_PIN':
    case 'EXAM_PIN': {
      const productId = input.pinProductId;
      const [product] = await db
        .select()
        .from(pinProducts)
        .where(
          and(
            eq(pinProducts.tenantId, tenant.id),
            eq(pinProducts.service, service),
            productId ? eq(pinProducts.id, productId) : eq(pinProducts.code, planCode ?? ''),
            eq(pinProducts.isActive, true),
          ),
        )
        .limit(1);
      if (!product) throw new ApiError(404, 'PIN product not found', 'product_not_found');
      if (product.source === 'MANUAL') {
        const [available] = await db
          .select({ id: pinItems.id })
          .from(pinItems)
          .where(
            and(
              eq(pinItems.tenantId, tenant.id),
              eq(pinItems.productId, product.id),
              eq(pinItems.status, 'AVAILABLE'),
            ),
          )
          .limit(1);
        if (!available) throw new ApiError(409, 'This PIN is out of stock. Please try another.', 'pin_out_of_stock');
      }
      pinProduct = product;
      amountKobo = pinSellingPrice(product, settings, service);
      costKobo = product.costPrice;
      if (service === 'RECHARGE_PIN') {
        meta.faceValue = product.faceValue;
        const businessName = input.businessName?.trim().slice(0, 80);
        if (businessName) meta.businessName = businessName;
        const pinDiscountBps = normalizeDiscountBps(settings.pinDiscountBps);
        if (pinDiscountBps > 0) meta.pinDiscountBps = pinDiscountBps;
      }
      recipient = recipient || user.phone;
      planCode = product.code;
      planName = product.name;
      network = product.providerKind;
      meta.productName = product.name;
      meta.source = product.source;
      break;
    }
    default:
      throw new ApiError(400, 'Unsupported service', 'unsupported_service');
  }

  if (amountKobo <= 0) throw new ApiError(422, 'Invalid transaction amount', 'invalid_amount');

  const limits = settings.limits ?? {};
  if (limits.singleTransaction && amountKobo > limits.singleTransaction) {
    throw new ApiError(403, `Single transaction limit is ₦${(limits.singleTransaction / 100).toLocaleString()}`, 'limit_exceeded');
  }
  if (limits.dailySpend) {
    const since = new Date();
    since.setHours(0, 0, 0, 0);
    const [spend] = await db
      .select({ total: sql<number>`coalesce(sum(${transactions.amount}), 0)` })
      .from(transactions)
      .where(
        and(
          eq(transactions.tenantId, tenant.id),
          eq(transactions.userId, user.id),
          gte(transactions.createdAt, since),
          inArray(transactions.status, ['SUCCESS', 'PROCESSING', 'PENDING']),
        ),
      );
    if (Number(spend?.total ?? 0) + amountKobo > limits.dailySpend) {
      throw new ApiError(403, 'Daily spending limit reached. Try again tomorrow or contact support.', 'limit_exceeded');
    }
  }

  return {
    service,
    amountKobo,
    costKobo,
    recipient,
    recipientName,
    network,
    planCode,
    planName,
    billerCode,
    meterType,
    providerCodes,
    billerProviderCodes,
    pinProduct,
    storefrontItem,
    meta,
  };
}

/* -------------------------------------------------------------------------- */
/* Purchase execution                                                         */
/* -------------------------------------------------------------------------- */

export interface PurchaseAttemptSummary {
  providerName: string;
  status: string;
  message?: string;
  latencyMs: number;
}

export interface PurchaseResult {
  transactionId: string;
  reference: string;
  status: string;
  amountKobo: number;
  service: ServiceType;
  message: string;
  pin?: { serial: string; pin: string };
  pins?: Array<{ serial: string; pin: string }>;
  token?: string;
  units?: string;
  providerName?: string | null;
  duplicate?: boolean;
  attempts?: PurchaseAttemptSummary[];
}

function existingPurchaseResult(existing: typeof transactions.$inferSelect): PurchaseResult {
  return {
    transactionId: existing.id,
    reference: existing.reference,
    status: existing.status,
    amountKobo: existing.amount,
    service: existing.service as ServiceType,
    message: 'This request was already processed.',
    providerName: null,
    duplicate: true,
    attempts: [],
  };
}

export async function purchase(
  tenant: Tenant,
  user: User,
  input: PurchaseInput,
): Promise<PurchaseResult> {
  if (tenant.status !== 'ACTIVE') throw new ApiError(403, 'This account is temporarily unavailable', 'tenant_suspended');
  if (tenant.maintenanceMode) throw new ApiError(503, 'Services are under maintenance. Please try again shortly.', 'maintenance');

  if (input.idempotencyKey) {
    const [existing] = await db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.tenantId, tenant.id),
          eq(transactions.idempotencyKey, input.idempotencyKey),
        ),
      )
      .limit(1);
    if (existing) return existingPurchaseResult(existing);
  }

  const prepared = await preparePurchase(tenant, user, input);

  // Resolve the provider chain before taking money from the wallet. A missing
  // route used to create a PENDING transaction and refund it moments later,
  // which looked like the purchase "stayed on-site". Fail fast with an
  // actionable message instead and leave no transaction behind.
  const manualPin = prepared.pinProduct?.source === 'MANUAL';
  const readiness = manualPin
    ? null
    : await getProviderRouteDiagnostics(tenant.id, prepared.service, prepared.network);
  const readyProviderIds = new Set(
    (readiness?.routes ?? []).filter((route) => route.ready).map((route) => route.providerId),
  );
  const routes = manualPin
    ? []
    : (await getProviderRoutes(tenant.id, prepared.service)).filter((route) =>
        readyProviderIds.has(route.provider.id),
      );
  if (!manualPin && routes.length === 0) {
    const firstReason = readiness?.routes.find((route) => route.issue)?.issue;
    throw new ApiError(
      503,
      `No ${prepared.service.replace('_', ' ').toLowerCase()} provider is ready to receive this order. ${firstReason ?? readiness?.summary ?? 'Connect a provider and assign it under Smart routing.'} Your wallet was not charged.`,
      'provider_unavailable',
    );
  }

  const reference = generateReference(SERVICE_PREFIX[prepared.service]);
  const channel = input.channel ?? 'WEB';

  let created: typeof transactions.$inferSelect;
  try {
    created = await withTransaction(async (tx) => {
      await debitWalletTx(tx, {
        tenantId: tenant.id,
        userId: user.id,
        amountKobo: prepared.amountKobo,
        source: 'PURCHASE',
        reference: `TXN-${reference}`,
        description: `${prepared.service} purchase${prepared.planName ? ` · ${prepared.planName}` : ''}`,
        metadata: { service: prepared.service, recipient: prepared.recipient },
      });

      const [inserted] = await tx
        .insert(transactions)
        .values({
          tenantId: tenant.id,
          userId: user.id,
          reference,
          idempotencyKey: input.idempotencyKey ?? null,
          service: prepared.service,
          status: 'PENDING',
          amount: prepared.amountKobo,
          costPrice: prepared.costKobo,
          profit: 0,
          network: prepared.network,
          recipient: prepared.recipient,
          recipientName: prepared.recipientName,
          meterType: prepared.meterType,
          planCode: prepared.planCode,
          planName: prepared.planName,
          billerCode: prepared.billerCode,
          channel,
          pinProductId: prepared.pinProduct?.id ?? null,
          metaJson: { ...prepared.meta },
        })
        .returning();

      if (prepared.pinProduct && prepared.pinProduct.source === 'MANUAL') {
        const allocation = await reservePinTx(tx, tenant.id, prepared.pinProduct.id, inserted.id);
        await tx
          .update(transactions)
          .set({ pinProductId: prepared.pinProduct.id, pinItemId: allocation.itemId })
          .where(eq(transactions.id, inserted.id));
        inserted.pinItemId = allocation.itemId;
        inserted.pinProductId = prepared.pinProduct.id;
      }

      if (prepared.storefrontItem) {
        await tx.insert(storefrontOrders).values({
          tenantId: tenant.id,
          userId: user.id,
          itemId: prepared.storefrontItem.id,
          transactionId: inserted.id,
          reference: `ORD-${reference}`,
          amount: prepared.amountKobo,
          status: 'PENDING',
        });
      }

      return inserted;
    });
  } catch (error) {
    // Two workers can pass the pre-check at the same time. The unique
    // (tenant, idempotency_key) index aborts the loser's transaction (so its
    // wallet debit is rolled back). Return the winner instead of a 500.
    if (input.idempotencyKey && isIdempotencyConflict(error)) {
      const [winner] = await db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.tenantId, tenant.id),
            eq(transactions.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);
      if (winner) return existingPurchaseResult(winner);
    }
    throw error;
  }

  /* ----------------------- Manual inventory PINs ------------------------ */
  if (prepared.pinProduct?.source === 'MANUAL') {
    const pin = await withTransaction(async (tx) => {
      const delivered = await finalizePinTx(tx, created.pinItemId!, user.id);
      await tx
        .update(transactions)
        .set({
          status: 'SUCCESS',
          completedAt: new Date(),
          profit: prepared.amountKobo - prepared.costKobo,
          pinItemId: created.pinItemId,
          pinProductId: prepared.pinProduct!.id,
        })
        .where(eq(transactions.id, created.id));
      await tx
        .update(storefrontOrders)
        .set({ status: 'SUCCESS' })
        .where(eq(storefrontOrders.transactionId, created.id));
      return delivered;
    });

    await afterSuccess(tenant, user, created.id, reference, prepared, null);

    const [remaining] = await db
      .select({ count: sql<number>`count(*)` })
      .from(pinItems)
      .where(
        and(
          eq(pinItems.tenantId, tenant.id),
          eq(pinItems.productId, prepared.pinProduct.id),
          eq(pinItems.status, 'AVAILABLE'),
        ),
      );
    await notifyAdmins({
      tenantId: tenant.id,
      event: NOTIFICATION_EVENTS.PIN_SOLD,
      title: `PIN sold from inventory: ${prepared.planName ?? prepared.pinProduct.name}`,
      body: `${user.firstName} ${user.lastName} bought ${prepared.planName ?? prepared.pinProduct.name}.\nAmount: ${formatNaira(prepared.amountKobo)}\nReference: ${reference}\nRemaining stock: ${Number(remaining?.count ?? 0)}`,
      metadata: {
        reference,
        productId: prepared.pinProduct.id,
        amountKobo: prepared.amountKobo,
        remainingStock: Number(remaining?.count ?? 0),
        customerId: user.id,
      },
    });

    return {
      transactionId: created.id,
      reference,
      status: 'SUCCESS',
      amountKobo: prepared.amountKobo,
      service: prepared.service,
      message: 'PIN delivered successfully. Save it now — it cannot be re-issued.',
      pin,
      providerName: 'Inventory',
      attempts: [],
    };
  }

  /* -------------------------- Provider attempts ------------------------- */
  let lastProviderName: string | null = null;
  const attemptLog: PurchaseAttemptSummary[] = [];

  for (const route of routes.slice(0, MAX_ATTEMPTS)) {
    const adapter = getAdapter(route.provider.adapterKey);
    if (!adapter || !adapter.supports(prepared.service)) continue;

    const providerProductCode =
      prepared.providerCodes[route.provider.id] ??
      prepared.providerCodes[route.provider.slug] ??
      prepared.providerCodes.primary ??
      prepared.planCode ??
      null;
    const providerBillerCode = prepared.billerProviderCodes
      ? prepared.billerProviderCodes[route.provider.id] ??
        prepared.billerProviderCodes[route.provider.slug] ??
        prepared.billerProviderCodes.primary ??
        prepared.billerCode
      : prepared.billerCode;

    let result: ProviderResult;
    try {
      result = await adapter.purchase({
        tenant,
        provider: route.provider,
        credentials: route.credentials,
        config: (route.provider.configJson ?? {}) as Record<string, unknown>,
        transaction: {
          reference,
          service: prepared.service,
          recipient: prepared.recipient,
          amount: prepared.amountKobo,
          network: prepared.network,
          planCode: prepared.planCode,
          planName: prepared.planName,
          billerCode: prepared.billerCode,
          meterType: prepared.meterType,
          providerProductCode,
          providerBillerCode,
        },
      });
    } catch (error) {
      result = {
        outcome: 'UNKNOWN',
        message: (error as Error).message,
        definitive: false,
        latencyMs: 0,
        httpStatus: 0,
        errorCode: 'adapter_exception',
      };
    }

    lastProviderName = route.provider.name;
    const attemptStatus =
      result.outcome === 'SUCCESS'
        ? 'SUCCESS'
        : result.outcome === 'PENDING'
          ? 'PENDING'
          : result.outcome === 'UNKNOWN'
            ? 'TIMEOUT'
            : 'FAILED';
    attemptLog.push({
      providerName: route.provider.name,
      status: attemptStatus,
      message: result.message,
      latencyMs: result.latencyMs ?? 0,
    });

    const previousAttempt = attemptLog[attemptLog.length - 2];
    if (previousAttempt?.status === 'FAILED') {
      await notifyAdmins({
        tenantId: tenant.id,
        event: NOTIFICATION_EVENTS.PROVIDER_RETRY,
        title: `Order retried with ${route.provider.name}`,
        body: `${prepared.service} · ${prepared.recipient}\nAmount: ${formatNaira(prepared.amountKobo)}\nReference: ${reference}\n${previousAttempt.providerName} failed: ${previousAttempt.message ?? 'no details provided'}\nNow trying: ${route.provider.name} (attempt ${attemptLog.length} of ${Math.min(routes.length, MAX_ATTEMPTS)})`,
        metadata: {
          reference,
          service: prepared.service,
          fromProvider: previousAttempt.providerName,
          toProvider: route.provider.name,
          attempt: attemptLog.length,
          customerId: user.id,
        },
      });
    }

    await withTransaction(async (tx) => {
      await tx.insert(transactionAttempts).values({
        tenantId: tenant.id,
        transactionId: created.id,
        providerId: route.provider.id,
        providerRef: result.providerRef ?? null,
        status: attemptStatus,
        httpStatus: result.httpStatus ?? null,
        latencyMs: result.latencyMs ?? 0,
        requestJson: {
          service: prepared.service,
          recipient: prepared.recipient,
          amount: prepared.amountKobo,
          providerProductCode,
          providerBillerCode,
        },
        responseJson: summarisePayload(result.raw),
        errorCode: result.errorCode ?? null,
        errorMessage: result.message ?? null,
      });
      await tx
        .update(transactions)
        .set({
          attemptsCount: sql`${transactions.attemptsCount} + 1`,
          providerId: route.provider.id,
          providerRef: result.providerRef ?? null,
          providerCost: ['SUCCESS', 'PENDING'].includes(result.outcome) ? prepared.costKobo : 0,
        })
        .where(eq(transactions.id, created.id));
    });

    await recordProviderHealth({
      tenantId: tenant.id,
      providerId: route.provider.id,
      success: result.outcome === 'SUCCESS',
      latencyMs: result.latencyMs ?? 0,
      httpStatus: result.httpStatus,
      error: result.outcome === 'SUCCESS' ? null : result.message,
      definitive: result.definitive,
    });

    if (result.outcome === 'SUCCESS') {
      const completed = await completeSuccess(
        tenant,
        user,
        created.id,
        reference,
        prepared,
        route.provider.id,
        route.provider.name,
        result,
      );
      return { ...completed, attempts: attemptLog };
    }

    if (result.outcome === 'PENDING' || result.outcome === 'UNKNOWN') {
      await withTransaction(async (tx) => {
        await tx
          .update(transactions)
          .set({
            status: 'PROCESSING',
            providerId: route.provider.id,
            providerRef: result.providerRef ?? null,
            metaJson: {
              ...prepared.meta,
              providerMessage: result.message,
              awaitingConfirmation: true,
              lastProviderName: route.provider.name,
            },
          })
          .where(eq(transactions.id, created.id));
      });
      await notifyTransaction(tenant.id, user.id, 'PENDING', {
        service: prepared.service,
        recipient: prepared.recipient,
        amountKobo: prepared.amountKobo,
        reference,
        reason: 'Awaiting confirmation from the provider',
      });
      return {
        transactionId: created.id,
        reference,
        status: 'PROCESSING',
        amountKobo: prepared.amountKobo,
        service: prepared.service,
        message: 'Your transaction is being processed. We will confirm shortly.',
        providerName: route.provider.name,
        attempts: attemptLog,
      };
    }
    // Definitive failure → automatic failover to the next provider.
  }

  await finalizeFailure(
    tenant,
    user,
    created.id,
    `All providers declined the transaction${lastProviderName ? ` (last: ${lastProviderName})` : ''}`,
    false,
  );

  return {
    transactionId: created.id,
    reference,
    status: 'FAILED',
    amountKobo: prepared.amountKobo,
    service: prepared.service,
    message: 'Transaction failed and your wallet was refunded automatically.',
    providerName: lastProviderName,
    attempts: attemptLog,
  };
}

function summarisePayload(payload: unknown): Record<string, unknown> | null {
  if (payload === null || payload === undefined) return null;
  try {
    const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
    if (text.length <= 2000) return { body: text };
    return { body: `${text.slice(0, 2000)}…` };
  } catch {
    return null;
  }
}

async function completeSuccess(
  tenant: Tenant,
  user: User,
  transactionId: string,
  reference: string,
  prepared: PreparedPurchase,
  providerId: string,
  providerName: string,
  result: ProviderResult,
): Promise<PurchaseResult> {
  let deliveredPins: Array<{ serial: string; pin: string }> = [];
  let firstPinItemId: string | null = null;

  const transitioned = await withTransaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(transactions)
      .where(eq(transactions.id, transactionId))
      .limit(1);
    if (!current || ['SUCCESS', 'FAILED', 'REVERSED'].includes(current.status)) {
      return { changed: false, token: null as string | null, units: null as string | null };
    }

    if (result.pins && result.pins.length > 0) {
      for (const [index, supplied] of result.pins.entries()) {
        const serial = supplied.serial || `API-${reference}-${index + 1}`;
        const [existing] = await tx
          .select({ id: pinItems.id })
          .from(pinItems)
          .where(
            and(
              eq(pinItems.tenantId, tenant.id),
              eq(pinItems.productId, current.pinProductId ?? ''),
              eq(pinItems.serial, serial),
            ),
          )
          .limit(1);
        if (existing) continue;
        const [item] = await tx
          .insert(pinItems)
          .values({
            tenantId: tenant.id,
            productId: current.pinProductId ?? prepared.pinProduct!.id,
            serial,
            pinEncrypted: (await import('@/lib/crypto')).encrypt(supplied.pin),
            value: prepared.amountKobo,
            status: 'SOLD',
            soldToId: user.id,
            soldTransactionId: transactionId,
            soldAt: new Date(),
          })
          .returning();
        deliveredPins.push({ serial, pin: supplied.pin });
        if (!firstPinItemId) firstPinItemId = item.id;
      }
    }

    const meta: Record<string, unknown> = {
      ...prepared.meta,
      providerMessage: result.message,
      token: result.token ?? undefined,
      units: result.units ?? undefined,
      customerName: result.customerName ?? prepared.recipientName ?? undefined,
    };

    await tx
      .update(transactions)
      .set({
        status: 'SUCCESS',
        completedAt: new Date(),
        costPrice: prepared.costKobo,
        providerCost: prepared.costKobo,
        profit: prepared.amountKobo - prepared.costKobo,
        metaJson: meta,
        ...(firstPinItemId ? { pinItemId: firstPinItemId } : {}),
      })
      .where(eq(transactions.id, transactionId));

    await tx
      .update(storefrontOrders)
      .set({ status: 'SUCCESS' })
      .where(eq(storefrontOrders.transactionId, transactionId));

    return { changed: true, token: result.token ?? null, units: result.units ?? null };
  });

  if (transitioned.changed) {
    await afterSuccess(tenant, user, transactionId, reference, prepared, { providerId, providerName });
    await notifyTransaction(tenant.id, user.id, 'SUCCESS', {
      service: prepared.service,
      recipient: prepared.recipient,
      amountKobo: prepared.amountKobo,
      reference,
    });
  }

  return {
    transactionId,
    reference,
    status: 'SUCCESS',
    amountKobo: prepared.amountKobo,
    service: prepared.service,
    message: result.message ?? 'Transaction completed successfully',
    pins: deliveredPins.length > 0 ? deliveredPins : undefined,
    pin: deliveredPins[0],
    token: transitioned.token ?? result.token,
    units: transitioned.units ?? result.units,
    providerName,
  };
}

async function afterSuccess(
  tenant: Tenant,
  user: User,
  transactionId: string,
  reference: string,
  prepared: PreparedPurchase,
  provider: { providerId: string; providerName: string } | null,
) {
  try {
    await rewardReferral({
      tenantId: tenant.id,
      buyerId: user.id,
      transactionId,
      transactionReference: reference,
      service: prepared.service,
      amountKobo: prepared.amountKobo,
    });
  } catch (error) {
    console.error('[purchase] referral reward failed', reference, (error as Error).message);
  }

  try {
    await checkLowStock(tenant, prepared.pinProduct?.id);
  } catch (error) {
    console.error('[purchase] low stock check failed', (error as Error).message);
  }
  void provider;
}

export async function checkLowStock(tenant: Tenant, productId?: string) {
  if (!tenant.id) return;
  const products = productId
    ? await db
        .select()
        .from(pinProducts)
        .where(and(eq(pinProducts.tenantId, tenant.id), eq(pinProducts.id, productId)))
    : await db.select().from(pinProducts).where(eq(pinProducts.tenantId, tenant.id));

  for (const product of products) {
    const [row] = await db
      .select({ count: sql<number>`count(*)` })
      .from(pinItems)
      .where(
        and(
          eq(pinItems.tenantId, tenant.id),
          eq(pinItems.productId, product.id),
          eq(pinItems.status, 'AVAILABLE'),
        ),
      );
    const available = Number(row?.count ?? 0);
    if (available <= product.lowStockThreshold) {
      const admins = await db
        .select()
        .from(users)
        .where(
          and(
            eq(users.tenantId, tenant.id),
            inArray(users.role, ['ADMIN', 'SUPER_ADMIN']),
            eq(users.status, 'ACTIVE'),
          ),
        )
        .limit(3);
      const { notify } = await import('@/lib/notifications');
      for (const admin of admins) {
        await notify({
          tenantId: tenant.id,
          userId: admin.id,
          event: 'inventory.low_stock',
          title: `Low PIN stock: ${product.name}`,
          body: `Only ${available} PIN(s) left. Upload new inventory to avoid stock-outs.`,
          channels: ['IN_APP'],
          // One alert per stock level per admin; a second sale at the same
          // level should not send a duplicate notification.
          metadata: { reference: `LOWSTOCK-${product.id}-${available}` },
        });
      }
    }
  }
}

export async function finalizeFailure(
  tenant: Tenant,
  user: User,
  transactionId: string,
  reason: string,
  reconcileFailed = false,
): Promise<{ refunded: boolean }> {
  const outcome = await withTransaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(transactions)
      .where(eq(transactions.id, transactionId))
      .limit(1);
    if (!current) return { refunded: false, changed: false };
    if (['SUCCESS', 'FAILED', 'REVERSED'].includes(current.status)) {
      return { refunded: false, changed: false };
    }

    if (current.pinItemId) {
      await releasePinTx(tx, current.pinItemId);
    }

    const refundReference = `REFUND-${current.reference}`;
    await creditWalletTx(tx, {
      tenantId: tenant.id,
      userId: current.userId,
      amountKobo: current.amount,
      source: 'REFUND',
      reference: refundReference,
      description: `Refund for failed ${current.service.toLowerCase()} transaction ${current.reference}`,
      transactionId: current.id,
      metadata: { reason, automatic: true },
    });

    await tx
      .update(transactions)
      .set({
        status: reconcileFailed ? 'REVERSED' : 'FAILED',
        failureReason: reason,
        refundedAt: new Date(),
        completedAt: new Date(),
        profit: 0,
        providerCost: 0,
        metaJson: { ...(current.metaJson ?? {}), failureReason: reason, refundReference },
      })
      .where(eq(transactions.id, transactionId));

    await tx
      .update(storefrontOrders)
      .set({ status: 'FAILED' })
      .where(eq(storefrontOrders.transactionId, transactionId));

    return {
      refunded: true,
      changed: true,
      details: {
        service: current.service,
        recipient: current.recipient,
        amountKobo: current.amount,
        reference: current.reference,
        userId: current.userId,
      },
    };
  });

  if (outcome.changed && outcome.details) {
    await notifyTransaction(tenant.id, outcome.details.userId, 'FAILED', {
      service: outcome.details.service,
      recipient: outcome.details.recipient,
      amountKobo: outcome.details.amountKobo,
      reference: outcome.details.reference,
      reason,
    }).catch(() => undefined);
  }
  return { refunded: outcome.refunded };
}

/* -------------------------------------------------------------------------- */
/* Queries                                                                    */
/* -------------------------------------------------------------------------- */

export async function listTransactions(input: {
  tenantId: string;
  userId?: string;
  status?: string;
  service?: string;
  search?: string;
  limit: number;
  offset: number;
}) {
  const conditions = [eq(transactions.tenantId, input.tenantId)];
  if (input.userId) conditions.push(eq(transactions.userId, input.userId));
  if (input.status) conditions.push(eq(transactions.status, input.status));
  if (input.service) conditions.push(eq(transactions.service, input.service));
  if (input.search) {
    const term = `%${input.search.trim()}%`;
    conditions.push(
      sql`(${transactions.reference} LIKE ${term} OR ${transactions.recipient} LIKE ${term} OR ${transactions.planName} LIKE ${term})`,
    );
  }

  const rows = await db
    .select()
    .from(transactions)
    .where(and(...conditions))
    .orderBy(desc(transactions.createdAt))
    .limit(input.limit)
    .offset(input.offset);

  const [countRow] = await db
    .select({ total: sql<number>`count(*)` })
    .from(transactions)
    .where(and(...conditions));

  return { rows, total: Number(countRow?.total ?? 0) };
}

export async function getTransaction(tenantId: string, idOrReference: string) {
  const [row] = await db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.tenantId, tenantId),
        sql`(${transactions.id} = ${idOrReference} OR ${transactions.reference} = ${idOrReference})`,
      ),
    )
    .limit(1);
  return row ?? null;
}

export interface TransactionAttemptView {
  id: string;
  status: string;
  providerName: string | null;
  latencyMs: number;
  createdAt: Date;
  providerRef?: string | null;
  httpStatus?: number | null;
  errorCode?: string | null;
  errorMessage?: string | null;
}

export async function getTransactionDetail(tenantId: string, userId: string, idOrReference: string, isAdmin = false) {
  const row = await getTransaction(tenantId, idOrReference);
  if (!row) throw new ApiError(404, 'Transaction not found', 'not_found');
  if (!isAdmin && row.userId !== userId) throw new ApiError(403, 'You cannot view this transaction', 'forbidden');

  let attempts: TransactionAttemptView[] = [];
  if (isAdmin) {
    const attemptRows = await db
      .select({ attempt: transactionAttempts, providerName: providers.name })
      .from(transactionAttempts)
      .leftJoin(providers, eq(providers.id, transactionAttempts.providerId))
      .where(eq(transactionAttempts.transactionId, row.id))
      .orderBy(desc(transactionAttempts.createdAt));
    attempts = attemptRows.map(({ attempt, providerName }) => ({ ...attempt, providerName }));
  }

  let pin: { serial: string; pin: string } | null = null;
  if (row.pinItemId) {
    const [item] = await db.select().from(pinItems).where(eq(pinItems.id, row.pinItemId)).limit(1);
    if (item && item.status === 'SOLD') {
      const { decrypt } = await import('@/lib/crypto');
      pin = { serial: item.serial, pin: decrypt(item.pinEncrypted) };
    }
  }

  const [buyer] = await db
    .select({ firstName: users.firstName, lastName: users.lastName, email: users.email, phone: users.phone })
    .from(users)
    .where(eq(users.id, row.userId))
    .limit(1);

  return { ...row, attempts, pin, buyer };
}

/* -------------------------------------------------------------------------- */
/* Reconciliation entry point                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Resolves a PROCESSING transaction after an async provider callback or a
 * status re-query. Safe to call repeatedly: only the first transition settles
 * the wallet/commission side effects.
 */
export async function completeFromReconciliation(input: {
  tenant: Tenant;
  user: User;
  transaction: typeof transactions.$inferSelect;
  result: ProviderResult;
  providerName: string;
}): Promise<boolean> {
  const txn = input.transaction;
  let changed = false;

  await withTransaction(async (tx) => {
    const [current] = await tx.select().from(transactions).where(eq(transactions.id, txn.id)).limit(1);
    if (!current || !['PROCESSING', 'PENDING'].includes(current.status)) return;
    changed = true;

    const meta = {
      ...(current.metaJson ?? {}),
      token: input.result.token ?? undefined,
      units: input.result.units ?? undefined,
      providerMessage: input.result.message,
      reconciledAt: new Date().toISOString(),
      awaitingConfirmation: false,
    };

    await tx
      .update(transactions)
      .set({
        status: 'SUCCESS',
        completedAt: new Date(),
        providerRef: input.result.providerRef ?? current.providerRef,
        providerCost: current.costPrice,
        profit: current.amount - current.costPrice,
        metaJson: meta,
      })
      .where(eq(transactions.id, current.id));

    await tx
      .update(storefrontOrders)
      .set({ status: 'SUCCESS' })
      .where(eq(storefrontOrders.transactionId, current.id));

    if (input.result.pins) {
      const { encrypt } = await import('@/lib/crypto');
      for (const [index, supplied] of input.result.pins.entries()) {
        const serial = supplied.serial || `API-${current.reference}-${index + 1}`;
        const [existing] = await tx
          .select({ id: pinItems.id })
          .from(pinItems)
          .where(
            and(
              eq(pinItems.tenantId, current.tenantId),
              eq(pinItems.productId, current.pinProductId ?? ''),
              eq(pinItems.serial, serial),
            ),
          )
          .limit(1);
        if (existing) continue;
        const [item] = await tx
          .insert(pinItems)
          .values({
            tenantId: current.tenantId,
            productId: current.pinProductId ?? '',
            serial,
            pinEncrypted: encrypt(supplied.pin),
            value: current.amount,
            status: 'SOLD',
            soldToId: current.userId,
            soldTransactionId: current.id,
            soldAt: new Date(),
          })
          .returning();
        if (!current.pinItemId) {
          await tx.update(transactions).set({ pinItemId: item.id }).where(eq(transactions.id, current.id));
        }
      }
    }
  });

  if (!changed) return false;

  await rewardReferral({
    tenantId: input.tenant.id,
    buyerId: input.user.id,
    transactionId: txn.id,
    transactionReference: txn.reference,
    service: txn.service as ServiceType,
    amountKobo: txn.amount,
  }).catch((error) => console.error('[reconcile] referral reward failed', (error as Error).message));

  await notifyTransaction(input.tenant.id, input.user.id, 'SUCCESS', {
    service: txn.service,
    recipient: txn.recipient,
    amountKobo: txn.amount,
    reference: txn.reference,
  });

  return true;
}
