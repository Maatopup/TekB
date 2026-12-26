import { and, desc, eq, isNull, lte, or } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { commissions, commissionRules, referrals, transactions, users, wallets } from '@/db/schema';
import { creditWalletTx } from './wallet';
import { notifyCommission, notifyReferralSignup } from '@/lib/notifications';
import { percentOfKobo } from '@/lib/money';
import type { ServiceType } from '@/lib/constants';

export interface CommissionCalculation {
  amountKobo: number;
  rateBps: number;
  ruleId: string;
}

export async function calculateCommission(
  tenantId: string,
  service: ServiceType,
  transactionAmountKobo: number,
): Promise<CommissionCalculation | null> {
  const rules = await db
    .select()
    .from(commissionRules)
    .where(
      and(
        eq(commissionRules.tenantId, tenantId),
        eq(commissionRules.isActive, true),
        or(eq(commissionRules.service, service), isNull(commissionRules.service)),
      ),
    );

  const rule =
    rules.find((r) => r.service === service) ??
    rules.find((r) => r.service === null) ??
    null;
  if (!rule) return null;
  if (transactionAmountKobo < rule.minTransaction) return null;

  let amount = percentOfKobo(transactionAmountKobo, rule.rateBps) + rule.flatAmount;
  if (rule.maxCommission && amount > rule.maxCommission) amount = rule.maxCommission;
  if (amount <= 0) return null;

  return { amountKobo: amount, rateBps: rule.rateBps, ruleId: rule.id };
}

/**
 * Called after a successful transaction. Qualifies the referral (first
 * transaction), calculates commission and credits it according to hold rules.
 * Fully idempotent per (transaction, referrer).
 */
export async function rewardReferral(input: {
  tenantId: string;
  buyerId: string;
  transactionId: string;
  transactionReference: string;
  service: ServiceType;
  amountKobo: number;
}): Promise<{ credited: number; referrerId?: string }> {
  const [referral] = await db
    .select()
    .from(referrals)
    .where(and(eq(referrals.tenantId, input.tenantId), eq(referrals.refereeId, input.buyerId)))
    .limit(1);
  if (!referral) return { credited: 0 };

  const calculation = await calculateCommission(input.tenantId, input.service, input.amountKobo);
  if (!calculation) return { credited: 0, referrerId: referral.referrerId };

  const rule = (
    await db.select().from(commissionRules).where(eq(commissionRules.id, calculation.ruleId)).limit(1)
  )[0];
  const holdHours = rule?.holdHours ?? 0;
  const availableAt = new Date(Date.now() + holdHours * 3_600_000);

  const outcome = await withTransaction(async (tx) => {
    if (referral.status === 'PENDING') {
      await tx
        .update(referrals)
        .set({ status: 'QUALIFIED', qualifiedAt: new Date() })
        .where(eq(referrals.id, referral.id));
    }

    const [existing] = await tx
      .select({ id: commissions.id })
      .from(commissions)
      .where(
        and(
          eq(commissions.transactionId, input.transactionId),
          eq(commissions.referrerId, referral.referrerId),
          eq(commissions.kind, 'REFERRAL'),
        ),
      )
      .limit(1);
    if (existing) return { credited: 0, referrerId: referral.referrerId };

    const [commission] = await tx
      .insert(commissions)
      .values({
        tenantId: input.tenantId,
        referrerId: referral.referrerId,
        referralId: referral.id,
        transactionId: input.transactionId,
        amount: calculation.amountKobo,
        rateBps: calculation.rateBps,
        kind: 'REFERRAL',
        status: holdHours > 0 ? 'AVAILABLE' : 'PAID',
        availableAt,
        creditedAt: holdHours > 0 ? null : new Date(),
        metaJson: { service: input.service, transactionReference: input.transactionReference },
      })
      // Two workers can settle the same transaction at once (provider webhook
      // plus reconciliation). The unique index elects one winner; the loser
      // must not throw or credit the referrer twice.
      .onConflictDoNothing()
      .returning();

    if (!commission) return { credited: 0, referrerId: referral.referrerId };

    if (holdHours === 0) {
      await creditWalletTx(tx, {
        tenantId: input.tenantId,
        userId: referral.referrerId,
        amountKobo: calculation.amountKobo,
        source: 'COMMISSION',
        reference: `COMM-${input.transactionReference}`,
        description: `Referral commission for ${input.transactionReference}`,
        transactionId: input.transactionId,
        metadata: { commissionId: commission.id, ruleId: calculation.ruleId },
      });
    }

    return { credited: calculation.amountKobo, referrerId: referral.referrerId };
  });

  if (outcome.credited > 0) {
    await notifyCommission(input.tenantId, referral.referrerId, outcome.credited);
  }
  return outcome;
}

