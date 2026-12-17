import { and, asc, eq, sql } from 'drizzle-orm';
import { db, withTransaction, type Tx } from '@/db';
import { pinBatches, pinItems, pinProducts } from '@/db/schema';
import { decrypt, encrypt } from '@/lib/crypto';
import { ApiError } from '@/lib/api';

export interface PinAllocation {
  itemId: string;
  productId: string;
  serial: string;
  pin: string;
  value: number;
}

/**
 * Atomically reserves one AVAILABLE PIN. Must run inside a write transaction.
 * The conditional UPDATE guarantees a PIN can never be sold twice, even under
 * concurrent requests from web, Android and WhatsApp.
 */
export async function reservePinTx(
  tx: Tx,
  tenantId: string,
  productId: string,
  transactionId: string,
): Promise<PinAllocation> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const [candidate] = await tx
      .select()
      .from(pinItems)
      .where(
        and(
          eq(pinItems.tenantId, tenantId),
          eq(pinItems.productId, productId),
          eq(pinItems.status, 'AVAILABLE'),
        ),
      )
      .orderBy(asc(pinItems.createdAt))
      .limit(1);

    if (!candidate) {
      throw new ApiError(409, 'This PIN is currently out of stock. Please try another product.', 'pin_out_of_stock');
    }

    const updated = await tx
      .update(pinItems)
      .set({
        status: 'RESERVED',
        reservedAt: new Date(),
        soldTransactionId: transactionId,
      })
      .where(and(eq(pinItems.id, candidate.id), eq(pinItems.status, 'AVAILABLE')))
      .returning();

    if (updated.length === 0) continue;

    return {
      itemId: candidate.id,
      productId: candidate.productId,
      serial: candidate.serial,
      pin: decrypt(candidate.pinEncrypted),
      value: candidate.value,
    };
  }
  throw new ApiError(409, 'Could not reserve a PIN, please try again', 'pin_reservation_failed');
}

export async function finalizePinTx(
  tx: Tx,
  pinItemId: string,
  userId: string,
): Promise<{ serial: string; pin: string }> {
  const [item] = await tx.select().from(pinItems).where(eq(pinItems.id, pinItemId)).limit(1);
  if (!item) throw new ApiError(404, 'Reserved PIN not found', 'pin_not_found');
  await tx
    .update(pinItems)
    .set({ status: 'SOLD', soldAt: new Date(), soldToId: userId })
    .where(eq(pinItems.id, pinItemId));
  return { serial: item.serial, pin: decrypt(item.pinEncrypted) };
}

export async function releasePinTx(tx: Tx, pinItemId: string): Promise<void> {
  await tx
    .update(pinItems)
    .set({ status: 'AVAILABLE', reservedAt: null, soldTransactionId: null })
    .where(and(eq(pinItems.id, pinItemId), eq(pinItems.status, 'RESERVED')));
}

export async function pinStock(tenantId: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ productId: pinItems.productId, count: sql<number>`count(*)` })
    .from(pinItems)
    .where(and(eq(pinItems.tenantId, tenantId), eq(pinItems.status, 'AVAILABLE')))
    .groupBy(pinItems.productId);
  return new Map(rows.map((r) => [r.productId, Number(r.count)]));
}

export async function uploadPins(input: {
  tenantId: string;
  productId: string;
  pins: Array<{ serial: string; pin: string }>;
  notes?: string;
  actorId: string;
  fileName?: string;
}) {
  const [product] = await db
    .select()
    .from(pinProducts)
    .where(and(eq(pinProducts.id, input.productId), eq(pinProducts.tenantId, input.tenantId)))
    .limit(1);
  if (!product) throw new ApiError(404, 'PIN product not found', 'not_found');
  if (input.pins.length === 0) throw new ApiError(400, 'No PINs supplied');

  return withTransaction(async (tx) => {
    const [batch] = await tx
      .insert(pinBatches)
      .values({
        tenantId: input.tenantId,
        productId: product.id,
        source: 'MANUAL_UPLOAD',
        fileName: input.fileName ?? null,
        quantity: input.pins.length,
        unitCost: product.costPrice,
        notes: input.notes ?? null,
        createdById: input.actorId,
      })
      .returning();

    let inserted = 0;
    let duplicates = 0;
    const seen = new Set<string>();

    for (const entry of input.pins) {
      const serial = entry.serial.trim();
      if (!serial || seen.has(serial)) {
        duplicates += 1;
        continue;
      }
      seen.add(serial);
      const existing = await tx
        .select({ id: pinItems.id })
        .from(pinItems)
        .where(
          and(
            eq(pinItems.tenantId, input.tenantId),
            eq(pinItems.productId, product.id),
            eq(pinItems.serial, serial),
          ),
        )
        .limit(1);
      if (existing.length > 0) {
        duplicates += 1;
        continue;
      }
      await tx.insert(pinItems).values({
        tenantId: input.tenantId,
        productId: product.id,
        batchId: batch.id,
        serial,
        pinEncrypted: encrypt(entry.pin.trim()),
        value: product.faceValue,
        status: 'AVAILABLE',
      });
      inserted += 1;
    }

    return { batchId: batch.id, inserted, duplicates, quantity: input.pins.length };
  });
}

export async function voidPin(input: { tenantId: string; pinItemId: string; actorId: string }) {
  return withTransaction(async (tx) => {
    const [item] = await tx
      .select()
      .from(pinItems)
      .where(and(eq(pinItems.id, input.pinItemId), eq(pinItems.tenantId, input.tenantId)))
      .limit(1);
    if (!item) throw new ApiError(404, 'PIN not found', 'not_found');
    if (item.status === 'SOLD') throw new ApiError(409, 'Sold PINs cannot be voided', 'invalid_state');
    await tx.update(pinItems).set({ status: 'VOID' }).where(eq(pinItems.id, item.id));
    return { ok: true };
  });
}
