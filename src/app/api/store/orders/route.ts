import { and, eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { storefrontItems, storefrontOrders, users } from '@/db/schema';
import { ApiError, ok, parseJson, requestIp, withApi } from '@/lib/api';
import { assertTransactionPin, requireUser } from '@/lib/auth';
import { generateReference } from '@/lib/crypto';
import { writeAudit } from '@/lib/audit';
import { enforceRateLimit } from '@/lib/rate-limit';
import { debitWalletTx } from '@/lib/services/wallet';
import { storeOrderSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withApi(async (request) => {
  const auth = await requireUser();
  if (auth.tenant.status !== 'ACTIVE') {
    throw new ApiError(403, 'This account is temporarily unavailable', 'tenant_suspended');
  }
  if (auth.tenant.maintenanceMode) {
    throw new ApiError(503, 'The store is under maintenance. Please try again shortly.', 'maintenance');
  }
  await enforceRateLimit(`store-order:${auth.tenant.id}:${auth.user.id}`, 12, 60, auth.tenant.id);
  const body = await parseJson(request, storeOrderSchema);
  await assertTransactionPin(auth.user, body.transactionPin);

  const [item] = await db
    .select()
    .from(storefrontItems)
    .where(
      and(
        eq(storefrontItems.id, body.itemId),
        eq(storefrontItems.tenantId, auth.tenant.id),
        eq(storefrontItems.isActive, true),
      ),
    )
    .limit(1);
  if (!item) throw new ApiError(404, 'This product is no longer available', 'item_not_found');
  if (!item.requiresShipping) {
    throw new ApiError(422, 'This product does not need a delivery address', 'shipping_not_required');
  }
  if (item.price <= 0) throw new ApiError(422, 'This product is not available for checkout', 'invalid_price');

  if (body.variation && Object.keys(body.variation).length > 0) {
    const groups = item.variationsJson ?? [];
    for (const [name, value] of Object.entries(body.variation)) {
      const group = groups.find((candidate) => candidate.name === name);
      if (!group || !group.options.includes(value)) {
        throw new ApiError(422, `Choose a valid ${name.toLowerCase()} option`, 'invalid_variation');
      }
    }
  }

  const result = await withTransaction(async (tx) => {
    const [duplicate] = await tx
      .select()
      .from(storefrontOrders)
      .where(
        and(
          eq(storefrontOrders.tenantId, auth.tenant.id),
          eq(storefrontOrders.userId, auth.user.id),
          eq(storefrontOrders.idempotencyKey, body.idempotencyKey),
        ),
      )
      .limit(1);
    if (duplicate) return { order: duplicate, duplicate: true };

    const reference = generateReference('ORD');
    await debitWalletTx(tx, {
      tenantId: auth.tenant.id,
      userId: auth.user.id,
      amountKobo: item.price,
      source: 'PURCHASE',
      reference: `STORE-${reference}`,
      description: `Store order · ${item.title}`,
      metadata: { storefrontItemId: item.id, orderReference: reference },
    });

    const [order] = await tx
      .insert(storefrontOrders)
      .values({
        tenantId: auth.tenant.id,
        userId: auth.user.id,
        itemId: item.id,
        transactionId: null,
        reference,
        amount: item.price,
        status: 'PROCESSING',
        shippingJson: body.shipping,
        variationJson: body.variation && Object.keys(body.variation).length > 0 ? body.variation : null,
        idempotencyKey: body.idempotencyKey,
      })
      .returning();

    if (body.saveAddress !== false) {
      await tx
        .update(users)
        .set({
          shippingName: body.shipping.name,
          shippingPhone: body.shipping.phone,
          shippingStreet: body.shipping.street,
          shippingCity: body.shipping.city,
          shippingState: body.shipping.state,
          updatedAt: new Date(),
        })
        .where(and(eq(users.id, auth.user.id), eq(users.tenantId, auth.tenant.id)));
    }

    return { order, duplicate: false };
  });

  if (!result.duplicate) {
    await writeAudit({
      tenantId: auth.tenant.id,
      actorId: auth.user.id,
      action: 'storefront.order_created',
      entity: 'storefront_order',
      entityId: result.order.id,
      meta: { reference: result.order.reference, itemId: item.id, amountKobo: item.price },
      ip: requestIp(request),
    });
  }

  return ok(
    {
      order: {
        id: result.order.id,
        reference: result.order.reference,
        status: result.order.status,
        amount: result.order.amount,
        itemId: result.order.itemId,
        shipping: result.order.shippingJson,
        variation: result.order.variationJson,
      },
      duplicate: result.duplicate,
    },
    { status: result.duplicate ? 200 : 201 },
  );
});
