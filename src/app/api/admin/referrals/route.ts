import { and, desc, eq, sql } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { commissionRules, commissions, referrals, users } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, parseJson, withApi } from '@/lib/api';
import { commissionRuleSchema } from '@/lib/validation';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async () => {
  const auth = await requirePermission('referrals');
  const [rules, referralRows, commissionRows, topReferrers] = await Promise.all([
    db.select().from(commissionRules).where(eq(commissionRules.tenantId, auth.tenant.id)),
    db
      .select({
        referral: referrals,
        referrerFirst: users.firstName,
        referrerLast: users.lastName,
        referrerEmail: users.email,
      })
      .from(referrals)
      .innerJoin(users, eq(users.id, referrals.referrerId))
      .where(eq(referrals.tenantId, auth.tenant.id))
      .orderBy(desc(referrals.createdAt))
      .limit(50),
    db
      .select({
        commission: commissions,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
      })
      .from(commissions)
      .innerJoin(users, eq(users.id, commissions.referrerId))
      .where(eq(commissions.tenantId, auth.tenant.id))
      .orderBy(desc(commissions.createdAt))
      .limit(50),
    db
      .select({
        referrerId: commissions.referrerId,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
        total: sql<number>`sum(${commissions.amount})`,
        count: sql<number>`count(*)`,
      })
      .from(commissions)
      .innerJoin(users, eq(users.id, commissions.referrerId))
      .where(eq(commissions.tenantId, auth.tenant.id))
      .groupBy(commissions.referrerId)
      .orderBy(desc(sql`sum(${commissions.amount})`))
      .limit(10),
  ]);

  return ok({ rules, referrals: referralRows, commissions: commissionRows, topReferrers });
});

export const POST = withApi(async (request) => {
  const auth = await requirePermission('referrals');
  const data = await parseJson(request, commissionRuleSchema);
  const [created] = await withTransaction(async (tx) =>
    tx
      .insert(commissionRules)
      .values({
        tenantId: auth.tenant.id,
        name: data.name,
        service: data.service || null,
        rateBps: data.rateBps,
        flatAmount: data.flatAmount ?? 0,
        minTransaction: data.minTransaction ?? 0,
        holdHours: data.holdHours ?? 0,
        isActive: data.isActive ?? true,
      })
      .returning(),
  );
  return ok({ rule: created }, { status: 201 });
});

const updateSchema = commissionRuleSchema.partial().extend({ id: z.string().min(1) });

export const PATCH = withApi(async (request) => {
  const auth = await requirePermission('referrals');
  const data = await parseJson(request, updateSchema);
  const [existing] = await db
    .select()
    .from(commissionRules)
    .where(and(eq(commissionRules.id, data.id), eq(commissionRules.tenantId, auth.tenant.id)))
    .limit(1);
  if (!existing) throw new ApiError(404, 'Rule not found', 'not_found');
  const [updated] = await withTransaction(async (tx) =>
    tx
      .update(commissionRules)
      .set({
        name: data.name ?? existing.name,
        service: data.service === undefined ? existing.service : data.service || null,
        rateBps: data.rateBps ?? existing.rateBps,
        flatAmount: data.flatAmount ?? existing.flatAmount,
        minTransaction: data.minTransaction ?? existing.minTransaction,
        holdHours: data.holdHours ?? existing.holdHours,
        isActive: data.isActive ?? existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(commissionRules.id, data.id))
      .returning(),
  );
  return ok({ rule: updated });
});

export const DELETE = withApi(async (request) => {
  const auth = await requirePermission('referrals');
  const id = new URL(request.url).searchParams.get('id');
  if (!id) throw new ApiError(422, 'Missing id', 'id_required');
  await withTransaction(async (tx) =>
    tx
      .update(commissionRules)
      .set({ isActive: false, updatedAt: new Date() })
      .where(and(eq(commissionRules.id, id), eq(commissionRules.tenantId, auth.tenant.id))),
  );
  return ok({ archived: true });
});