/** Cron: moves AVAILABLE commissions into wallets once their hold expires. */
export async function releaseHeldCommissions(tenantId?: string): Promise<number> {
  const rows = await db
    .select()
    .from(commissions)
    .where(
      and(
        eq(commissions.status, 'AVAILABLE'),
        tenantId ? eq(commissions.tenantId, tenantId) : undefined,
        or(isNull(commissions.availableAt), lte(commissions.availableAt, new Date())),
      ),
    )
    .limit(500);

  let released = 0;
  for (const commission of rows) {
    try {
      await withTransaction(async (tx) => {
        const [current] = await tx
          .select()
          .from(commissions)
          .where(eq(commissions.id, commission.id))
          .limit(1);
        if (!current || current.status !== 'AVAILABLE') return;
        await creditWalletTx(tx, {
          tenantId: current.tenantId,
          userId: current.referrerId,
          amountKobo: current.amount,
          source: 'COMMISSION',
          reference: `COMM-${current.id}`,
          description: 'Referral commission released',
          transactionId: current.transactionId,
          metadata: { commissionId: current.id },
        });
        await tx
          .update(commissions)
          .set({ status: 'PAID', creditedAt: new Date() })
          .where(eq(commissions.id, current.id));
      });
      released += 1;
    } catch (error) {
      console.error('[referrals] failed to release commission', commission.id, (error as Error).message);
    }
  }
  return released;
}

export async function referralStats(tenantId: string, userId: string) {
  const referralRows = await db
    .select({ id: referrals.id, status: referrals.status, createdAt: referrals.createdAt })
    .from(referrals)
    .where(and(eq(referrals.tenantId, tenantId), eq(referrals.referrerId, userId)))
    .orderBy(desc(referrals.createdAt));

  const recent = await db
    .select({
      id: commissions.id,
      amount: commissions.amount,
      status: commissions.status,
      createdAt: commissions.createdAt,
      refereeFirstName: users.firstName,
      refereeLastName: users.lastName,
      transactionReference: transactions.reference,
      service: transactions.service,
    })
    .from(commissions)
    .leftJoin(referrals, eq(referrals.id, commissions.referralId))
    .leftJoin(users, eq(users.id, referrals.refereeId))
    .leftJoin(transactions, eq(transactions.id, commissions.transactionId))
    .where(and(eq(commissions.tenantId, tenantId), eq(commissions.referrerId, userId)))
    .orderBy(desc(commissions.createdAt))
    .limit(25);

  return {
    totalReferrals: referralRows.length,
    qualifiedReferrals: referralRows.filter((r) => r.status === 'QUALIFIED').length,
    pendingReferrals: referralRows.filter((r) => r.status === 'PENDING').length,
    recent,
  };
}

export async function notifyNewReferralSignup(tenantId: string, referrerId: string, name: string) {
  await notifyReferralSignup(tenantId, referrerId, name);
}

/** Referral summary for dashboard cards. */
export async function referralSummary(tenantId: string, userId: string) {
  const referralRows = await db
    .select({ status: referrals.status })
    .from(referrals)
    .where(and(eq(referrals.tenantId, tenantId), eq(referrals.referrerId, userId)));
  const commissionRows = await db
    .select({ amount: commissions.amount, status: commissions.status })
    .from(commissions)
    .where(and(eq(commissions.tenantId, tenantId), eq(commissions.referrerId, userId)));

  const totalEarned = commissionRows
    .filter((c) => c.status === 'PAID' || c.status === 'AVAILABLE')
    .reduce((acc, c) => acc + c.amount, 0);
  const pending = commissionRows
    .filter((c) => c.status === 'PENDING' || c.status === 'AVAILABLE')
    .reduce((acc, c) => acc + c.amount, 0);

  return {
    totalReferrals: referralRows.length,
    qualifiedReferrals: referralRows.filter((r) => r.status === 'QUALIFIED').length,
    pendingReferrals: referralRows.filter((r) => r.status === 'PENDING').length,
    totalEarned,
    pending,
  };
}

export async function walletExists(userId: string) {
  return db.select({ id: wallets.id }).from(wallets).where(eq(wallets.userId, userId)).limit(1);
}
