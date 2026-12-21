import { and, desc, eq, sql } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { payments, users } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, paginationParams, parseJson, requestIp, withApi } from '@/lib/api';
import { creditWalletTx } from '@/lib/services/wallet';
import { generateReference } from '@/lib/crypto';
import { notifyWalletFunded } from '@/lib/notifications';
import { writeAudit } from '@/lib/audit';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async (request) => {
  const auth = await requirePermission('funding');
  const { limit, offset, page } = paginationParams(request, 25);
  const status = new URL(request.url).searchParams.get('status');
  const conditions = [eq(payments.tenantId, auth.tenant.id)];
  if (status) conditions.push(eq(payments.status, status));

  const rows = await db
    .select({
      payment: payments,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
    })
    .from(payments)
    .leftJoin(users, eq(users.id, payments.userId))
    .where(and(...conditions))
    .orderBy(desc(payments.createdAt))
    .limit(limit)
    .offset(offset);

  const [totals] = await db
    .select({
      total: sql<number>`coalesce(sum(case when ${payments.status} = 'SUCCESS' then ${payments.amount} else 0 end), 0)`,
      count: sql<number>`count(*)`,
    })
    .from(payments)
    .where(eq(payments.tenantId, auth.tenant.id));

  return ok({
    payments: rows,
    totals: { total: Number(totals?.total ?? 0), count: Number(totals?.count ?? 0) },
    page,
    limit,
  });
});

const creditSchema = z.object({
  userId: z.string().min(1),
  amountKobo: z.coerce.number().int().min(100).max(100_000_000_00),
  note: z.string().trim().max(200).optional(),
  reference: z.string().trim().max(80).optional(),
});

export const POST = withApi(async (request) => {
  const auth = await requirePermission('funding');
  const body = await parseJson(request, creditSchema);
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, body.userId), eq(users.tenantId, auth.tenant.id)))
    .limit(1);
  if (!user) throw new ApiError(404, 'User not found', 'not_found');

  const reference = body.reference?.trim() || generateReference('MAN');
  const outcome = await withTransaction(async (tx) => {
    const [existing] = await tx
      .select({ id: payments.id })
      .from(payments)
      .where(eq(payments.reference, reference))
      .limit(1);
    if (existing) throw new ApiError(409, 'This payment reference already exists', 'duplicate_reference');

    const [payment] = await tx
      .insert(payments)
      .values({
        tenantId: auth.tenant.id,
        userId: user.id,
        reference,
        provider: 'MANUAL',
        method: 'MANUAL_CREDIT',
        amount: body.amountKobo,
        status: 'SUCCESS',
        narration: body.note ?? `Manual wallet credit by ${auth.user.email}`,
        paidAt: new Date(),
        walletReference: `FUND-${reference}`,
        rawJson: { actorId: auth.user.id },
      })
      .returning();

    const credited = await creditWalletTx(tx, {
      tenantId: auth.tenant.id,
      userId: user.id,
      amountKobo: body.amountKobo,
      source: 'FUNDING',
      reference: `FUND-${reference}`,
      description: body.note ?? 'Wallet funding (manual)',
      paymentId: payment.id,
      metadata: { actorId: auth.user.id, manual: true },
    });

    return { payment, balance: credited.balanceAfter };
  });

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.wallet.credit',
    entity: 'user',
    entityId: user.id,
    meta: { amountKobo: body.amountKobo, reference },
    ip: requestIp(request),
  });
  await notifyWalletFunded(auth.tenant.id, user.id, body.amountKobo, outcome.balance, reference);

  return ok({ payment: outcome.payment, balance: outcome.balance }, { status: 201 });
});
