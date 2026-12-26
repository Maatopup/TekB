import { and, eq, sql } from 'drizzle-orm';
import { db, withTransaction, type Tx } from '@/db';
import { wallets, walletLedger } from '@/db/schema';
import { generateReference } from '@/lib/crypto';
import { ApiError } from '@/lib/api';

export type LedgerSource = 'FUNDING' | 'PURCHASE' | 'REFUND' | 'COMMISSION' | 'ADJUSTMENT' | 'REVERSAL';

export interface WalletMutation {
  tenantId: string;
  userId: string;
  amountKobo: number;
  source: LedgerSource;
  reference?: string;
  description: string;
  transactionId?: string | null;
  paymentId?: string | null;
  metadata?: Record<string, unknown>;
}

export async function ensureWallet(tx: Tx, tenantId: string, userId: string) {
  const [existing] = await tx
    .select()
    .from(wallets)
    .where(and(eq(wallets.userId, userId), eq(wallets.tenantId, tenantId)))
    .limit(1);
  if (existing) return existing;
  const [created] = await tx
    .insert(wallets)
    .values({ tenantId, userId, balance: 0, ledgerBalance: 0 })
    // A funding webhook and a purchase can create the same first wallet from
    // two workers. Let the unique user index elect one row, then read it back.
    .onConflictDoNothing()
    .returning();
  if (created) return created;
  const [concurrent] = await tx
    .select()
    .from(wallets)
    .where(and(eq(wallets.userId, userId), eq(wallets.tenantId, tenantId)))
    .limit(1);
  if (!concurrent) throw new Error('Could not create wallet');
  return concurrent;
}

/** Debits a wallet inside an existing DB transaction. Throws on insufficient funds. */
export async function debitWalletTx(tx: Tx, input: WalletMutation) {
  const wallet = await ensureWallet(tx, input.tenantId, input.userId);
  if (input.amountKobo <= 0) throw new ApiError(400, 'Amount must be greater than zero');

  if (wallet.balance < input.amountKobo) {
    throw new ApiError(402, 'Insufficient wallet balance. Please fund your wallet.', 'insufficient_funds', {
      balanceKobo: wallet.balance,
      requiredKobo: input.amountKobo,
    });
  }

  const balanceBefore = wallet.balance;
  const balanceAfter = balanceBefore - input.amountKobo;

  const updated = await tx
    .update(wallets)
    .set({ balance: balanceAfter, ledgerBalance: balanceAfter, updatedAt: new Date() })
    .where(and(eq(wallets.id, wallet.id), sql`${wallets.balance} >= ${input.amountKobo}`))
    .returning();

  if (updated.length === 0) {
    throw new ApiError(402, 'Insufficient wallet balance. Please fund your wallet.', 'insufficient_funds');
  }

  const reference = input.reference ?? generateReference('DEB');
  const [ledger] = await tx
    .insert(walletLedger)
    .values({
      tenantId: input.tenantId,
      walletId: wallet.id,
      userId: input.userId,
      type: 'DEBIT',
      source: input.source,
      amount: input.amountKobo,
      balanceBefore,
      balanceAfter,
      reference,
      description: input.description,
      transactionId: input.transactionId ?? null,
      paymentId: input.paymentId ?? null,
      metadataJson: input.metadata ?? null,
    })
    .returning();

  return { wallet: updated[0], ledger, balanceBefore, balanceAfter };
}

/** Credits a wallet inside an existing DB transaction. Idempotent by reference. */
export async function creditWalletTx(tx: Tx, input: WalletMutation) {
  const wallet = await ensureWallet(tx, input.tenantId, input.userId);
  if (input.amountKobo <= 0) throw new ApiError(400, 'Credit amount must be greater than zero');
  const reference = input.reference ?? generateReference('CRE');

  const existing = await tx
    .select({ id: walletLedger.id })
    .from(walletLedger)
    .where(eq(walletLedger.reference, reference))
    .limit(1);
  if (existing.length > 0) {
    return { wallet, ledger: null, balanceBefore: wallet.balance, balanceAfter: wallet.balance, duplicate: true };
  }

  const balanceBefore = wallet.balance;
  const balanceAfter = balanceBefore + input.amountKobo;

  const [updated] = await tx
    .update(wallets)
    .set({ balance: balanceAfter, ledgerBalance: balanceAfter, updatedAt: new Date() })
    .where(eq(wallets.id, wallet.id))
    .returning();

  const [ledger] = await tx
    .insert(walletLedger)
    .values({
      tenantId: input.tenantId,
      walletId: wallet.id,
      userId: input.userId,
      type: 'CREDIT',
      source: input.source,
      amount: input.amountKobo,
      balanceBefore,
      balanceAfter,
      reference,
      description: input.description,
      transactionId: input.transactionId ?? null,
      paymentId: input.paymentId ?? null,
      metadataJson: input.metadata ?? null,
    })
    .returning();

  return { wallet: updated, ledger, balanceBefore, balanceAfter, duplicate: false };
}

export async function getWalletForUser(tenantId: string, userId: string) {
  // Reading the wallet must not take the global writer lock; dashboard pages
  // call this on every request. Only create a missing wallet inside a
  // transaction (with ON CONFLICT safety in ensureWallet).
  const [existing] = await db
    .select()
    .from(wallets)
    .where(and(eq(wallets.userId, userId), eq(wallets.tenantId, tenantId)))
    .limit(1);
  if (existing) return existing;
  return withTransaction(async (tx) => ensureWallet(tx, tenantId, userId));
}

export async function getWalletBalance(tenantId: string, userId: string): Promise<number> {
  const wallet = await getWalletForUser(tenantId, userId);
  return wallet.balance;
}

export async function adminAdjustWallet(input: {
  tenantId: string;
  userId: string;
  amountKobo: number;
  direction: 'CREDIT' | 'DEBIT';
  reason: string;
  actorId: string;
}) {
  return withTransaction(async (tx) => {
    if (input.direction === 'CREDIT') {
      return creditWalletTx(tx, {
        tenantId: input.tenantId,
        userId: input.userId,
        amountKobo: input.amountKobo,
        source: 'ADJUSTMENT',
        description: `Admin adjustment: ${input.reason}`,
        metadata: { actorId: input.actorId },
      });
    }
    return debitWalletTx(tx, {
      tenantId: input.tenantId,
      userId: input.userId,
      amountKobo: input.amountKobo,
      source: 'ADJUSTMENT',
      description: `Admin adjustment: ${input.reason}`,
      metadata: { actorId: input.actorId },
    });
  });
}
