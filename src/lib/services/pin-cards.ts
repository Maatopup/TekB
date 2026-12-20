import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { pinItems, transactions } from '@/db/schema';
import { decrypt } from '@/lib/crypto';

export interface PinCardRecord {
  reference: string;
  network: string;
  faceValue: number;
  amount: number;
  productName: string;
  businessName: string | null;
  pin: string;
  serial: string;
  createdAt: Date;
}

/** Successful recharge PIN purchases that still have a printable, sold item. */
export async function listPinCards(input: {
  tenantId: string;
  userId: string;
  references?: string[];
  limit?: number;
}): Promise<PinCardRecord[]> {
  if (input.references && input.references.length === 0) return [];

  const conditions = [
    eq(transactions.tenantId, input.tenantId),
    eq(transactions.userId, input.userId),
    eq(transactions.service, 'RECHARGE_PIN'),
    eq(transactions.status, 'SUCCESS'),
  ];
  if (input.references?.length) {
    conditions.push(inArray(transactions.reference, input.references));
  }

  const rows = await db
    .select({ transaction: transactions, item: pinItems })
    .from(transactions)
    .innerJoin(pinItems, eq(pinItems.id, transactions.pinItemId))
    .where(and(...conditions))
    .orderBy(desc(transactions.createdAt))
    .limit(Math.min(Math.max(input.limit ?? 100, 1), 100));

  const cards: PinCardRecord[] = [];
  for (const { transaction, item } of rows) {
    if (item.status !== 'SOLD') continue;
    let pin: string;
    try {
      pin = decrypt(item.pinEncrypted);
    } catch {
      continue;
    }
    const meta = (transaction.metaJson ?? {}) as {
      businessName?: string;
      faceValue?: number;
      productName?: string;
    };
    cards.push({
      reference: transaction.reference,
      network: transaction.network ?? 'MTN',
      faceValue: Number(meta.faceValue ?? transaction.amount),
      amount: transaction.amount,
      productName: meta.productName ?? transaction.planName ?? 'Recharge PIN',
      businessName: meta.businessName?.trim() || null,
      pin,
      serial: item.serial,
      createdAt: transaction.createdAt,
    });
  }
  return cards;
}
